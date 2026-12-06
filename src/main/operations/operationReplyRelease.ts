/**
 * Takes units out of a sea operation as soon as a strategic reply re-orders them.
 *
 * Purpose: A unit the commander gives any other standing order leaves its operation. The advance checks that only at the next planning turn, so a unit that dies in between would still be listed and the operation would end as lost.
 * When to use: Once per strategic reply, after the reply's operation commands, standing orders, and defend-post moves are stored.
 * Expected outcome: Each sea operation of the seat names only the units and ships whose stored order is still one its phase assigns.
 * Exceptions: None. A failure is logged and leaves the stored operations as they were.
 */

import type { GameStateSnapshot } from '../gameDb';
import { dbGetOne, dbRun } from '../gameDb';
import type { KnockoutCoordinates } from '../gameActions/knockoutConsequences';
import { readOperations, writeOperationsForSeat } from '../gameDb/operationMemory';
import { logDebug, logError } from '../logger';
import type { AiSeatId } from '../../shared/seatIds';
import { buildOperationFacts } from './operationTurnFlow';
import { seaOperationReleasedIds } from './seaOperationAdvance';

/**
 * Database access for the stored operations.
 *
 * Purpose: One pair of readers and writers for this file.
 * When to use: `releaseUnitsTheReplyTook`.
 * Expected outcome: The game database's read and write functions.
 * Exceptions: None.
 */
const configOps = { getOne: dbGetOne, run: dbRun };

/**
 * Releases the units and ships a reply's orders took out of sea operations.
 *
 * Purpose: The reply wins over the operation. A unit leaves at once, not at the next advance.
 * When to use: After the reply's orders are stored, for a strategic consult with orders on.
 * Expected outcome: The number of ids released. Each changed operation is stored with those ids removed. An operation left with no ground unit stays stored, and the next advance ends it as abandoned.
 * Exceptions: None. A thrown error is logged and returns 0.
 */
export function releaseUnitsTheReplyTook(args: {
  readonly state: GameStateSnapshot;
  readonly seatId: AiSeatId;
  readonly coordinates: KnockoutCoordinates;
}): number {
  try {
    const stored = readOperations(configOps).get(args.seatId) ?? [];
    let releasedCount = 0;
    const next = stored.map((operation) => {
      if (operation.method !== 'sea') return operation;
      const facts = buildOperationFacts({ state: args.state, seatId: args.seatId, operation, coordinates: args.coordinates });
      if (facts === null) return operation;
      const released = new Set(seaOperationReleasedIds(operation, facts));
      if (released.size === 0) return operation;
      releasedCount += released.size;
      logDebug('operationReplyRelease released', { seatId: args.seatId, id: operation.id, releasedIds: [...released] });
      return {
        ...operation,
        unitIds: operation.unitIds.filter((unitId) => !released.has(unitId)),
        carrierIds: operation.carrierIds.filter((shipId) => !released.has(shipId)),
      };
    });
    if (releasedCount > 0) writeOperationsForSeat(configOps, args.seatId, next);
    logDebug('operationReplyRelease releaseUnitsTheReplyTook', { seatId: args.seatId, operationCount: stored.length, releasedCount });
    return releasedCount;
  } catch (err) {
    logError('operationReplyRelease: could not release units the reply took', { seatId: args.seatId }, err);
    return 0;
  }
}
