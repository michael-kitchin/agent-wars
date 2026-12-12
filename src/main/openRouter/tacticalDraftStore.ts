/**
 * The tactical plans the AI commanders have buffered for open battles.
 *
 * Purpose: A battle commit takes each commander's plan from here. In an AI-only battle this is where both sides' orders come from, and `tactical_orders_committed` does not hold them, so a recording reads this store before the commit.
 * When to use: The commander pool stores and clears drafts here, a battle commit takes them, and full-detail recording lists them.
 * Expected outcome: One plan per seat and battle. Taking removes a plan; listing never does.
 * Exceptions: None.
 */

import type { TacticalOpponentPlanPayload } from '../../shared/ipc/consultationPushTypes';
import { AI_SEAT_IDS, type AiSeatId } from '../../shared/seatIds';
import { logTrace } from '../logger';
import { tacticalDraftKey } from './commanderPoolSupport';

/**
 * Tactical plans keyed by seat id and battle id.
 *
 * Purpose: A battle consult must not write strategic pending orders.
 * When to use: `takeTacticalDraft` and `listTacticalDrafts`; the pool and its settle step write and clear it.
 * Expected outcome: `takeTacticalDraft` removes the plan.
 * Exceptions: None.
 */
export const tacticalDrafts = new Map<string, TacticalOpponentPlanPayload>();

/**
 * Removes and returns the tactical plan for one seat and battle.
 *
 * Purpose: Tactical Ready consumes the buffered plan once.
 * When to use: When a battle commit has no draft of its own.
 * Expected outcome: The plan, or null when this seat and battle have none. A second take returns null.
 * Exceptions: None.
 */
export function takeTacticalDraft(seatId: AiSeatId, battleId: string): TacticalOpponentPlanPayload | null {
  const plan = tacticalDrafts.get(tacticalDraftKey(seatId, battleId)) ?? null;
  if (plan) tacticalDrafts.delete(tacticalDraftKey(seatId, battleId));
  logTrace('tacticalDraftStore takeTacticalDraft', { seatId, battleId, found: plan !== null });
  return plan;
}

/**
 * Lists the stored plans of one battle without removing them.
 *
 * Purpose: A recording needs the commanders' orders as they stood before the commit consumed them.
 * When to use: Before a battle commit, in full-detail recording.
 * Expected outcome: One entry per AI seat that has a plan for this battle, in `AI_SEAT_IDS` order. Another battle's plans are not listed.
 * Exceptions: None.
 */
export function listTacticalDrafts(
  battleId: string
): readonly { readonly seatId: AiSeatId; readonly plan: TacticalOpponentPlanPayload }[] {
  const listed: { readonly seatId: AiSeatId; readonly plan: TacticalOpponentPlanPayload }[] = [];
  for (const seatId of AI_SEAT_IDS) {
    const plan = tacticalDrafts.get(tacticalDraftKey(seatId, battleId));
    if (plan) listed.push({ seatId, plan });
  }
  logTrace('tacticalDraftStore listTacticalDrafts', { battleId, count: listed.length });
  return listed;
}
