/**
 * The strategic narrative opens the briefing with a few sentences.
 *
 * Purpose: Pins when the critical-threat sentence appears, how operation-held units are counted, and a side with no units.
 * When to use: `npm run build:main`, then `node dist/main/briefing/strategicNarrative.test.js`.
 * Expected outcome: Every case passes.
 * Exceptions: None.
 */

import * as assert from 'assert';
import type { GameStateSnapshot } from '../gameDb';
import type { UnitAssessmentResult } from '../precomputation';
import { test } from 'node:test';
import { buildStrategicNarrative } from './strategicNarrative';
import { buildAttentionFlags } from './attentionFlags';
import {
  fixtureNeighborH3,
  fixtureOriginH3,
  fixtureState,
} from '../testSupport/briefingFixtures';

test('strategic narrative critical sentence matches needsAction', () => {
  const healthyCritical: UnitAssessmentResult = {
    unitId: 'opp-so-crit',
    result: {
      status: 'ok',
      unit: {
        unitId: 'opp-so-crit',
        type: 'armor',
        position: [1, 1],
        currentStandingOrder: { type: 'march', destination: [2, 2], status: 'en_route' },
      },
      nearbyEnemies: [
        { unitId: 'hum-1', hexDistance: 2, inRangedRange: false, inMeleeRange: false } as UnitAssessmentResult['result']['nearbyEnemies'][0],
      ],
      threats: [{ description: 'close', severity: 'critical', sourceUnit: 'hum-1' }],
      canAttackThisTurn: [],
    } as unknown as UnitAssessmentResult['result'],
  };
  const unorderedCritical: UnitAssessmentResult = {
    unitId: 'opp-gap-crit',
    result: {
      status: 'ok',
      unit: {
        unitId: 'opp-gap-crit',
        type: 'armor',
        position: [3, 3],
        currentStandingOrder: null,
      },
      nearbyEnemies: [
        { unitId: 'hum-1', hexDistance: 2, inRangedRange: false, inMeleeRange: false } as UnitAssessmentResult['result']['nearbyEnemies'][0],
      ],
      threats: [{ description: 'close', severity: 'critical', sourceUnit: 'hum-1' }],
      canAttackThisTurn: [],
    } as unknown as UnitAssessmentResult['result'],
  };
  const state: GameStateSnapshot = {
    ...fixtureState,
    turnNumber: 12,
    units: [
      { id: 'opp-so-crit', player: 'opponent', unitType: 'armor', h3Index: fixtureOriginH3 },
      { id: 'opp-gap-crit', player: 'opponent', unitType: 'armor', h3Index: fixtureOriginH3 },
      { id: 'hum-1', player: 'human', unitType: 'infantry', h3Index: fixtureNeighborH3 },
    ],
  };
  const healthyOnly = buildStrategicNarrative(state, [healthyCritical], true);
  assert.ok(
    !healthyOnly.includes('require immediate attention'),
    `healthy standing orders must not demand immediate attention: ${healthyOnly}`
  );
  assert.ok(
    !healthyOnly.includes('air strikes'),
    `no-air strategic narrative must not name air strikes: ${healthyOnly}`
  );
  const withGap = buildStrategicNarrative(state, [healthyCritical, unorderedCritical], true);
  assert.ok(
    withGap.includes('1 unit(s) face a critical threat and require immediate attention'),
    `unordered critical unit still needs the attention sentence: ${withGap}`
  );
  const soOff = buildStrategicNarrative(state, [healthyCritical], false);
  assert.ok(
    soOff.includes('1 unit(s) face a critical threat and require immediate attention'),
    `standing-orders-off still reports all critical threats: ${soOff}`
  );
});

test('operation-held units leave the orderless and critical counts', () => {
  const heldCritical: UnitAssessmentResult = {
    unitId: 'u1',
    result: {
      status: 'ok',
      unit: { unitId: 'u1', type: 'infantry', position: [1, 1], currentStandingOrder: null },
      nearbyEnemies: [
        { unitId: 'hum-1', hexDistance: 2, inRangedRange: false, inMeleeRange: false } as UnitAssessmentResult['result']['nearbyEnemies'][0],
      ],
      threats: [{ description: 'close', severity: 'critical', sourceUnit: 'hum-1' }],
      canAttackThisTurn: [],
    } as unknown as UnitAssessmentResult['result'],
  };
  const freeCritical: UnitAssessmentResult = {
    unitId: 'u2',
    result: {
      status: 'ok',
      unit: { unitId: 'u2', type: 'infantry', position: [3, 3], currentStandingOrder: null },
      nearbyEnemies: [
        { unitId: 'hum-1', hexDistance: 2, inRangedRange: false, inMeleeRange: false } as UnitAssessmentResult['result']['nearbyEnemies'][0],
      ],
      threats: [{ description: 'close', severity: 'critical', sourceUnit: 'hum-1' }],
      canAttackThisTurn: [],
    } as unknown as UnitAssessmentResult['result'],
  };
  const state: GameStateSnapshot = {
    ...fixtureState,
    units: [
      { id: 'u1', player: 'opponent', unitType: 'infantry', h3Index: fixtureOriginH3 },
      { id: 'u2', player: 'opponent', unitType: 'infantry', h3Index: fixtureOriginH3 },
      { id: 'hum-1', player: 'human', unitType: 'infantry', h3Index: fixtureNeighborH3 },
    ],
  };
  const held = new Set(['u1']);
  const filtered = buildStrategicNarrative(state, [heldCritical, freeCritical], true, held);
  assert.ok(filtered.includes('1 unit(s) have no standing order'), filtered);
  assert.ok(filtered.includes('1 unit(s) face a critical threat'), filtered);
  const unfiltered = buildStrategicNarrative(state, [heldCritical, freeCritical], true);
  assert.ok(unfiltered.includes('2 unit(s) have no standing order'), unfiltered);
  assert.ok(unfiltered.includes('2 unit(s) face a critical threat'), unfiltered);
  const flags = buildAttentionFlags([heldCritical, freeCritical], 'strategic', true, undefined, undefined, held);
  assert.equal(flags.includes('u1'), false, flags);
  assert.ok(flags.includes('u2'), flags);
});

test('strategic narrative keeps a unitless side in the match', () => {
  const stillInMatch = 'You have no units in play. You are still in the match, so set production on the cities you still hold.';
  const scout = 'scout and preserve contact';
  const noOwnUnits = buildStrategicNarrative(
    { ...fixtureState, units: [{ id: 'hum-1', player: 'human', unitType: 'infantry', h3Index: fixtureNeighborH3 }] },
    [],
    true
  );
  assert.ok(noOwnUnits.includes(stillInMatch), noOwnUnits);
  assert.ok(!noOwnUnits.includes(scout), noOwnUnits);
  const emptyMap = buildStrategicNarrative({ ...fixtureState, units: [] }, [], true);
  assert.ok(emptyMap.includes('currently observed enemy units: 0.'), emptyMap);
  assert.ok(emptyMap.includes(stillInMatch), emptyMap);
  assert.ok(!emptyMap.includes(scout), emptyMap);
  const ownUnitsNoEnemy = buildStrategicNarrative(
    { ...fixtureState, units: [{ id: 'opponent-armor-1', player: 'opponent', unitType: 'armor', h3Index: fixtureOriginH3 }] },
    [],
    true
  );
  assert.ok(ownUnitsNoEnemy.includes(scout), ownUnitsNoEnemy);
  assert.ok(!ownUnitsNoEnemy.includes(stillInMatch), ownUnitsNoEnemy);
});
