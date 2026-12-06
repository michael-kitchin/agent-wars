/**
 * Finds the ground units a campaign lift may carry, and whether the campaign needs room for its lifts.
 *
 * Purpose: One definition of the units that cannot walk to the campaign, shared by the campaign lift launch and the raid search, so the two never disagree about when the campaign needs the lift share.
 * When to use: `campaignLiftForSeat` asks for the units a lift may carry. `operationCandidatesForSeat` asks whether to hold a raid to part of the lift share.
 * Expected outcome: Sets and flags computed from the snapshot and the stored campaign objective. Nothing is written.
 * Exceptions: None.
 */

import type { GameStateSnapshot } from '../gameDb';
import { dbGetOne } from '../gameDb';
import { readCampaignObjectives } from '../gameDb/campaignObjectiveMemory';
import { getLandStepDistances, type LandMassByH3 } from '../../shared/landTraversalStrategic';
import { isLandUnitType } from '../../shared/landUnitType';
import type { CampaignObjective } from '../../shared/campaignTypes';
import type { Operation } from '../../shared/operationTypes';
import { logDebug } from '../logger';
import { cityHeldByPactPartner } from '../openRouter/campaignPactPartners';
import { campaignWaypoint, CAMPAIGN_REACH_LIMIT_STEPS } from '../openRouter/campaignRules';
import { CAMPAIGN_LIFT_CANCEL_COOLDOWN_TURNS } from '../openRouter/campaignSeaConstants';
import { OPERATION_MIN_GROUND_UNITS } from './operationRules';

/**
 * Says why a stored campaign objective holds every campaign lift back, if it does.
 *
 * Purpose: The lift launch and the raid reserve must agree on when a campaign lift cannot go for the objective itself.
 * When to use: Before launching a lift, and before reserving room for one. Pass the seat's stored objective.
 * Expected outcome: `'engine target held by a pact partner'` when the engine picked the target and a pact partner holds it, `'cancelled lift cooldown'` when the commander cancelled a campaign lift for it fewer than `CAMPAIGN_LIFT_CANCEL_COOLDOWN_TURNS` turns ago, otherwise null.
 * Exceptions: None.
 */
