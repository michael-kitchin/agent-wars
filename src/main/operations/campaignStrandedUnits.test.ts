/**
 * Contracts for the units a campaign lift may carry and for the raid reserve.
 *
 * Purpose: The campaign lift launch and the raid search must agree on which ground units cannot walk to the campaign and when the campaign needs room for its lifts.
 * When to use: After changes to `campaignStrandedUnits`.
 * Expected outcome: Process exit 0.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gridDisk, latLngToCell } from 'h3-js';
import type { CampaignObjective } from '../../shared/campaignTypes';
import { STRATEGIC_LAND_MAX_WATER_PCT, type LandMassByH3 } from '../../shared/landTraversalStrategic';
import type { Operation } from '../../shared/operationTypes';
import type { GameStateSnapshot } from '../gameDb';
import { dbGetOne, dbRun } from '../gameDb';
import { writeCampaignObjectiveForSeat } from '../gameDb/campaignObjectiveMemory';
import { CAMPAIGN_LIFT_CANCEL_COOLDOWN_TURNS } from '../openRouter/campaignSeaConstants';
import { withTempGameDb } from '../testSupport/withTempGameDb';
import { campaignLiftReserveApplies, campaignStrandedUnitIds } from './campaignStrandedUnits';

const SEAT = 'opponent';
const TURN = 20;

/**
 * Two separate pieces of land, one holding the home unit and one holding the units abroad.
 *
 * Purpose: A unit abroad cannot walk to a target at home, so it is a stranded unit.
 * When to use: At the start of each case, so no case changes another's units.
 * Expected outcome: A snapshot, its land-mass records, the two centre hexes, and a commander objective on a home hex. Home units are `inf-home`. Units abroad are `inf-abroad-1`, `inf-abroad-2`, and `arm-abroad`. `ship-1` is a ship abroad.
 * Exceptions: Throws when the two pieces of land touch.
 */
function twoLands(): {
  readonly state: GameStateSnapshot;
  readonly landMass: LandMassByH3;
  readonly home: string;
  readonly abroad: string;
  readonly objective: CampaignObjective;
} {
  const home = latLngToCell(0, 0, 1);
  const abroad = latLngToCell(0, 60, 1);
  const homeDisk = gridDisk(home, 1);
  const abroadDisk = gridDisk(abroad, 1);
  assert.equal(homeDisk.some((hex) => abroadDisk.includes(hex)), false, 'the two pieces of land must not touch');
  const all = [...homeDisk, ...abroadDisk];
  const armorHex = abroadDisk.find((hex) => hex !== abroad)!;
  const state = {
    hexes: all.map((h3Index) => ({ h3Index, terrain: 'land', terrainKind: 'plains' })),
    units: [
      { id: 'inf-home', player: SEAT, unitType: 'infantry', h3Index: home },
      { id: 'inf-abroad-1', player: SEAT, unitType: 'infantry', h3Index: abroad },
      { id: 'inf-abroad-2', player: SEAT, unitType: 'infantry', h3Index: abroad },
      { id: 'arm-abroad', player: SEAT, unitType: 'armor', h3Index: armorHex },
      { id: 'ship-1', player: SEAT, unitType: 'naval', h3Index: abroad },
    ],
    phase: 'planning',
    turnNumber: TURN,
    pendingOrders: [],
    playerPerspective: SEAT,
    seats: [
      { seatId: 'human', outTurn: null },
      { seatId: SEAT, outTurn: null },
    ],
    strategicInfrastructure: [],
    strategicControl: [],
  } as unknown as GameStateSnapshot;
  const landMass: LandMassByH3 = new Map(
    all.map((h3Index) => [h3Index, { h3Index, waterPct: STRATEGIC_LAND_MAX_WATER_PCT - 1, continentIds: [1], islandIds: [] }]),
  );
  const target = homeDisk.find((hex) => hex !== home)!;
  const objective: CampaignObjective = { targetH3: target, stagingH3: null, phase: 'assault', source: 'commander', chosenTurn: 1 };
  return { state, landMass, home, abroad, objective };
}

