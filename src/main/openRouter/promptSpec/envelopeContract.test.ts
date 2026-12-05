/**
 * Contract tests for the shared response-envelope field order, gating, and repair schema.
 * Run: `npm run build:main` then `node dist/main/openRouter/promptSpec/envelopeContract.test.js`
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getFinalJsonOrdersExampleBlock } from '../promptContracts';
import {
  ENVELOPE_FIELD_ORDER,
  buildCallbackContractClause,
  buildInvalidOutputRulesClause,
  buildMemoryWriteLimitsClause,
  buildRepairSchemaText,
  envelopeFieldsForGates,
  legalOrderActionsForMode,
  type EnvelopeGates,
} from './envelopeContract';
import { CALLBACK_EVENT_VOCAB } from '../orderResponseParsing';
import { buildCallbackVocabularyClause, TAUGHT_CALLBACK_EVENTS } from './callbackVocabularyText';
import { CONTENT_MAX_LENGTH, KEY_MAX_LENGTH } from '../../tools/memory';

/**
 * Returns every combination of the four envelope gates.
 *
 * Purpose: The subsequence and tactical-drop rules must hold for the whole matrix, not one happy path.
 * When to use: The gating cases in this file.
 * Expected outcome: Thirty-two objects covering both modes and the four boolean flags.
 * Exceptions: None.
 */
function allGateCombinations(): EnvelopeGates[] {
  const modes = ['strategic', 'tactical'] as const;
  const flags = [false, true];
  const out: EnvelopeGates[] = [];
  for (const coordinateMode of modes) {
    for (const includeAirActions of flags) {
      for (const includeMemoryUpdates of flags) {
        for (const includeProductionOrders of flags) {
          for (const includeMissileActions of flags) {
            out.push({
              coordinateMode,
              includeAirActions,
              includeMemoryUpdates,
              includeProductionOrders,
              includeMissileActions,
            });
          }
        }
      }
    }
  }
  return out;
}

/**
 * Returns whether `actual` is a subsequence of `expected`.
 *
 * Purpose: Field lists may drop optional keys but must never reorder the canonical sequence.
 * When to use: After `envelopeFieldsForGates`.
 * Expected outcome: True only when every actual element appears in order inside expected.
 * Exceptions: None.
 */
function isSubsequence(actual: readonly string[], expected: readonly string[]): boolean {
  let i = 0;
  for (const item of actual) {
    const found = expected.indexOf(item, i);
    if (found < 0) return false;
    i = found + 1;
  }
  return true;
}

test('ENVELOPE_FIELD_ORDER is the canonical field sequence', () => {
  assert.deepEqual(ENVELOPE_FIELD_ORDER, [
    'strategy',
    'propaganda',
    'orders',
    'exitBattle',
    'airStrikes',
    'ferryOrders',
    'airDrops',
    'missileLaunches',
    'callbacks',
    'memoryUpdates',
    'productionOrders',
    'campaignTarget',
    'operations',
    'posture',
    'agreementDecisions',
    'holdAutomaticFireAgainst',
  ]);
});

