/**
 * The agreements a commander's latest diplomacy reply could not record.
 *
 * Purpose: One `game_config` row per seat remembers what the limits dropped, so the next prompt can say so.
 * When to use: After a strategic diplomacy reply is stored, when building a commander's prompt, when the match's limits change, and when a new match starts.
 * Expected outcome: Reads and writes of the `side_agreement_limit_note_` rows only.
 * Exceptions: The writer propagates a SQLite error. The reader does not throw.
 */

import { SIDE_AGREEMENT_KINDS, type SideAgreementKind } from '../../shared/sideAgreements';
import { logDebug, logError, logTrace } from '../logger';
import { gameDbOps } from './dbConnection';
import type { DbReadOps, DbWriteOps } from './dbOps';
import { deleteGameConfigRow, selectGameConfigValue, upsertGameConfigValue } from './gameConfigRows';

/**
 * The start of every seat's note key.
 *
 * Purpose: One prefix builds a seat's key and lets every seat's note be deleted at once.
 * When to use: Reading, writing, and deleting note rows.
 * Expected outcome: A `game_config` key once the seat id follows it.
 * Exceptions: None.
 */
export const SIDE_AGREEMENT_LIMIT_NOTE_KEY_PREFIX = 'side_agreement_limit_note_';

/**
 * One entry of a reply that a limit stopped.
 *
 * Purpose: Enough to tell the commander which agreement was not recorded and why.
 * When to use: Inside a `SideAgreementLimitNote`.
 * Expected outcome: Names the kind and the other side. It carries no terms.
 * Exceptions: None.
 */
export interface SideAgreementNotRecorded {
  /**
   * Why it was not recorded.
   *
   * Contract: `kind_unavailable` when the cap was zero, else `over_limit`.
   * When to use: Wording the reason.
   * Expected outcome: One of the two causes.
   * Exceptions: None.
   */
  readonly cause: 'over_limit' | 'kind_unavailable';
  /**
   * The kind that was asked for.
   *
   * Contract: A member of `SIDE_AGREEMENT_KINDS`.
   * When to use: Naming the agreement.
   * Expected outcome: One of the five kinds.
   * Exceptions: None.
   */
  readonly kind: SideAgreementKind;
  /**
   * The other side that was asked for.
   *
   * Contract: A seat id.
   * When to use: Naming the side.
   * Expected outcome: The partner of the dropped entry.
   * Exceptions: None.
   */
  readonly counterpartSeatId: string;
  /**
   * The cap of the kind at that time.
   *
   * Contract: Zero or more.
   * When to use: Saying how many sides the kind allows.
   * Expected outcome: The cap that stopped the entry.
   * Exceptions: None.
   */
  readonly cap: number;
}

/**
 * What one seat's latest strategic diplomacy reply could not record.
 *
 * Purpose: Stored until that seat's next strategic reply replaces it.
 * When to use: Storing and reading the note.
 * Expected outcome: The turn of the reply and the dropped entries.
 * Exceptions: None.
 */
export interface SideAgreementLimitNote {
  /**
   * The strategic turn of the reply.
   *
   * Contract: A whole number.
   * When to use: Saying how recent the note is.
   * Expected outcome: The turn of the talk round.
   * Exceptions: None.
   */
  readonly turnNumber: number;
  /**
   * The dropped entries.
   *
   * Contract: Not empty in a stored note.
   * When to use: Listing what was not recorded.
   * Expected outcome: In reply order.
   * Exceptions: None.
   */
  readonly entries: readonly SideAgreementNotRecorded[];
}

/**
 * Tells whether a parsed value is a usable entry.
 *
 * Purpose: A damaged row must not put broken text into a prompt.
 * When to use: Reading a stored note.
 * Expected outcome: True only when all four fields have the right type.
 * Exceptions: None.
 */
function isNotRecorded(value: unknown): value is SideAgreementNotRecorded {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Readonly<Record<string, unknown>>;
  return (
    (entry.cause === 'over_limit' || entry.cause === 'kind_unavailable') &&
    (SIDE_AGREEMENT_KINDS as readonly unknown[]).includes(entry.kind) &&
    typeof entry.counterpartSeatId === 'string' &&
    Number.isInteger(entry.cap)
  );
}

/**
 * Reads one seat's note.
 *
 * Purpose: The next prompt reports what the limits dropped.
 * When to use: Building a commander's prompt.
 * Expected outcome: The note with its usable entries. Null when the row is missing, damaged, or has none.
 * Exceptions: None. A failure is logged and reads as null.
 */
export function readSideAgreementLimitNote(seatId: string, ops: Pick<DbReadOps, 'getOne'> = gameDbOps): SideAgreementLimitNote | null {
  logTrace('sideAgreementLimitNotes read', { seatId });
  try {
    const stored = selectGameConfigValue(ops, `${SIDE_AGREEMENT_LIMIT_NOTE_KEY_PREFIX}${seatId}`);
    if (stored === undefined) return null;
    const parsed = JSON.parse(stored) as { turnNumber?: unknown; entries?: unknown } | null;
    if (!parsed || !Number.isInteger(parsed.turnNumber) || !Array.isArray(parsed.entries)) return null;
    const entries = parsed.entries.filter(isNotRecorded);
    return entries.length > 0 ? { turnNumber: parsed.turnNumber as number, entries } : null;
  } catch (err) {
    logError('sideAgreementLimitNotes read failed', { seatId, err });
    return null;
  }
}

/**
 * Stores or removes one seat's note.
 *
 * Purpose: Only the latest strategic reply of a seat is remembered.
 * When to use: Inside the caller's transaction.
 * Expected outcome: A note with entries replaces the stored one. Null or an empty note removes the row.
 * Exceptions: Propagates a SQLite error.
 */
export function writeSideAgreementLimitNote(ops: Pick<DbWriteOps, 'run'>, seatId: string, note: SideAgreementLimitNote | null): void {
  logDebug('sideAgreementLimitNotes write', { seatId, turnNumber: note?.turnNumber ?? null, entryCount: note?.entries.length ?? 0 });
  const key = `${SIDE_AGREEMENT_LIMIT_NOTE_KEY_PREFIX}${seatId}`;
  if (!note || note.entries.length === 0) {
    deleteGameConfigRow(ops, key);
    return;
  }
  upsertGameConfigValue(ops, key, JSON.stringify(note));
}

/**
 * Removes every seat's note.
 *
 * Purpose: A note names the limits of the reply it came from, so it is wrong once the limits change or a new match starts.
 * When to use: Inside the transaction that changes the agreement choices, knocks a seat out, or starts a new match.
 * Expected outcome: No `side_agreement_limit_note_` row remains.
 * Exceptions: Propagates a SQLite error.
 */
export function clearSideAgreementLimitNotes(ops: Pick<DbWriteOps, 'run'>): void {
  logDebug('sideAgreementLimitNotes clear', {});
  ops.run('DELETE FROM game_config WHERE key LIKE ?', [`${SIDE_AGREEMENT_LIMIT_NOTE_KEY_PREFIX}%`]);
}
