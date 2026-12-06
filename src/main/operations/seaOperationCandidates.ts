/**
 * Chooses the sea landings a seat could start.
 *
 * Purpose: The turn advance launches the first clear row. A later menu can show the same list.
 * When to use: Once per seat on a turn that still has a free operation slot.
 * Expected outcome: At most `OPERATION_MENU_SIZE` candidates, clear cities first. An empty list when the seat cannot land.
 * Exceptions: None. A missing path is a skipped city, not a throw.
 */

import { getRange } from '../combatConstants';
import type { GameStateSnapshot } from '../gameDb';
import { logDebug, logTrace } from '../logger';
import { activeOtherSeatIds } from '../openRouter/campaignPactPartners';
import { knownCampaignCities } from '../openRouter/campaignTargetSelection';
import { compareCodeUnits } from '../../shared/codeUnitOrder';
import { isLandUnitType } from '../../shared/landUnitType';
import { getLandStepDistances, landUnitCanEnterHex, type LandMassByH3 } from '../../shared/landTraversalStrategic';
import { isCampaignLift } from '../../shared/operationPurpose';
import type { Operation, OperationCandidate } from '../../shared/operationTypes';
import type { PostureSettings } from '../../shared/postureTypes';
import {
  countObjectiveReinforcers,
  LIFT_OBJECTIVE_CLEAR_RADIUS,
  liftGroundCap,
  liftRaidRoom,
  rankLiftCities,
  shipsNeeded,
  type LiftCity,
} from './liftRules';
import type { LiftTerrain } from './liftTerrain';
import {
  OPERATION_MENU_SIZE,
  OPERATION_MIN_GROUND_UNITS,
  OPERATION_MUSTER_CANDIDATE_LIMIT,
  OPERATION_MUSTER_MAX_LAND_STEPS,
  OPERATION_OBJECTIVE_TEST_LIMIT,
} from './operationRules';

type UnitRow = GameStateSnapshot['units'][number];

/**
 * True when the unit is infantry or armor.
 *
 * Purpose: Only those types board a landing.
 * When to use: While counting the seat's ground force and the units that can muster.
 * Expected outcome: True for infantry and armor.
 * Exceptions: None.
 */
function isGroundUnit(unit: UnitRow): boolean {
  return isLandUnitType(unit.unitType);
}

/**
 * Known enemy cities for one seat.
 *
 * Purpose: A landing targets the same cities the campaign would, including a city known only because it sits in one enemy home.
 * When to use: Once per candidate search and once per turn advance. Do not call `campaignInputsFromState`; that function also drops units that are already in an operation.
 * Expected outcome: Enemy cities in an unspecified order. Ranking is the caller's job. An empty list when the seat has no active enemy.
 * Exceptions: None.
 */
export function listKnownEnemyCities(state: GameStateSnapshot, seatId: string): LiftCity[] {
  const activeEnemySeatIds = activeOtherSeatIds(state, seatId);
  const homeSeatByH3 = new Map<string, string>();
  const inSeveralHomes = new Set<string>();
  for (const enemySeatId of activeEnemySeatIds) {
    for (const h3Index of state.homeRegionHexesBySeat?.[enemySeatId] ?? []) {
      if (homeSeatByH3.has(h3Index)) inSeveralHomes.add(h3Index);
      homeSeatByH3.set(h3Index, enemySeatId);
    }
  }
  for (const h3Index of inSeveralHomes) homeSeatByH3.delete(h3Index);
  const controllerByH3 = new Map((state.strategicControl ?? []).map((row) => [row.h3Index, row.controllerPlayerId]));
  const explored = new Set(state.exploredHexes ?? state.hexes.map((hex) => hex.h3Index));
  const cities = knownCampaignCities({
    activeEnemySeatIds,
    infrastructure: state.strategicInfrastructure ?? [],
    controllerByH3,
    explored,
    homeSeatByH3,
    pactPartnerSeatIds: new Set<string>(),
  }).map((city) => ({
    h3Index: city.h3Index,
    urbanHexCount: city.urbanHexCount,
    inEnemyHome: city.inEnemyHome,
    knownFortifiedCount: city.knownFortifiedCount,
  }));
  logTrace('seaOperationCandidates listKnownEnemyCities', { seatId, cityCount: cities.length });
  return cities;
}

