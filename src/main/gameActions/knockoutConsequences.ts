/**
 * Turns a knocked-out seat into Neutral garrisons.
 *
 * Purpose: Land, queues, units, standing orders, and that seat's commander and fog rows change together.
 * When to use: After the end-of-turn outcome is recorded, once per seat in `knockouts`.
 * Expected outcome: The seat's hexes and units belong to Neutral, and its private rows are gone.
 * Exceptions: Propagates SQLite errors after rolling back the knockout transaction.
 */

import { NEUTRAL_OWNER_ID, type SeatId } from '../../shared/seatIds';
import {
  clearBuildQueueAndProgressForHex,
  dbGetAll,
  dbGetOne,
  dbRun,
  setHexController,
} from '../gameDb';
import { writeOperationEventTurn, writeOperationNote, writeOperationOffer, writeOperationsForSeat } from '../gameDb/operationMemory';
import { writePosture } from '../gameDb/postureMemory';
import { removeSeatFromHoldAutomaticFireAgainst } from '../gameDb/holdAutomaticFireAgainstMemory';
import { deleteGameConfigRow } from '../gameDb/gameConfigRows';
import { clearSideAgreementLimitNotes } from '../gameDb/sideAgreementLimitNotes';
import { logDebug, logError } from '../logger';
import { enforceSideAgreementLimits } from '../sideAgreements/sideAgreementLimitEnforcement';
import { convertUnitsToNeutral, type KnockoutCoordinates } from './unitOwnershipTransfer';

export type { KnockoutCoordinates } from './unitOwnershipTransfer';

/**
 * What one knockout changed.
 *
 * Contract: Counts are the hexes and units that belonged to the seat when the knockout was applied.
 * When to use: Logging and tests.
 * Expected outcome: Both counts are non-negative.
 * Exceptions: None.
 */
export interface KnockoutApplied {
  /**
   * The seat that was knocked out.
   *
   * Contract: The same id passed to `applyKnockout`.
   * When to use: Matching the result to the roster row.
   * Expected outcome: A `SeatId`.
   * Exceptions: None.
   */
  readonly seatId: SeatId;
  /**
   * Hexes whose controller became Neutral.
   *
   * Contract: Every hex that seat controlled, including hexes with no queue.
   * When to use: Confirming the land flip.
   * Expected outcome: A non-negative integer.
   * Exceptions: None.
   */
  readonly hexesTurnedNeutral: number;
  /**
   * Units whose owner became Neutral.
   *
   * Contract: Units removed earlier in the turn are not included.
   * When to use: Confirming the garrison conversion.
   * Expected outcome: A non-negative integer.
   * Exceptions: None.
   */
  readonly unitsTurnedNeutral: number;
}

/**
 * Deletes one seat's commander and fog rows.
 *
 * Purpose: A knocked-out seat no longer consults, remembers, or keeps a private view.
 * When to use: Inside `commitKnockout`'s transaction, before land and units change.
 * Expected outcome: Those tables have no row for the seat, its new-contact key is gone, and its posture entry is gone. Other seats' postures stay.
 * The seat's automatic-fire list is removed, and the seat is taken off every other seat's list.
 * Exceptions: Propagates SQLite errors.
 */
function deleteSeatPrivateRows(seatId: SeatId): void {
  const tables = [
    'standing_orders',
    'ai_memory',
    'ai_callback_subscriptions',
    'ai_pending_orders',
    'ai_combat_since_consultation',
    'ai_loss_events_since_consultation',
    'player_hex_intel',
    'player_unit_intel',
    'res_s_treasury',
    'res_s_hire_orders',
  ];
  for (const table of tables) {
    dbRun(`DELETE FROM ${table} WHERE player_id = ?`, [seatId]);
  }
  deleteGameConfigRow({ run: dbRun }, `fog_new_contacts_${seatId}`);
  writeOperationsForSeat({ getOne: dbGetOne, run: dbRun }, seatId, []);
  writeOperationOffer({ getOne: dbGetOne, run: dbRun }, seatId, null);
  writeOperationEventTurn({ getOne: dbGetOne, run: dbRun }, seatId, null);
  writeOperationNote({ getOne: dbGetOne, run: dbRun }, seatId, null);
  writePosture({ getOne: dbGetOne, run: dbRun }, seatId, null);
  removeSeatFromHoldAutomaticFireAgainst({ getOne: dbGetOne, run: dbRun }, seatId);
}

/**
 * Applies one seat's knockout.
 *
 * Purpose: Land becomes Neutral, queues clear, and units become Neutral garrisons with a defend order.
 * When to use: After `recordEndOfTurnOutcome`, before the fog refresh.
 * Expected outcome: The counts of hexes and units that changed. A standing-order error is logged and skipped. Every commander's note of unrecorded agreements is removed, because the limits are those of a smaller match.
 * After the knockout is committed, agreements that the smaller match no longer allows are ended.
 * Exceptions: Propagates SQLite errors after rollback.
 */
export function applyKnockout(seatId: SeatId, coordinates: KnockoutCoordinates): KnockoutApplied {
  logDebug('applyKnockout', { seatId });
  const applied = commitKnockout(seatId, coordinates);
  // Outside the knockout transaction: the re-check has its own, and its failure does not undo the knockout.
  enforceSideAgreementLimits({ cause: 'knockout' });
  logDebug('applyKnockout done', applied);
  return applied;
}

/**
 * Stores one seat's knockout in one transaction.
 *
 * Purpose: Land, queues, units, and the seat's private rows change together.
 * When to use: `applyKnockout` only.
 * Expected outcome: The counts of hexes and units that changed.
 * Exceptions: Propagates SQLite errors after rollback.
 */
function commitKnockout(seatId: SeatId, coordinates: KnockoutCoordinates): KnockoutApplied {
  dbRun('BEGIN');
  try {
    deleteSeatPrivateRows(seatId);
    clearSideAgreementLimitNotes({ run: dbRun });
    const hexes = dbGetAll<{ h3Index: string }>(
      'SELECT h3_index AS h3Index FROM res_s_control WHERE controller_player_id = ?',
      [seatId]
    );
    for (const hex of hexes) {
      setHexController(hex.h3Index, NEUTRAL_OWNER_ID);
      clearBuildQueueAndProgressForHex(hex.h3Index);
    }
    const unitIds = dbGetAll<{ id: string }>('SELECT id FROM units WHERE player = ?', [seatId]).map((row) => row.id);
    const unitsTurnedNeutral = convertUnitsToNeutral(unitIds, coordinates);
    const applied = { seatId, hexesTurnedNeutral: hexes.length, unitsTurnedNeutral };
    dbRun('COMMIT');
    return applied;
  } catch (err) {
    logError('applyKnockout failed', err);
    dbRun('ROLLBACK');
    throw err;
  }
}
