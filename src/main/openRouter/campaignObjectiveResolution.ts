/**
 * Keeps or replaces the campaign objective at each consult.
 *
 * Purpose: Applies the keep rule, the retarget rule, and the staging and phase refresh to a stored objective. Phase and unit-role rules are in `campaignRules`, and target and staging choice are in `campaignTargetSelection`.
 * When to use: From campaignObjectiveFlow, which supplies inputs derived from the snapshot, and from tests.
 * Expected outcome: The same result for the same inputs. Nothing here reads the database or the terrain cache.
 * Exceptions: None.
 */

import type { CampaignApproach, CampaignObjective } from '../../shared/campaignTypes';
import { logDebug, logTrace } from '../logger';
import {
  CAMPAIGN_REACH_LIMIT_STEPS,
  campaignAssaultThreshold,
  campaignMassCenters,
  countMassedUnits,
  nextCampaignPhase,
  type HopDistance,
} from './campaignRules';
import { CAMPAIGN_SEA_REACH_LIMIT_STEPS } from './campaignSeaConstants';
import { campaignApproachFor, campaignSeaTargetExpired, type CampaignSkip } from './campaignSeaRules';
import { chooseLastEnemyCampaignTarget } from './campaignLastEnemyTarget';
import { chooseStagingHex, type CampaignCity } from './campaignTargetSelection';

/**
 * The approach and skip fields of a resolved objective.
 *
 * Purpose: A land target stores no approach and no skip stores no skip fields, so a plain land campaign reads back as it did before sea targets existed.
 * When to use: When building a new or kept objective in `resolveCampaignObjective`.
 * Expected outcome: An object holding only the fields that apply: `approach` for a sea target, and both skip fields when a skip is active.
 * Exceptions: None.
 */
function seaFields(approach: CampaignApproach, skip: CampaignSkip | null): Partial<CampaignObjective> {
  return {
    ...(approach === 'sea' ? { approach } : {}),
    ...(skip !== null ? { skippedTargetH3: skip.targetH3, skippedTurn: skip.sinceTurn } : {}),
  };
}

/**
 * Whether a stored target is measured from the nearest ground unit.
 *
 * Purpose: A commander target, and an engine target chosen from the nearest unit, keep that measure, so a target chosen on a fallback turn is not dropped the next time half the force can reach some other city.
 * When to use: `storedTargetForceSteps` and the keep rule in `resolveCampaignObjective`.
 * Expected outcome: True for a commander target or one with `nearestUnitReach`. False for any other engine target.
 * Exceptions: None.
 */
function measuredFromNearestUnit(stored: CampaignObjective): boolean {
  return stored.source === 'commander' || stored.nearestUnitReach === true;
}

/**
 * The land steps of the stored target that decide whether it has expired or should be skipped.
 *
 * Purpose: The skip, computed before the sea routes, and the expiry check inside `resolveCampaignObjective` must judge the stored target the same way, or a target could be kept while also being skipped. An engine target is measured from half the force, and a commander target or an engine target with `nearestUnitReach` from the nearest unit, with no fallback, because the fallback depends on the sea routes the skip feeds.
 * When to use: For `campaignSkipFor` in the flow and for `campaignSeaTargetExpired` in the resolution.
 * Expected outcome: The steps from `landStepsFromForce` for a commander target or one with `nearestUnitReach`, otherwise from `forceLandStepsByCity`. Undefined with no stored target or no entry.
 * Exceptions: None.
 */
