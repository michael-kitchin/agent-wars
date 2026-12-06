/**
 * Campaign Objective section for the situation message.
 *
 * Purpose: Names the campaign target, staging hex, phase, and home defenders in the situation message.
 * When to use: Strategic consults that resolved a campaign plan.
 * Expected outcome: An H1 section. `formatBriefing` shifts it to H2 under the briefing.
 * Exceptions: None.
 */

import type { GameStateSnapshot } from '../gameDb';
import { briefingOwnSeatId } from '../briefing/briefingPerspective';
import { campaignApproachOf } from '../../shared/campaignTypes';
import {
  CAMPAIGN_HOME_DEFENSE_RADIUS,
  CAMPAIGN_MASS_RADIUS,
  CAMPAIGN_REACH_LIMIT_STEPS,
  type CampaignPlan,
} from './campaignRules';
import { CAMPAIGN_SEA_REACH_LIMIT_STEPS } from './campaignSeaConstants';
import { SECTION_TITLE_CAMPAIGN_OBJECTIVE, topLevelHeading } from './promptSpec/sectionHeadings';
import { logTrace } from '../logger';

/**
 * Seats other than the viewer that are still in the match.
 *
 * Purpose: The target holder and the last enemy line read the same set. This file does not import `activeOtherSeatIds`, because that module imports this one.
 * When to use: `campaignTargetHolderSeatId` and `lastEnemyBullet`.
 * Expected outcome: The seat id of every roster row except `briefingOwnSeatId(state)` with no out turn. Empty when the snapshot has no roster.
 * Exceptions: None.
 */
function activeEnemySeatIdsOf(state: GameStateSnapshot): ReadonlySet<string> {
  const seatIds = new Set<string>(
    (state.seats ?? [])
      .filter((seat) => seat.seatId !== briefingOwnSeatId(state) && seat.outTurn == null)
      .map((seat) => seat.seatId)
  );
  logTrace('briefingSectionsCampaign activeEnemySeatIdsOf', { count: seatIds.size });
  return seatIds;
}

/**
 * Seat that holds the target, when that side is known.
 *
 * Purpose: The target line, the posture attention flag, and the pact checks must agree with the fog rule used to pick the city.
 * When to use: `buildCampaignObjectiveSection`, the posture attention flag, `cityHeldByPactPartner`, and the engine's operation launch.
 * Expected outcome: The controller's seat when the hex is explored (any seat, or null for none). The single active enemy seat whose home contains an unexplored hex. Null when the owner is not known.
 * Exceptions: None.
 */
export function campaignTargetHolderSeatId(state: GameStateSnapshot, targetH3: string): string | null {
  const explored = new Set(state.exploredHexes ?? []);
  const activeEnemySeatIds = activeEnemySeatIdsOf(state);
  let ownerSeatId: string | null = null;
  if (explored.has(targetH3)) {
    ownerSeatId = (state.strategicControl ?? []).find((row) => row.h3Index === targetH3)?.controllerPlayerId ?? null;
  } else {
    const homes = [...activeEnemySeatIds].filter((seatId) =>
      (state.homeRegionHexesBySeat?.[seatId] ?? []).includes(targetH3)
    );
    ownerSeatId = homes.length === 1 ? homes[0]! : null;
  }
  logTrace('briefingSectionsCampaign campaignTargetHolderSeatId', { targetH3, ownerSeatId });
  return ownerSeatId;
}

/**
 * Home name of the side that holds the target, when that side is known.
 *
 * Purpose: The target line must match the fog rule used to pick the city.
 * When to use: `buildCampaignObjectiveSection`.
 * Expected outcome: The home region of `campaignTargetHolderSeatId`, or null when the owner or its home is not known.
 * Exceptions: None.
 */
function targetOwnerName(state: GameStateSnapshot, targetH3: string): string | null {
  const ownerSeatId = campaignTargetHolderSeatId(state, targetH3);
  const seat = (state.seats ?? []).find((row) => row.seatId === ownerSeatId);
  logTrace('briefingSectionsCampaign targetOwnerName', { targetH3, ownerSeatId, homeRegion: seat?.homeRegion ?? null });
  return seat?.homeRegion ?? null;
}

/**
 * The line that says only the last enemy's home wins.
 *
 * Purpose: With one enemy left, only knocking it out wins, so the commander is told that a city outside its home is a step toward it, and how far a target it names may be.
 * When to use: `buildCampaignObjectiveSection`, after the other bullets.
 * Expected outcome: The bullet when exactly one other side is active, the match is not Most city hexes at turn limit, and that side has a home region name. Null otherwise.
 * Exceptions: None.
 */
function lastEnemyBullet(state: GameStateSnapshot): string | null {
  const enemySeatIds = [...activeEnemySeatIdsOf(state)];
  const name = enemySeatIds.length === 1 ? (state.seats ?? []).find((seat) => seat.seatId === enemySeatIds[0])?.homeRegion : undefined;
  const applies = state.victory?.rule !== 'most_city_hexes_at_turn_limit' && typeof name === 'string' && name.length > 0;
  logTrace('briefingSectionsCampaign lastEnemyBullet', { applies });
  if (!applies) return null;
  return `- Last enemy: ${name} is the only side left. Only knocking it out wins, by taking its home's cities or every city it holds. A city outside its home helps only as a step toward it. A "campaignTarget" you name may be up to ${CAMPAIGN_REACH_LIMIT_STEPS} land steps away, or ${CAMPAIGN_SEA_REACH_LIMIT_STEPS} steps by sea.`;
}

