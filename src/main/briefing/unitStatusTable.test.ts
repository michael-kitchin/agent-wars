/**
 * The unit status table flags the units that need action.
 *
 * Purpose: Pins which units are Action needed, quiet, or off the worklist.
 * When to use: `npm run build:main`, then `node dist/main/briefing/unitStatusTable.test.js`.
 * Expected outcome: Every case passes.
 * Exceptions: None.
 */

import * as assert from 'assert';
import type { UnitAssessmentResult } from '../precomputation';
import { test } from 'node:test';
import { buildUnitStatusTable } from './unitStatusTable';
import { buildAttentionFlags } from './attentionFlags';

test('unit status and attention ignore low threats when standing orders inactive', () => {
  const assessments: UnitAssessmentResult[] = [
    {
      unitId: 'opp-low',
      result: {
        status: 'ok',
        unit: { unitId: 'opp-low', type: 'armor', position: [1, 1], currentStandingOrder: null },
        nearbyEnemies: [
          { unitId: 'hum-1', hexDistance: 6, inRangedRange: false, inMeleeRange: false } as UnitAssessmentResult['result']['nearbyEnemies'][0],
        ],
        threats: [{ description: 'distant', severity: 'low', sourceUnit: 'hum-1' }],
        canAttackThisTurn: [],
      } as unknown as UnitAssessmentResult['result'],
    },
    {
      unitId: 'opp-mod',
      result: {
        status: 'ok',
        unit: { unitId: 'opp-mod', type: 'armor', position: [2, 2], currentStandingOrder: null },
        nearbyEnemies: [
          { unitId: 'hum-1', hexDistance: 2, inRangedRange: true, inMeleeRange: false } as UnitAssessmentResult['result']['nearbyEnemies'][0],
        ],
        threats: [{ description: 'near', severity: 'moderate', sourceUnit: 'hum-1' }],
        canAttackThisTurn: [],
      } as unknown as UnitAssessmentResult['result'],
    },
  ];
  const ctx = { mode: 'strategic' as const };
  const table = buildUnitStatusTable(assessments, ctx, false);
  const lowRow = table.split('\n').find((l) => l.includes('opp-low'));
  const modRow = table.split('\n').find((l) => l.includes('opp-mod'));
  assert.ok(lowRow && lowRow.includes('| no |'), `low threat Action needed no: ${lowRow}`);
  assert.ok(modRow && modRow.includes('| yes |') && modRow.includes('moderate'), `moderate Action needed yes: ${modRow}`);
  const flags = buildAttentionFlags(assessments, 'strategic', false);
  assert.ok(!flags.includes('opp-low'), 'no attention for low-only');
  assert.ok(flags.includes('opp-mod') && flags.includes('moderate threat'), 'attention for moderate with correct severity');
});

test('unit with a legal shot is never quiet', () => {
  const assessments: UnitAssessmentResult[] = [
    {
      unitId: 'opp-shooter',
      result: {
        status: 'ok',
        unit: {
          unitId: 'opp-shooter',
          type: 'naval',
          position: [3, 3],
          currentStandingOrder: { orderType: 'march', status: 'in_progress' },
        },
        nearbyEnemies: [
          { unitId: 'hum-1', hexDistance: 2, inRangedRange: true, inMeleeRange: false } as UnitAssessmentResult['result']['nearbyEnemies'][0],
        ],
        threats: [{ description: 'distant', severity: 'low', sourceUnit: 'hum-1' }],
        canAttackThisTurn: [{ unitId: 'hum-1', attackType: 'ranged', reason: '' }],
      } as unknown as UnitAssessmentResult['result'],
    },
  ];
  const table = buildUnitStatusTable(assessments, { mode: 'strategic' as const }, true);
  const row = table.split('\n').find((l) => l.includes('opp-shooter'));
  assert.ok(row && row.includes('| yes |'), `unit with a legal shot must read yes: ${row}`);
  assert.ok(row && !row.includes('quiet'), `unit with a legal shot must not be marked quiet: ${row}`);
  const flags = buildAttentionFlags(assessments, 'strategic', true);
  assert.ok(flags.includes('opp-shooter'), 'a unit with a legal shot belongs in Attention Flags');
  assert.strictEqual(
    flags.split('\n').filter((l) => l.includes('legal attack')).length,
    1,
    'available attacks share one bullet so they cannot consume the five-bullet cap'
  );
});

