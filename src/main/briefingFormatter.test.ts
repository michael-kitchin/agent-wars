/**
 * The briefing formatter assembles the full strategic briefing.
 *
 * Purpose: Pins the section structure, the optional sections, and the coordinate wording of `formatBriefing`.
 * When to use: `npm run build:main`, then `node dist/main/briefingFormatter.test.js`.
 * Expected outcome: Every case passes.
 * Exceptions: None.
 */

import * as assert from 'assert';
import type { GameStateSnapshot } from './gameDb';
import { test } from 'node:test';
import { getOrderedHexList } from './mapData';
import { FOG_PATH_DISTANCE_BRIEFING_LINE, OMNISCIENT_GRID_PROXIMITY_BRIEFING_LINE } from './tools/assessUnitProximity';
import { buildIntelStalenessRule } from './openRouter/promptSpec/gameRuleText';
import { briefingDistanceCaveatLines } from './briefing/briefingDistanceCaveat';
import { formatBriefing } from './briefingFormatter';
import {
  fixtureState,
  precomputed,
} from './testSupport/briefingFixtures';

test('formatBriefing contains all sections', () => {
  const standingOrderText =
    '# Standing Order Status\n\n- opponent-infantry-1: MARCH to AB — en_route';
  const memoryText = 'Remember: push south.';
  const out = formatBriefing(fixtureState, precomputed, standingOrderText, memoryText);
  assert.ok(out.includes("# Commander's Briefing"), 'title');
  assert.ok(out.includes('Turn 2:'), 'Section 1 narrative');
  assert.ok(out.match(/\.\s+[A-Z]/), 'Section 1 has multiple sentences');
  assert.ok(out.includes('| Unit ID | Type | Hex |'), 'unit table has Type column');
  assert.ok(out.includes('## Operational Map'), 'operational map section');
  assert.ok(!out.includes('### Unit Roster'), 'no Unit Roster; Unit Status covers threats');
  assert.ok(!out.includes('Standing order + status'), 'no SO column on Unit Status');
  assert.ok(out.includes('| armor |') || out.includes('| armor '), 'unit type on Unit Status');
  assert.ok(!out.includes('## Recent Turn Notes'), 'no recent turn notes on empty history');
  assert.ok(out.includes('opponent-armor-1'), 'unit table has unit');
  assert.ok(
    out.includes('| Unit ID |') || out.includes('## Other Hexes') || out.includes('## Operational Map'),
    'possible actions table or operational map present'
  );
  assert.ok(out.includes('## Attention Flags'), 'attention flags header');
  assert.ok(
    out.indexOf('## Attention Flags') < out.indexOf('## Operational Map'),
    'attention flags appear before operational map'
  );
  assert.ok(out.includes('Your Strategic Memory'), 'memory block');
  assert.ok(out.includes('Remember: push south.'), 'memory text');
  assert.ok(out.includes('## Standing Order Status'), 'standing order block');
  assert.ok(out.includes('MARCH to AB — en_route'), 'SO detail stays in Standing Order Status');
  assert.ok(out.includes('## Active Callbacks'), 'Active Callbacks section');
  assert.ok(out.includes('| — | None. |'), 'empty callbacks row is None');
  assert.ok(!out.includes('engine-forced'), 'the empty-list consequence stays in coaching');
  assert.ok(!out.includes('undefined'), 'no raw undefined');
});

test('formatBriefing omits standing order when injection empty', () => {
  const out = formatBriefing(fixtureState, precomputed, '', 'Remember: hold.');
  assert.ok(!out.includes('# Standing Order Status'), 'no SO status when injection empty');
  assert.ok(!out.includes('have no standing order'), 'no SO gap narrative when Orders off');
  assert.ok(out.includes('Remember: hold.'), 'memory still present when provided');
});

test('operations text follows campaign text', () => {
  const out = formatBriefing(fixtureState, precomputed, '', '', [], '', {
    campaignText: '# Campaign Objective\n\n- Target: here.',
    operationsText: '# Active Operations\n\n- seat-op1: by sea.',
  });
  const campaignAt = out.indexOf('## Campaign Objective');
  const operationsAt = out.indexOf('## Active Operations');
  assert.ok(campaignAt >= 0 && operationsAt > campaignAt, out);
});

test('formatBriefing production section follows tool flag', () => {
  const omitted = formatBriefing(fixtureState, precomputed, '', '');
  assert.ok(!omitted.includes('# Production Status'), 'tools off omits production');
  const emptyForm = formatBriefing(fixtureState, precomputed, '', '', [], '', {
    includeProductionSection: true,
  });
  assert.ok(emptyForm.includes('## Production Status'), 'tools on keeps production heading');
  assert.ok(
    emptyForm.includes('No currently controlled hexes with editable production queues.'),
    'empty queues use the defined empty form'
  );
});

