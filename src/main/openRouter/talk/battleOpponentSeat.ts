/**
 * Finds the other owner in a battle.
 *
 * Purpose: The talk input, the orders messages block, and the Broadcasts section all name the battle opponent the same way, without importing each other.
 * When to use: A talk call, an orders consult, or a prompt section inside a battle.
 * Expected outcome: One pure lookup over a battle snapshot.
 * Exceptions: None.
 */

import { logTrace } from '../../logger';
import { isSeatId, type AiSeatId, type SeatId } from '../../../shared/seatIds';
import type { TacticalBattleSnapshot } from '../../../shared/tacticalBattleTypes';

/**
 * The other owner in a battle, when that owner is a seat.
 *
 * Purpose: Both battle prompts name who this commander is fighting and show the truce with that side.
 * When to use: A talk call or an orders consult inside a battle.
 * Expected outcome: The other seat, or null when the other owner is Neutral or missing.
 * Exceptions: None.
 */
export function battleOpponentSeatId(seatId: AiSeatId, battle: TacticalBattleSnapshot): SeatId | null {
  logTrace('battleOpponentSeat battleOpponentSeatId', { seatId, battleId: battle.battleId });
  const parties = [battle.leadPartyId, battle.opposingPartyId].filter((id): id is SeatId => typeof id === 'string' && isSeatId(id));
  return parties.find((id) => id !== seatId) ?? null;
}
