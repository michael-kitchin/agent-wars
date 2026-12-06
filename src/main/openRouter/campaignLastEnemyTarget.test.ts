/**
 * The campaign target when only one enemy is left: which home it aims at and which city stages the march.
 * Run with: node dist/main/openRouter/campaignLastEnemyTarget.test.js
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameStateSnapshot } from '../gameDb';
import {
  chooseLastEnemyCampaignTarget,
  lastEnemyHomeCityInReach,
  lastEnemyHomeHexesForState,
} from './campaignLastEnemyTarget';
import { CAMPAIGN_MAX_SEA_STEPS } from './campaignSeaConstants';
import { CAMPAIGN_MAX_LAND_STEPS, chooseCampaignTarget, type CampaignCity } from './campaignTargetSelection';

/**
 * King-move distance on an `x:y` grid, standing in for H3 hops.
 *
 * Purpose: These cases do not need a real H3 grid.
 * When to use: The hop distance passed to the choice.
 * Expected outcome: The Chebyshev distance.
 * Exceptions: None.
 */
const hop = (a: string, b: string): number => {
  const [ax, ay] = a.split(':').map(Number);
  const [bx, by] = b.split(':').map(Number);
  return Math.max(Math.abs(ax! - bx!), Math.abs(ay! - by!));
};

/**
 * The last enemy's home.
 *
 * Purpose: Every case measures hops to these two hexes.
 * When to use: The `lastEnemyHomeHexes` argument.
 * Expected outcome: Two hexes at the right edge of the grid.
 * Exceptions: None.
 */
const HOME = ['20:0', '21:0'];

/**
 * One enemy city row.
 *
 * Purpose: The cases name only the hex, the urban count, and whether the hex is in the enemy's home.
 * When to use: Every case below.
 * Expected outcome: A candidate city held by its home side when it is in the home, with no finishing weight and no forts.
 * Exceptions: None.
 */
function city(h3Index: string, urbanHexCount: number, inEnemyHome = false): CampaignCity {
  return { h3Index, urbanHexCount, ownerSeatId: 'a2', inEnemyHome, heldByHomeSide: inEnemyHome, ownerNearKnockout: false, knownFortifiedCount: 0 };
}

/**
 * Runs the choice with the usual grid hop distance.
 *
 * Purpose: Every case passes cities, land steps, and sea steps.
 * When to use: The assertion line of each case.
 * Expected outcome: The result of `chooseLastEnemyCampaignTarget`.
 * Exceptions: None.
 */
function choose(args: {
  readonly cities: readonly CampaignCity[];
  readonly land: ReadonlyMap<string, number>;
  readonly sea?: ReadonlyMap<string, number>;
  readonly home?: readonly string[] | null;
  readonly hopDistance?: (a: string, b: string) => number | null;
}): string | null {
  return chooseLastEnemyCampaignTarget({
    cities: args.cities,
    landStepsFromForce: args.land,
    seaStepsByH3: args.sea ?? new Map(),
    lastEnemyHomeHexes: args.home === undefined ? HOME : args.home,
    hopDistance: args.hopDistance ?? hop,
  });
}

test('with no last enemy the choice is the usual one', () => {
  const cities = [city('9:0', 50), city('15:0', 5)];
  const land = new Map([['9:0', 2], ['15:0', 10]]);
  assert.equal(choose({ cities, land, home: null }), chooseCampaignTarget(cities, land, new Map()));
  assert.equal(choose({ cities, land, home: null }), '9:0');
});

test('with a home city in reach the usual score decides', () => {
  const cities = [city('20:0', 5, true), city('5:0', 100)];
  const land = new Map([['20:0', 11], ['5:0', 1]]);
  assert.equal(choose({ cities, land }), chooseCampaignTarget(cities, land, new Map()));
  assert.equal(choose({ cities, land }), '5:0');
});

test('with no home city in reach the city nearest the home is chosen', () => {
  const cities = [city('20:0', 5, true), city('15:0', 5), city('9:0', 50)];
  const land = new Map([['15:0', 10], ['9:0', 2]]);
  assert.equal(choose({ cities, land }), '15:0');
});