/**
 * One port's force after the cap and the ship count have been applied.
 *
 * Purpose: The port choice compares these rows, and a raid or a campaign lift launches from the best one.
 * When to use: The result of `buildSeaLiftForce`.
 * Expected outcome: Units and ships that can meet at `port`.
 * Exceptions: None.
 */
export interface SeaLiftForce {
  /**
   * Muster port hex.
   *
   * Contract: A seaport the chosen units can reach by land and at least one chosen ship can reach by sea.
   * When to use: The candidate's `musterH3`.
   * Expected outcome: A hex id.
   * Exceptions: None.
   */
  readonly port: string;
  /**
   * Ground units that will embark.
   *
   * Contract: Nearest first, infantry before armor, then id. No more than the lift cap, and no more than the ships can carry.
   * When to use: The candidate's `unitIds`.
   * Expected outcome: At least two units when this row is kept.
   * Exceptions: None.
   */
  readonly units: readonly UnitRow[];
  /**
   * Ships that will carry those units.
   *
   * Contract: Fewest sail turns first, then id. The length is `shipsNeeded` for `units`.
   * When to use: The candidate's `carrierIds` and the muster time.
   * Expected outcome: One or more ships.
   * Exceptions: None.
   */
  readonly ships: readonly UnitRow[];
  /**
   * Sum of the land steps of the chosen units.
   *
   * Contract: Used only to break a tie between ports with the same unit count.
   * When to use: The port sort.
   * Expected outcome: A non-negative integer.
   * Exceptions: None.
   */
  readonly totalSteps: number;
  /**
   * Turns until every chosen unit and ship can be at the port.
   *
   * Contract: The larger of the farthest unit's step count and the slowest chosen ship's sail.
   * When to use: `etaTurns`.
   * Expected outcome: A non-negative integer. Armor uses the same step count as infantry.
   * Exceptions: None.
   */
  readonly musterTurns: number;
}

/**
 * Builds one port's force, or null when the ships there cannot carry two units.
 *
 * Purpose: Each candidate port is scored the same way.
 * When to use: Once per port that the ground units can reach.
 * Expected outcome: The force, or null when no ship can sail there or the carryable force is under the minimum. A unit counts only when it can walk into the port (`landUnitCanEnterHex`) or already stands on it.
 * Exceptions: None.
 */
function forceAtPort(args: {
  readonly port: string;
  readonly available: readonly UnitRow[];
  readonly freeShips: readonly UnitRow[];
  readonly cap: number;
  readonly hexSet: ReadonlySet<string>;
  readonly landMass: LandMassByH3;
  readonly terrain: LiftTerrain;
}): SeaLiftForce | null {
  const steps = getLandStepDistances({
    originH3s: [args.port],
    hexSet: args.hexSet,
    data: args.landMass,
    maxDepth: OPERATION_MUSTER_MAX_LAND_STEPS,
  });
  // Steps run outward from the port, but units must walk in: a port land units cannot enter takes only units already on it.
  const portEnterable = landUnitCanEnterHex(args.port, args.landMass);
  const sailByShip = new Map<string, number>();
  for (const ship of args.freeShips) {
    const turns = args.terrain.sailTurns(ship.h3Index, args.port);
    if (turns !== null) sailByShip.set(ship.id, turns);
  }
  if (sailByShip.size === 0) return null;
  const ordered = args.available
    .filter((unit) => steps.has(unit.h3Index) && (portEnterable || unit.h3Index === args.port))
    .sort((left, right) => {
      const stepDelta = (steps.get(left.h3Index) ?? 0) - (steps.get(right.h3Index) ?? 0);
      if (stepDelta !== 0) return stepDelta;
      const typeDelta = (left.unitType === 'infantry' ? 0 : 1) - (right.unitType === 'infantry' ? 0 : 1);
      if (typeDelta !== 0) return typeDelta;
      return compareCodeUnits(left.id, right.id);
    });
  let chosen = ordered.slice(0, args.cap);
  const shipsHere = args.freeShips.filter((ship) => sailByShip.has(ship.id));
  while (chosen.length > 0 && shipsNeeded(chosen.map((unit) => unit.unitType)) > shipsHere.length) {
    chosen = chosen.slice(0, -1);
  }
  if (chosen.length < OPERATION_MIN_GROUND_UNITS) return null;
  const needed = shipsNeeded(chosen.map((unit) => unit.unitType));
  const ships = [...shipsHere]
    .sort((left, right) => {
      const turnDelta = (sailByShip.get(left.id) ?? 0) - (sailByShip.get(right.id) ?? 0);
      if (turnDelta !== 0) return turnDelta;
      return compareCodeUnits(left.id, right.id);
    })
    .slice(0, needed);
  const totalSteps = chosen.reduce((sum, unit) => sum + (steps.get(unit.h3Index) ?? 0), 0);
  const farthestUnit = chosen.reduce((max, unit) => Math.max(max, steps.get(unit.h3Index) ?? 0), 0);
  const slowestShip = ships.reduce((max, ship) => Math.max(max, sailByShip.get(ship.id) ?? 0), 0);
  return { port: args.port, units: chosen, ships, totalSteps, musterTurns: Math.max(farthestUnit, slowestShip) };
}

