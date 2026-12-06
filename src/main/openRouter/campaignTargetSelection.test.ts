/**
 * Campaign city candidates and the finishing weight.
 * Run with: node dist/main/openRouter/campaignTargetSelection.test.js
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  campaignCityWeight,
  campaignLandForce,
  chooseCampaignTarget,
  forceLandSteps,
  forceLandStepsByCity,
  knownCampaignCities,
  type CampaignCity,
} from './campaignTargetSelection';

/**
 * Builds a campaign city for the weight and ranking cases.
 *
 * Purpose: Each case sets only the fields that decide the weight.
 * When to use: The weight and ranking cases below.
 * Expected outcome: An a2-held city with no known forts.
 * Exceptions: None.
 */
function city(h3Index: string, urbanHexCount: number, heldByHomeSide: boolean, ownerNearKnockout: boolean): CampaignCity {
  return { h3Index, urbanHexCount, ownerSeatId: 'a2', inEnemyHome: heldByHomeSide, heldByHomeSide, ownerNearKnockout, knownFortifiedCount: 0 };
}

/**
 * Builds the candidate list for explored hexes with the given controllers and homes.
 *
 * Purpose: The ownership cases vary controllers, homes, and exempt seats.
 * When to use: The ownership cases below.
 * Expected outcome: The result of `knownCampaignCities` with enemies a2 and a3.
 * Exceptions: None.
 */
function candidates(
  controllers: Readonly<Record<string, string>>,
  homes: Readonly<Record<string, string>> = {},
  exempt: readonly string[] = []
): CampaignCity[] {
  return knownCampaignCities({
    activeEnemySeatIds: new Set(['a2', 'a3']),
    infrastructure: Object.keys(controllers).map((h3Index) => ({ h3Index, urbanHexCount: 5 })),
    controllerByH3: new Map(Object.entries(controllers)),
    explored: new Set(Object.keys(controllers)),
    homeSeatByH3: new Map(Object.entries(homes)),
    pactPartnerSeatIds: new Set(exempt),
  });
}

test('a city held by the enemy whose home contains it is held by its home side', () => {
  const [held] = candidates({ h1: 'a2' }, { h1: 'a2' });
  assert.equal(held?.inEnemyHome, true);
  assert.equal(held?.heldByHomeSide, true);
  const [taken] = candidates({ h1: 'a3' }, { h1: 'a2' });
  assert.equal(taken?.inEnemyHome, true);
  assert.equal(taken?.heldByHomeSide, false);
  const [outside] = candidates({ h1: 'a2' });
  assert.equal(outside?.inEnemyHome, false);
  assert.equal(outside?.heldByHomeSide, false);
});

test('a holder with five or fewer cities is near knockout unless it is exempt', () => {
  const five = candidates(Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((h) => [h, 'a2'])));
  assert.equal(five.every((c) => c.ownerNearKnockout), true);
  const six = candidates(Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map((h) => [h, 'a2'])));
  assert.equal(six.some((c) => c.ownerNearKnockout), false);
  const exempt = candidates({ a: 'a2', b: 'a2' }, {}, ['a2']);
  assert.equal(exempt.some((c) => c.ownerNearKnockout), false);
});

test('the weight multiplies the home weight and the finishing weight', () => {
  assert.equal(campaignCityWeight(city('x', 1, false, false)), 1);
  assert.equal(campaignCityWeight(city('x', 1, true, false)), 2);
  assert.equal(campaignCityWeight(city('x', 1, false, true)), 3);
  assert.equal(campaignCityWeight(city('x', 1, true, true)), 6);
});

test('a near straggler city beats a larger home city that is farther away', () => {
  const steps = new Map([
    ['straggler', 1],
    ['home', 5],
  ]);
  const winning = chooseCampaignTarget([city('straggler', 17, false, true), city('home', 40, true, false)], steps);
  assert.equal(winning, 'straggler');
  const withoutFinishing = chooseCampaignTarget([city('straggler', 17, false, false), city('home', 40, true, false)], steps);
  assert.equal(withoutFinishing, 'home');
});

