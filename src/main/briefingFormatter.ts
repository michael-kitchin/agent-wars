/**
 * Formats the Commander's Briefing block. Consumes pre-computed assessments and
 * assembles the strategic briefing from its sections: the narrative, the unit status table, and the attention
 * flags come from `briefing/strategicNarrative.ts`, `briefing/unitStatusTable.ts`, and `briefing/attentionFlags.ts`,
 * and this file adds the operational map, memory, standing-order, and active callbacks sections.
 */

import { appendProductionAttentionBullet } from './openRouter/productionAttention';

import type { GameStateSnapshot } from './gameDb';
import { briefingOwnSeatId } from './briefing/briefingPerspective';
import { buildRecentTurnNotesSection } from './briefing/recentTurnNotesSection';
import type { PrecomputationResult, HexAssessmentEntry } from './precomputation';
import type { CallbackSubscription } from './callbackSubscriptions';
import { cellToLatLng } from 'h3-js';
import { logDebug, logTrace } from './logger';
import { buildStrategicOperationalMapSectionMarkdown } from './briefing/map/briefingMapSection';
import { ensureStrategicCoordinateRegistryInitialized } from './briefing/map/hexCoordinates';
import type { CoordinateContext } from './briefing/map/coordinateContext';
import type { PossibleActionsIndexedState } from './openRouter/possibleUnitActions';
import type { CampaignPlan } from './openRouter/campaignRules';
import { buildActiveCallbacksSection } from './briefing/activeCallbacksSection';
import { buildEmptyProductionQueuesSection } from './openRouter/briefingSections';
import {
  FOG_PATH_DISTANCE_BRIEFING_LINE,
  OMNISCIENT_GRID_PROXIMITY_BRIEFING_LINE,
} from './tools/assessUnitProximity';
import { briefingDistanceCaveatLines } from './briefing/briefingDistanceCaveat';
import {
  collectBestOptionsAirStrikeUnitIds,
  collectOrderlessMissionContext,
} from './tools/orderlessUnitSuggestions';
import {
  SECTION_TITLE_ACTIVE_CALLBACKS,
  SECTION_TITLE_COMMANDERS_BRIEFING,
  SECTION_TITLE_RECENT_TURN_NOTES,
  SECTION_TITLE_STRATEGIC_MEMORY,
  SECTION_TITLE_SUPPLEMENTAL_HEX_INTELLIGENCE,
  SECTION_TITLE_UNIT_STATUS_AND_THREATS,
  SECTION_TITLE_ATTENTION_FLAGS,
  shiftMarkdownHeadings,
  topLevelHeading,
} from './openRouter/promptSpec/sectionHeadings';
import { originBonusSettingsFromSnapshot } from '../shared/originBonusRules';
import { buildAttentionFlags } from './briefing/attentionFlags';
import { formatPosStrategicHex, markdownHeading1, markdownHeading2 } from './briefing/briefingMarkdown';
import { EMPTY_OPERATION_HELD_UNIT_IDS } from './briefing/briefingUnitRules';
import { buildStrategicNarrative } from './briefing/strategicNarrative';
import { buildUnitStatusTable } from './briefing/unitStatusTable';

/**
 * Optional shared coordinate/index data to avoid rebuilding within one AI request.
 *
 * Purpose: Lets `requestOrdersFlow` pass maps built once into `formatBriefing`.
 * When to use: Strategic AI order requests that already built `latLngByH3` / indexed state.
 * Expected outcome: Briefing output identical to omitting this object (internal rebuild).
 * Exceptions: None.
 */
