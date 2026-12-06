/**
 * The landings a seat could start, and the campaign cities it could turn to.
 *
 * Purpose: The turn advance and the briefing share one search, including units this tick has already released.
 * When to use: When a slot of either method may still be free, or when the briefing asks for land rows. The caller keeps its own early return when the land mass is missing.
 * Expected outcome: Rows within the menu size, then grouped by the seat's menu order. `overland` with land included is land, sea, air. Empty when every open method has no candidate and land was not asked for, the land mass is missing, or the search throws.
 * Exceptions: A thrown search is logged and returns an empty list.
 */

import type { GameStateSnapshot } from '../gameDb';
import { listUnitsForSnapshot } from '../gameDb';
import { logDebug, logError, logTrace } from '../logger';
import { campaignPlanForState, loadCampaignLandMass } from '../openRouter/campaignObjectiveFlow';
import { GAME_SIZE_MULTIPLIER, parseGameSize } from '../../shared/gameSize';
import { isCampaignLift } from '../../shared/operationPurpose';
import type { Operation, OperationCandidate, OperationChoiceMethod, OperationMethod } from '../../shared/operationTypes';
import type { PostureMenuMethod, PostureSettings } from '../../shared/postureTypes';
import { postureSettingsForSeat } from '../gameDb/postureMemory';
import { listAirOperationCandidates } from './airOperationCandidates';
import { campaignLiftReserveApplies } from './campaignStrandedUnits';
import { listLandOperationCandidates } from './landOperationCandidates';
import { liftProtectedUnitIds } from './liftRules';
import { buildLiftTerrain } from './liftTerrain';
import {
  CAMPAIGN_LIFT_MAX_PER_SIZE,
  OPERATION_MAX_AIR_PER_SIZE,
  OPERATION_MAX_SEA_PER_SIZE,
  OPERATION_MENU_AIR_ROWS,
  OPERATION_MENU_LAND_ROWS,
  OPERATION_MENU_SIZE,
} from './operationRules';
import { listSeaOperationCandidates } from './seaOperationCandidates';

/**
 * How many operations of one method this match allows one seat.
 *
 * Purpose: The launch and the menu stop at the same count for that method.
 * When to use: Before searching, and when the stored operations of that method already fill the match.
 * Expected outcome: The method's per-size cap times the match's size multiplier. Air is also multiplied by `airOperationSlotFactor` when settings are passed. An unknown size uses the small multiplier. Sea is not multiplied.
 * Exceptions: None.
 */
export function operationSlotsForState(
  state: GameStateSnapshot,
  method: OperationMethod,
  settings?: PostureSettings,
): number {
  const perSize = method === 'air' ? OPERATION_MAX_AIR_PER_SIZE : OPERATION_MAX_SEA_PER_SIZE;
  const factor = method === 'air' ? (settings?.airOperationSlotFactor ?? 1) : 1;
  const slots = perSize * GAME_SIZE_MULTIPLIER[parseGameSize(state.gameSize)] * factor;
  logTrace('operationCandidates operationSlotsForState', { gameSize: state.gameSize ?? null, method, slots, factor });
  return slots;
}

/**
 * Land rows, then sea rows, with room left for the air rows that exist.
 *
 * Purpose: The menu stays within `OPERATION_MENU_SIZE`. An omitted land list keeps the sea-then-air cut.
 * When to use: After the searches, when the caller did not name one objective.
 * Expected outcome: Land candidates, then sea candidates cut to the places that remain, then the air candidates.
 * Exceptions: None.
 */
export function operationMenuRows(args: {
  readonly sea: readonly OperationCandidate[];
  readonly air: readonly OperationCandidate[];
  readonly land?: readonly OperationCandidate[];
}): OperationCandidate[] {
  const land = (args.land ?? []).slice(0, OPERATION_MENU_LAND_ROWS);
  const reserved = Math.min(OPERATION_MENU_AIR_ROWS, args.air.length);
  const sea = args.sea.slice(0, Math.max(0, OPERATION_MENU_SIZE - land.length - reserved));
  const rows = [...land, ...sea, ...args.air];
  logTrace('operationCandidates operationMenuRows', { land: land.length, sea: sea.length, air: args.air.length });
  return rows;
}