test('equal hops to the home go to the better score', () => {
  const cities = [city('15:0', 5), city('15:3', 20)];
  const land = new Map([['15:0', 10], ['15:3', 10]]);
  assert.equal(choose({ cities, land }), '15:3');
});

test('a city beyond both reach limits is not a stage', () => {
  const cities = [city('19:0', 5), city('15:0', 5)];
  const land = new Map([['19:0', CAMPAIGN_MAX_LAND_STEPS + 1], ['15:0', 10]]);
  const beyond = new Map([['19:0', CAMPAIGN_MAX_SEA_STEPS + 1]]);
  assert.equal(choose({ cities, land, sea: beyond }), '15:0');
  const within = new Map([['19:0', CAMPAIGN_MAX_SEA_STEPS]]);
  assert.equal(choose({ cities, land, sea: within }), '19:0');
});

test('a city the hop distance cannot measure is skipped', () => {
  const cities = [city('19:0', 5), city('15:0', 5)];
  const land = new Map([['19:0', 5], ['15:0', 10]]);
  const unmeasurable = (a: string, b: string): number | null => (a === '19:0' ? null : hop(a, b));
  assert.equal(choose({ cities, land, hopDistance: unmeasurable }), '15:0');
});

test('with no hop measurable from any city in reach the usual choice decides', () => {
  const cities = [city('19:0', 5), city('9:0', 50)];
  const land = new Map([['19:0', 10], ['9:0', 2]]);
  assert.equal(choose({ cities, land, hopDistance: () => null }), '9:0');
});

test('no city in reach gives no target', () => {
  assert.equal(choose({ cities: [city('15:0', 5), city('20:0', 5, true)], land: new Map() }), null);
});

test('a home city is in reach only when the rule is on', () => {
  const cities = [city('20:0', 5, true), city('15:0', 5)];
  const reach = (land: ReadonlyMap<string, number>, home: readonly string[] | null): boolean =>
    lastEnemyHomeCityInReach({ cities, landStepsFromForce: land, seaStepsByH3: new Map(), lastEnemyHomeHexes: home });
  assert.equal(reach(new Map([['20:0', 11]]), HOME), true);
  assert.equal(reach(new Map([['15:0', 3]]), HOME), false);
  assert.equal(reach(new Map([['20:0', 11]]), null), false);
});

test("the last enemy's home comes from the roster and the rule", () => {
  const stateWith = (parts: {
    readonly seats: readonly { readonly seatId: string; readonly outTurn: number | null }[];
    readonly homes?: Readonly<Record<string, readonly string[]>>;
    readonly victory?: { readonly rule: string; readonly turnLimit: number | null };
  }): GameStateSnapshot =>
    ({
      seats: parts.seats,
      homeRegionHexesBySeat: parts.homes ?? { a2: ['20:0'], a3: ['30:0'] },
      ...(parts.victory === undefined ? {} : { victory: parts.victory }),
    }) as unknown as GameStateSnapshot;
  const viewer = { seatId: 'a1', outTurn: null };
  const enemy = { seatId: 'a2', outTurn: null };
  assert.deepEqual(lastEnemyHomeHexesForState(stateWith({ seats: [viewer, enemy] }), 'a1'), ['20:0']);
  const second = { seatId: 'a3', outTurn: null };
  assert.equal(lastEnemyHomeHexesForState(stateWith({ seats: [viewer, enemy, second] }), 'a1'), null);
  const out = { seatId: 'a3', outTurn: 40 };
  assert.deepEqual(lastEnemyHomeHexesForState(stateWith({ seats: [viewer, enemy, out] }), 'a1'), ['20:0']);
  const cityHexes = { rule: 'most_city_hexes_at_turn_limit', turnLimit: 50 };
  assert.equal(lastEnemyHomeHexesForState(stateWith({ seats: [viewer, enemy], victory: cityHexes }), 'a1'), null);
  assert.equal(lastEnemyHomeHexesForState(stateWith({ seats: [viewer, enemy], homes: { a2: [] } }), 'a1'), null);
});
