/**
 * Rules that decide which units a briefing flags.
 *
 * Purpose: The unit table, the attention flags, and the strategic narrative must agree on which units need action, so they share one set of predicates.
 * When to use: Import from a briefing builder that triages units.
 * Expected outcome: Pure predicates over one unit assessment, plus the shared empty sets used as default arguments.
 * Exceptions: None.
 */

import { STANDING_ORDER_WARNING_STATUSES } from '../tools/standingOrdersShared';
import { isMissileUnitType } from '../../shared/missileRules';

import type { UnitAssessmentResult } from '../precomputation';
import { logTrace } from '../logger';
import { getMovementBudgetForUnit } from '../pathfinding';
import { standingOrderRecedesFromNearestEnemy } from '../tools/standingMarchReceding';

/**
 * True when assessment threats include moderate or critical severity.
 *
 * Purpose: Action needed / Attention triage ignores low-only threat noise when standing orders are inactive (and for SO-gap threat bullets).
 * When to use: `needsAction` and Attention Flags severity wording.
 * Expected outcome: false for empty or low-only threat lists.
 * Exceptions: None.
 */
export function hasActionableThreat(assessment: UnitAssessmentResult): boolean {
  return (assessment.result.threats ?? []).some(
    (t) => t.severity === 'critical' || t.severity === 'moderate'
  );
}

/**
 * True when the assessment lists at least one attack the unit could legally make this turn.
 *
 * Purpose: Distinguishes "covered by a standing order" from "has nothing to do". Those are not the same, and
 * conflating them is what let a unit with a critical threat and a legal shot render as `no (quiet)`.
 * When to use: `needsAction` and `isQuiet`. The armed-units bullet uses `hasOrderableShotThisTurn`, because a
 * strategic infantry contact is a legal fight and still not a ranged attack.
 * Expected outcome: True for any `canAttackThisTurn` row whose `attackType` is not `none`; false when the list is
 * absent or holds only out-of-range rows.
 * Exceptions: None; unrecognised row shapes count as no attack.
 */
export function hasLegalAttackThisTurn(assessment: UnitAssessmentResult): boolean {
  const rows = (assessment.result.canAttackThisTurn ?? []) as Array<{ attackType?: unknown }>;
  return rows.some((r) => typeof r.attackType === 'string' && r.attackType !== 'none');
}

/**
 * True when the nearest observed enemy is at most one march/sail turn away.
 *
 * Purpose: A healthy standing order must not hide a this-turn move/melee close. Hop count is the same
 * basis Best Options uses; path ETA under fog can be longer than one turn even when a legal dest exists.
 * When to use: `needsAction` and Attention Flags when standing orders are active.
 * Expected outcome: True when grid hops fit this turn's movement budget (strategic only), or path ETA is at most one,
 * or same-hex melee when neither measure is present.
 * Exceptions: Air units never march; they only count as closing when they already share the enemy cell.
 * Tactical assessments must not use strategic movement budgets against hop counts.
 */
export function canCloseThisTurn(assessment: UnitAssessmentResult, useGridHopBudget: boolean): boolean {
  const nearest = assessment.result.nearbyEnemies?.[0] as
    | {
        estimatedTurnsToReach?: unknown;
        inMeleeRange?: unknown;
        gridDistance?: unknown;
      }
    | undefined;
  if (!nearest) return false;
  const unitType = typeof assessment.result.unit?.type === 'string' ? assessment.result.unit.type : '';
  if (unitType === 'air') return nearest.inMeleeRange === true;
  if (useGridHopBudget && typeof nearest.gridDistance === 'number' && nearest.gridDistance < 900) {
    const stamped = assessment.result.unit?.movementBudget;
    const budget = typeof stamped === 'number' ? stamped : getMovementBudgetForUnit(unitType || 'infantry');
    if (budget > 0 && nearest.gridDistance <= budget) return true;
  }
  if (typeof nearest.estimatedTurnsToReach === 'number') {
    return nearest.estimatedTurnsToReach <= 1;
  }
  return nearest.inMeleeRange === true;
}

