/**
 * The Attention Flags list.
 *
 * Purpose: Gives the commander a short ranked list of the situations most likely to need a decision this consultation.
 * When to use: Import from the strategic and tactical briefing builders and tests.
 * Expected outcome: One exported builder, `buildAttentionFlags`.
 * Exceptions: None.
 */

import { STANDING_ORDER_WARNING_STATUSES } from '../tools/standingOrdersShared';

import { armedUnitsBulletText } from './briefingArmedUnits';
import { orderlessMissionCount } from './briefingOrderlessMission';
import type { UnitAssessmentResult } from '../precomputation';
import { logDebug } from '../logger';
import { recedingOrderAttentionText, standingOrderRecedesFromNearestEnemy, standingOrderTypeOf } from '../tools/standingMarchReceding';
import {
  orderlessMissionAttentionText,
  type OrderlessActionNeededSets,
} from '../tools/orderlessUnitSuggestions';
import { formatUnitDisplayRef } from './briefingMarkdown';
import {
  hasActionableThreat,
  canCloseThisTurn,
  EMPTY_AIR_STRIKE_ROW_UNIT_IDS,
  EMPTY_OPERATION_HELD_UNIT_IDS,
  hasListedAirStrike,
  needsAction,
} from './briefingUnitRules';

/**
 * Highest threat severity among assessment threats for Attention Flags wording.
 *
 * Purpose: Avoid labeling low threats as moderate.
 * When to use: After deciding a unit deserves an attention bullet for threat contact.
 * Expected outcome: `critical` | `moderate` | `low`, or null when there are no threats.
 * Exceptions: None.
 */
function maxThreatSeverity(
  threats: ReadonlyArray<{ severity?: string }>
): 'critical' | 'moderate' | 'low' | null {
  if (threats.some((t) => t.severity === 'critical')) return 'critical';
  if (threats.some((t) => t.severity === 'moderate')) return 'moderate';
  if (threats.some((t) => t.severity === 'low')) return 'low';
  return null;
}

/**
 * How many unit ids the available-attack Attention Flags bullet names before summarising the remainder.
 *
 * Purpose: The bullet has to be complete enough to act on without becoming a wall of ids on a large roster. Units
 * beyond this are still listed in Unit Status with `Action needed` = yes, which the bullet points at.
 * When to use: `buildAttentionFlags` only.
 * Expected outcome: Bullets stay roughly one screen line at typical shooter counts.
 * Exceptions: None.
 */
const ATTENTION_ARMED_UNITS_LISTED = 12;

/**
 * True when the armed-units bullet can tell the model to order a shot for this unit.
 *
 * Purpose: Same-hex contact is stored as `melee`. Strategic infantry have no ranged attack, so naming them in
 * "copy a Best Options ranged or air-strike row" contradicts the combat rules. Armor and naval still qualify at distance 0,
 * because that hex is inside their strategic range, and air qualifies because the order is a strike.
 * When to use: The armed-units Attention Flags bullet, and the closer bullets that skip units already on that list.
 * Expected outcome: Strategic infantry are omitted. Other strategic units with any in-range row are included.
 * A tactical row counts only when its attack type is `ranged` or `air_strike`.
 * Exceptions: None.
 */
function hasOrderableShotThisTurn(
  assessment: UnitAssessmentResult,
  coordinateMode: 'strategic' | 'tactical'
): boolean {
  const rows = (assessment.result.canAttackThisTurn ?? []) as Array<{ attackType?: unknown }>;
  const shots = rows.filter((row) => typeof row.attackType === 'string' && row.attackType !== 'none');
  if (shots.length === 0) return false;
  if (coordinateMode === 'tactical') {
    return shots.some((row) => row.attackType === 'ranged' || row.attackType === 'air_strike');
  }
  return assessment.result.unit?.type !== 'infantry';
}

/**
 * Attention Flags bullets for one briefing.
 *
 * Purpose: Short triage bullets for units that need attention this consultation.
 * When to use: Strategic and tactical Commander briefings after assessments.
 * Expected outcome: Up to five bullets, threats first, then the attack bullet, then the orderless-mission bullet, or `None.`. Tactical mode and inactive standing orders omit standing-order language and the mission bullet. An air unit in the air-strike set is named on the armed-units bullet. A unit in `operationHeldUnitIds` gets no threat, warning, receding, or mission bullet, and may still be named on the legal-attack bullet. Tactical calls that omit the set are unchanged.
 * Exceptions: None.
 */