/**
 * Logs why no sea force could be built and returns null.
 *
 * Purpose: Each early exit of `buildSeaLiftForce` leaves one debug line with its reason.
 * When to use: Only at those exits. Pass `details` at the exits that depend on the lift cap, so the log shows the counts behind the reason.
 * Expected outcome: Always null. The debug line carries `details` after `seatId` and `reason`.
 * Exceptions: None.
 */
function noForce(seatId: string, reason: string, details?: Readonly<Record<string, number | null>>): null {
  logDebug('seaOperationCandidates buildSeaLiftForce: no force', { seatId, reason, ...details });
  return null;
}

/**
 * The share of the seat's ground units a sea force may use.
 *
 * Purpose: Raids and campaign lifts draw on the same cap, which `liftGroundCap` computes from the first two values. `reserveForCampaignLift` also holds a raid to `liftRaidRoom`.
 * When to use: As `groundShare` of `buildSeaLiftForce`.
 * Expected outcome: Plain values only.
 * Exceptions: None.
 */
export interface SeaLiftGroundShare {
  /**
   * Whether the seat has a campaign plan.
   *
   * Contract: True lowers the default share so the campaign keeps most ground units.
   * When to use: Passed straight to `liftGroundCap`.
   * Expected outcome: True or false.
   * Exceptions: None.
   */
  readonly hasCampaignPlan: boolean;
  /**
   * The posture's lift share while a campaign plan exists.
   *
   * Contract: Absent leaves the default campaign share. Present is the posture's `liftGroundShare`.
   * When to use: Passed straight to `liftGroundCap`.
   * Expected outcome: A fraction between 0 and 1, or absent.
   * Exceptions: None.
   */
  readonly campaignShare?: number;
  /**
   * Whether a new raid must leave part of the share for campaign lifts.
   *
   * Contract: True while `campaignLiftReserveApplies` holds for the seat, so the force is held to `liftRaidRoom`. Absent or false keeps the whole cap. Campaign lifts and the campaign route search omit it.
   * When to use: `listSeaOperationCandidates` passes it for a raid search.
   * Expected outcome: True or false, or absent.
   * Exceptions: None.
   */
  readonly reserveForCampaignLift?: boolean;
}

/**
 * Inputs for building one sea force.
 *
 * Purpose: Raids and campaign lifts build their force from the same inputs.
 * When to use: As the argument of `buildSeaLiftForce`.
 * Expected outcome: Plain values and read-only collections.
 * Exceptions: None.
 */
