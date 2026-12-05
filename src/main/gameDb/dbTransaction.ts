/**
 * One way to run several statements as a single database change.
 *
 * Purpose: Writes that must all land or none do share one commit and rollback path, so a failed rollback never hides the error that caused it. This module is the only place the game database's `BEGIN`, `COMMIT`, and `ROLLBACK` are written.
 * When to use: Wrap any group of writes that must all happen or none, then keep the caller's own logging and recovery in its `catch`.
 * Expected outcome: `runInTransaction` commits the change or rolls it back, and always reports the change's own error.
 * Exceptions: None beyond those documented on `runInTransaction`.
 */

import { logDebug, logError, logTrace } from '../logger';
import { getDbHandle } from './dbConnection';
import type { DbWriteOps } from './dbOps';

/**
 * What `runInTransaction` needs to run one change.
 *
 * Purpose: Keeps the call to one parameter object, and names each part at the call site.
 * When to use: Build one per call.
 * Expected outcome: A complete request for `runInTransaction`.
 * Exceptions: None.
 */
export interface TransactionRequest<Result> {
  /**
   * The statement runner the transaction statements go through.
   *
   * Contract: `BEGIN`, `COMMIT`, and `ROLLBACK` are sent to it, in that order of need.
   * When to use: Pass `gameDbOps`, or the `run` a caller was handed.
   * Expected outcome: The same connection the change writes through.
   * Exceptions: None.
   */
  readonly ops: Pick<DbWriteOps, 'run'>;
  /**
   * A short name for logs.
   *
   * Contract: Appears in the helper's own log lines only.
   * When to use: The caller's usual log prefix, such as `gameActions executeDismissMercenary`.
   * Expected outcome: Log lines that name the caller.
   * Exceptions: None.
   */
  readonly label: string;
  /**
   * The writes to make.
   *
   * Contract: Runs once, synchronously, after `BEGIN`. Its return value is the result of `runInTransaction`.
   * When to use: Put only the statements that must be atomic in it. Checks that can refuse the whole action belong before the call.
   * Expected outcome: Either every write lands, or none does.
   * Exceptions: Whatever it throws is rethrown after the rollback.
   */
  readonly change: () => Result;
  /**
   * Whether to run inside a transaction another caller already opened.
   *
   * Contract: When true, and the shared connection is in a transaction, `change` runs without `BEGIN`, `COMMIT`, or `ROLLBACK`, and the outer owner decides the outcome.
   * When to use: Only when `ops` is `gameDbOps`, because the check reads the shared connection.
   * Expected outcome: Writers that can be called from inside a larger change do not nest transactions.
   * Exceptions: None.
   */
  readonly joinOpenTransaction?: boolean;
}

/**
 * Runs one change as a database transaction.
 *
 * Purpose: Commit when the change succeeds, roll back when it throws, and report the change's own error.
 * When to use: Wrap a group of writes that must be atomic. Keep any checks that refuse the action outside `change`, so a refusal never opens a transaction.
 * Expected outcome: The result of `change`, committed. When `joinOpenTransaction` applies, the result of `change`, with the outer transaction left to its owner.
 * Exceptions: Rethrows the error from `change` or from `COMMIT`, after trying to roll back. A failing rollback is logged and never replaces that error. An async `change` is refused with an error, and rolled back. A failing `BEGIN` is rethrown with nothing to roll back.
 */
export function runInTransaction<Result>(request: TransactionRequest<Result>): Result {
  const { ops, label, change } = request;
  if (request.joinOpenTransaction === true && getDbHandle()?.inTransaction === true) {
    logTrace('dbTransaction runInTransaction: joined', { label });
    return change();
  }
  ops.run('BEGIN');
  try {
    const result = change();
    if (typeof (result as { then?: unknown } | null)?.then === 'function') {
      // The promise is dropped, so a rejection must not surface later as an unhandled rejection.
      (result as unknown as Promise<unknown>).then(undefined, () => undefined);
      throw new Error(`${label}: a transaction change must be synchronous`);
    }
    ops.run('COMMIT');
    logDebug('dbTransaction runInTransaction: committed', { label });
    return result;
  } catch (err) {
    try {
      ops.run('ROLLBACK');
    } catch (rollbackErr) {
      logError('dbTransaction runInTransaction: rollback failed', rollbackErr, { label });
    }
    throw err;
  }
}
