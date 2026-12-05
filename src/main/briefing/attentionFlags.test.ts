/**
 * The attention flags list the situations that need a decision.
 *
 * Purpose: Pins the order and cap of the bullets and how armed units and closers are named.
 * When to use: `npm run build:main`, then `node dist/main/briefing/attentionFlags.test.js`.
 * Expected outcome: Every case passes.
 * Exceptions: None.
 */

import * as assert from 'assert';
import type { UnitAssessmentResult } from '../precomputation';
import { test } from 'node:test';
import { buildAttentionFlags } from './attentionFlags';

test('attention flags severity sort and cap five', () => {
  const assessments: UnitAssessmentResult[] = [];
  for (let i = 0; i < 6; i++) {
    assessments.push({
      unitId: `opp-crit-${i}`,
      result: {
        status: 'ok',
        unit: { unitId: `opp-crit-${i}`, type: 'armor', position: [i, i], currentStandingOrder: null },
        nearbyEnemies: [
          { unitId: 'hum-1', hexDistance: 1, inRangedRange: true, inMeleeRange: true } as UnitAssessmentResult['result']['nearbyEnemies'][0],
        ],
        threats: [{ description: 'close', severity: 'critical', sourceUnit: 'hum-1' }],
        canAttackThisTurn: [],
      } as unknown as UnitAssessmentResult['result'],
    });
  }
  assessments.push({
    unitId: 'opp-mod-0',
    result: {
      status: 'ok',
      unit: { unitId: 'opp-mod-0', type: 'infantry', position: [20, 0], currentStandingOrder: null },
      nearbyEnemies: [
        { unitId: 'hum-1', hexDistance: 2, inRangedRange: true, inMeleeRange: false } as UnitAssessmentResult['result']['nearbyEnemies'][0],
      ],
      threats: [{ description: 'near', severity: 'moderate', sourceUnit: 'hum-1' }],
      canAttackThisTurn: [],
    } as unknown as UnitAssessmentResult['result'],
  });
  const flags = buildAttentionFlags(assessments, 'tactical', false);
  const bullets = flags.split('\n').filter((l) => l.startsWith('- '));
  assert.equal(bullets.length, 5, `expected 5 attention bullets, got ${bullets.length}`);
  assert.ok(bullets.every((b) => b.includes('critical threat')), 'cap prefers critical over moderate');
  assert.ok(!flags.includes('opp-mod-0'), 'moderate omitted when five criticals fill the cap');
  const critIdsListed = [0, 1, 2, 3, 4, 5].filter((i) => flags.includes(`opp-crit-${i}`));
  assert.equal(critIdsListed.length, 5, 'exactly five of six critical units appear');
});

test('attention flags period noun follows coordinate mode', () => {
  const shooter = (id: string, type: 'armor' | 'air'): UnitAssessmentResult =>
    ({
      unitId: id,
      result: {
        status: 'ok',
        unit: { unitId: id, type, position: [0, 0], currentStandingOrder: null },
        nearbyEnemies: [
          {
            unitId: 'hum-1',
            hexDistance: 1,
            inRangedRange: true,
            inMeleeRange: false,
          } as UnitAssessmentResult['result']['nearbyEnemies'][0],
        ],
        threats: [{ description: 'in range', severity: 'moderate', sourceUnit: 'hum-1' }],
        canAttackThisTurn: [{ unitId: 'hum-1', attackType: 'ranged', reason: '' }],
      } as unknown as UnitAssessmentResult['result'],
    });
  const tactical = buildAttentionFlags([shooter('opp-armor-1', 'armor')], 'tactical', false);
  assert.ok(tactical.includes('this beat'), `tactical armed bullet must say this beat: ${tactical}`);
  assert.ok(!tactical.includes('this turn'), `tactical armed bullet must not say this turn: ${tactical}`);
  assert.ok(!tactical.includes('air-strike'), `no-air armed bullet must not name air strike: ${tactical}`);
  const strategic = buildAttentionFlags([shooter('opp-armor-1', 'armor')], 'strategic', false);
  assert.ok(strategic.includes('this turn'), `strategic armed bullet must say this turn: ${strategic}`);
  const withAir = buildAttentionFlags([shooter('opp-air-1', 'air')], 'tactical', false);
  assert.ok(withAir.includes('air-strike'), `air shooter names air strike: ${withAir}`);
});

test('attention flags reserve armed slot when closers fill cap', () => {
  const assessments: UnitAssessmentResult[] = [];
  for (let i = 0; i < 5; i++) {
    assessments.push({
      unitId: `opp-closer-${i}`,
      result: {
        status: 'ok',
        unit: {
          unitId: `opp-closer-${i}`,
          type: 'armor',
          position: [i, i],
          currentStandingOrder: { orderType: 'march', status: 'en_route' },
        },
        nearbyEnemies: [
          {
            unitId: 'hum-1',
            hexDistance: 2,
            estimatedTurnsToReach: 1,
            inRangedRange: false,
            inMeleeRange: false,
          } as UnitAssessmentResult['result']['nearbyEnemies'][0],
        ],
        threats: [{ description: 'close', severity: 'critical', sourceUnit: 'hum-1' }],
        canAttackThisTurn: [],
      } as unknown as UnitAssessmentResult['result'],
    });
  }
  assessments.push({
    unitId: 'opp-shooter',
    result: {
      status: 'ok',
      unit: {
        unitId: 'opp-shooter',
        type: 'naval',
        position: [9, 9],
        currentStandingOrder: { orderType: 'defend', status: 'holding' },
      },
      nearbyEnemies: [
        {
          unitId: 'hum-1',
          hexDistance: 2,
          estimatedTurnsToReach: 1,
          inRangedRange: true,
          inMeleeRange: false,
        } as UnitAssessmentResult['result']['nearbyEnemies'][0],
      ],
      threats: [{ description: 'in range', severity: 'critical', sourceUnit: 'hum-1' }],
      canAttackThisTurn: [{ unitId: 'hum-1', attackType: 'ranged', reason: '' }],
    } as unknown as UnitAssessmentResult['result'],
  });
  const flags = buildAttentionFlags(assessments, 'strategic', true);
  const bullets = flags.split('\n').filter((l) => l.startsWith('- '));
  assert.equal(bullets.length, 5, `expected 5 attention bullets, got ${bullets.length}: ${flags}`);
  assert.equal(
    bullets.filter((b) => b.includes('legal attack')).length,
    1,
    'armed-units aggregate must keep one slot when closers would fill the cap'
  );
  assert.ok(flags.includes('opp-shooter'), 'shooter is named in the armed aggregate');
  const threatBullets = bullets.filter((b) => !b.includes('legal attack'));
  assert.ok(
    threatBullets.every((b) => !b.includes('opp-shooter')),
    'shooter must not also occupy a per-unit closer slot'
  );
  assert.ok(
    [0, 1, 2, 3, 4].some((i) => flags.includes(`opp-closer-${i}`)),
    'at least one this-turn closer is named'
  );
});
