/**
 * The Unit Status and Threats table.
 *
 * Purpose: Gives the commander one dense row per own unit with its threat, nearest enemy, and whether it needs action.
 * When to use: Import from the strategic and tactical briefing builders and tests.
 * Expected outcome: One exported builder, `buildUnitStatusTable`.
 * Exceptions: None.
 */

import { STANDING_ORDER_WARNING_STATUSES } from '../tools/standingOrdersShared';

import { missionActionNeeded } from './briefingOrderlessMission';
import type { UnitAssessmentResult } from '../precomputation';
import { logDebug } from '../logger';
import type { CoordinateContext } from './map/coordinateContext';
import { formatBriefingWeatherCell } from '../../shared/weatherBonusRules';
import { standingOrderRecedesFromNearestEnemy } from '../tools/standingMarchReceding';
import {
  type OrderlessActionNeededSets,
} from '../tools/orderlessUnitSuggestions';
import { formatBonusTableCellWithTech } from '../../shared/techBonusRules';
import { ORIGIN_BONUS_OFF } from '../../shared/originBonusRules';
import type { OriginBonusSettings } from '../../shared/originBonusTypes';
import { formatPosStrategicHex, formatUnitDisplayRef } from './briefingMarkdown';
import {
  hasLegalAttackThisTurn,
  EMPTY_AIR_STRIKE_ROW_UNIT_IDS,
  hasListedAirStrike,
  needsAction,
} from './briefingUnitRules';

/**
 * True when a healthy standing order should mark Action needed as quiet.
 *
 * Purpose: Softens Action needed for units with a healthy standing order and only low threats.
 * When to use: Strategic Unit Status rows when Orders tools are enabled.
 * Expected outcome: false when standing orders are inactive, the unit has a legal attack, Best Options lists an air
 * strike for an air unit, the standing march or defend walk-back recedes from the nearest enemy, or threats are non-low / order missing/warning.
 * A healthy defend order does not make an air unit with a listed strike quiet.
 * Exceptions: None.
 */
function isQuiet(
  assessment: UnitAssessmentResult,
  standingOrdersActive: boolean,
  airStrikeRowUnitIds: ReadonlySet<string> = EMPTY_AIR_STRIKE_ROW_UNIT_IDS
): boolean {
  if (!standingOrdersActive) return false;
  if (hasLegalAttackThisTurn(assessment) || hasListedAirStrike(assessment, airStrikeRowUnitIds)) return false;
  if (standingOrderRecedesFromNearestEnemy(assessment)) return false;
  const order = assessment.result.unit?.currentStandingOrder as { status?: string } | null | undefined;
  const threats = assessment.result.threats ?? [];
  const hasNonLow = threats.some((t) => t.severity !== 'low');
  if (hasNonLow) return false;
  if (!order) return false;
  if (order.status && STANDING_ORDER_WARNING_STATUSES.has(order.status)) return false;
  return true;
}

/**
 * Builds the Unit Status and Threats markdown table for Commander briefings.
 *
 * Purpose: One dense per-unit type/threat/nearest/action table; standing-order detail lives in the Standing Order Status section when Orders are enabled.
 * When to use: Strategic `formatBriefing` and tactical `formatTacticalBriefing` after assessments are ready.
 * Expected outcome: GFM table with Type; no standing-order column (avoids duplicating Standing Order Status / former Unit Roster).
 *   A Bonus column follows Hex when some assessment carries `originBonusHere` or a tech tier. A Weather column follows that when some assessment carries `weatherTags`, which the snapshot sets whenever the weather bonus is on, including a mild month. `omitWeatherColumn` hides it. The cell names the weather where the unit stands, with birth tags in parentheses. Otherwise the table is unchanged.
 *   An air unit in `airStrikeRowUnitIds` is Action needed yes and is not quiet, including a healthy defend order. Callers that omit the set keep the previous cells.
 * Exceptions: None; empty assessments yield an empty-state row.
 */
