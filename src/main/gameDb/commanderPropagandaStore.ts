/**
 * Reads and writes `commander_propaganda`.
 *
 * Purpose: The orders consult stores each broadcast, and the prompts read the newest ones back.
 * When to use: After `ensureCommanderPropagandaTable`. Callers that must not throw wrap these calls.
 * Expected outcome: Rows in write order, oldest first.
 * Exceptions: Propagates a SQLite error.
 */

import type { BasicDbOps } from './dbOps';
import { logDebug, logTrace } from '../logger';

/**
 * One stored broadcast.
 *
 * Contract: One row per seat and step. The step is the world-map turn, or a battle beat during a turn.
 * When to use: The argument of `upsertCommanderPropaganda` and the rows `listRecentCommanderPropaganda` returns.
 * Expected outcome: The columns of `commander_propaganda`.
 * Exceptions: None.
 */
export interface CommanderPropagandaRow {
  /**
   * The seat that wrote the broadcast.
   *
   * Contract: An AI seat id.
   * When to use: Choosing whose broadcasts to list.
   * Expected outcome: The stored seat.
   * Exceptions: None.
   */
  readonly seatId: string;
  /**
   * Where the consult happened.
   *
   * Contract: `strategic` for the world map, `tactical` for a battle beat.
   * When to use: Labeling a line as a turn or a battle beat.
   * Expected outcome: One of the two words.
   * Exceptions: None.
   */
  readonly scope: 'strategic' | 'tactical';
  /**
   * The strategic turn number, in both scopes.
   *
   * Contract: A positive integer.
   * When to use: Labeling a line.
   * Expected outcome: The stored turn.
   * Exceptions: None.
   */
  readonly turnNumber: number;
  /**
   * The battle id, or an empty string on the world map.
   *
   * Contract: Empty when `scope` is `strategic`.
   * When to use: Telling battle steps apart.
   * Expected outcome: The stored id.
   * Exceptions: None.
   */
  readonly battleId: string;
  /**
   * The battle beat number, or 0 on the world map.
   *
   * Contract: 0 when `scope` is `strategic`.
   * When to use: Labeling a battle line.
   * Expected outcome: The stored beat.
   * Exceptions: None.
   */
  readonly beatNumber: number;
  /**
   * The cleaned broadcast text.
   *
   * Contract: Not empty.
   * When to use: Showing the broadcast.
   * Expected outcome: The stored text.
   * Exceptions: None.
   */
  readonly body: string;
}

/**
 * Raw column names of one stored broadcast.
 *
 * Purpose: Types the `SELECT` result before it is mapped.
 * When to use: `listRecentCommanderPropaganda` only.
 * Expected outcome: The snake-case columns.
 * Exceptions: None.
 */
type PropagandaSqlRow = {
  readonly seat_id: string;
  readonly scope: 'strategic' | 'tactical';
  readonly turn_number: number;
  readonly battle_id: string;
  readonly beat_number: number;
  readonly body: string;
};

/**
 * Stores one broadcast, replacing an earlier one for the same seat and step.
 *
 * Purpose: A repeated consult at one step keeps only its latest broadcast.
 * When to use: After a successful orders consult that is still on the open match.
 * Expected outcome: One row for the seat and step, holding `row.body`.
 * Exceptions: Propagates a SQLite error.
 */
export function upsertCommanderPropaganda(ops: BasicDbOps, row: CommanderPropagandaRow): void {
  logDebug('commanderPropagandaStore upsertCommanderPropaganda', {
    seatId: row.seatId,
    scope: row.scope,
    turnNumber: row.turnNumber,
    beatNumber: row.beatNumber,
    length: row.body.length,
  });
  ops.run(
    `INSERT INTO commander_propaganda (seat_id, scope, turn_number, battle_id, beat_number, body)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (seat_id, scope, turn_number, battle_id, beat_number) DO UPDATE SET body = excluded.body`,
    [row.seatId, row.scope, row.turnNumber, row.battleId, row.beatNumber, row.body]
  );
}

/**
 * Lists one seat's newest broadcasts.
 *
 * Purpose: A prompt shows each commander's last few broadcasts, oldest first.
 * When to use: Building the Broadcasts section.
 * Expected outcome: At most `args.limit` rows for that seat, the newest ones, in write order.
 * Exceptions: Propagates a SQLite error.
 */
export function listRecentCommanderPropaganda(
  ops: BasicDbOps,
  args: { readonly seatId: string; readonly limit: number }
): CommanderPropagandaRow[] {
  const rows = ops.getAll<PropagandaSqlRow>(
    `SELECT seat_id, scope, turn_number, battle_id, beat_number, body
     FROM commander_propaganda WHERE seat_id = ? ORDER BY propaganda_id DESC LIMIT ?`,
    [args.seatId, args.limit]
  );
  logTrace('commanderPropagandaStore listRecentCommanderPropaganda', { seatId: args.seatId, count: rows.length });
  return rows
    .map((row) => ({
      seatId: row.seat_id,
      scope: row.scope,
      turnNumber: row.turn_number,
      battleId: row.battle_id,
      beatNumber: row.beat_number,
      body: row.body,
    }))
    .reverse();
}