export function buildAttentionFlags(
  unitAssessments: UnitAssessmentResult[],
  /**
   * When `tactical`, attention bullets omit standing-order language (orders do not apply in-battle).
   */
  coordinateMode: 'strategic' | 'tactical' = 'strategic',
  /**
   * When false, strategic bullets ignore standing-order gaps/warnings and only flag moderate/critical threats.
   */
  standingOrdersActive = true,
  /**
   * Same precomputed sets as `buildUnitStatusTable`.
   *
   * Contract: Optional. When present on a strategic briefing with standing orders active, one mission bullet is
   * reserved after threat bullets and the attack bullet. Tactical mode ignores it.
   * When to use: The strategic `formatBriefing` call that built the sets.
   * Expected outcome: At most five lines. The mission sentence does not replace a critical threat or the attack bullet.
   * Exceptions: None.
   */
  orderlessAction?: OrderlessActionNeededSets,
  /**
   * Air units with a Best Options air-strike row.
   *
   * Contract: Optional. Missing leaves the armed-units bullet on enemy-unit shots only.
   * When to use: The strategic briefing after the set is collected. Tactical briefings omit it.
   * Expected outcome: An air unit in the set is named on the armed-units bullet, and the clause says air-strike.
   * Exceptions: None.
   */
  airStrikeRowUnitIds: ReadonlySet<string> = EMPTY_AIR_STRIKE_ROW_UNIT_IDS,
  /**
   * Units an operation holds.
   *
   * Contract: Omitted is the same as empty. This is the last parameter this function takes.
   * When to use: Strategic briefings that loaded the seat's operations.
   * Expected outcome: Those units stay off the threat and mission bullets.
   * Exceptions: None.
   */
  operationHeldUnitIds: ReadonlySet<string> = EMPTY_OPERATION_HELD_UNIT_IDS
): string {
  logDebug('attentionFlags buildAttentionFlags', {
    unitCount: unitAssessments.length,
    coordinateMode,
    standingOrdersActive,
    operationHeldUnitCount: operationHeldUnitIds.size,
  });
  // Ranks 0-3 are threat severities. Rank 4 is the attack bullet and rank 5 is the orderless-mission bullet.
  // Both are reserved, so they cannot push a higher threat out of the five-line cap. When both are present the
  // lowest-ranked threat is the one that drops.
  const severityRank = (sev: 'critical' | 'moderate' | 'low' | null): number => {
    if (sev === 'critical') return 0;
    if (sev === 'moderate') return 1;
    if (sev === 'low') return 2;
    return 3;
  };
  type AttentionCandidate = { text: string; rank: number };
  const candidates: AttentionCandidate[] = [];
  const armedUnitRefs: string[] = [];
  const soActive = coordinateMode === 'tactical' ? false : standingOrdersActive;
  for (const a of unitAssessments) {
    if (!needsAction(a, soActive, coordinateMode === 'strategic', airStrikeRowUnitIds)) continue;
    const threats = a.result.threats ?? [];
    const nearest = a.result.nearbyEnemies?.[0];
    if (hasOrderableShotThisTurn(a, coordinateMode) || hasListedAirStrike(a, airStrikeRowUnitIds)) {
      armedUnitRefs.push(formatUnitDisplayRef(a.unitId));
    }
    // An operation already orders this unit. It may still shoot, so it stays in the armed list.
    if (operationHeldUnitIds.has(a.unitId)) continue;
    if (!soActive) {
      const sev = maxThreatSeverity(threats);
      if ((sev === 'critical' || sev === 'moderate') && nearest) {
        candidates.push({
          rank: severityRank(sev),
          text: `${formatUnitDisplayRef(a.unitId)} faces a ${sev} threat (nearest enemy: ${formatUnitDisplayRef(nearest.unitId)}, distance ${nearest.hexDistance}).`,
        });
      }
      continue;
    }
    const order = a.result.unit?.currentStandingOrder as
      | { status?: string; type?: unknown; orderType?: unknown }
      | null
      | undefined;
    // Shooters already occupy the armed-units aggregate. Emitting them again as closers lets naval/air
    // shots fill the reserved threat slots and hide armor that can only move/melee this turn.
    if (canCloseThisTurn(a, coordinateMode === 'strategic') && hasActionableThreat(a) && nearest && !hasOrderableShotThisTurn(a, coordinateMode)) {
      const sev = maxThreatSeverity(threats);
      candidates.push({
        rank: severityRank(sev),
        text: `${formatUnitDisplayRef(a.unitId)} faces a ${sev} threat (nearest enemy: ${formatUnitDisplayRef(nearest.unitId)}, distance ${nearest.hexDistance}).`,
      });
    } else if (!order && hasActionableThreat(a) && nearest) {
      const sev = maxThreatSeverity(threats);
      candidates.push({
        rank: severityRank(sev),
        text: `${formatUnitDisplayRef(a.unitId)} has no standing order and faces a ${sev ?? 'moderate'} threat (nearest enemy: ${formatUnitDisplayRef(nearest.unitId)}, distance ${nearest.hexDistance}).`,
      });
    } else if (order?.status && STANDING_ORDER_WARNING_STATUSES.has(order.status)) {
      candidates.push({
        rank: 2,
        text: `${formatUnitDisplayRef(a.unitId)} standing order is in warning state (${order.status}) — decide follow-on orders.`,
      });
    } else if (
      standingOrderRecedesFromNearestEnemy(a) &&
      hasActionableThreat(a) &&
      nearest &&
      !hasOrderableShotThisTurn(a, coordinateMode)
    ) {
      candidates.push({
        rank: 1,
        text: recedingOrderAttentionText(
          formatUnitDisplayRef(a.unitId),
          formatUnitDisplayRef(nearest.unitId),
          standingOrderTypeOf(order)
        ),
      });
    }
  }
  if (armedUnitRefs.length > 0) {
    // One bullet for the whole group rather than one each. Per-unit bullets ate the entire five-bullet cap the
    // first time a handful of units had shots, hiding both the sixth shooter and any threat bullet behind them.
    // Rank 4 is below every threat bullet; the slice below still reserves one of the five slots for it whenever
    // it exists, so critical closers cannot hide the legal-attack worklist.
    const listed = armedUnitRefs.slice(0, ATTENTION_ARMED_UNITS_LISTED);
    const overflow = armedUnitRefs.length - listed.length;
    const period = coordinateMode === 'tactical' ? 'beat' : 'turn';
    const assessmentsById = new Map(unitAssessments.map((row) => [formatUnitDisplayRef(row.unitId), row]));
    const hasAirShooter = armedUnitRefs.some((id) => assessmentsById.get(id)?.result.unit?.type === 'air');
    candidates.push({
      rank: 4,
      text: armedUnitsBulletText({
        listedIds: listed,
        overflow,
        assessmentsById,
        coordinateMode,
        period,
        hasAirShooter,
      }),
    });
  }
  const missionCount = orderlessMissionCount(
    unitAssessments,
    soActive,
    coordinateMode === 'strategic',
    orderlessAction,
    operationHeldUnitIds
  );
  if (missionCount > 0) {
    candidates.push({ rank: 5, text: orderlessMissionAttentionText(missionCount) });
  }
  if (candidates.length === 0) return 'None.';
  candidates.sort((a, b) => a.rank - b.rank || a.text.localeCompare(b.text));
  const threatCandidates = candidates.filter((c) => c.rank < 4);
  const armedCandidate = candidates.find((c) => c.rank === 4);
  const missionCandidate = candidates.find((c) => c.rank === 5);
  const reserved = (armedCandidate ? 1 : 0) + (missionCandidate ? 1 : 0);
  const selected = threatCandidates.slice(0, 5 - reserved);
  if (armedCandidate) selected.push(armedCandidate);
  if (missionCandidate) selected.push(missionCandidate);
  return selected.map((c) => `- ${c.text}`).join('\n');
}