/**
 * Groups menu rows by the posture's method order.
 *
 * Purpose: The budget cut stays land, then sea, then air. The seat's posture chooses which group is printed first.
 * When to use: After `operationMenuRows`, when the caller did not name one objective.
 * Expected outcome: Rows of the first method, then the next, skipping a method with no row. Order within a method is unchanged.
 * Exceptions: None.
 */
function rowsInMenuOrder(
  rows: readonly OperationCandidate[],
  order: readonly PostureMenuMethod[],
): OperationCandidate[] {
  return order.flatMap((method) => rows.filter((row) => row.method === method));
}

/**
 * Whether this method still has a free slot.
 *
 * Purpose: A full sea slot must not skip the air search, and a full air slot must not skip the sea search. A campaign lift fills a slot of its own, not this one.
 * When to use: Before each method's search. Pass the seat's posture so an air factor raises the air slot.
 * Expected outcome: True when the stored operations of that method, not counting campaign lifts, are fewer than its slots.
 * Exceptions: None.
 */
export function methodHasRoom(
  state: GameStateSnapshot,
  active: readonly Operation[],
  method: OperationMethod,
  settings: PostureSettings,
): boolean {
  const running = active.filter((operation) => operation.method === method && !isCampaignLift(operation)).length;
  return running < operationSlotsForState(state, method, settings);
}

/**
 * How many campaign lifts this match allows one seat.
 *
 * Purpose: The campaign lift check and the briefing stop at the same count.
 * When to use: Before the engine looks for a campaign lift to launch.
 * Expected outcome: `CAMPAIGN_LIFT_MAX_PER_SIZE` times the match's size multiplier. An unknown size uses the small multiplier.
 * Exceptions: None.
 */
export function campaignLiftSlotsForState(state: GameStateSnapshot): number {
  const slots = CAMPAIGN_LIFT_MAX_PER_SIZE * GAME_SIZE_MULTIPLIER[parseGameSize(state.gameSize)];
  logTrace('operationCandidates campaignLiftSlotsForState', { gameSize: state.gameSize ?? null, slots });
  return slots;
}

/**
 * Whether the seat may run one more campaign lift.
 *
 * Purpose: Campaign lifts have a slot of their own, apart from raids.
 * When to use: Before the engine builds a campaign lift.
 * Expected outcome: True when the stored campaign lifts are fewer than the campaign lift slots.
 * Exceptions: None.
 */
export function campaignLiftHasRoom(state: GameStateSnapshot, active: readonly Operation[]): boolean {
  const running = active.filter((operation) => isCampaignLift(operation)).length;
  return running < campaignLiftSlotsForState(state);
}

/**
 * Lists the landings this seat could add.
 *
 * Purpose: One list feeds the engine's window and the commander's table.
 * When to use: Pass the operations still running and the units released earlier in this tick. Omit `withheldIds` when none were released. Pass `only` to test one named city. Pass `includeLand` for the commander's menu.
 * Expected outcome: The menu rows, or the named method's rows. While the campaign has stranded ground units (`campaignLiftReserveApplies`), the sea rows are sized to the raid limit, so a raid cannot take the lift share campaign lifts need. A named land city is that one campaign row. Empty when the requested method's slots are full and land was not asked for, the land mass is missing, or the search throws.
 * Exceptions: None. A thrown error is logged and returns an empty list.
 */