export type FormatBriefingSharedContext = {
  latLngByH3?: Map<string, [number, number]>;
  indexedState?: PossibleActionsIndexedState;
  /**
   * Whether production tools are enabled for this consultation.
   *
   * Contract: True emits the production section even when `productionText` is empty, using the defined empty form.
   * When to use: Pass from `requestOrdersFlow` as `flags.productionEnabled`.
   * Expected outcome: Tools-off omits the section; tools-on with no queues still shows Production Status.
   * Exceptions: None.
   */
  includeProductionSection?: boolean;
  /**
   * Production attention sentence, without a leading list marker.
   *
   * Contract: Null or omitted when production is off or no hex is idle. Otherwise the sentence from `formatProductionAttentionBullet`.
   * When to use: Strategic `formatBriefing` only. Tactical briefings do not receive it.
   * Expected outcome: Appended after the unit attention bullets, replacing `None.` when it is the only bullet.
   * Exceptions: None.
   */
  productionAttention?: string | null;
  /**
   * The one-line pointer from `formatPausedProductionPointer`.
   *
   * Contract: Null or omitted when no queue is paused for occupation or a full city.
   * When to use: Strategic `formatBriefing` only. Appended after the production bullet.
   * Expected outcome: The Paused Queues subsection is already inside the production section. This line only points at it.
   * Exceptions: None.
   */
  pausedProductionAttention?: string | null;
  /**
   * Whether a cropped strategic map tells the model to call `get_map`.
   *
   * Contract: Passed through to the operational map. The sentence appears only when the window is smaller than the loaded set.
   * When to use: Strategic `formatBriefing` when the consult's tools include `get_map`.
   * Expected outcome: The Shown line names `get_map` when this is true.
   * Exceptions: None.
   */
  mentionGetMap?: boolean;
  /**
   * The Campaign Objective section.
   *
   * Contract: Empty or omitted when there is no campaign. Otherwise the H1 section from `buildCampaignObjectiveSection`.
   * When to use: Strategic `formatBriefing` after the injection is built.
   * Expected outcome: Shifted one level and placed after the operational map.
   * Exceptions: None.
   */
  campaignText?: string;
  /**
   * The Active Operations section.
   *
   * Contract: Empty or omitted when the seat has no operation. Otherwise the H1 section from `buildOperationsSection`.
   * When to use: Strategic `formatBriefing` after the injection is built.
   * Expected outcome: Shifted one level and placed immediately after the campaign section.
   * Exceptions: None.
   */
  operationsText?: string;
  /**
   * The campaign attention bullet, without a leading list marker.
   *
   * Contract: Null or omitted when no campaign unit needs a new standing order.
   * When to use: Strategic `formatBriefing`, after the production bullets.
   * Expected outcome: The last attention bullet.
   * Exceptions: None.
   */
  campaignAttention?: string | null;
  /**
   * Launch and raise bullets that sit outside the five-flag cap.
   *
   * Purpose: A missile that can fire, and a raise the treasury can afford, have to stay visible after the unit flags fill their five lines.
   * When to use: Strategic `formatBriefing`, after the production and campaign bullets.
   * Expected outcome: Each string is one attention bullet. Omitted or empty adds nothing.
   * Exceptions: None.
   */
  additionalAttention?: readonly string[];
  /**
   * The consult's campaign plan.
   *
   * Contract: Omitted or null keeps today's orderless suggestions and Best Options rows.
   * When to use: Strategic `formatBriefing` after the consult resolved a campaign.
   * Expected outcome: Passed to the orderless-mission collector and the operational map.
   * Exceptions: None.
   */
  campaignPlan?: CampaignPlan | null;
  /**
   * Units an operation holds.
   *
   * Contract: Omitted is the same as empty. These units are left out of the orderless count, the critical count, the threat and mission attention, and the orderless mission sets.
   * When to use: Strategic `formatBriefing` after the injection loaded the seat's operations.
   * Expected outcome: The narrative and attention flags skip them. Unit Status rows keep their columns.
   * Exceptions: None.
   */
  operationHeldUnitIds?: ReadonlySet<string>;
};

/**
 * Formats the precomputed `assess_hex` results as one bullet per hex.
 *
 * Purpose: Shows the AI terrain and passability for hexes of interest without spending tool calls.
 * When to use: Strategic briefings, after precomputation has run the hex assessments.
 * Expected outcome: A section with one bullet per entry; `; origin X` is added only when the assessment
 *   carried an origin place id, meaning the origin bonus is on. Empty string when there are no entries.
 * Exceptions: None.
 */