test('envelopeFieldsForGates drops tails by flag and always drops memory and production in tactical', () => {
  const strategicAll = envelopeFieldsForGates({
    coordinateMode: 'strategic',
    includeAirActions: true,
    includeMissileActions: true,
    includeMemoryUpdates: true,
    includeProductionOrders: true,
  });
  assert.deepEqual(
    strategicAll,
    ENVELOPE_FIELD_ORDER.filter((field) => field !== 'exitBattle' && field !== 'campaignTarget' && field !== 'operations' && field !== 'posture' && field !== 'agreementDecisions')
  );

  const noAir = envelopeFieldsForGates({
    coordinateMode: 'strategic',
    includeAirActions: false,
    includeMemoryUpdates: true,
    includeProductionOrders: true,
  });
  assert.ok(!noAir.includes('airStrikes'));
  assert.ok(!noAir.includes('ferryOrders'));
  assert.ok(noAir.includes('callbacks'));
  assert.ok(noAir.includes('memoryUpdates'));
  assert.ok(noAir.includes('productionOrders'));

  const noTails = envelopeFieldsForGates({
    coordinateMode: 'strategic',
    includeAirActions: false,
    includeMemoryUpdates: false,
    includeProductionOrders: false,
  });
  assert.deepEqual(noTails, ['strategy', 'propaganda', 'orders', 'callbacks', 'holdAutomaticFireAgainst']);

  const tacticalWithFlagsOn = envelopeFieldsForGates({
    coordinateMode: 'tactical',
    includeAirActions: true,
    includeMemoryUpdates: true,
    includeProductionOrders: true,
  });
  assert.ok(!tacticalWithFlagsOn.includes('memoryUpdates'));
  assert.ok(!tacticalWithFlagsOn.includes('productionOrders'));
  assert.ok(tacticalWithFlagsOn.includes('airStrikes'));
  assert.ok(tacticalWithFlagsOn.includes('callbacks'));
  assert.ok(!tacticalWithFlagsOn.includes('exitBattle'));

  const aiOnly = envelopeFieldsForGates({
    coordinateMode: 'tactical',
    includeAirActions: true,
    includeMemoryUpdates: false,
    includeProductionOrders: false,
    includeExitBattle: true,
  });
  const ordersAt = aiOnly.indexOf('orders');
  assert.equal(aiOnly[ordersAt + 1], 'exitBattle');

  const campaignOn = envelopeFieldsForGates({
    coordinateMode: 'strategic',
    includeAirActions: true,
    includeMemoryUpdates: true,
    includeProductionOrders: true,
    includeCampaignTarget: true,
  });
  assert.deepEqual(campaignOn.slice(-2), ['campaignTarget', 'holdAutomaticFireAgainst']);
  const campaignTactical = envelopeFieldsForGates({
    coordinateMode: 'tactical',
    includeAirActions: true,
    includeMemoryUpdates: true,
    includeProductionOrders: true,
    includeCampaignTarget: true,
  });
  assert.ok(!campaignTactical.includes('campaignTarget'));
  const operationsOn = envelopeFieldsForGates({
    coordinateMode: 'strategic',
    includeAirActions: true,
    includeMemoryUpdates: false,
    includeProductionOrders: false,
    includeOperations: true,
  });
  assert.deepEqual(operationsOn.slice(-2), ['operations', 'holdAutomaticFireAgainst']);
  assert.ok(!envelopeFieldsForGates({
    coordinateMode: 'strategic',
    includeAirActions: true,
    includeMemoryUpdates: false,
    includeProductionOrders: false,
  }).includes('operations'));
  assert.ok(!envelopeFieldsForGates({
    coordinateMode: 'tactical',
    includeAirActions: true,
    includeMemoryUpdates: false,
    includeProductionOrders: false,
    includeOperations: true,
  }).includes('operations'));
  const postureOn = envelopeFieldsForGates({
    coordinateMode: 'strategic',
    includeAirActions: true,
    includeMemoryUpdates: false,
    includeProductionOrders: false,
    includeOperations: true,
    includePosture: true,
  });
  assert.deepEqual(postureOn.slice(-2), ['posture', 'holdAutomaticFireAgainst']);
  assert.ok(!envelopeFieldsForGates({
    coordinateMode: 'tactical',
    includeAirActions: true,
    includeMemoryUpdates: false,
    includeProductionOrders: false,
    includePosture: true,
  }).includes('posture'));
  assert.equal(aiOnly[ordersAt + 2], 'airStrikes');
  const repair = buildRepairSchemaText({
    coordinateMode: 'tactical',
    includeAirActions: false,
    includeMemoryUpdates: false,
    includeProductionOrders: false,
    includeExitBattle: true,
  });
  assert.ok(repair.includes('"exitBattle":false'));
});

test('every gate combination returns a subsequence of ENVELOPE_FIELD_ORDER', () => {
  for (const gates of allGateCombinations()) {
    const fields = envelopeFieldsForGates(gates);
    assert.ok(
      isSubsequence(fields, ENVELOPE_FIELD_ORDER),
      `reordered fields for ${JSON.stringify(gates)}: ${fields.join(',')}`
    );
    assert.ok(fields.includes('strategy'));
    assert.ok(fields.includes('propaganda'));
    assert.ok(fields.includes('orders'));
    assert.ok(fields.includes('callbacks'));
  }
});