/**
 * Empty air-strike set for callers that have no Best Options rows.
 *
 * Purpose: Tactical briefings and the strategic narrative omit infrastructure strikes.
 * When to use: The default argument on Action needed, quiet, and attention assembly.
 * Expected outcome: One shared empty set. Callers that pass their own set do not use it.
 * Exceptions: None.
 */
export const EMPTY_AIR_STRIKE_ROW_UNIT_IDS: ReadonlySet<string> = new Set();

/**
 * No operation units, used when a caller omits the held set.
 *
 * Purpose: Default arguments must not allocate a fresh set on every call.
 * When to use: `buildStrategicNarrative`, `buildAttentionFlags`, and `formatBriefing`.
 * Expected outcome: An empty set that callers do not mutate.
 * Exceptions: None.
 */
export const EMPTY_OPERATION_HELD_UNIT_IDS: ReadonlySet<string> = new Set();

/**
 * True when Best Options lists an air strike for this air unit.
 *
 * Purpose: An infrastructure strike does not create an enemy-unit attack row, and a standing defend order must not hide it.
 * When to use: Action needed, the quiet suffix, and the armed-units list.
 * Expected outcome: True only for unit type air whose id is in the set. Infantry and missiles stay false.
 * Exceptions: None.
 */
export function hasListedAirStrike(assessment: UnitAssessmentResult, airStrikeRowUnitIds: ReadonlySet<string>): boolean {
  const listed = assessment.result.unit?.type === 'air' && airStrikeRowUnitIds.has(assessment.unitId);
  logTrace('briefingUnitRules hasListedAirStrike', { unitId: assessment.unitId, listed });
  return listed;
}

/**
 * Marks units that deserve Attention Flags / Action needed = yes.
 *
 * Purpose: Triage Unit Status and Attention Flags without flooding on distant low threats, while never letting a
 * standing order hide a shot or a this-turn close the model should be choosing itself. An air unit with a Best
 * Options air-strike row is on the flag, including infrastructure and including a healthy defend order. An air unit
 * with no strike row and no other reason stays off, and ferry coaching does not mark it.
 * When to use: Unit Status rows and Attention Flags assembly.
 * Expected outcome: Always true when the unit has a legal attack, a listed air strike, can close this turn under a
 * moderate/critical threat, or is on a standing march or defend walk-back that recedes from the nearest enemy under a
 * moderate/critical threat. Otherwise: when standing orders are inactive, moderate/critical threats only; when active, also
 * missing/warning standing orders. The strategic narrative passes the empty air-strike set.
 * Exceptions: None.
 */
export function needsAction(
  assessment: UnitAssessmentResult,
  standingOrdersActive: boolean,
  useGridHopBudget: boolean,
  airStrikeRowUnitIds: ReadonlySet<string> = EMPTY_AIR_STRIKE_ROW_UNIT_IDS
): boolean {
  if (isMissileUnitType(String(assessment.result.unit?.type ?? ''))) return false;
  // A shot the model could take is always worth surfacing. Auto-fire is a backstop for a turn the model skips,
  // never a reason to tell it a unit needs nothing, or it loses the chance to pick a better target than the
  // nearest one.
  if (hasLegalAttackThisTurn(assessment) || hasListedAirStrike(assessment, airStrikeRowUnitIds)) return true;
  // A this-turn close is the other action the engine cannot choose a destination for. A healthy march to a
  // rear hex must not mark the unit as needing nothing while Best Options lists move/melee onto the enemy.
  if (canCloseThisTurn(assessment, useGridHopBudget) && hasActionableThreat(assessment)) return true;
  if (standingOrderRecedesFromNearestEnemy(assessment) && hasActionableThreat(assessment)) return true;
  const actionable = hasActionableThreat(assessment);
  if (!standingOrdersActive) return actionable;
  const order = assessment.result.unit?.currentStandingOrder as { status?: string } | null | undefined;
  if (!order && actionable) return true;
  if (order && typeof order.status === 'string' && STANDING_ORDER_WARNING_STATUSES.has(order.status)) return true;
  return false;
}
