/**
 * The game ending an agreement.
 *
 * Purpose: Every agreement the game ends is stored and recorded the same way, so the commander and a replay read one reason.
 * When to use: Closing an agreement the match no longer allows, or one a newer agreement replaces.
 * Expected outcome: The row is `ended` with the game's reason for the cause, and one event is recorded.
 * Exceptions: Propagates a SQLite error.
 */

import { strategicStep } from '../../shared/matchRecording';
import { SIDE_AGREEMENT_GAME_CLOSE_REASONS, type SideAgreementGameCloseCause } from '../../shared/sideAgreementOptions';
import { gameDbOps } from '../gameDb/dbConnection';
import { updateSideAgreement, type SideAgreementRow } from '../gameDb/sideAgreementStore';
import { logDebug } from '../logger';
import { recordSideAgreementRecorded } from '../recorder/sideAgreementRecordingEvents';

/**
 * Ends one open agreement on the game's behalf.
 *
 * Purpose: The terms, zone, and intent stay as they were. Only the status, the reason, and the end turn change.
 * When to use: With a row that is open on this turn.
 * Expected outcome: True when the row changed. False when no row has the id or it already reads this way.
 * Exceptions: Propagates a SQLite error.
 */
export function endSideAgreementByGame(args: {
  readonly row: SideAgreementRow;
  readonly turnNumber: number;
  readonly cause: SideAgreementGameCloseCause;
}): boolean {
  const { row, turnNumber, cause } = args;
  logDebug('sideAgreementGameClose endSideAgreementByGame', { seatId: row.seatId, agreementId: row.agreementId, turnNumber, cause });
  const result = updateSideAgreement(gameDbOps, {
    agreementId: row.agreementId,
    terms: row.terms,
    zoneH3: row.zoneH3,
    intent: row.intent,
    status: 'ended',
    reason: SIDE_AGREEMENT_GAME_CLOSE_REASONS[cause],
    endTurn: Math.min(row.endTurn, turnNumber),
    turnNumber,
  });
  if (!result || !result.changed) return false;
  recordSideAgreementRecorded({ step: strategicStep(turnNumber), row: result.row, previousStatus: result.previousStatus });
  return true;
}