test('legalOrderActionsForMode omits standing-order actions in tactical', () => {
  const tactical = legalOrderActionsForMode('tactical');
  assert.ok(!tactical.includes('assign_order'));
  assert.ok(!tactical.includes('cancel_order'));
  assert.ok(tactical.includes('explicit_move'));
  assert.ok(tactical.includes('ranged_attack'));
  const strategic = legalOrderActionsForMode('strategic');
  assert.ok(strategic.includes('assign_order'));
  assert.ok(strategic.includes('cancel_order'));
  assert.ok(strategic.includes('embark'));
  const noNaval = legalOrderActionsForMode('strategic', false);
  assert.ok(!noNaval.includes('embark'));
  assert.ok(!noNaval.includes('transport_move'));
  assert.ok(!noNaval.includes('disembark'));
  const airWithoutShips = legalOrderActionsForMode('strategic', false, true, true);
  assert.ok(airWithoutShips.includes('embark'));
  assert.ok(airWithoutShips.includes('disembark'));
  assert.ok(!airWithoutShips.includes('transport_move'));
  assert.ok(noNaval.includes('explicit_move'));
  const noStanding = legalOrderActionsForMode('strategic', true, false);
  assert.ok(!noStanding.includes('assign_order'));
  assert.ok(!noStanding.includes('cancel_order'));
  assert.ok(noStanding.includes('explicit_move'));
});

test('buildRepairSchemaText matches field order and forbids tactical standing-order and tail fields', () => {
  const tactical: EnvelopeGates = {
    coordinateMode: 'tactical',
    includeAirActions: true,
    includeMemoryUpdates: true,
    includeProductionOrders: true,
  };
  const tacticalText = buildRepairSchemaText(tactical);
  assert.ok(!tacticalText.includes('assign_order'));
  assert.ok(!tacticalText.includes('cancel_order'));
  assert.ok(!tacticalText.includes('memoryUpdates'));
  assert.ok(!tacticalText.includes('productionOrders'));
  assert.ok(tacticalText.includes('movementOrders') || tacticalText.includes('rangedAttacks'));
  assert.ok(/top-level array/i.test(tacticalText));

  const strategic: EnvelopeGates = {
    coordinateMode: 'strategic',
    includeAirActions: true,
    includeMemoryUpdates: true,
    includeProductionOrders: true,
  };
  const strategicText = buildRepairSchemaText(strategic);
  assert.ok(strategicText.includes('assign_order'));
  assert.ok(strategicText.includes('cancel_order'));
  assert.ok(strategicText.includes('memoryUpdates'));
  assert.ok(strategicText.includes('productionOrders'));
  assert.ok(strategicText.includes('a1-t1'), 'repair schema must use compact armor id');
  assert.ok(strategicText.includes('a1-a1'), 'repair schema must use compact air id');
  const withOperations = buildRepairSchemaText({ ...strategic, includeOperations: true });
  assert.ok(withOperations.includes('"operations":[]'));
  assert.equal(withOperations.includes('"launch"'), false);
  assert.ok(!strategicText.includes('opponent-armor-1'), 'repair schema must not use a live-looking armor id');
  assert.ok(!strategicText.includes('opponent-air-1'), 'repair schema must not use a live-looking air id');
  assert.ok(tacticalText.includes('a1-t1-s1'), 'tactical repair schema must use compact sub-unit ids');
  assert.ok(!tacticalText.includes('opp-parent:01'), 'tactical repair schema must not use live-looking parent ids');

  const noStandingText = buildRepairSchemaText({
    ...strategic,
    includeStandingOrderActions: false,
  });
  assert.ok(!noStandingText.includes('assign_order'));
  assert.ok(!noStandingText.includes('cancel_order'));
  assert.ok(noStandingText.includes('explicit_move'));

  for (const gates of allGateCombinations()) {
    const fields = envelopeFieldsForGates(gates);
    const text = buildRepairSchemaText(gates);
    let cursor = 0;
    for (const field of fields.filter((name) => name !== 'holdAutomaticFireAgainst')) {
      const at = text.indexOf(`"${field}"`, cursor);
      assert.ok(at >= 0, `repair schema missing ${field} for ${JSON.stringify(gates)}`);
      cursor = at + 1;
    }
  }
});

test('callback contract states that the response replaces the whole subscription list', () => {
  const strategic = buildCallbackContractClause('strategic');
  const tactical = buildCallbackContractClause('tactical');
  assert.match(strategic, /replac/i);
  assert.match(tactical, /replac/i);
  assert.match(strategic, /omit the array or send \[\]/i);
  assert.match(tactical, /omit the array or send \[\]/i);
  assert.match(tactical, /tactical beat/i);
  assert.match(tactical, /event-driven/i);
});

