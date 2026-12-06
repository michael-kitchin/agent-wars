/**
 * Campaign Objective wording, including fog and a hex in two enemy homes.
 * Run with: node dist/main/openRouter/briefingSectionsCampaign.test.js
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameStateSnapshot } from '../gameDb';
import type { CampaignPlan } from './campaignRules';
import { buildCampaignObjectiveSection, campaignTargetHolderSeatId } from './briefingSectionsCampaign';
import { formatCampaignAttentionBullet } from './requestOrdersInjection';

/**
 * A snapshot whose only city is t1.
 *
 * Purpose: The section tests differ by exploration, staging, and which homes contain the city.
 * When to use: Each case below.
 * Expected outcome: a1 and a3 are both active, and neither is the fallback commander seat.
 * Exceptions: None.
 */
function cityState(explored: boolean, bothHomes: boolean): GameStateSnapshot {
  return {
    hexes: [{ h3Index: 't1', terrain: 'land', terrainKind: 'plains' }],
    units: [],
    phase: 'planning',
    turnNumber: 12,
    pendingOrders: [],
    exploredHexes: explored ? ['t1'] : [],
    seats: [
      { seatId: 'a1', seatOrder: 1, homeRegion: 'Northern America', nickname: null, kind: 'ai', outTurn: null },
      { seatId: 'a3', seatOrder: 2, homeRegion: 'Western Europe', nickname: null, kind: 'ai', outTurn: null },
    ],
    homeRegionHexesBySeat: bothHomes ? { a1: ['t1'], a3: ['t1'] } : { a3: ['t1'] },
    strategicInfrastructure: [{ h3Index: 't1', urbanHexCount: 54, airportCount: 0, seaportCount: 0, fortifiedCount: 3 }],
    strategicControl: [{ h3Index: 't1', controllerPlayerId: 'a3' }],
  } as unknown as GameStateSnapshot;
}

/**
 * A hand-built plan for t1.
 *
 * Purpose: The cases vary phase, staging, source, and defenders.
 * When to use: Each case below.
 * Expected outcome: The waypoint matches the staging hex, or the target when staging is null.
 * Exceptions: None.
 */
function planFor(args: {
  stagingH3: string | null;
  phase: 'assemble' | 'assault';
  source: 'engine' | 'commander';
  massedCount: number;
  defenders?: readonly string[];
  homeThreatCount?: number;
  homeDefenseCapped?: boolean;
}): CampaignPlan {
  return {
    objective: {
      targetH3: 't1',
      stagingH3: args.stagingH3,
      phase: args.phase,
      source: args.source,
      chosenTurn: 12,
    },
    waypointH3: args.stagingH3 ?? 't1',
    campaignUnitIds: new Set(),
    holdUnitIds: new Set(),
    defenderUnitIds: args.defenders ?? [],
    homeThreatCount: args.homeThreatCount ?? 0,
    homeDefenseCapped: args.homeDefenseCapped ?? false,
    massedCount: args.massedCount,
    threshold: 6,
  };
}

const format = (h3: string): string => h3.toUpperCase();

test('an unexplored assemble target names the one enemy home and no fortifications', () => {
  const text = buildCampaignObjectiveSection({
    state: cityState(false, false),
    plan: planFor({ stagingH3: 's1', phase: 'assemble', source: 'engine', massedCount: 4 }),
    format,
  });
  assert.equal(
    text,
    [
      '# Campaign Objective',
      '',
      '- Target: T1, a Western Europe city with 54 city cells and no known fortifications. The engine chose it on turn 12.',
      '- Staging hex: S1.',
      '- Phase: assemble. 4 of 6 ground units are within 2 hexes of S1. The assault starts when 6 are.',
    ].join('\n')
  );
});

test('an explored assault names known forts, the commander, and the defenders', () => {
  const text = buildCampaignObjectiveSection({
    state: cityState(true, false),
    plan: planFor({
      stagingH3: 's1',
      phase: 'assault',
      source: 'commander',
      massedCount: 1,
      defenders: ['a1-i3', 'a1-t2'],
      homeThreatCount: 4,
      homeDefenseCapped: true,
    }),
    format,
  });
  assert.ok(text.includes('- Target: T1, a Western Europe city with 54 city cells and 3 known fortified cells. You chose it on turn 12.'));
  assert.ok(text.includes('- Phase: assault. 1 ground unit is within 2 hexes of S1 or T1. The campaign falls back to assemble below 3.'));
  assert.ok(text.includes('- Home defenders: a1-i3, a1-t2. 4 enemy ground units are within 3 hexes of your units at home, so these units stay home. At most half your ground units stay home.'));
  const uncapped = buildCampaignObjectiveSection({
    state: cityState(true, false),
    plan: planFor({
      stagingH3: 's1',
      phase: 'assault',
      source: 'commander',
      massedCount: 1,
      defenders: ['a1-i3', 'a1-t2'],
      homeThreatCount: 4,
      homeDefenseCapped: false,
    }),
    format,
  });
  assert.ok(uncapped.includes('4 enemy ground units are within 3 hexes'));
  assert.equal(uncapped.includes('At most half'), false);
});