export interface SeaLiftForceArgs {
  /**
   * The match snapshot with the full unit list.
   *
   * Contract: Includes units the seat has not seen, so a hidden defender still counts.
   * When to use: Reading the seat's units, control, and ports.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly state: GameStateSnapshot;
  /**
   * The seat that would sail.
   *
   * Contract: An AI seat id.
   * When to use: Selecting the seat's own units.
   * Expected outcome: A non-empty string.
   * Exceptions: None.
   */
  readonly seatId: string;
  /**
   * Land mass data for the strategic grid.
   *
   * Contract: The cached campaign land mass.
   * When to use: Measuring land steps to a port.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly landMass: LandMassByH3;
  /**
   * Terrain checks built from the full unit list.
   *
   * Contract: Answers port, sailing, and enemy-nearby questions.
   * When to use: Choosing ships and ports.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly terrain: LiftTerrain;
  /**
   * The seat's stored operations.
   *
   * Contract: Units and ships in them are busy and are not chosen.
   * When to use: Finding free units and ships.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly active: readonly Operation[];
  /**
   * Ground units and ships that must not be chosen.
   *
   * Contract: Defenders, withheld units, and units in contact with an enemy.
   * When to use: Finding free units and ships.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly protectedUnitIds: ReadonlySet<string>;
  /**
   * The share of ground units a force may use.
   *
   * Contract: Every operation already stored counts against the same cap.
   * When to use: Computing the cap.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly groundShare: SeaLiftGroundShare;
  /**
   * When present, the only ground units that may board.
   *
   * Contract: The cap and the committed count are still computed over all of the seat's ground units.
   * When to use: A campaign lift, which takes only units that cannot walk to the campaign.
   * Expected outcome: Absent leaves every free ground unit eligible.
   * Exceptions: None.
   */
  readonly eligibleUnitIds?: ReadonlySet<string>;
}

/**
 * Builds the best sea force this seat could send right now.
 *
 * Purpose: Raids and campaign lifts choose their ports, units, and ships with one search.
 * When to use: When the seat has a free slot and needs to know what it could sail. Pass the terrain built from the full unit list so a hidden defender still blocks a ship. Pass `eligibleUnitIds` to limit which ground units may board.
 * Expected outcome: The force at the port that carries the most units, ties by fewer steps, then lower port id. Null, after a debug log of the reason, when there is no free ship, fewer than two eligible units, no room under the cap, no room under the raid limit (reason `raid share`, only when `groundShare.reserveForCampaignLift` is true), or no port that can muster a force.
 * Exceptions: None.
 */