test('taught callback events are a subset of parser-accepted vocabulary', () => {
  for (const row of TAUGHT_CALLBACK_EVENTS) {
    assert.ok(CALLBACK_EVENT_VOCAB.has(row.event), `parser must accept taught event ${row.event}`);
  }
  assert.ok(CALLBACK_EVENT_VOCAB.has('territory_changed'));
  assert.ok(!TAUGHT_CALLBACK_EVENTS.some((row) => row.event === 'territory_changed'));
});

test('callback vocabulary clause names every taught event and its parameters', () => {
  const strategic = buildCallbackVocabularyClause('strategic');
  const tactical = buildCallbackVocabularyClause('tactical');
  for (const row of TAUGHT_CALLBACK_EVENTS) {
    assert.ok(strategic.includes(row.event), `strategic vocabulary missing ${row.event}`);
    assert.ok(strategic.includes(row.parameters), `strategic vocabulary missing parameters for ${row.event}`);
    if (row.event === 'unit_arrived') {
      assert.ok(!tactical.includes(row.event), 'tactical vocabulary omits standing-march unit_arrived');
    } else {
      assert.ok(tactical.includes(row.event), `tactical vocabulary missing ${row.event}`);
      assert.ok(tactical.includes(row.parameters), `tactical vocabulary missing parameters for ${row.event}`);
    }
  }
  assert.ok(!strategic.includes('territory_changed'));
  assert.ok(!tactical.includes('territory_changed'));
  assert.ok(!strategic.includes('h3Index'), 'envelope must not teach raw H3 field names');
  assert.ok(!tactical.includes('h3Index'), 'envelope must not teach raw H3 field names');
  assert.ok(buildCallbackContractClause('strategic').includes(strategic));
});

test('memory write limits are derived from the engine constants', () => {
  const clause = buildMemoryWriteLimitsClause();
  assert.ok(clause.includes(String(KEY_MAX_LENGTH)));
  assert.ok(clause.includes(String(CONTENT_MAX_LENGTH)));
});

test('invalid-output rules name the mode-specific prohibitions', () => {
  const strategic = buildInvalidOutputRulesClause({
    coordinateMode: 'strategic',
    includeAirActions: true,
    includeMemoryUpdates: true,
    includeProductionOrders: true,
  });
  assert.match(strategic, /top-level/i);
  assert.ok(strategic.includes('movementOrders'));
  assert.match(strategic, /current (cell|hex)/i);
  assert.ok(strategic.includes('explicit_move'));
  assert.ok(strategic.includes('already arrived'));
  assert.match(strategic, /stack/i);
  assert.doesNotMatch(strategic, /one-step destination that holds a friendly unit is not legal/i);

  const tactical = buildInvalidOutputRulesClause({
    coordinateMode: 'tactical',
    includeAirActions: true,
    includeMemoryUpdates: true,
    includeProductionOrders: true,
  });
  assert.ok(!tactical.includes('assign_order'));
  assert.ok(!tactical.includes('cancel_order'));
  assert.ok(tactical.includes('Memory updates and production orders are not accepted this beat.'));
  assert.ok(!tactical.toLowerCase().includes('memoryupdates'));
  assert.ok(!tactical.toLowerCase().includes('productionorders'));
  assert.ok(tactical.includes("sub-unit's current cell"));
  assert.ok(tactical.includes('already arrived'));
  assert.match(tactical, /stack/i);
  assert.doesNotMatch(tactical, /one-step destination that holds a friendly unit is not legal/i);
  assert.ok(!tactical.includes('infantry cannot'));
});

test('invalid-output air-action rule is omitted when air tails are off', () => {
  const noAir = buildInvalidOutputRulesClause({
    coordinateMode: 'tactical',
    includeAirActions: false,
    includeMemoryUpdates: false,
    includeProductionOrders: false,
  });
  assert.doesNotMatch(noAir, /or air action/);
  assert.match(noAir, /More than one ranged action/);
  const withAir = buildInvalidOutputRulesClause({
    coordinateMode: 'strategic',
    includeAirActions: true,
    includeMemoryUpdates: false,
    includeProductionOrders: false,
  });
  assert.match(withAir, /or air action/);
});