function buildSupplementalHexIntelligenceBlock(hexAssessments: HexAssessmentEntry[], ctx: CoordinateContext): string {
  if (hexAssessments.length === 0) return '';
  const bullets: string[] = [];
  for (const entry of hexAssessments) {
    const posStr = formatPosStrategicHex(entry.position, ctx);
    const r = entry.result;
    const terrain = typeof r.terrain === 'string' ? r.terrain : 'unknown';
    const passableBy = Array.isArray(r.passableBy) ? (r.passableBy as string[]).join(', ') : '';
    const notes = Array.isArray(r.strategicNotes) ? (r.strategicNotes as string[]).filter((x) => typeof x === 'string') : [];
    const noteStr = notes.length > 0 ? ` notes: ${notes.join('; ')}` : '';
    const originStr = typeof r.origin === 'string' ? `; origin ${r.origin}` : '';
    bullets.push(`- ${posStr}: terrain ${terrain}; passableBy: ${passableBy || 'unknown'}${originStr}${noteStr}`);
  }
  return markdownHeading2(SECTION_TITLE_SUPPLEMENTAL_HEX_INTELLIGENCE) + bullets.join('\n');
}

/**
 * Assembles the strategic Commander briefing markdown for the opponent AI system prompt.
 *
 * Purpose: Single map-first briefing (status, attention, operational map, memory, optional Standing Order Status, callbacks).
 * When to use: `requestOrdersFlow` when building strategic `briefingOverride`.
 * Expected outcome: Full briefing string. Standing Order Status appears, shifted one level, only when `standingOrderText` is non-empty (Orders enabled).
 * Exceptions: None.
 */
