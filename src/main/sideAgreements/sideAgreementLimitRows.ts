/**
 * A commander's agreement limits as rows.
 *
 * Purpose: The prompt shows, kind by kind, how many sides a commander may hold it with and which it holds now.
 * When to use: Building the diplomacy situation text.
 * Expected outcome: One row per kind the match offers, or null when the limits cannot be read.
 * Exceptions: None. A read error is logged and reported as null.
 */

import { isOpenSideAgreementStanding, sideAgreementStanding, type SideAgreementKind } from '../../shared/sideAgreements';
import type { AiSeatId } from '../../shared/seatIds';
import { sortSeatsByOrder } from '../../shared/seatRoster';
import { gameDbOps } from '../gameDb/dbConnection';
import { readSeatRoster } from '../gameDb/seatRosterStore';
import { listSideAgreementsForSeat } from '../gameDb/sideAgreementStore';
import { logError, logTrace } from '../logger';
import { readSideAgreementAvailability } from './sideAgreementAvailability';

/**
 * One kind's limit for one commander.
 *
 * Purpose: A row of the limits table.
 * When to use: The result of `readSideAgreementLimitRows`.
 * Expected outcome: The cap, the partners held, and the room left.
 * Exceptions: None.
 */
export interface SideAgreementLimitRow {
  /**
   * The kind.
   *
   * Contract: A kind the match offers.
   * When to use: The first column.
   * Expected outcome: One of the five kinds.
   * Exceptions: None.
   */
  readonly kind: SideAgreementKind;
  /**
   * The most sides the commander may hold the kind with at one time.
   *
   * Contract: Above zero.
   * When to use: The second column.
   * Expected outcome: The cap in force.
   * Exceptions: None.
   */
  readonly cap: number;
  /**
   * The sides the commander holds the kind with now.
   *
   * Contract: Distinct seat ids in seat order.
   * When to use: The third column.
   * Expected outcome: Possibly empty.
   * Exceptions: None.
   */
  readonly partnerSeatIds: readonly string[];
  /**
   * How many more sides the commander may add.
   *
   * Contract: Never below zero.
   * When to use: The fourth column.
   * Expected outcome: The cap less the partners.
   * Exceptions: None.
   */
  readonly freeCount: number;
  /**
   * Whether the commander keeps only one agreement of this kind with each side.
   *
   * Contract: True for Exclusive and Limited.
   * When to use: The one-agreement-per-side paragraph.
   * Expected outcome: False under Default.
   * Exceptions: None.
   */
  readonly onePerSide: boolean;
}

/**
 * Reads one commander's limit rows.
 *
 * Purpose: The rows use the limits and the idea of an open agreement that the engine enforces.
 * When to use: Once per strategic diplomacy prompt.
 * Expected outcome: One row per offered kind, in the listed order. Null when there are no limits to read or a read fails.
 * Exceptions: None.
 */
export function readSideAgreementLimitRows(seatId: AiSeatId, turnNumber: number): readonly SideAgreementLimitRow[] | null {
  const availability = readSideAgreementAvailability();
  if (availability === null) return null;
  try {
    const open = listSideAgreementsForSeat(gameDbOps, seatId).filter((row) =>
      isOpenSideAgreementStanding(
        sideAgreementStanding({
          status: row.status,
          endTurn: row.endTurn,
          currentTurn: turnNumber,
          counterpartActive: availability.activeSeatIds.has(row.counterpartSeatId),
        })
      )
    );
    const seatOrder: readonly string[] = sortSeatsByOrder(readSeatRoster(gameDbOps)).map((seat) => seat.seatId);
    const rows = availability.kinds.map((kind) => {
      const held = new Set(open.filter((row) => row.kind === kind).map((row) => row.counterpartSeatId));
      const partnerSeatIds = seatOrder.filter((id) => held.has(id));
      const cap = availability.caps[kind];
      return { kind, cap, partnerSeatIds, freeCount: Math.max(0, cap - partnerSeatIds.length), onePerSide: availability.onePerSideKinds.has(kind) };
    });
    logTrace('sideAgreementLimitRows read', { seatId, turnNumber, rowCount: rows.length });
    return rows;
  } catch (err) {
    logError('sideAgreementLimitRows read failed', { seatId, turnNumber, err });
    return null;
  }
}
