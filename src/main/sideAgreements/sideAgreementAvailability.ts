/**
 * What the current match allows for agreements.
 *
 * Purpose: One read answers every question about the limits, from the stored choices and the seats still playing.
 * When to use: Storing a talk reply, closing stored agreements, and building a commander's prompt.
 * Expected outcome: The limits in force, or null when there is no match to read them from.
 * Exceptions: None. A read error is logged and reported as null.
 */

import {
  availableSideAgreementKinds,
  sideAgreementCaps,
  sideAgreementOnePerSideKinds,
  type SideAgreementCaps,
} from '../../shared/sideAgreementCapRules';
import type { SideAgreementOptions } from '../../shared/sideAgreementOptions';
import type { SideAgreementKind } from '../../shared/sideAgreements';
import { isSeatId } from '../../shared/seatIds';
import { isSeatActive } from '../../shared/seatRoster';
import { gameDbOps, hasDbHandle } from '../gameDb/dbConnection';
import { readSeatRoster } from '../gameDb/seatRosterStore';
import { readSideAgreementOptions } from '../gameDb/sideAgreementOptionsConfig';
import { logError, logTrace } from '../logger';

/**
 * The limits in force right now.
 *
 * Purpose: It also satisfies `SideAgreementLimits`, so a caller can pass it where limits are wanted.
 * When to use: The result of `readSideAgreementAvailability`.
 * Expected outcome: One consistent view of the stored choices and the seats.
 * Exceptions: None.
 */
export interface SideAgreementAvailability {
  /**
   * The match's stored choices.
   *
   * Contract: One allowance per kind.
   * When to use: Wording that names a choice.
   * Expected outcome: Default for every kind when the match stored none.
   * Exceptions: None.
   */
  readonly options: SideAgreementOptions;
  /**
   * The seats still playing.
   *
   * Contract: Seat ids of the roster that are not knocked out.
   * When to use: Judging whether an agreement's sides are still in the match.
   * Expected outcome: Includes the human seat while it is playing.
   * Exceptions: None.
   */
  readonly activeSeatIds: ReadonlySet<string>;
  /**
   * How many other sides a commander has.
   *
   * Contract: Active seats minus one, never below zero.
   * When to use: The caps.
   * Expected outcome: The same number for every active commander.
   * Exceptions: None.
   */
  readonly opponentCount: number;
  /**
   * The most partners a commander may hold per kind.
   *
   * Contract: Zero means the kind is not available.
   * When to use: Accepting and closing agreements.
   * Expected outcome: One number per kind.
   * Exceptions: None.
   */
  readonly caps: SideAgreementCaps;
  /**
   * The kinds that keep one open agreement per other side.
   *
   * Contract: The kinds set to Exclusive or Limited.
   * When to use: Replacing and closing agreements with one side.
   * Expected outcome: Empty under Default and Off.
   * Exceptions: None.
   */
  readonly onePerSideKinds: ReadonlySet<SideAgreementKind>;
  /**
   * The kinds a commander may use.
   *
   * Contract: The kinds whose cap is above zero, in the listed order.
   * When to use: Prompts and reply schemas.
   * Expected outcome: Possibly empty.
   * Exceptions: None.
   */
  readonly kinds: readonly SideAgreementKind[];
}

/**
 * Reads the limits of the current match.
 *
 * Purpose: Callers that get null apply no cap and no replacement, and treat every kind as available.
 * When to use: Before anything that depends on how many agreements are allowed.
 * Expected outcome: The limits, or null with no database, no seats, or a failed read.
 * Exceptions: None.
 */
export function readSideAgreementAvailability(): SideAgreementAvailability | null {
  if (!hasDbHandle()) return null;
  try {
    const roster = readSeatRoster(gameDbOps);
    if (roster.length === 0) return null;
    const activeSeatIds = new Set<string>(roster.filter((seat) => isSeatId(seat.seatId) && isSeatActive(seat)).map((seat) => seat.seatId));
    const opponentCount = Math.max(0, activeSeatIds.size - 1);
    const options = readSideAgreementOptions(gameDbOps);
    const caps = sideAgreementCaps(options, opponentCount);
    const kinds = availableSideAgreementKinds(caps);
    logTrace('sideAgreementAvailability read', { opponentCount, kinds });
    return { options, activeSeatIds, opponentCount, caps, onePerSideKinds: sideAgreementOnePerSideKinds(options), kinds };
  } catch (err) {
    logError('sideAgreementAvailability read failed', err);
    return null;
  }
}
