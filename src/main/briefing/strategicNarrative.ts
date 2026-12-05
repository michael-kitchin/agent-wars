/**
 * The strategic briefing's opening sentences.
 *
 * Purpose: Gives the commander a short read on contact, standing-order gaps, and critical threats before the tables.
 * When to use: Import from `formatBriefing` and tests.
 * Expected outcome: One exported builder, `buildStrategicNarrative`.
 * Exceptions: None.
 */


import type { GameStateSnapshot } from '../gameDb';
import { briefingOwnSeatId } from './briefingPerspective';
import type { UnitAssessmentResult } from '../precomputation';
import { logDebug } from '../logger';
import {
  EMPTY_OPERATION_HELD_UNIT_IDS,
  needsAction,
} from './briefingUnitRules';

/**
 * Builds the opening sentences of the strategic briefing.
 *
 * Purpose: Short turn-opening sentences for the Commander briefing (contact, optional standing-order gaps, critical threats).
 * When to use: Strategic `formatBriefing` after assessments are ready.
 * Expected outcome: Up to five sentences; omits standing-order coaching when Orders tools are disabled; names air strikes only when the opponent roster includes air; the critical-threat sentence counts only units that also need Action when standing orders are active. Units in `operationHeldUnitIds` are left out of the no-order and critical-threat counts. Contact is unchanged. When the commander has no units, the scout clause is omitted and the next sentence says the side is still in the match and should set production.
 * Exceptions: None.
 */
export function buildStrategicNarrative(
  state: GameStateSnapshot,
  unitAssessments: UnitAssessmentResult[],
  /**
   * When false, skip “no standing order” sentences (Orders tools off — assign_order is unavailable).
   */
  standingOrdersActive = true,
  /**
   * Units an operation holds.
   *
   * Contract: Omitted is the same as empty.
   * When to use: Strategic briefings that loaded the seat's operations.
   * Expected outcome: Those units are left out of the no-order and critical-threat counts.
   * Exceptions: None.
   */
  operationHeldUnitIds: ReadonlySet<string> = EMPTY_OPERATION_HELD_UNIT_IDS
): string {
  const ownSeat = briefingOwnSeatId(state);
  const aiUnits = state.units.filter((u) => u.player === ownSeat);
  const humanUnits = state.units.filter((u) => u.player !== ownSeat);
  const inContact = unitAssessments.filter(
    (a) => (a.result.threats?.length ?? 0) > 0 && a.result.nearbyEnemies?.some((e) => e.inRangedRange || e.inMeleeRange)
  ).length;
  const noOrder = standingOrdersActive
    ? unitAssessments.filter((a) => a.result.unit?.currentStandingOrder == null && !operationHeldUnitIds.has(a.unitId)).length
    : 0;
  const critical = unitAssessments.filter((a) => {
    if (operationHeldUnitIds.has(a.unitId)) return false;
    const isCritical = (a.result.threats ?? []).some((t) => t.severity === 'critical');
    if (!isCritical) return false;
    return standingOrdersActive ? needsAction(a, true, true) : true;
  }).length;
  const countSentence = `Turn ${state.turnNumber}: you command ${aiUnits.length} unit(s); currently observed enemy units: ${humanUnits.length}.`;
  const observedEnemySentence =
    aiUnits.length > 0 && humanUnits.length === 0
      ? `${countSentence} Enemy forces may still be out of view, so scout and preserve contact.`
      : countSentence;
  const hasAir = aiUnits.some((u) => u.unitType === 'air');
  logDebug('strategicNarrative buildStrategicNarrative', {
    turnNumber: state.turnNumber,
    aiUnitCount: aiUnits.length,
    hasAir,
    standingOrdersActive,
    criticalCount: critical,
    operationHeldUnitCount: operationHeldUnitIds.size,
  });
  const sentences: string[] = [];
  sentences.push(observedEnemySentence);
  if (aiUnits.length === 0) {
    sentences.push('You have no units in play. You are still in the match, so set production on the cities you still hold.');
  }
  if (inContact > 0) {
    sentences.push(`${inContact} of your units are in or near direct combat range.`);
  }
  if (noOrder > 0) {
    sentences.push(`${noOrder} unit(s) have no standing order and may need orders this turn.`);
  }
  if (critical > 0) {
    sentences.push(`${critical} unit(s) face a critical threat and require immediate attention.`);
  }
  sentences.push(
    hasAir
      ? 'Review the unit status table, attention flags, and operational map below, then issue movement, ranged attacks, and air strikes as permitted this turn.'
      : 'Review the unit status table, attention flags, and operational map below, then issue movement and ranged attacks as permitted this turn.'
  );
  return sentences.slice(0, 5).join(' ');
}
