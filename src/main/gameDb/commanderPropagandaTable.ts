/**
 * Creates the broadcast table on a database that was saved before it existed.
 *
 * Purpose: Save version 26 stays. An old file has no broadcast table until it is opened.
 * When to use: Every open path that applies the additive migrations, and `getFullDdl` for a fresh file.
 * Expected outcome: The table exists. A second call does nothing. `user_version` is unchanged.
 * Exceptions: Propagates a SQLite error.
 */

import { logDebug } from '../logger';

/**
 * `CREATE TABLE` text for `commander_propaganda`.
 *
 * Purpose: Fresh databases and opened databases share one statement.
 * When to use: `getFullDdl`, which runs it with `exec`, and `ensureCommanderPropagandaTable`.
 * Expected outcome: One statement without a trailing semicolon. One row per seat and step.
 * Exceptions: None.
 */
export const COMMANDER_PROPAGANDA_TABLE_DDL = `CREATE TABLE IF NOT EXISTS commander_propaganda (
  propaganda_id INTEGER PRIMARY KEY AUTOINCREMENT,
  seat_id TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('strategic', 'tactical')),
  turn_number INTEGER NOT NULL,
  battle_id TEXT NOT NULL DEFAULT '',
  beat_number INTEGER NOT NULL DEFAULT 0,
  body TEXT NOT NULL,
  UNIQUE (seat_id, scope, turn_number, battle_id, beat_number)
)`;

/**
 * Creates the broadcast table when it is missing.
 *
 * Purpose: Validation does not require the table, because it runs before this call.
 * When to use: With the open database's `run`.
 * Expected outcome: One `CREATE TABLE IF NOT EXISTS` call. No change to `user_version`.
 * Exceptions: Propagates a SQLite error.
 */
export function ensureCommanderPropagandaTable(exec: (sql: string) => void): void {
  logDebug('commanderPropagandaTable ensureCommanderPropagandaTable');
  exec(COMMANDER_PROPAGANDA_TABLE_DDL);
}