test('additional attention follows the production bullet', () => {
  const out = formatBriefing(fixtureState, precomputed, '', '', [], '', {
    productionAttention: 'Queue the idle city.',
    additionalAttention: ['Missiles: m1 can launch.'],
  });
  const flags = out.slice(out.indexOf('## Attention Flags'), out.indexOf('## Operational Map'));
  const productionAt = flags.indexOf('- Queue the idle city.');
  const extraAt = flags.indexOf('- Missiles: m1 can launch.');
  assert.ok(productionAt >= 0 && extraAt > productionAt, flags);
});

test('formatBriefing unit table rows', () => {
  const out = formatBriefing(fixtureState, precomputed, '', '');
  const unitTableStart = out.indexOf('| Unit ID | Type | Hex |');
  const unitTableEnd = out.indexOf('## Operational Map');
  const unitTable = out.slice(unitTableStart, unitTableEnd);
  assert.ok(unitTableStart >= 0, 'expected Unit Status header with Type');
  assert.ok(unitTable.includes('opponent-armor-1') && unitTable.includes('opponent-infantry-1'));
  assert.ok(unitTable.includes('armor') && unitTable.includes('infantry'), 'type column populated');
  assert.ok(unitTable.includes('yes') || unitTable.includes('no'), 'action needed column');
});

test('formatBriefing possible actions armor ranged', () => {
  const out = formatBriefing(fixtureState, precomputed, '', '');
  assert.ok(out.includes('opponent-armor-1'));
  assert.ok(out.includes('ranged'));
  assert.ok(out.includes('| Unit IDs | Action | Target Hexes | Target Units | Target Infrastructure | Odds |'));
});

test('formatBriefing grid proximity honesty line', () => {
  const strategic = getOrderedHexList()[0]!;
  const strategicState: GameStateSnapshot = {
    ...fixtureState,
    fogOfWarEnabled: false,
    hexes: [{ h3Index: strategic, terrain: 'land', terrainKind: 'plains' }],
    units: fixtureState.units.map((u) => ({ ...u, h3Index: strategic })),
  };
  const fogOffStrategic = formatBriefing(strategicState, precomputed, '', '');
  assert.ok(
    !fogOffStrategic.includes(OMNISCIENT_GRID_PROXIMITY_BRIEFING_LINE),
    'fog-off res1 briefing omits the grid-hops sentence'
  );
  assert.deepEqual(briefingDistanceCaveatLines(strategicState), [OMNISCIENT_GRID_PROXIMITY_BRIEFING_LINE]);
  assert.ok(
    !fogOffStrategic.includes(buildIntelStalenessRule()),
    'fog-off res1 briefing omits the intel staleness sentence'
  );

  const fogOnStrategic: GameStateSnapshot = { ...strategicState, fogOfWarEnabled: true };
  const fogOnOut = formatBriefing(fogOnStrategic, precomputed, '', '');
  assert.ok(
    !fogOnOut.includes(OMNISCIENT_GRID_PROXIMITY_BRIEFING_LINE),
    'fog-on res1 briefing omits grid-hops sentence'
  );
  assert.ok(
    !fogOnOut.includes(FOG_PATH_DISTANCE_BRIEFING_LINE),
    'fog-on res1 briefing omits the path-vs-Best-Options sentence'
  );
  assert.ok(
    !fogOnOut.includes(buildIntelStalenessRule()),
    'fog-on res1 briefing omits the intel staleness sentence'
  );
  assert.deepEqual(briefingDistanceCaveatLines(fogOnStrategic), [buildIntelStalenessRule(), FOG_PATH_DISTANCE_BRIEFING_LINE]);

  const fogOffRes3: GameStateSnapshot = { ...fixtureState, fogOfWarEnabled: false };
  const fogOffRes3Out = formatBriefing(fogOffRes3, precomputed, '', '');
  assert.ok(
    !fogOffRes3Out.includes(OMNISCIENT_GRID_PROXIMITY_BRIEFING_LINE),
    'fog-off non-res1 fixture omits grid-hops sentence'
  );
  assert.ok(
    !fogOffRes3Out.includes(FOG_PATH_DISTANCE_BRIEFING_LINE),
    'fog-off non-res1 fixture omits the path-vs-Best-Options sentence'
  );
  const fogOnRes3: GameStateSnapshot = { ...fixtureState, fogOfWarEnabled: true };
  const fogOnRes3Out = formatBriefing(fogOnRes3, precomputed, '', '');
  assert.ok(
    !fogOnRes3Out.includes(FOG_PATH_DISTANCE_BRIEFING_LINE),
    'fog-on non-res1 fixture omits the path-vs-Best-Options sentence'
  );
  assert.ok(
    !fogOnRes3Out.includes(buildIntelStalenessRule()),
    'fog-on non-res1 briefing omits the intel staleness sentence'
  );
  assert.deepEqual(briefingDistanceCaveatLines(fogOnRes3), [buildIntelStalenessRule()]);
  assert.ok(
    !formatBriefing(fixtureState, precomputed, '', '').includes(OMNISCIENT_GRID_PROXIMITY_BRIEFING_LINE),
    'shared fixture without fog flag omits grid-hops sentence'
  );
});
