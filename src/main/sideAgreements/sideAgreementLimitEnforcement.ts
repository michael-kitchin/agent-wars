/**
 * Closing stored agreements that no longer fit the match.
 *
 * Purpose: A change of the options, a knockout, or a saved match from an earlier version can leave a commander holding more than the match allows. The newest agreements stay.
 * When to use: After the options are changed during a match, after a seat is knocked out, and when a match is opened at launch or by a load.
 * Expected outcome: The agreements outside the limits are ended by the game, all of them or none.
 * Exceptions: None. A failure is logged and ends nothing.
 */

import { sideAgreementCloseCauses } from '../../shared/sideAgreementCapRules';
import type { SideAgreementGameCloseCause } from '../../shared/sideAgreementOptions';
import { AI_SEAT_IDS, type SeatId } from '../../shared/seatIds';
import { isOpenSideAgreementStanding, sideAgreementStanding } from '../../shared/sideAgreements';
import { gameDbOps } from '../gameDb/dbConnection';
import { selectGameConfigValue } from '../gameDb/gameConfigRows';
import { listSideAgreementsForSeat, type SideAgreementRow } from '../gameDb/sideAgreementStore';
import { readTurnNumberOrFirst } from '../gameDb/turnStateReads';
import { logDebug, logError, logInfo } from '../logger';
import { readSideAgreementAvailability, type SideAgreementAvailability } from './sideAgreementAvailability';
import { endSideAgreementByGame } from './sideAgreementGameClose';

/**
 * Lists a commander's agreements that are open on this turn.
 *
 * Purpose: Lapsed, expired, and closed agreements count toward nothing and are never rewritten.
 * When to use: Before each step of the check.
 * Expected outcome: The open rows in id order.
 * Exceptions: Propagates a SQLite error.
 */
function openRows(seatId: SeatId, turnNumber: number, activeSeatIds: ReadonlySet<string>): SideAgreementRow[] {
  return listSideAgreementsForSeat(gameDbOps, seatId).filter((row) =>
    isOpenSideAgreementStanding(
      sideAgreementStanding({
        status: row.status,
        endTurn: row.endTurn,
        currentTurn: turnNumber,
        counterpartActive: activeSeatIds.has(row.counterpartSeatId),
      })
    )
  );
}

/**
 * Closes what one commander may no longer hold.
 *
 * Purpose: A joint action against a side that has left goes first, so it does not take a place from a newer agreement.
 * When to use: Once per active commander.
 * Expected outcome: The ids of the rows that were ended.
 * Exceptions: Propagates a SQLite error.
 */
function enforceForSeat(seatId: SeatId, turnNumber: number, availability: SideAgreementAvailability): number[] {
  const { activeSeatIds } = availability;
  const closedIds: number[] = [];
  const close = (row: SideAgreementRow, cause: SideAgreementGameCloseCause): void => {
    if (endSideAgreementByGame({ row, turnNumber, cause })) closedIds.push(row.agreementId);
  };
  for (const row of openRows(seatId, turnNumber, activeSeatIds)) {
    if (row.kind === 'joint_action' && row.againstSeatId !== null && !activeSeatIds.has(row.againstSeatId)) close(row, 'not_allowed');
  }
  const remaining = openRows(seatId, turnNumber, activeSeatIds);
  const causes = sideAgreementCloseCauses(remaining, availability);
  for (const row of remaining) {
    const cause = causes.get(row.agreementId);
    if (cause) close(row, cause);
  }
  return closedIds;
}

/**
 * Runs a change of the database so that all of it happens or none of it does.
 *
 * Purpose: A failure partway must not leave some agreements ended and others open.
 * When to use: Around the whole re-check, outside any other transaction.
 * Expected outcome: The result of `change`, committed.
 * Exceptions: Propagates the error that stopped the change, after rolling it back. Throws without rolling anything back when a transaction is already open.
 */
function asOneChange<Result>(change: () => Result): Result {
  gameDbOps.run('BEGIN');
  try {
    const result = change();
    gameDbOps.run('COMMIT');
    return result;
  } catch (err) {
    try {
      gameDbOps.run('ROLLBACK');
    } catch (rollbackErr) {
      logError('sideAgreementLimitEnforcement rollback failed', rollbackErr);
    }
    throw err;
  }
}

/**
 * Ends the agreements the match no longer allows.
 *
 * Purpose: Stored agreements always fit the choices in force and the number of sides still playing.
 * When to use: After the new options are stored, after a knockout has committed, or after a match is opened. Call it outside any other transaction.
 * Expected outcome: How many agreements were ended. Zero when there are no limits to read, when a finished match is opened, or when a failure undid the change.
 * Exceptions: None.
 */
export function enforceSideAgreementLimits(args: {
  readonly cause: 'options_changed' | 'knockout' | 'match_opened';
}): { readonly closedCount: number } {
  logDebug('sideAgreementLimitEnforcement enforceSideAgreementLimits', { cause: args.cause });
  try {
    const availability = readSideAgreementAvailability();
    if (availability === null) return { closedCount: 0 };
    // A finished match stays as it was recorded.
    if (args.cause === 'match_opened' && selectGameConfigValue(gameDbOps, 'game_over') === '1') return { closedCount: 0 };
    const turnNumber = readTurnNumberOrFirst(gameDbOps.getOne);
    const closed = asOneChange(() =>
      AI_SEAT_IDS.filter((seatId) => availability.activeSeatIds.has(seatId)).map((seatId) => ({
        seatId,
        agreementIds: enforceForSeat(seatId, turnNumber, availability),
      }))
    );
    const closedCount = closed.reduce((count, entry) => count + entry.agreementIds.length, 0);
    logInfo('sideAgreementLimitEnforcement enforce', {
      cause: args.cause,
      turnNumber,
      caps: availability.caps,
      closed: closed.filter((entry) => entry.agreementIds.length > 0),
    });
    return { closedCount };
  } catch (err) {
    logError('sideAgreementLimitEnforcement enforce failed', err);
    return { closedCount: 0 };
  }
}