export function formatBriefing(
  state: GameStateSnapshot,
  precomputed: PrecomputationResult,
  standingOrderText: string,
  memoryText: string,
  subscriptions?: CallbackSubscription[],
  productionText = '',
  sharedContext?: FormatBriefingSharedContext
): string {
  logTrace('briefingFormatter formatBriefing', {
    turnNumber: state.turnNumber,
    unitAssessmentCount: precomputed.unitAssessments.length,
    hexAssessmentCount: precomputed.hexAssessments.length,
    callbackCount: subscriptions?.length ?? 0,
    hasProductionText: productionText.trim().length > 0,
    includeProductionSection: Boolean(sharedContext?.includeProductionSection),
    standingOrdersInBriefing: standingOrderText.trim().length > 0,
    reusedLatLngByH3: Boolean(sharedContext?.latLngByH3),
    operationHeldUnitCount: sharedContext?.operationHeldUnitIds?.size ?? 0,
  });
  ensureStrategicCoordinateRegistryInitialized();
  const originBonusSettings = originBonusSettingsFromSnapshot(state);
  const coordCtx: CoordinateContext = { mode: 'strategic' };
  const standingOrdersActive = standingOrderText.trim().length > 0;
  const held = sharedContext?.operationHeldUnitIds ?? EMPTY_OPERATION_HELD_UNIT_IDS;
  const latLngByH3 =
    sharedContext?.latLngByH3 ??
    (() => {
      const built = new Map<string, [number, number]>();
      for (const hx of state.hexes) {
        const [lat, lng] = cellToLatLng(hx.h3Index);
        built.set(hx.h3Index, [lat, lng]);
      }
      return built;
    })();
  const sections: string[] = [];
  sections.push(markdownHeading1(SECTION_TITLE_COMMANDERS_BRIEFING));
  sections.push(buildStrategicNarrative(state, precomputed.unitAssessments, standingOrdersActive, held));
  sections.push(markdownHeading2(SECTION_TITLE_UNIT_STATUS_AND_THREATS));
  const distanceCaveats = briefingDistanceCaveatLines(state);
  logDebug('briefingFormatter formatBriefing: distance caveat', {
    turnNumber: state.turnNumber,
    omniscient: distanceCaveats.includes(OMNISCIENT_GRID_PROXIMITY_BRIEFING_LINE),
    fogPath: distanceCaveats.includes(FOG_PATH_DISTANCE_BRIEFING_LINE),
  });
  const orderlessAction = standingOrdersActive
    ? collectOrderlessMissionContext({
        playerId: briefingOwnSeatId(state),
        state,
        orderlessUnitIds: precomputed.unitAssessments
          .filter((assessment) => assessment.result.unit?.currentStandingOrder == null && !held.has(assessment.unitId))
          .map((assessment) => assessment.unitId),
        latLngByH3,
        campaignPlan: sharedContext?.campaignPlan ?? null,
      })
    : undefined;
  const airStrikeRowUnitIds =
    orderlessAction?.airStrikeUnitIds ?? collectBestOptionsAirStrikeUnitIds(state, latLngByH3);
  sections.push(
    buildUnitStatusTable(
      precomputed.unitAssessments,
      coordCtx,
      standingOrdersActive,
      originBonusSettings,
      orderlessAction,
      airStrikeRowUnitIds
    )
  );
  sections.push(markdownHeading2(SECTION_TITLE_ATTENTION_FLAGS));
  const attentionFlags = (sharedContext?.additionalAttention ?? []).reduce(
    (text, bullet) => appendProductionAttentionBullet(text, bullet),
    appendProductionAttentionBullet(
      appendProductionAttentionBullet(
        appendProductionAttentionBullet(
          buildAttentionFlags(
            precomputed.unitAssessments,
            'strategic',
            standingOrdersActive,
            orderlessAction,
            airStrikeRowUnitIds,
            held
          ),
          sharedContext?.productionAttention ?? null
        ),
        sharedContext?.pausedProductionAttention ?? null
      ),
      sharedContext?.campaignAttention ?? null
    )
  );
  sections.push(attentionFlags);
  const operational = buildStrategicOperationalMapSectionMarkdown({
    state,
    latLngByH3,
    indexedState: sharedContext?.indexedState,
    mentionGetMap: sharedContext?.mentionGetMap === true,
    campaignPlan: sharedContext?.campaignPlan ?? null,
  });
  if (operational.trim().length > 0) {
    sections.push('\n\n' + operational.trim());
  }
  const campaignText = sharedContext?.campaignText ?? '';
  if (campaignText.trim().length > 0) {
    sections.push('\n\n' + shiftMarkdownHeadings(campaignText.trim(), 1));
  }
  const operationsText = sharedContext?.operationsText ?? '';
  if (operationsText.trim().length > 0) {
    sections.push('\n\n' + shiftMarkdownHeadings(operationsText.trim(), 1));
  }
  const supplementalHex = buildSupplementalHexIntelligenceBlock(precomputed.hexAssessments, coordCtx);
  if (supplementalHex.trim().length > 0) {
    sections.push(supplementalHex);
  }
  const recentTurnNotes = buildRecentTurnNotesSection({
    scope: 'strategic',
    battleId: '',
    currentTurnNumber: state.turnNumber,
    heading: SECTION_TITLE_RECENT_TURN_NOTES,
    seatId: briefingOwnSeatId(state),
  });
  if (recentTurnNotes.trim().length > 0) {
    sections.push('\n\n' + recentTurnNotes);
  }
  if (productionText.trim().length > 0) {
    sections.push('\n\n' + shiftMarkdownHeadings(productionText.trim(), 1));
  } else if (sharedContext?.includeProductionSection) {
    sections.push('\n\n' + shiftMarkdownHeadings(buildEmptyProductionQueuesSection().trim(), 1));
  }
  const mem = memoryText ?? '';
  if (mem.trim().length > 0) {
    const hasStrategicMemoryHeader =
      mem.includes('=== YOUR STRATEGIC MEMORY') ||
      mem.includes('# YOUR STRATEGIC MEMORY') ||
      mem.includes('# Your strategic memory') ||
      mem.includes(topLevelHeading(SECTION_TITLE_STRATEGIC_MEMORY));
    if (hasStrategicMemoryHeader) {
      sections.push('\n\n' + shiftMarkdownHeadings(mem, 1));
    } else {
      sections.push(markdownHeading2(SECTION_TITLE_STRATEGIC_MEMORY));
      sections.push(mem);
    }
  }
  if (standingOrdersActive) {
    sections.push('\n\n' + shiftMarkdownHeadings(standingOrderText.trim(), 1));
  }
  sections.push(markdownHeading2(SECTION_TITLE_ACTIVE_CALLBACKS));
  sections.push(buildActiveCallbacksSection(subscriptions ?? [], coordCtx));
  return sections.join('');
}