test('a home city held by another side loses to an equal city held by its home side', () => {
  const steps = new Map([
    ['taken', 3],
    ['held', 3],
  ]);
  const taken: CampaignCity = { ...city('taken', 20, false, false), ownerSeatId: 'a3', inEnemyHome: true };
  const chosen = chooseCampaignTarget([taken, city('held', 20, true, false)], steps);
  assert.equal(chosen, 'held');
});

test('a sea-only city competes with land cities under the same score', () => {
  const land = new Map([['land', 5]]);
  const sea = new Map([['sea', 12]]);
  const seaHome = city('sea', 30, true, false);
  assert.equal(chooseCampaignTarget([seaHome, city('land', 10, false, false)], land, sea), 'sea');
  const minorHome = city('minor', 10, true, true);
  const minorSteps = new Map([
    ['land', 5],
    ['minor', 8],
  ]);
  assert.equal(chooseCampaignTarget([seaHome, city('land', 10, false, false), minorHome], minorSteps, sea), 'minor');
});

test('a sea city beyond the sea step limit is not chosen, and no sea steps match the land-only rule', () => {
  assert.equal(chooseCampaignTarget([city('far', 30, true, false)], new Map(), new Map([['far', 17]])), null);
  assert.equal(chooseCampaignTarget([city('far', 30, true, false)], new Map(), new Map([['far', 16]])), 'far');
  assert.equal(chooseCampaignTarget([city('far', 30, true, false)], new Map()), null);
  assert.equal(chooseCampaignTarget([city('near', 5, false, false)], new Map([['near', 3]])), 'near');
});

test('a city held by a pact partner is marked, and another city is not', () => {
  const [partner, other] = candidates({ a: 'a2', b: 'a3' }, {}, ['a2']);
  assert.equal(partner?.heldByPactPartner, true);
  assert.equal(other?.heldByPactPartner, false);
});

test('forceLandSteps takes the distance of the force-th nearest unit', () => {
  const distances = [5, 1, 9, 3];
  assert.equal(forceLandSteps({ distances, force: 2 }), 3);
  assert.equal(forceLandSteps({ distances, force: 4 }), 9);
  assert.equal(forceLandSteps({ distances, force: 5 }), null);
  assert.equal(forceLandSteps({ distances, force: 0 }), null);
  assert.equal(forceLandSteps({ distances: [], force: 1 }), null);
  assert.deepEqual(distances, [5, 1, 9, 3]);
});

test('the force is half the ground units, rounded up', () => {
  assert.equal(campaignLandForce(0), 0);
  assert.equal(campaignLandForce(1), 1);
  assert.equal(campaignLandForce(75), 38);
});

test('a city gets the steps of its force-th nearest unit, and a city fewer units reach gets none', () => {
  const fromCity = new Map<string, ReadonlyMap<string, number>>([
    ['c1', new Map([['u1', 2], ['u2', 5], ['u3', 9]])],
    ['c2', new Map([['u1', 1]])],
    ['c3', new Map([['u1', 4], ['u2', 4], ['u3', 4]])],
  ]);
  const steps = forceLandStepsByCity({
    cityH3s: ['c1', 'c2', 'c3', 'c4'],
    // u1 holds two stacked units, so four units are reached from c1 and c3.
    unitHexes: ['u1', 'u1', 'u2', 'u3'],
    landStepsFromCity: (cityH3) => fromCity.get(cityH3) ?? new Map(),
    force: 3,
  });
  assert.deepEqual([...steps], [['c1', 5], ['c3', 4]]);
  assert.equal(forceLandStepsByCity({ cityH3s: ['c1'], unitHexes: ['u1'], landStepsFromCity: () => new Map([['u1', 1]]), force: 0 }).size, 0);
});