/**
 * A stored sea operation that names the given units.
 *
 * Purpose: A unit named in a running operation is not free to board.
 * When to use: As the `active` list of a case.
 * Expected outcome: A raid in its muster phase that names `unitIds`.
 * Exceptions: None.
 */
function operationNaming(unitIds: readonly string[]): Operation {
  return {
    id: 'opponent-op1',
    method: 'sea',
    objectiveH3: 'not-a-city',
    musterH3: 'not-a-port',
    landingH3: null,
    unitIds,
    carrierIds: [],
    phase: 'muster',
    source: 'engine',
    launchedTurn: 1,
    phaseTurn: 1,
  };
}

/**
 * Stores a campaign objective for the test seat.
 *
 * Purpose: `campaignLiftReserveApplies` reads the stored objective.
 * When to use: Inside `withTempGameDb`.
 * Expected outcome: The seat's stored objective is `objective`.
 * Exceptions: None.
 */
function store(objective: CampaignObjective): void {
  writeCampaignObjectiveForSeat({ getOne: dbGetOne, run: dbRun }, SEAT, objective);
}

test('units that cannot walk to the campaign are stranded', () => {
  const { state, landMass, objective } = twoLands();
  const stranded = campaignStrandedUnitIds({
    state,
    seatId: SEAT,
    landMass,
    objective,
    active: [],
    protectedUnitIds: new Set(),
  });
  assert.deepEqual([...stranded].sort(), ['arm-abroad', 'inf-abroad-1', 'inf-abroad-2']);
});

test('a unit aboard, in an operation, or protected is not stranded', () => {
  const { state, landMass, objective } = twoLands();
  const units = state.units.map((unit) => (unit.id === 'inf-abroad-1' ? { ...unit, embarkedOnCarrierUnitId: 'ship-1' } : unit));
  const stranded = campaignStrandedUnitIds({
    state: { ...state, units },
    seatId: SEAT,
    landMass,
    objective,
    active: [operationNaming(['inf-abroad-2'])],
    protectedUnitIds: new Set(['arm-abroad']),
  });
  assert.equal(stranded.size, 0);
});

test('the staging hex is the waypoint while the campaign assembles', () => {
  const { state, landMass, abroad, objective } = twoLands();
  const staging = gridDisk(abroad, 1).find((hex) => hex !== abroad)!;
  const stranded = campaignStrandedUnitIds({
    state,
    seatId: SEAT,
    landMass,
    objective: { ...objective, phase: 'assemble', stagingH3: staging },
    active: [],
    protectedUnitIds: new Set(),
  });
  assert.deepEqual([...stranded], ['inf-home']);
});

test('no stored objective means no reserve', () => {
  withTempGameDb('aw-stranded-none-', () => {
    const { state, landMass } = twoLands();
    assert.equal(campaignLiftReserveApplies({ state, seatId: SEAT, landMass, active: [], protectedUnitIds: new Set() }), false);
  });
});

test('two stranded units reserve room for a campaign lift, one does not', () => {
  withTempGameDb('aw-stranded-reserve-', () => {
    const { state, landMass, objective } = twoLands();
    store(objective);
    const base = { state, seatId: SEAT, landMass, active: [] as readonly Operation[] };
    assert.equal(campaignLiftReserveApplies({ ...base, protectedUnitIds: new Set() }), true);
    assert.equal(campaignLiftReserveApplies({ ...base, protectedUnitIds: new Set(['inf-abroad-2', 'arm-abroad']) }), false);
  });
});

test('a recent lift cancel holds the reserve off', () => {
  withTempGameDb('aw-stranded-cancel-', () => {
    const { state, landMass, objective } = twoLands();
    const base = { state, seatId: SEAT, landMass, active: [] as readonly Operation[], protectedUnitIds: new Set<string>() };
    store({ ...objective, liftCancelledTurn: TURN - 1 });
    assert.equal(campaignLiftReserveApplies(base), false);
    store({ ...objective, liftCancelledTurn: TURN - CAMPAIGN_LIFT_CANCEL_COOLDOWN_TURNS });
    assert.equal(campaignLiftReserveApplies(base), true);
  });
});