export function storedTargetForceSteps(args: {
  /**
   * The stored objective.
   *
   * Contract: The seat's stored objective, or null.
   * When to use: Pass the objective read at the start of the consult.
   * Expected outcome: Read only. Its source picks the map.
   * Exceptions: None.
   */
  readonly stored: CampaignObjective | null;
  /**
   * Land steps from the nearest ground unit.
   *
   * Contract: Built to `CAMPAIGN_REACH_LIMIT_STEPS` depth.
   * When to use: Read for a commander target.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly landStepsFromForce: ReadonlyMap<string, number>;
  /**
   * Land steps of each city from half the ground units.
   *
   * Contract: From `campaignForceLandStepsByCity`.
   * When to use: Read for an engine target.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly forceLandStepsByCity: ReadonlyMap<string, number>;
}): number | undefined {
  const { stored } = args;
  const steps =
    stored === null
      ? undefined
      : (measuredFromNearestUnit(stored) ? args.landStepsFromForce : args.forceLandStepsByCity).get(stored.targetH3);
  logTrace('campaignObjectiveResolution storedTargetForceSteps', { target: stored?.targetH3 ?? null, source: stored?.source ?? null, steps: steps ?? null });
  return steps;
}

/**
 * The objective to store for this consult.
 *
 * Purpose: Keeps a valid target, refreshes a lost staging hex, and retargets when the city is gone, out of reach, or a sea target that waited too long for a campaign lift.
 * When to use: Once per strategic consult, before the briefing.
 * Expected outcome: Null with no ground units or no candidate. The engine measures land reach with `forceLandStepsByCity` (half the ground units), so a city one unit can walk to is a sea target. When no city qualifies that way and no sea route exists, it falls back to `landStepsFromForce` (the nearest unit), so a side keeps a campaign. A stored commander target is always measured with `landStepsFromForce`, and so is an engine target chosen that way, which stores `nearestUnitReach` and keeps it while the target is kept. Whether a stored sea target has expired is judged by `storedTargetForceSteps`, with no fallback, so it agrees with the skip the flow computed. Otherwise the kept objective, with its staging hex refreshed only when it was lost, and the phase from `nextCampaignPhase`. A stored target is out of reach when its land steps are missing or greater than `CAMPAIGN_REACH_LIMIT_STEPS` and it has no sea route within `CAMPAIGN_SEA_REACH_LIMIT_STEPS`, unless it is a sea target with a campaign lift stored for it, which stays reachable and keeps the sea approach. When the stored target is not a candidate, is out of reach, or has expired, a new engine objective in assemble, or in assault without a staging hex, chosen without the skipped city and without any city marked `heldByPactPartner`. A stored engine target whose city becomes `heldByPactPartner` is replaced the same way. A stored commander target is kept even then. Null when no other city can be chosen. Every objective gets `approach` from `campaignApproachFor` (stored only for sea), keeps `liftLaunchedTurn` and `liftCancelledTurn` while the target is kept (a new target starts without them), and carries the skip. With one active enemy left (`lastEnemyHomeHexes`), a new engine target comes from `chooseLastEnemyCampaignTarget`; keeping or replacing a stored target is unchanged.
 * Exceptions: None.
 */
export function resolveCampaignObjective(args: {
  readonly stored: CampaignObjective | null;
  readonly turnNumber: number;
  readonly cities: readonly CampaignCity[];
  readonly landStepsFromForce: ReadonlyMap<string, number>;
  /**
   * Land steps of each city, measured to the nearest half of the ground units.
   *
   * Contract: From `campaignForceLandStepsByCity`. A city fewer than `campaignLandForce` units can walk to has no entry.
   * When to use: The engine's land reach. A commander's target keeps `landStepsFromForce`.
   * Expected outcome: A map that may be empty.
   * Exceptions: None.
   */
  readonly forceLandStepsByCity: ReadonlyMap<string, number>;
  readonly ownControlledLandHexes: readonly string[];
  readonly landStepsFromTarget: (targetH3: string) => ReadonlyMap<string, number>;
  readonly groundUnitHexes: readonly string[];
  readonly hopDistance: HopDistance;
  readonly assaultMinUnits?: number;
  /**
   * Sea steps of each city that has a feasible sea route.
   *
   * Contract: Built from `chooseCampaignSeaRoutes`. A city with no entry has no sea route.
   * When to use: Choosing a new target, keeping a stored one, and setting the approach.
   * Expected outcome: A map that may be empty.
   * Exceptions: None.
   */
  readonly seaStepsByH3: ReadonlyMap<string, number>;
  /**
   * Whether the seat has a campaign lift stored for the stored target.
   *
   * Contract: True when a stored operation of the seat is a campaign lift whose objective is the stored objective's target. A lift left over from an earlier target does not count.
   * When to use: A target with a lift running does not expire, and a sea target with a lift running stays reachable when the lift's own troops and ships leave too little capacity for a fresh route.
   * Expected outcome: True or false.
   * Exceptions: None.
   */
  readonly campaignLiftRunning: boolean;
  /**
   * The sea target to leave out, with the turn it was dropped.
   *
   * Contract: From `campaignSkipFor`. Null when no skip is active.
   * When to use: Removing the city from the choice and storing the skip on the objective.
   * Expected outcome: A skip or null.
   * Exceptions: None.
   */
  readonly skip: CampaignSkip | null;
  /**
   * The home hexes of the one active enemy left.
   *
   * Contract: From `lastEnemyHomeHexesForState`. Absent or null leaves the choice exactly as it was with several enemies.
   * When to use: Picking a new engine target. Keeping or replacing a stored target does not read it.
   * Expected outcome: Hex ids, null, or absent.
   * Exceptions: None.
   */
  readonly lastEnemyHomeHexes?: readonly string[] | null;
}): CampaignObjective | null {
  if (args.groundUnitHexes.length === 0) {
    logDebug('campaignObjectiveResolution resolveCampaignObjective', { storedTarget: args.stored?.targetH3 ?? null, target: null, steps: null, phase: null });
    return null;
  }
  const candidateH3s = new Set(args.cities.map((city) => city.h3Index));
  /**
   * Whether the viewer has an active pact with the holder of a candidate city.
   *
   * Purpose: The engine drops its own target once a pact covers the holder.
   * When to use: Deciding whether to replace the stored target.
   * Expected outcome: True only for a candidate city marked `heldByPactPartner`.
   * Exceptions: None.
   */
  const heldByPactPartner = (h3Index: string): boolean =>
    args.cities.some((city) => city.h3Index === h3Index && city.heldByPactPartner === true);
  const choices = args.cities.filter((city) => city.h3Index !== args.skip?.targetH3 && city.heldByPactPartner !== true);
  // No city half the force can walk to, and no sea route, means the engine falls back to the nearest unit.
  const lastEnemyHomeHexes = args.lastEnemyHomeHexes ?? null;
  /**
   * The engine's pick for one reach map.
   *
   * Purpose: Both picks below apply the last-enemy rule the same way.
   * When to use: Choosing a new engine target.
   * Expected outcome: The H3 index from `chooseLastEnemyCampaignTarget`, or null.
   * Exceptions: None.
   */
  const pick = (reach: ReadonlyMap<string, number>): string | null =>
    chooseLastEnemyCampaignTarget({
      cities: choices,
      landStepsFromForce: reach,
      seaStepsByH3: args.seaStepsByH3,
      lastEnemyHomeHexes,
      hopDistance: args.hopDistance,
    });
  const forceChoice = pick(args.forceLandStepsByCity);
  const engineReach = forceChoice === null ? args.landStepsFromForce : args.forceLandStepsByCity;
  const stored = args.stored;
  const storedSteps =
    stored === null ? undefined : (measuredFromNearestUnit(stored) ? args.landStepsFromForce : engineReach).get(stored.targetH3);
  const storedSeaSteps = stored === null ? undefined : args.seaStepsByH3.get(stored.targetH3);
  const landReachable = storedSteps !== undefined && storedSteps <= CAMPAIGN_REACH_LIMIT_STEPS;
  const seaReachable = storedSeaSteps !== undefined && storedSeaSteps <= CAMPAIGN_SEA_REACH_LIMIT_STEPS;
  const expirySteps = storedTargetForceSteps(args);
  const expiryLandReachable = expirySteps !== undefined && expirySteps <= CAMPAIGN_REACH_LIMIT_STEPS;
  // A lift for this target already holds the troops and ships, so the route search sees too little free capacity once it launches. A stored sea target counts as reachable while its lift is stored.
  const liftHoldsSeaTarget = stored !== null && stored.approach === 'sea' && !landReachable && args.campaignLiftRunning;
  let objective: CampaignObjective;
  if (
    stored === null ||
    !candidateH3s.has(stored.targetH3) ||
    (stored.source === 'engine' && heldByPactPartner(stored.targetH3)) ||
    !(landReachable || seaReachable || liftHoldsSeaTarget) ||
    campaignSeaTargetExpired({
      objective: stored,
      turnNumber: args.turnNumber,
      landReachable: expiryLandReachable,
      campaignLiftRunning: args.campaignLiftRunning,
    })
  ) {
    const targetH3 =
      engineReach === args.forceLandStepsByCity ? forceChoice : pick(engineReach);
    if (targetH3 === null) {
      logDebug('campaignObjectiveResolution resolveCampaignObjective', { storedTarget: stored?.targetH3 ?? null, target: null, steps: null, phase: null });
      return null;
    }
    const stagingH3 = chooseStagingHex({
      ownControlledLandHexes: args.ownControlledLandHexes,
      landStepsFromTarget: args.landStepsFromTarget(targetH3),
      landStepsFromForce: args.landStepsFromForce,
    });
    objective = {
      targetH3,
      stagingH3,
      phase: stagingH3 === null ? 'assault' : 'assemble',
      source: 'engine',
      chosenTurn: args.turnNumber,
      ...(forceChoice === null ? { nearestUnitReach: true as const } : {}),
      ...seaFields(
        campaignApproachFor({ landSteps: engineReach.get(targetH3), seaSteps: args.seaStepsByH3.get(targetH3) }),
        args.skip
      ),
    };
  } else {
    const stagingStillHeld = stored.stagingH3 !== null && args.ownControlledLandHexes.includes(stored.stagingH3);
    const stagingH3 =
      stored.stagingH3 === null || stagingStillHeld
        ? stored.stagingH3
        : chooseStagingHex({
            ownControlledLandHexes: args.ownControlledLandHexes,
            landStepsFromTarget: args.landStepsFromTarget(stored.targetH3),
            landStepsFromForce: args.landStepsFromForce,
          });
    const withStaging: CampaignObjective = { ...stored, stagingH3 };
    const phase = nextCampaignPhase({
      phase: stored.phase,
      stagingH3,
      massedCount: countMassedUnits(args.groundUnitHexes, campaignMassCenters(withStaging), args.hopDistance),
      threshold: campaignAssaultThreshold(args.groundUnitHexes.length, args.assaultMinUnits),
    });
    objective = {
      targetH3: stored.targetH3,
      stagingH3,
      phase,
      source: stored.source,
      chosenTurn: stored.chosenTurn,
      ...(stored.liftLaunchedTurn !== undefined ? { liftLaunchedTurn: stored.liftLaunchedTurn } : {}),
      ...(stored.liftCancelledTurn !== undefined ? { liftCancelledTurn: stored.liftCancelledTurn } : {}),
      ...(stored.nearestUnitReach === true ? { nearestUnitReach: true as const } : {}),
      ...seaFields(
        liftHoldsSeaTarget ? 'sea' : campaignApproachFor({ landSteps: storedSteps, seaSteps: storedSeaSteps }),
        args.skip
      ),
    };
  }
  logDebug('campaignObjectiveResolution resolveCampaignObjective', {
    storedTarget: stored?.targetH3 ?? null,
    target: objective.targetH3,
    steps: (objective.source === 'commander' ? args.landStepsFromForce : engineReach).get(objective.targetH3) ?? null,
    phase: objective.phase,
    approach: objective.approach ?? 'land',
    skip: args.skip?.targetH3 ?? null,
    fallback: forceChoice === null,
    lastEnemy: lastEnemyHomeHexes !== null,
    nearestUnitReach: objective.nearestUnitReach === true,
  });
  return objective;
}
