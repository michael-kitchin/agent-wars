/**
 * The campaign target when only one enemy is left.
 *
 * Purpose: With one active enemy left in a Deathmatch, only knocking it out wins, and that happens through its home. When no city of that home is within the engine's reach, the campaign advances in stages toward it.
 * When to use: `resolveCampaignObjective`, when it picks a new engine target, and `resolveCampaignObjectiveForSeat`, which reads the enemy's home.
 * Expected outcome: The usual choice when a home city is in reach or there is more than one enemy. Otherwise the reachable city nearest the enemy's home.
 * Exceptions: None. A stored target is kept or replaced by the rules in `campaignObjectiveResolution.ts`, not here.
 */

import type { GameStateSnapshot } from '../gameDb';
import { logTrace } from '../logger';
import { activeOtherSeatIds } from './campaignPactPartners';
import type { HopDistance } from './campaignRules';
import {
  campaignReachSteps,
  campaignScoreBeats,
  chooseCampaignTarget,
  type CampaignCity,
} from './campaignTargetSelection';

/**
 * The home hexes of the one active enemy left.
 *
 * Purpose: The last-enemy rule applies only when exactly one other side is still active and the match is a Deathmatch.
 * When to use: Once per consult, before the objective is resolved.
 * Expected outcome: That enemy's home region hexes. Null under Most city hexes at turn limit, with more or fewer than one active enemy, or when that enemy's home is not known.
 * Exceptions: None.
 */
export function lastEnemyHomeHexesForState(state: GameStateSnapshot, seatId: string): readonly string[] | null {
  const enemySeatIds = [...activeOtherSeatIds(state, seatId)];
  const enemySeatId = enemySeatIds.length === 1 ? enemySeatIds[0]! : null;
  const home =
    state.victory?.rule === 'most_city_hexes_at_turn_limit' || enemySeatId === null
      ? []
      : (state.homeRegionHexesBySeat?.[enemySeatId] ?? []);
  logTrace('campaignLastEnemyTarget lastEnemyHomeHexesForState', { seatId, enemySeatId, homeHexCount: home.length });
  return home.length > 0 ? home : null;
}

/**
 * The fewest grid hops from a city to any hex of a home.
 *
 * Purpose: The stage nearest the last enemy's home is the city with the fewest hops to it.
 * When to use: `chooseLastEnemyCampaignTarget`.
 * Expected outcome: The smallest measurable hop count, or null when no home hex can be measured.
 * Exceptions: None.
 */
function hopsToHome(args: {
  readonly h3Index: string;
  readonly homeHexes: readonly string[];
  readonly hopDistance: HopDistance;
}): number | null {
  let best: number | null = null;
  for (const homeH3 of args.homeHexes) {
    const hops = args.hopDistance(args.h3Index, homeH3);
    if (hops !== null && (best === null || hops < best)) best = hops;
  }
  return best;
}

/**
 * Whether some city of the last enemy's home is within the engine's reach.
 *
 * Purpose: A home city in reach is attacked by the usual score. Staging is for when none is.
 * When to use: `chooseLastEnemyCampaignTarget`.
 * Expected outcome: True when the rule is on and some candidate city in the enemy's home is within the engine's reach. With one active enemy, `inEnemyHome` marks exactly that enemy's home (`knownCampaignCities`).
 * Exceptions: None.
 */
export function lastEnemyHomeCityInReach(args: {
  readonly cities: readonly CampaignCity[];
  readonly landStepsFromForce: ReadonlyMap<string, number>;
  readonly seaStepsByH3: ReadonlyMap<string, number>;
  readonly lastEnemyHomeHexes: readonly string[] | null;
}): boolean {
  const inReach =
    args.lastEnemyHomeHexes !== null &&
    args.cities.some(
      (city) =>
        city.inEnemyHome &&
        campaignReachSteps({ city, landStepsFromForce: args.landStepsFromForce, seaStepsByH3: args.seaStepsByH3 }) !== undefined
    );
  logTrace('campaignLastEnemyTarget lastEnemyHomeCityInReach', { cityCount: args.cities.length, inReach });
  return inReach;
}

/**
 * The city a new engine target should be, with the last-enemy rule applied.
 *
 * Purpose: With no last enemy, or with a home city in reach, the usual `chooseCampaignTarget` over every city decides, so the score and its home weight apply. Otherwise the campaign steps toward the home: the reachable city with the fewest hops to it.
 * When to use: `resolveCampaignObjective`, for a new engine target.
 * Expected outcome: The chosen H3 index. Ties on hops go to the better score (`campaignScoreBeats`), then fewer steps, then the lower H3 index. A city whose hops to the home cannot be measured is skipped, and when every city in reach is skipped, the usual choice decides. Null when no city is in reach.
 * Exceptions: None.
 */
export function chooseLastEnemyCampaignTarget(args: {
  readonly cities: readonly CampaignCity[];
  readonly landStepsFromForce: ReadonlyMap<string, number>;
  readonly seaStepsByH3: ReadonlyMap<string, number>;
  readonly lastEnemyHomeHexes: readonly string[] | null;
  readonly hopDistance: HopDistance;
}): string | null {
  if (args.lastEnemyHomeHexes === null || lastEnemyHomeCityInReach(args)) {
    return chooseCampaignTarget(args.cities, args.landStepsFromForce, args.seaStepsByH3);
  }
  let best: { readonly city: CampaignCity; readonly steps: number; readonly hops: number } | null = null;
  for (const city of args.cities) {
    const steps = campaignReachSteps({ city, landStepsFromForce: args.landStepsFromForce, seaStepsByH3: args.seaStepsByH3 });
    if (steps === undefined) continue;
    const hops = hopsToHome({ h3Index: city.h3Index, homeHexes: args.lastEnemyHomeHexes, hopDistance: args.hopDistance });
    if (hops === null) continue;
    const better =
      best === null ||
      hops < best.hops ||
      (hops === best.hops &&
        (campaignScoreBeats(city, steps, best.city, best.steps) ||
          (!campaignScoreBeats(best.city, best.steps, city, steps) &&
            (steps < best.steps || (steps === best.steps && city.h3Index < best.city.h3Index)))));
    if (better) best = { city, steps, hops };
  }
  logTrace('campaignLastEnemyTarget chooseLastEnemyCampaignTarget', { chosen: best?.city.h3Index ?? null, hops: best?.hops ?? null });
  // A side never loses its campaign because no distance to the home could be measured.
  return best?.city.h3Index ?? chooseCampaignTarget(args.cities, args.landStepsFromForce, args.seaStepsByH3);
}