test('a missing staging hex starts the assault on the target', () => {
  const text = buildCampaignObjectiveSection({
    state: cityState(false, false),
    plan: planFor({ stagingH3: null, phase: 'assault', source: 'engine', massedCount: 0 }),
    format,
  });
  assert.ok(text.includes('- Staging hex: none. No hex you control is far enough from T1, so campaign units march on it directly.'));
  assert.ok(text.includes('- Phase: assault. There is no staging hex, so the assault continues until T1 is taken.'));
});

test('a hex in two enemy homes is an enemy city', () => {
  const text = buildCampaignObjectiveSection({
    state: cityState(false, true),
    plan: planFor({ stagingH3: 's1', phase: 'assemble', source: 'engine', massedCount: 4 }),
    format,
  });
  assert.ok(text.includes('- Target: T1, an enemy city with 54 city cells and no known fortifications.'));
  assert.equal(text.includes('Western Europe'), false);
  assert.equal(text.includes('Northern America'), false);
});

test('the campaign attention bullet counts units that need a new order', () => {
  assert.equal(formatCampaignAttentionBullet(0), null);
  assert.equal(
    formatCampaignAttentionBullet(1),
    'Campaign: 1 unit needs a new standing order. Copy each Campaign Orders row into an assign_order entry.'
  );
  assert.equal(
    formatCampaignAttentionBullet(3),
    'Campaign: 3 units need a new standing order. Copy each Campaign Orders row into an assign_order entry.'
  );
});

test('a sea objective prints the approach line and no staging or phase line', () => {
  const plan = planFor({ stagingH3: null, phase: 'assault', source: 'engine', massedCount: 0 });
  const text = buildCampaignObjectiveSection({
    state: cityState(false, false),
    plan: { ...plan, objective: { ...plan.objective, approach: 'sea' } },
    format,
  });
  assert.ok(
    text.includes(
      '- Approach: by sea. Fewer than half your ground units can reach T1 by land, so the engine sails the campaign there in campaign lifts. Active Operations shows the lift.'
    )
  );
  assert.equal(text.includes('Staging hex'), false);
  assert.equal(text.includes('- Phase:'), false);
});

test('the target holder is the explored controller, the single home seat, or nobody', () => {
  assert.equal(campaignTargetHolderSeatId(cityState(true, true), 't1'), 'a3');
  assert.equal(campaignTargetHolderSeatId(cityState(false, false), 't1'), 'a3');
  assert.equal(campaignTargetHolderSeatId(cityState(false, true), 't1'), null);
});

/**
 * The snapshot of `cityState` with the viewer and one other side.
 *
 * Purpose: The viewer is the fallback commander seat, `opponent`, so one active enemy is left.
 * When to use: The last enemy cases below.
 * Expected outcome: Roster of `opponent` and `a3`, with `a3` out of the match when `enemyOutTurn` is given.
 * Exceptions: None.
 */
function oneEnemyState(extra: Partial<GameStateSnapshot> = {}, enemyOutTurn: number | null = null): GameStateSnapshot {
  return {
    ...cityState(true, false),
    seats: [
      { seatId: 'opponent', seatOrder: 1, homeRegion: 'Northern America', nickname: null, kind: 'ai', outTurn: null },
      { seatId: 'a3', seatOrder: 2, homeRegion: 'Western Europe', nickname: null, kind: 'ai', outTurn: enemyOutTurn },
    ],
    ...extra,
  } as unknown as GameStateSnapshot;
}

test('with one enemy left the section ends with the last enemy bullet', () => {
  const text = buildCampaignObjectiveSection({
    state: oneEnemyState(),
    plan: planFor({ stagingH3: 's1', phase: 'assemble', source: 'engine', massedCount: 4 }),
    format,
  });
  assert.equal(
    text.split('\n').at(-1),
    "- Last enemy: Western Europe is the only side left. Only knocking it out wins, by taking its home's cities or every city it holds. A city outside its home helps only as a step toward it. A \"campaignTarget\" you name may be up to 30 land steps away, or 30 steps by sea."
  );
});

test('no last enemy bullet with two enemies, under the city-hex rule, or with no enemy left', () => {
  const plan = planFor({ stagingH3: 's1', phase: 'assemble', source: 'engine', massedCount: 4 });
  const bulletIn = (state: GameStateSnapshot): boolean =>
    buildCampaignObjectiveSection({ state, plan, format }).includes('- Last enemy:');
  assert.equal(bulletIn(cityState(true, false)), false);
  const cityHexes = { rule: 'most_city_hexes_at_turn_limit', turnLimit: 50 } as unknown as GameStateSnapshot['victory'];
  assert.equal(bulletIn(oneEnemyState({ victory: cityHexes })), false);
  assert.equal(bulletIn(oneEnemyState({}, 40)), false);
});

test('a target held by a pact partner says that marching on it breaks the pact', () => {
  const args = {
    state: cityState(false, false),
    plan: planFor({ stagingH3: 's1', phase: 'assemble', source: 'commander', massedCount: 4 }),
    format,
  };
  const plain = buildCampaignObjectiveSection(args);
  assert.equal(buildCampaignObjectiveSection({ ...args, pactPartnerSeatIds: new Set<string>() }), plain);
  const lines = buildCampaignObjectiveSection({ ...args, pactPartnerSeatIds: new Set(['a3']) }).split('\n');
  const target = lines.findIndex((line) => line.startsWith('- Target: T1'));
  assert.equal(
    lines[target + 1],
    '- Agreement: you have an active pact with Western Europe, which holds T1. Marching on T1 breaks that pact.'
  );
});