export function operationCandidatesForSeat(args: {
  readonly state: GameStateSnapshot;
  readonly seatId: string;
  readonly active: readonly Operation[];
  readonly withheldIds?: ReadonlySet<string>;
  readonly includeLand?: boolean;
  readonly only?: { readonly objectiveH3: string; readonly method: OperationChoiceMethod };
}): OperationCandidate[] {
  logTrace('operationCandidates operationCandidatesForSeat', {
    seatId: args.seatId,
    active: args.active.length,
    withheld: args.withheldIds?.size ?? 0,
    includeLand: args.includeLand === true,
    only: args.only?.method ?? null,
  });
  try {
    const settings = postureSettingsForSeat(args.seatId);
    const onlyLand = args.only?.method === 'land';
    const includeLand = args.includeLand === true && args.only === undefined;
    const seaOpen = methodHasRoom(args.state, args.active, 'sea', settings);
    const airOpen = methodHasRoom(args.state, args.active, 'air', settings);
    const searchSea = args.only === undefined ? seaOpen : args.only.method === 'sea' && seaOpen;
    const searchAir = args.only === undefined ? airOpen : args.only.method === 'air' && airOpen;
    if (!searchSea && !searchAir && !includeLand && !onlyLand) {
      logDebug('operationCandidates operationCandidatesForSeat', { seatId: args.seatId, skipped: 'slots' });
      return [];
    }
    const units = searchSea || searchAir ? listUnitsForSnapshot() : args.state.units;
    if (!searchSea && !includeLand && !onlyLand && !units.some((unit) => unit.player === args.seatId && unit.unitType === 'air')) {
      logDebug('operationCandidates operationCandidatesForSeat', { seatId: args.seatId, skipped: 'units' });
      return [];
    }
    const landMass = loadCampaignLandMass(args.seatId);
    if (landMass === null) {
      logDebug('operationCandidates operationCandidatesForSeat', { seatId: args.seatId, skipped: 'terrain' });
      return [];
    }
    const seen: GameStateSnapshot = { ...args.state, units };
    const terrain = buildLiftTerrain({ state: searchSea || searchAir ? seen : args.state, seatId: args.seatId, landMass });
    const landTerrain = includeLand || onlyLand
      ? buildLiftTerrain({ state: args.state, seatId: args.seatId, landMass })
      : terrain;
    const plan = campaignPlanForState(args.state);
    const protectedUnitIds = liftProtectedUnitIds({
      state: seen,
      seatId: args.seatId,
      terrain,
      defenderUnitIds: plan?.defenderUnitIds ?? [],
      withheldIds: args.withheldIds ?? new Set<string>(),
    });
    const onlyObjectiveH3 = args.only?.objectiveH3;
    const reserveForCampaignLift =
      searchSea && campaignLiftReserveApplies({ state: seen, seatId: args.seatId, landMass, active: args.active, protectedUnitIds });
    const land = includeLand || onlyLand
      ? listLandOperationCandidates({
          state: args.state,
          seatId: args.seatId,
          landMass,
          terrain: landTerrain,
          onlyObjectiveH3: onlyLand ? onlyObjectiveH3 : undefined,
        })
      : [];
    if (onlyLand) return land;
    const sea = searchSea
      ? listSeaOperationCandidates({
          state: seen,
          seatId: args.seatId,
          landMass,
          terrain,
          active: args.active,
          protectedUnitIds,
          hasCampaignPlan: plan !== null,
          onlyObjectiveH3: args.only?.method === 'sea' ? onlyObjectiveH3 : undefined,
          settings,
          reserveForCampaignLift,
        })
      : [];
    const air = searchAir
      ? listAirOperationCandidates({
          state: seen,
          seatId: args.seatId,
          landMass,
          terrain,
          active: args.active,
          protectedUnitIds,
          onlyObjectiveH3: args.only?.method === 'air' ? onlyObjectiveH3 : undefined,
        })
      : [];
    if (args.only !== undefined) return args.only.method === 'air' ? air : sea;
    return rowsInMenuOrder(operationMenuRows({ land: includeLand ? land : [], sea, air }), settings.menuMethodOrder);
  } catch (err) {
    logError('operationCandidates operationCandidatesForSeat failed', { seatId: args.seatId }, err);
    return [];
  }
}