export function buildUnitStatusTable(
  unitAssessments: UnitAssessmentResult[],
  ctx: CoordinateContext,
  /**
   * When false, Action needed uses moderate/critical threats only (no standing-order gaps).
   */
  standingOrdersActive = true,
  /**
   * Match bonus settings, including tech.
   *
   * Contract: Optional. Missing means every bonus is off, so a Bonus cell does not name tech.
   * When to use: The strategic and tactical briefing callers, which have the snapshot.
   * Expected outcome: Advanced rows name the tech clause for the match level.
   * Exceptions: None.
   */
  originBonusSettings: OriginBonusSettings = ORIGIN_BONUS_OFF,
  /**
   * Precomputed orderless missions and one-step move ids.
   *
   * Contract: Optional. Missing means no extra Action needed beyond `needsAction`. Strategic briefings pass the
   * result of one `collectOrderlessMissionContext` call. Tactical briefings omit it.
   * When to use: `formatBriefing` after standing orders are known to be active.
   * Expected outcome: An orderless unit in either set reads Action needed yes. A unit with a standing order does not.
   * Exceptions: None.
   */
  orderlessAction?: OrderlessActionNeededSets,
  /**
   * Air units with a Best Options air-strike row.
   *
   * Contract: Optional. Missing means infrastructure strikes do not mark Action needed. Strategic `formatBriefing`
   * passes the set from the same row collection as the orderless table. Tactical briefings omit it.
   * When to use: After that set is known.
   * Expected outcome: An air unit in the set reads Action needed yes and is not quiet, including a healthy defend order.
   * Exceptions: None.
   */
  airStrikeRowUnitIds: ReadonlySet<string> = EMPTY_AIR_STRIKE_ROW_UNIT_IDS
): string {
  logDebug('unitStatusTable buildUnitStatusTable', {
    unitCount: unitAssessments.length,
    mode: ctx.mode,
    standingOrdersActive,
  });
  const showBonus = unitAssessments.some(
    (a) =>
      Array.isArray(a.result.unit?.originBonusHere) ||
      a.result.unit?.techLevel === 'basic' ||
      a.result.unit?.techLevel === 'advanced'
  );
  const showWeather = ctx.omitWeatherColumn !== true
    && unitAssessments.some((a) => Array.isArray(a.result.unit?.weatherTags));
  const header = `| Unit ID | Type | Hex |${showBonus ? ' Bonus |' : ''}${showWeather ? ' Weather |' : ''} Nearest enemy + distance | Threat severity | Action needed |`;
  const sep = `|---------|------|-----|${showBonus ? '-------|' : ''}${showWeather ? '---------|' : ''}---------------------------|-----------------|---------------|`;
  const rows: string[] = [];
  for (const a of unitAssessments) {
    const pos = Array.isArray(a.result.unit?.position)
      ? formatPosStrategicHex(a.result.unit.position as [number, number], ctx)
      : '—';
    const type = typeof a.result.unit?.type === 'string' ? a.result.unit.type : '—';
    const nearest = a.result.nearbyEnemies?.[0];
    const nearestStr = nearest
      ? `${formatUnitDisplayRef(nearest.unitId)} @ ${nearest.hexDistance} (${nearest.confidence ?? 'current'}${nearest.lastSeen != null ? `, seen t${nearest.lastSeen}` : ''})`
      : '—';
    const severities = (a.result.threats ?? []).map((t) => t.severity);
    const severity =
      severities.length === 0
        ? '—'
        : severities.includes('critical')
          ? 'critical'
          : severities.includes('moderate')
            ? 'moderate'
            : 'low';
    const action =
      needsAction(a, standingOrdersActive, ctx.mode === 'strategic', airStrikeRowUnitIds) ||
      missionActionNeeded(a, standingOrdersActive, ctx.mode === 'strategic', orderlessAction)
        ? 'yes'
        : 'no';
    const selfLabel = formatUnitDisplayRef(a.unitId);
    const actionCell =
      ctx.mode === 'strategic' && isQuiet(a, standingOrdersActive, airStrikeRowUnitIds) ? `${action} (quiet)` : action;
    const techLevel = a.result.unit?.techLevel;
    const bonusCell = showBonus
      ? ` ${formatBonusTableCellWithTech({
          sources: a.result.unit?.originBonusHere ?? [],
          amount: a.result.unit?.originBonusAmount ?? 0,
          techLevel: techLevel === 'basic' || techLevel === 'advanced' ? techLevel : null,
          settings: originBonusSettings,
        })} |`
      : '';
    const weatherTags = a.result.unit?.weatherTags;
    const weatherHere = a.result.unit?.weatherHere;
    const weatherCell = showWeather
      ? ` ${formatBriefingWeatherCell({
          weatherHere: typeof weatherHere === 'string' ? weatherHere : null,
          tags: Array.isArray(weatherTags) ? weatherTags : [],
        })} |`
      : '';
    rows.push(`| ${selfLabel} | ${type} | ${pos} |${bonusCell}${weatherCell} ${nearestStr} | ${severity} | ${actionCell} |`);
  }
  if (rows.length === 0) return `${header}\n${sep}\n(No AI units)`;
  return [header, sep, ...rows].join('\n');
}