/**
 * Known fortification count for the target line.
 *
 * Purpose: An unexplored city must not be described with fortifications the commander has not seen.
 * When to use: `buildCampaignObjectiveSection`.
 * Expected outcome: `no known fortifications`, or a count of fortified cells, and 0 when the hex is unexplored.
 * Exceptions: None.
 */
function fortificationPhrase(state: GameStateSnapshot, targetH3: string): string {
  const explored = new Set(state.exploredHexes ?? state.hexes.map((hex) => hex.h3Index));
  const fortified = explored.has(targetH3)
    ? Math.max(0, Math.trunc((state.strategicInfrastructure ?? []).find((row) => row.h3Index === targetH3)?.fortifiedCount ?? 0))
    : 0;
  const phrase = fortified === 0 ? 'no known fortifications' : fortified === 1 ? '1 known fortified cell' : `${fortified} known fortified cells`;
  logTrace('briefingSectionsCampaign fortificationPhrase', { targetH3, fortified });
  return phrase;
}

/**
 * Writes the Campaign Objective section.
 *
 * Purpose: The situation message names the city, the staging hex, and why the phase is what it is.
 * When to use: When a campaign plan exists. Omit the section when it does not.
 * Expected outcome: An H1 heading and one bullet per fact. When the target's known holder is in `pactPartnerSeatIds`, an Agreement bullet follows the Target bullet. A sea objective prints one Approach bullet in place of the staging hex and phase bullets. A null staging hex says the assault has already started. The defender bullet names the enemy ground units near home and says when the half-force cap held units back. With exactly one other side active and the match not on a turn limit, a Last enemy bullet follows last: only knocking that side out wins, a city outside its home is a step toward it, and a named target may be up to `CAMPAIGN_REACH_LIMIT_STEPS` land steps or `CAMPAIGN_SEA_REACH_LIMIT_STEPS` sea steps away.
 * Exceptions: None.
 */
export function buildCampaignObjectiveSection(args: {
  readonly state: GameStateSnapshot;
  readonly plan: CampaignPlan;
  readonly format: (h3Index: string) => string;
  readonly pactPartnerSeatIds?: ReadonlySet<string>;
}): string {
  const { state, plan, format } = args;
  const objective = plan.objective;
  const target = format(objective.targetH3);
  const urban = (state.strategicInfrastructure ?? []).find((row) => row.h3Index === objective.targetH3)?.urbanHexCount ?? 0;
  const owner = targetOwnerName(state, objective.targetH3);
  const cityNoun = owner ? `a ${owner} city` : 'an enemy city';
  const cellNoun = urban === 1 ? 'city cell' : 'city cells';
  const chooser = objective.source === 'commander' ? 'You chose' : 'The engine chose';
  const lines: string[] = [
    topLevelHeading(SECTION_TITLE_CAMPAIGN_OBJECTIVE),
    '',
    `- Target: ${target}, ${cityNoun} with ${urban} ${cellNoun} and ${fortificationPhrase(state, objective.targetH3)}. ${chooser} it on turn ${objective.chosenTurn}.`,
  ];
  const holderSeatId = campaignTargetHolderSeatId(state, objective.targetH3);
  if (owner !== null && holderSeatId !== null && args.pactPartnerSeatIds?.has(holderSeatId)) {
    lines.push(`- Agreement: you have an active pact with ${owner}, which holds ${target}. Marching on ${target} breaks that pact.`);
  }
  if (campaignApproachOf(objective) === 'sea') {
    lines.push(
      `- Approach: by sea. Fewer than half your ground units can reach ${target} by land, so the engine sails the campaign there in campaign lifts. Active Operations shows the lift.`
    );
  } else if (objective.stagingH3 === null) {
    lines.push(`- Staging hex: none. No hex you control is far enough from ${target}, so campaign units march on it directly.`);
    lines.push(`- Phase: assault. There is no staging hex, so the assault continues until ${target} is taken.`);
  } else {
    const staging = format(objective.stagingH3);
    lines.push(`- Staging hex: ${staging}.`);
    if (objective.phase === 'assemble') {
      const verb = plan.massedCount === 1 ? 'is' : 'are';
      lines.push(
        `- Phase: assemble. ${plan.massedCount} of ${plan.threshold} ground units ${verb} within ${CAMPAIGN_MASS_RADIUS} hexes of ${staging}. The assault starts when ${plan.threshold} are.`
      );
    } else {
      const noun = plan.massedCount === 1 ? 'ground unit is' : 'ground units are';
      lines.push(
        `- Phase: assault. ${plan.massedCount} ${noun} within ${CAMPAIGN_MASS_RADIUS} hexes of ${staging} or ${target}. The campaign falls back to assemble below ${Math.ceil(plan.threshold / 2)}.`
      );
    }
  }
  if (plan.defenderUnitIds.length > 0) {
    const threatNoun = plan.homeThreatCount === 1 ? 'enemy ground unit is' : 'enemy ground units are';
    const capSentence = plan.homeDefenseCapped ? ' At most half your ground units stay home.' : '';
    lines.push(
      `- Home defenders: ${plan.defenderUnitIds.join(', ')}. ${plan.homeThreatCount} ${threatNoun} within ${CAMPAIGN_HOME_DEFENSE_RADIUS} hexes of your units at home, so these units stay home.${capSentence}`
    );
  }
  const lastEnemyLine = lastEnemyBullet(state);
  if (lastEnemyLine !== null) lines.push(lastEnemyLine);
  logTrace('briefingSectionsCampaign buildCampaignObjectiveSection', { target, phase: objective.phase });
  return lines.join('\n');
}