test('unit that can close this turn is not hidden by a healthy march', () => {
  const assessments: UnitAssessmentResult[] = [
    {
      unitId: 'opp-closer',
      result: {
        status: 'ok',
        unit: {
          unitId: 'opp-closer',
          type: 'armor',
          position: [1, 1],
          currentStandingOrder: { orderType: 'march', status: 'en_route' },
        },
        nearbyEnemies: [
          {
            unitId: 'hum-naval-1',
            hexDistance: 2,
            estimatedTurnsToReach: 1,
            inRangedRange: false,
            inMeleeRange: false,
          } as UnitAssessmentResult['result']['nearbyEnemies'][0],
        ],
        threats: [{ description: 'under naval fire', severity: 'critical', sourceUnit: 'hum-naval-1' }],
        canAttackThisTurn: [],
      } as unknown as UnitAssessmentResult['result'],
    },
  ];
  const table = buildUnitStatusTable(assessments, { mode: 'strategic' as const }, true);
  const row = table.split('\n').find((l) => l.includes('opp-closer'));
  assert.ok(row && row.includes('| yes |'), `this-turn closer must read Action needed yes: ${row}`);
  assert.ok(row && !row.includes('quiet'), `this-turn closer must not be marked quiet: ${row}`);
  const flags = buildAttentionFlags(assessments, 'strategic', true);
  assert.ok(flags.includes('opp-closer'), 'this-turn closer belongs in Attention Flags');
  assert.ok(flags.includes('critical threat'), 'closer is listed as a critical threat, not only as an armed unit');
});

test('healthy march two turns out stays off the worklist', () => {
  const assessments: UnitAssessmentResult[] = [
    {
      unitId: 'opp-far',
      result: {
        status: 'ok',
        unit: {
          unitId: 'opp-far',
          type: 'armor',
          position: [1, 1],
          currentStandingOrder: { orderType: 'march', status: 'en_route' },
        },
        nearbyEnemies: [
          {
            unitId: 'hum-naval-1',
            hexDistance: 4,
            estimatedTurnsToReach: 2,
            inRangedRange: false,
            inMeleeRange: false,
          } as UnitAssessmentResult['result']['nearbyEnemies'][0],
        ],
        threats: [{ description: 'under naval fire', severity: 'critical', sourceUnit: 'hum-naval-1' }],
        canAttackThisTurn: [],
      } as unknown as UnitAssessmentResult['result'],
    },
  ];
  const table = buildUnitStatusTable(assessments, { mode: 'strategic' as const }, true);
  const row = table.split('\n').find((l) => l.includes('opp-far'));
  assert.ok(row && row.includes('| no |'), `two-turn march must read Action needed no: ${row}`);
  const flags = buildAttentionFlags(assessments, 'strategic', true);
  assert.ok(!flags.includes('opp-far'), `two-turn closer must stay off Attention Flags: ${flags}`);
});

test('idle defend air is not Action needed', () => {
  const assessments: UnitAssessmentResult[] = [
    {
      unitId: 'opp-air-idle',
      result: {
        status: 'ok',
        unit: {
          unitId: 'opp-air-idle',
          type: 'air',
          position: [1, 1],
          currentStandingOrder: { orderType: 'defend', status: 'holding' },
        },
        nearbyEnemies: [
          {
            unitId: 'hum-1',
            hexDistance: 6,
            estimatedTurnsToReach: null,
            inRangedRange: false,
            inMeleeRange: false,
          } as UnitAssessmentResult['result']['nearbyEnemies'][0],
        ],
        threats: [{ description: 'distant', severity: 'moderate', sourceUnit: 'hum-1' }],
        canAttackThisTurn: [],
      } as unknown as UnitAssessmentResult['result'],
    },
  ];
  const table = buildUnitStatusTable(assessments, { mode: 'strategic' as const }, true);
  const row = table.split('\n').find((l) => l.includes('opp-air-idle'));
  assert.ok(row && row.includes('| no |'), `idle defend air must read Action needed no: ${row}`);
  const flags = buildAttentionFlags(assessments, 'strategic', true);
  assert.ok(!flags.includes('opp-air-idle'), `idle defend air must stay off Attention Flags: ${flags}`);
});

test('hop close is Action needed when path ETA is longer', () => {
  const assessments: UnitAssessmentResult[] = [
    {
      unitId: 'opp-inf-hop-close',
      result: {
        status: 'ok',
        unit: {
          unitId: 'opp-inf-hop-close',
          type: 'infantry',
          position: [1, 1],
          currentStandingOrder: { orderType: 'march', status: 'en_route' },
        },
        nearbyEnemies: [
          {
            unitId: 'hum-naval-1',
            hexDistance: 2,
            gridDistance: 1,
            estimatedTurnsToReach: 2,
            inRangedRange: false,
            inMeleeRange: false,
          } as UnitAssessmentResult['result']['nearbyEnemies'][0],
        ],
        threats: [{ description: 'under naval fire', severity: 'critical', sourceUnit: 'hum-naval-1' }],
        canAttackThisTurn: [],
      } as unknown as UnitAssessmentResult['result'],
    },
  ];
  const table = buildUnitStatusTable(assessments, { mode: 'strategic' as const }, true);
  const row = table.split('\n').find((l) => l.includes('opp-inf-hop-close'));
  assert.ok(row && row.includes('| yes |'), `hop-adjacent infantry must read Action needed yes: ${row}`);
  const flags = buildAttentionFlags(assessments, 'strategic', true);
  assert.ok(flags.includes('opp-inf-hop-close'), 'hop-adjacent closer belongs in Attention Flags');
});