export function campaignLiftObjectiveBlock(args: {
  /**
   * The snapshot to read.
   *
   * Contract: The full snapshot, so fog does not hide the seat's own units.
   * When to use: Every call.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly state: GameStateSnapshot;
  /**
   * The seat the check is for.
   *
   * Contract: An AI seat id.
   * When to use: Every call.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly seatId: string;
  /**
   * The seat's stored campaign objective.
   *
   * Contract: As read from `readCampaignObjectives`.
   * When to use: Every call.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly objective: CampaignObjective;
}): string | null {
  const { state, seatId, objective } = args;
  let blocked: string | null = null;
  if (objective.source === 'engine' && cityHeldByPactPartner(state, seatId, objective.targetH3)) {
    blocked = 'engine target held by a pact partner';
  } else if (
    objective.liftCancelledTurn !== undefined &&
    state.turnNumber - objective.liftCancelledTurn < CAMPAIGN_LIFT_CANCEL_COOLDOWN_TURNS
  ) {
    blocked = 'cancelled lift cooldown';
  }
  logDebug('campaignStrandedUnits campaignLiftObjectiveBlock', { seatId, blocked });
  return blocked;
}

/**
 * Lists the seat's ground units that a campaign lift could carry.
 *
 * Purpose: These are the units that cannot walk to the campaign waypoint and are free to board.
 * When to use: By the campaign lift launch to pick its force, and by `campaignLiftReserveApplies` to count them.
 * Expected outcome: The ids of the seat's ground units that are not aboard a ship, not in a unit or carrier id of `active`, not in `protectedUnitIds`, and not within `CAMPAIGN_REACH_LIMIT_STEPS` land steps of the campaign waypoint.
 * Exceptions: None.
 */
export function campaignStrandedUnitIds(args: {
  /**
   * The snapshot to read.
   *
   * Contract: The full snapshot, so fog does not hide the seat's own units.
   * When to use: Every call.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly state: GameStateSnapshot;
  /**
   * The seat the check is for.
   *
   * Contract: An AI seat id.
   * When to use: Every call.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly seatId: string;
  /**
   * Land-mass data for the land-step search.
   *
   * Contract: The data the campaign uses for land steps.
   * When to use: Every call.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly landMass: LandMassByH3;
  /**
   * The seat's stored campaign objective.
   *
   * Contract: As read from `readCampaignObjectives`.
   * When to use: Every call.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly objective: CampaignObjective;
  /**
   * The seat's stored operations.
   *
   * Contract: Every operation still stored for the seat.
   * When to use: Every call.
   * Expected outcome: Read only. Their units and ships are busy.
   * Exceptions: None.
   */
  readonly active: readonly Operation[];
  /**
   * Units that must stay where they are.
   *
   * Contract: Home defenders and units in contact, as `liftProtectedUnitIds` gives them.
   * When to use: Every call.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly protectedUnitIds: ReadonlySet<string>;
}): ReadonlySet<string> {
  const { state, seatId, landMass, objective, active, protectedUnitIds } = args;
  const hexSet = new Set(state.hexes.map((hex) => hex.h3Index));
  const fromWaypoint = getLandStepDistances({
    originH3s: [campaignWaypoint(objective)],
    hexSet,
    data: landMass,
    maxDepth: CAMPAIGN_REACH_LIMIT_STEPS,
  });
  const busy = new Set(active.flatMap((operation) => [...operation.unitIds, ...operation.carrierIds]));
  const stranded = new Set(
    state.units
      .filter(
        (unit) =>
          unit.player === seatId &&
          isLandUnitType(unit.unitType) &&
          !unit.embarkedOnCarrierUnitId &&
          !busy.has(unit.id) &&
          !protectedUnitIds.has(unit.id) &&
          !fromWaypoint.has(unit.h3Index),
      )
      .map((unit) => unit.id),
  );
  logDebug('campaignStrandedUnits campaignStrandedUnitIds', { seatId, strandedCount: stranded.size });
  return stranded;
}

/**
 * Says whether a new sea raid must leave part of the lift share for campaign lifts.
 *
 * Purpose: A campaign that has ground units it can only carry by ship needs lift share that raids have not taken.
 * When to use: In the raid search, once per search, before sizing a raid.
 * Expected outcome: True when the seat has a stored campaign objective, `campaignLiftObjectiveBlock` finds no reason to hold lifts back, and at least `OPERATION_MIN_GROUND_UNITS` ground units are stranded. False otherwise. A full lift slot or a missing ship does not make it false, because that is a passing state.
 * Exceptions: None.
 */
export function campaignLiftReserveApplies(args: {
  /**
   * The snapshot to read.
   *
   * Contract: The full snapshot, so fog does not hide the seat's own units.
   * When to use: Every call.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly state: GameStateSnapshot;
  /**
   * The seat the check is for.
   *
   * Contract: An AI seat id.
   * When to use: Every call.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly seatId: string;
  /**
   * Land-mass data for the land-step search.
   *
   * Contract: The data the campaign uses for land steps.
   * When to use: Every call.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly landMass: LandMassByH3;
  /**
   * The seat's stored operations.
   *
   * Contract: Every operation still stored for the seat.
   * When to use: Every call.
   * Expected outcome: Read only. Their units and ships are busy.
   * Exceptions: None.
   */
  readonly active: readonly Operation[];
  /**
   * Units that must stay where they are.
   *
   * Contract: Home defenders and units in contact, as `liftProtectedUnitIds` gives them.
   * When to use: Every call.
   * Expected outcome: Read only.
   * Exceptions: None.
   */
  readonly protectedUnitIds: ReadonlySet<string>;
}): boolean {
  const objective = readCampaignObjectives({ getOne: dbGetOne }).get(args.seatId);
  if (objective === undefined) {
    logDebug('campaignStrandedUnits campaignLiftReserveApplies', { seatId: args.seatId, reserve: false, skipped: 'no objective' });
    return false;
  }
  const blocked = campaignLiftObjectiveBlock({ state: args.state, seatId: args.seatId, objective });
  if (blocked !== null) {
    logDebug('campaignStrandedUnits campaignLiftReserveApplies', { seatId: args.seatId, reserve: false, blocked });
    return false;
  }
  const strandedCount = campaignStrandedUnitIds({ ...args, objective }).size;
  const reserve = strandedCount >= OPERATION_MIN_GROUND_UNITS;
  logDebug('campaignStrandedUnits campaignLiftReserveApplies', { seatId: args.seatId, reserve, strandedCount });
  return reserve;
}