export function buildSeaLiftForce(args: SeaLiftForceArgs): SeaLiftForce | null {
  const own = args.state.units.filter((unit) => unit.player === args.seatId);
  const busy = new Set<string>();
  for (const operation of args.active) {
    for (const unitId of operation.unitIds) busy.add(unitId);
    for (const carrierId of operation.carrierIds) busy.add(carrierId);
  }
  const freeShips = own
    .filter(
      (unit) =>
        unit.unitType === 'naval' &&
        !busy.has(unit.id) &&
        !args.protectedUnitIds.has(unit.id) &&
        !args.state.units.some((cargo) => cargo.embarkedOnCarrierUnitId === unit.id) &&
        args.terrain.enemyUnitsWithin(unit.h3Index, getRange('naval')) === 0
    )
    .sort((left, right) => compareCodeUnits(left.id, right.id));
  if (freeShips.length === 0) return noForce(args.seatId, 'no free ship');
  const available = own.filter(
    (unit) =>
      isGroundUnit(unit) &&
      !unit.embarkedOnCarrierUnitId &&
      !busy.has(unit.id) &&
      !args.protectedUnitIds.has(unit.id) &&
      (args.eligibleUnitIds === undefined || args.eligibleUnitIds.has(unit.id))
  );
  if (available.length < OPERATION_MIN_GROUND_UNITS) return noForce(args.seatId, 'too few ground units');
  const groundUnits = own.filter(isGroundUnit);
  const committedCount = groundUnits.filter((unit) => unit.embarkedOnCarrierUnitId != null || busy.has(unit.id)).length;
  const wholeCap = liftGroundCap({
    groundUnitCount: groundUnits.length,
    committedCount,
    hasCampaignPlan: args.groundShare.hasCampaignPlan,
    campaignShare: args.groundShare.campaignShare,
  });
  const raidUnitIds = new Set(args.active.filter((operation) => !isCampaignLift(operation)).flatMap((operation) => operation.unitIds));
  const raidCommittedCount =
    args.groundShare.reserveForCampaignLift === true ? groundUnits.filter((unit) => raidUnitIds.has(unit.id)).length : null;
  const raidRoom =
    raidCommittedCount === null
      ? null
      : liftRaidRoom({
          groundUnitCount: groundUnits.length,
          raidCommittedCount,
          hasCampaignPlan: args.groundShare.hasCampaignPlan,
          campaignShare: args.groundShare.campaignShare,
        });
  const counts = { groundUnitCount: groundUnits.length, committedCount, raidCommittedCount, wholeCap, raidRoom };
  if (wholeCap < OPERATION_MIN_GROUND_UNITS) return noForce(args.seatId, 'lift cap', counts);
  const cap = raidRoom === null ? wholeCap : Math.min(wholeCap, raidRoom);
  if (cap < OPERATION_MIN_GROUND_UNITS) return noForce(args.seatId, 'raid share', counts);
  const hexSet = new Set(args.state.hexes.map((hex) => hex.h3Index));
  const controlByHex = new Map((args.state.strategicControl ?? []).map((row) => [row.h3Index, row.controllerPlayerId]));
  const seaportByHex = new Map((args.state.strategicInfrastructure ?? []).map((row) => [row.h3Index, row.seaportCount]));
  const fromTroops = getLandStepDistances({
    originH3s: available.map((unit) => unit.h3Index),
    hexSet,
    data: args.landMass,
    maxDepth: OPERATION_MUSTER_MAX_LAND_STEPS,
  });
  const ports = args.state.hexes
    .map((hex) => hex.h3Index)
    .filter(
      (h3Index) =>
        controlByHex.get(h3Index) === args.seatId &&
        (seaportByHex.get(h3Index) ?? 0) > 0 &&
        args.terrain.embarkLegal(h3Index) &&
        args.terrain.shipCanEnter(h3Index) &&
        fromTroops.has(h3Index)
    )
    .sort((left, right) => {
      const stepDelta = (fromTroops.get(left) ?? 0) - (fromTroops.get(right) ?? 0);
      if (stepDelta !== 0) return stepDelta;
      return compareCodeUnits(left, right);
    })
    .slice(0, OPERATION_MUSTER_CANDIDATE_LIMIT);
  const forces = ports
    .map((port) =>
      forceAtPort({
        port,
        available,
        freeShips,
        cap,
        hexSet,
        landMass: args.landMass,
        terrain: args.terrain,
      })
    )
    .filter((force): force is SeaLiftForce => force !== null)
    .sort((left, right) => {
      if (left.units.length !== right.units.length) return right.units.length - left.units.length;
      if (left.totalSteps !== right.totalSteps) return left.totalSteps - right.totalSteps;
      return compareCodeUnits(left.port, right.port);
    });
  const force = forces[0];
  if (!force) return noForce(args.seatId, 'no port force');
  logDebug('seaOperationCandidates buildSeaLiftForce', {
    seatId: args.seatId,
    port: force.port,
    unitCount: force.units.length,
    shipCount: force.ships.length,
    limitedToEligible: args.eligibleUnitIds !== undefined,
  });
  return force;
}

/**
 * Lists the sea landings this seat could launch.
 *
 * Purpose: One search produces the engine's launch and, later, the commander's menu.
 * When to use: When the seat has a free slot. Pass the terrain built from the full unit list so a hidden defender still blocks a city. Ids in `protectedUnitIds`, ground units and ships, are not chosen.
 * Expected outcome: Clear cities first, then the rest, each in rank order. Empty when there is no free ship, fewer than two available units, or no reachable city. While `reserveForCampaignLift` is true, the force is sized to the raid limit, and the list is empty when that leaves fewer than two units. At most `OPERATION_MENU_SIZE` rows, after testing at most `OPERATION_OBJECTIVE_TEST_LIMIT` cities. `onlyObjectiveH3` tests that one city, clear or not, and skips both caps. Each city's landing is the one with the shortest `arrivalSailTurns` from the muster port.
 * Exceptions: None.
 */
