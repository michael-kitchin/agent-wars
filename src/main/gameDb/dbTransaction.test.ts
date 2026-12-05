/**
 * The shared transaction helper.
 *
 * Purpose: Every multi-statement database write relies on `runInTransaction` to commit on success and roll back on failure, and to report the error that caused the failure.
 * When to use: `npm run build:main`, then `node dist/main/gameDb/dbTransaction.test.js`.
 * Expected outcome: The cases below. The cases that read the database use a temporary match, and the others use a fake that records statements.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withTempGameDb } from '../testSupport/withTempGameDb';
import { gameDbOps } from './dbConnection';
import { runInTransaction } from './dbTransaction';

/**
 * Counts the rows in the scratch table.
 *
 * Purpose: Each database case checks whether its insert survived.
 * When to use: Inside a `withTempGameDb` case, after `createScratchTable`.
 * Expected outcome: The row count.
 * Exceptions: None.
 */
function scratchRowCount(): number {
  return gameDbOps.getOne<{ c: number }>('SELECT COUNT(*) AS c FROM tx_scratch')?.c ?? -1;
}

/**
 * Creates the scratch table.
 *
 * Purpose: The helper is tested on a table of its own, so no game table is touched.
 * When to use: First thing in a `withTempGameDb` case.
 * Expected outcome: An empty table `tx_scratch`.
 * Exceptions: None.
 */
function createScratchTable(): void {
  gameDbOps.run('CREATE TABLE tx_scratch (v TEXT)');
}

/**
 * A fake that records every statement it is given.
 *
 * Purpose: The rollback cases need to control which statement fails, which a real database cannot do on request.
 * When to use: The cases that pass `ops` to `runInTransaction` without a database.
 * Expected outcome: `statements` holds each statement in order. A statement named in `failOn` throws.
 * Exceptions: The fake's `run` throws for a statement in `failOn`.
 */
function recordingOps(failOn: string[] = []): { ops: { run: (sql: string) => void }; statements: string[] } {
  const statements: string[] = [];
  return {
    statements,
    ops: {
      run: (sql: string) => {
        statements.push(sql);
        if (failOn.includes(sql)) throw new Error(`${sql} failed`);
      },
    },
  };
}

test('a change is committed and its result returned', () => {
  withTempGameDb('aw-db-transaction-commit-', () => {
    createScratchTable();
    const result = runInTransaction({
      ops: gameDbOps,
      label: 'dbTransaction test',
      change: () => {
        gameDbOps.run("INSERT INTO tx_scratch (v) VALUES ('a')");
        return 5;
      },
    });
    assert.equal(result, 5);
    assert.equal(scratchRowCount(), 1);
  });
});

test('a throwing change is rolled back and its error rethrown', () => {
  withTempGameDb('aw-db-transaction-rollback-', () => {
    createScratchTable();
    const failure = new Error('change failed');
    assert.throws(
      () => runInTransaction({
        ops: gameDbOps,
        label: 'dbTransaction test',
        change: () => {
          gameDbOps.run("INSERT INTO tx_scratch (v) VALUES ('a')");
          throw failure;
        },
      }),
      (err: unknown) => err === failure,
    );
    assert.equal(scratchRowCount(), 0);
  });
});

test('a joined change runs inside the open transaction', () => {
  withTempGameDb('aw-db-transaction-join-', () => {
    createScratchTable();
    gameDbOps.run('BEGIN');
    runInTransaction({
      ops: gameDbOps,
      label: 'dbTransaction test',
      joinOpenTransaction: true,
      change: () => gameDbOps.run("INSERT INTO tx_scratch (v) VALUES ('a')"),
    });
    assert.equal(scratchRowCount(), 1);
    gameDbOps.run('ROLLBACK');
    assert.equal(scratchRowCount(), 0);
  });
});

test("a failed rollback still throws the change's error", () => {
  const { ops, statements } = recordingOps(['ROLLBACK']);
  const failure = new Error('change failed');
  assert.throws(
    () => runInTransaction({ ops, label: 'dbTransaction test', change: () => { throw failure; } }),
    (err: unknown) => err === failure,
  );
  assert.deepEqual(statements, ['BEGIN', 'ROLLBACK']);
});

test('an async change is refused and rolled back', () => {
  const { ops, statements } = recordingOps();
  assert.throws(
    () => runInTransaction({ ops, label: 'dbTransaction test', change: async () => 1 }),
    /dbTransaction test: a transaction change must be synchronous/,
  );
  assert.deepEqual(statements, ['BEGIN', 'ROLLBACK']);
});