test('missileLaunches is strategic and only present when the flag is on', () => {
  const on = envelopeFieldsForGates({
    coordinateMode: 'strategic',
    includeAirActions: true,
    includeMissileActions: true,
    includeMemoryUpdates: false,
    includeProductionOrders: false,
  });
  assert.ok(on.includes('missileLaunches'));
  assert.equal(on.indexOf('airDrops'), on.indexOf('ferryOrders') + 1);
  assert.equal(on.indexOf('missileLaunches'), on.indexOf('airDrops') + 1);
  const off = envelopeFieldsForGates({
    coordinateMode: 'strategic',
    includeAirActions: true,
    includeMissileActions: false,
    includeMemoryUpdates: true,
    includeProductionOrders: true,
  });
  assert.ok(!off.includes('missileLaunches'));
  const tactical = envelopeFieldsForGates({
    coordinateMode: 'tactical',
    includeAirActions: true,
    includeMissileActions: true,
    includeMemoryUpdates: true,
    includeProductionOrders: true,
  });
  assert.ok(!tactical.includes('missileLaunches'));
  const rules = buildInvalidOutputRulesClause({
    coordinateMode: 'strategic',
    includeAirActions: false,
    includeMissileActions: true,
    includeMemoryUpdates: false,
    includeProductionOrders: false,
  });
  assert.match(rules, /use missileLaunches/);
});

test('the repair schema and the final JSON example share the four tail rows', () => {
  const repair = buildRepairSchemaText({
    coordinateMode: 'strategic',
    includeAirActions: true,
    includeMissileActions: true,
    includeMemoryUpdates: true,
    includeProductionOrders: true,
    includeStandingOrderActions: true,
    includeExitBattle: false,
  });
  const example = getFinalJsonOrdersExampleBlock({
    coordinateMode: 'strategic',
    includeAirActions: true,
    includeMissileActions: true,
    includeMemoryUpdates: true,
    includeProductionOrders: true,
    includeStandingOrderActions: true,
  });
  const rows = [
    '"missileLaunches":[{"unitId":"a1-m1","targetHexCode":"CK"}]',
    '"callbacks":[{"event":"infrastructure_destroyed","params":{"targetType":"airport","hex":"CD"}}]',
    '"memoryUpdates":[{"action":"write","key":"turn_objectives","tier":"persistent","content":"Close with observed enemies; keep air and naval production moving."}]',
    '"productionOrders":[{"action":"set_build_queue","hex":"CF","unitType":"air","count":1}]',
  ];
  for (const row of rows) {
    assert.ok(repair.includes(row), row);
    assert.ok(example.includes(row), row);
  }
});

test('agreementDecisions follows posture on the world map and never appears in a battle', () => {
  const strategic = envelopeFieldsForGates({
    coordinateMode: 'strategic',
    includeAirActions: true,
    includeMemoryUpdates: false,
    includeProductionOrders: false,
    includeOperations: true,
    includePosture: true,
    includeAgreementDecisions: true,
  });
  assert.deepEqual(strategic.slice(-3), ['posture', 'agreementDecisions', 'holdAutomaticFireAgainst']);
  assert.ok(!envelopeFieldsForGates({
    coordinateMode: 'tactical',
    includeAirActions: true,
    includeMemoryUpdates: false,
    includeProductionOrders: false,
    includeAgreementDecisions: true,
  }).includes('agreementDecisions'));
});

test('the repair schema example decides nothing', () => {
  const repair = buildRepairSchemaText({
    coordinateMode: 'strategic',
    includeAirActions: false,
    includeMemoryUpdates: false,
    includeProductionOrders: false,
    includeAgreementDecisions: true,
  });
  assert.ok(repair.includes('"agreementDecisions":[]'));
});

test('holdAutomaticFireAgainst is the last field in both theaters and has no repair example', () => {
  for (const coordinateMode of ['strategic', 'tactical'] as const) {
    const gates: EnvelopeGates = {
      coordinateMode,
      includeAirActions: true,
      includeMemoryUpdates: true,
      includeProductionOrders: true,
    };
    assert.equal(envelopeFieldsForGates(gates).at(-1), 'holdAutomaticFireAgainst', coordinateMode);
    assert.equal(buildRepairSchemaText(gates).includes('holdAutomaticFireAgainst'), false, coordinateMode);
  }
});