export function listSeaOperationCandidates(args: {
  readonly state: GameStateSnapshot;
  readonly seatId: string;
  readonly landMass: LandMassByH3;
  readonly terrain: LiftTerrain;
  readonly active: readonly Operation[];
  readonly protectedUnitIds: ReadonlySet<string>;
  readonly hasCampaignPlan: boolean;
  readonly onlyObjectiveH3?: string;
  /**
   * The seat's posture settings.
   *
   * Contract: Absent leaves the lift cap on the two constants. Present passes `liftGroundShare`.
   * When to use: `operationCandidatesForSeat` passes the seat's row. Tests omit it.
   * Expected outcome: A maritime seat may lift half its ground units during a campaign. Other callers are unchanged.
   * Exceptions: None.
   */
  readonly settings?: PostureSettings;
  /**
   * Whether a new raid must leave part of the lift share for campaign lifts.
   *
   * Contract: True while `campaignLiftReserveApplies` holds for the seat. Absent or false keeps the whole cap.
   * When to use: `operationCandidatesForSeat` computes it once per search. Tests omit it.
   * Expected outcome: Passed to `buildSeaLiftForce` as `groundShare.reserveForCampaignLift`.
   * Exceptions: None.
   */
  readonly reserveForCampaignLift?: boolean;
}): OperationCandidate[] {
  const finish = (candidates: readonly OperationCandidate[]): OperationCandidate[] => {
    logDebug('seaOperationCandidates listSeaOperationCandidates', {
      seatId: args.seatId,
      candidateCount: candidates.length,
      routeChecks: args.terrain.routeChecks(),
    });
    return [...candidates];
  };
  const force = buildSeaLiftForce({
    state: args.state,
    seatId: args.seatId,
    landMass: args.landMass,
    terrain: args.terrain,
    active: args.active,
    protectedUnitIds: args.protectedUnitIds,
    groundShare: {
      hasCampaignPlan: args.hasCampaignPlan,
      campaignShare: args.settings?.liftGroundShare,
      reserveForCampaignLift: args.reserveForCampaignLift === true,
    },
  });
  if (force === null) return finish([]);
  const ranked = rankLiftCities(listKnownEnemyCities(args.state, args.seatId));
  const named = args.onlyObjectiveH3;
  const pool = named === undefined ? ranked : ranked.filter((city) => city.h3Index === named);
  const clearIds = new Set(
    pool.filter((city) => args.terrain.enemyUnitsWithin(city.h3Index, LIFT_OBJECTIVE_CLEAR_RADIUS) === 0).map((city) => city.h3Index)
  );
  const ordered = named === undefined
    ? [...pool.filter((city) => clearIds.has(city.h3Index)), ...pool.filter((city) => !clearIds.has(city.h3Index))]
    : pool;
  const candidates: OperationCandidate[] = [];
  let tested = 0;
  for (const city of ordered) {
    if (named === undefined && (candidates.length >= OPERATION_MENU_SIZE || tested >= OPERATION_OBJECTIVE_TEST_LIMIT)) break;
    tested += 1;
    let landing: { readonly hex: string; readonly turns: number } | null = null;
    for (const hex of args.terrain.landingHexes(city.h3Index)) {
      const turns = args.terrain.arrivalSailTurns(force.port, hex);
      if (turns === null) continue;
      if (landing === null || turns < landing.turns || (turns === landing.turns && hex < landing.hex)) {
        landing = { hex, turns };
      }
    }
    if (landing === null) continue;
    const etaTurns = force.musterTurns + landing.turns + 1;
    const defenders = args.terrain.enemyUnitsWithin(city.h3Index, LIFT_OBJECTIVE_CLEAR_RADIUS);
    candidates.push({
      method: 'sea',
      objectiveH3: city.h3Index,
      musterH3: force.port,
      landingH3: landing.hex,
      unitIds: force.units.map((unit) => unit.id),
      carrierIds: force.ships.map((ship) => ship.id),
      etaTurns,
      urbanHexCount: city.urbanHexCount,
      inEnemyHome: city.inEnemyHome,
      knownFortifiedCount: city.knownFortifiedCount,
      defenders,
      reinforcers: countObjectiveReinforcers({ state: args.state, seatId: args.seatId, cityH3: city.h3Index, etaTurns }),
      clear: defenders === 0,
    });
  }
  return finish(candidates);
}
