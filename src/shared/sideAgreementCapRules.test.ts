/**
 * The limits on how many agreements a commander may hold.
 *
 * Purpose: The cap table, the choice of which stored agreements to close, and the choice of which new ones to accept.
 * When to use: `npm run build:main`, then `node dist/shared/sideAgreementCapRules.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_SEAT_IDS, HUMAN_SEAT_ID } from './seatIds';
import {
  availableSideAgreementKinds,
  chooseNewAgreementIndexes,
  sideAgreementCaps,
  sideAgreementCloseCauses,
  sideAgreementOnePerSideKinds,
  sideAgreementPartnerCap,
  type SideAgreementCapRow,
  type SideAgreementLimits,
  type SideAgreementNewRequest,
} from './sideAgreementCapRules';
import { UNLIMITED_SIDE_AGREEMENT_OPTIONS, type SideAgreementAllowance } from './sideAgreementOptions';
import { SIDE_AGREEMENT_MAX_OPEN_PER_SIDE, type SideAgreementKind } from './sideAgreements';

const A = AI_SEAT_IDS[1];
const B = HUMAN_SEAT_ID;
const NEARLY_FULL = SIDE_AGREEMENT_MAX_OPEN_PER_SIDE - 1;

/**
 * Builds the limits of one case.
 *
 * Purpose: Each case overrides only the kinds it checks.
 * When to use: The cap and choice cases.
 * Expected outcome: A cap of 3 for every other kind, and one-per-side only for the kinds named.
 * Exceptions: None.
 */
function limits(caps: Partial<Record<SideAgreementKind, number>> = {}, onePerSide: readonly SideAgreementKind[] = []): SideAgreementLimits {
  return {
    caps: { ...sideAgreementCaps(UNLIMITED_SIDE_AGREEMENT_OPTIONS, 3), ...caps },
    onePerSideKinds: new Set(onePerSide),
  };
}

/**
 * Builds one open agreement row for the re-check.
 *
 * Purpose: The re-check reads only the id, kind, other side, and start turn.
 * When to use: The `sideAgreementCloseCauses` cases.
 * Expected outcome: A non-aggression row.
 * Exceptions: None.
 */
function row(agreementId: number, counterpartSeatId: string, startTurn: number): SideAgreementCapRow {
  return { agreementId, kind: 'non_aggression', counterpartSeatId, startTurn };
}

/**
 * The rows the re-check closes, with why, in id order.
 *
 * Purpose: The cases compare plain pairs.
 * When to use: The `sideAgreementCloseCauses` cases.
 * Expected outcome: One id and cause per row to close.
 * Exceptions: None.
 */
function closed(rows: readonly SideAgreementCapRow[], held: SideAgreementLimits): [number, string][] {
  return [...sideAgreementCloseCauses(rows, held)].sort((left, right) => left[0] - right[0]);
}

/**
 * Builds one new entry of a reply.
 *
 * Purpose: Each request differs by position, kind, and side.
 * When to use: The `chooseNewAgreementIndexes` cases.
 * Expected outcome: An entry that repeats nothing.
 * Exceptions: None.
 */
function request(index: number, kind: SideAgreementKind, counterpartSeatId: string): SideAgreementNewRequest {
  return { index, kind, counterpartSeatId, identity: `entry ${index}`, repeatsOpen: false };
}

/**
 * Runs the choice with a fixed random draw.
 *
 * Purpose: A tie is broken by the draw, so each case names it.
 * When to use: The `chooseNewAgreementIndexes` cases.
 * Expected outcome: The allowed positions, ascending.
 * Exceptions: None.
 */
function choose(args: {
  readonly requests: readonly SideAgreementNewRequest[];
  readonly limits: SideAgreementLimits;
  readonly held?: ReadonlyMap<SideAgreementKind, ReadonlySet<string>>;
  readonly open?: ReadonlyMap<string, number>;
  readonly draw?: number;
}): number[] {
  const allowed = chooseNewAgreementIndexes({
    requests: args.requests,
    heldPartnersByKind: args.held ?? new Map(),
    openCountBySeatId: args.open ?? new Map(),
    limits: args.limits,
    random: () => args.draw ?? 0,
  });
  return [...allowed].sort((a, b) => a - b);
}

test('the cap follows the allowance and the number of other sides', () => {
  const table: ReadonlyArray<readonly [SideAgreementKind, SideAgreementAllowance, number, number]> = [
    ['non_aggression', 'off', 3, 0],
    ['non_aggression', 'exclusive', 3, 1],
    ['non_aggression', 'exclusive', 1, 0],
    ['non_aggression', 'limited', 3, 2],
    ['non_aggression', 'limited', 2, 1],
    ['non_aggression', 'limited', 1, 0],
    ['non_aggression', 'unlimited', 3, 3],
    ['non_aggression', 'unlimited', 1, 1],
    ['non_aggression', 'unlimited', 0, 0],
    ['joint_action', 'unlimited', 1, 0],
    ['joint_action', 'unlimited', 2, 2],
  ];
  for (const [kind, allowance, others, cap] of table) {
    assert.equal(sideAgreementPartnerCap(kind, allowance, others), cap, `${kind} ${allowance} ${others}`);
  }
});

test('with one other side a joint action is not available', () => {
  assert.deepEqual(availableSideAgreementKinds(sideAgreementCaps(UNLIMITED_SIDE_AGREEMENT_OPTIONS, 1)), [
    'non_aggression',
    'ceasefire_in_place',
    'no_entry_zone',
    'information_sharing',
  ]);
});

test('only exclusive and limited kinds keep one agreement per side', () => {
  const kinds = sideAgreementOnePerSideKinds({
    non_aggression: 'off',
    ceasefire_in_place: 'exclusive',
    no_entry_zone: 'limited',
    joint_action: 'unlimited',
    information_sharing: 'unlimited',
  });
  assert.deepEqual([...kinds], ['ceasefire_in_place', 'no_entry_zone']);
});

test('past the cap the older partner is closed as not allowed, and a tie keeps the higher id', () => {
  const oneSlot = limits({ non_aggression: 1 });
  assert.deepEqual(closed([row(1, A, 3), row(2, B, 5)], oneSlot), [[1, 'not_allowed']]);
  assert.deepEqual(closed([row(2, B, 5), row(1, A, 5)], oneSlot), [[1, 'not_allowed']]);
});

test('rows with one partner count once, and one-per-side closes a kept partner\'s older row as replaced', () => {
  const rows = [row(1, A, 2), row(2, B, 5), row(3, A, 8)];
  assert.deepEqual(closed(rows, limits({ non_aggression: 1 })), [[2, 'not_allowed']]);
  assert.deepEqual(closed(rows, limits({ non_aggression: 1 }, ['non_aggression'])), [[1, 'replaced'], [2, 'not_allowed']]);
});

test('every row of a partner past the cap is not allowed, even under one-per-side', () => {
  const rows = [row(1, A, 2), row(2, A, 3), row(3, B, 8)];
  assert.deepEqual(closed(rows, limits({ non_aggression: 1 }, ['non_aggression'])), [[1, 'not_allowed'], [2, 'not_allowed']]);
});

test('a cap of zero closes every row of the kind, and a kind under its cap closes none', () => {
  const rows = [row(1, A, 2), row(2, B, 5), row(3, A, 8)];
  assert.deepEqual(closed(rows, limits({ non_aggression: 0 }, ['non_aggression'])), [[1, 'not_allowed'], [2, 'not_allowed'], [3, 'not_allowed']]);
  assert.deepEqual(closed(rows, limits({ non_aggression: 2 })), []);
});

test('new partners that fit are all accepted', () => {
  const requests = [request(0, 'non_aggression', A), request(1, 'non_aggression', B)];
  assert.deepEqual(choose({ requests, limits: limits({ non_aggression: 2 }) }), [0, 1]);
});

test('one of two equally good partners is picked by the draw', () => {
  const requests = [request(0, 'non_aggression', A), request(1, 'non_aggression', B)];
  const low = choose({ requests, limits: limits({ non_aggression: 1 }), draw: 0 });
  const high = choose({ requests, limits: limits({ non_aggression: 1 }), draw: 0.99 });
  assert.equal(low.length, 1);
  assert.equal(high.length, 1);
  assert.notEqual(low[0], high[0]);
});

test('a held partner is accepted when no slot is free, and a new one is not', () => {
  const requests = [request(0, 'non_aggression', A), request(1, 'non_aggression', B)];
  const held = new Map<SideAgreementKind, ReadonlySet<string>>([['non_aggression', new Set([A])]]);
  assert.deepEqual(choose({ requests, limits: limits({ non_aggression: 1 }), held }), [0]);
});

test('a kind with a cap of zero accepts nothing', () => {
  assert.deepEqual(choose({ requests: [request(0, 'non_aggression', A)], limits: limits({ non_aggression: 0 }) }), []);
});

test('the pick that records the most agreements wins', () => {
  const requests = [request(0, 'information_sharing', A), request(1, 'non_aggression', A), request(2, 'non_aggression', B)];
  const oneSlot = limits({ non_aggression: 1 }, ['non_aggression']);
  const open = new Map([[A, NEARLY_FULL]]);
  for (const draw of [0, 0.99]) {
    assert.deepEqual(choose({ requests, limits: oneSlot, open, draw }), [0, 2]);
  }
});

test('kinds that share the room of two nearly full sides are split between them', () => {
  const requests = [
    request(0, 'non_aggression', A),
    request(1, 'non_aggression', B),
    request(2, 'ceasefire_in_place', A),
    request(3, 'ceasefire_in_place', B),
  ];
  const oneEach = limits({ non_aggression: 1, ceasefire_in_place: 1 }, ['non_aggression', 'ceasefire_in_place']);
  const open = new Map([[A, NEARLY_FULL], [B, NEARLY_FULL]]);
  for (const draw of [0, 0.99]) {
    const allowed = choose({ requests, limits: oneEach, open, draw });
    const picked = allowed.map((index) => requests[index]!);
    assert.deepEqual(picked.map((entry) => entry.kind), ['non_aggression', 'ceasefire_in_place'], allowed.join(','));
    assert.notEqual(picked[0]!.counterpartSeatId, picked[1]!.counterpartSeatId);
  }
});

test('a repeat and a copy of one entry use no extra room', () => {
  const requests: SideAgreementNewRequest[] = [
    { index: 0, kind: 'information_sharing', counterpartSeatId: A, identity: 'same', repeatsOpen: false },
    { index: 1, kind: 'information_sharing', counterpartSeatId: A, identity: 'same', repeatsOpen: false },
    { index: 2, kind: 'information_sharing', counterpartSeatId: A, identity: 'old', repeatsOpen: true },
    request(3, 'non_aggression', A),
    request(4, 'non_aggression', B),
  ];
  const oneSlot = limits({ non_aggression: 1 });
  // Room for two with A. The copies use one place, so A can still take the non-aggression entry, and B ties with it.
  const open = new Map([[A, SIDE_AGREEMENT_MAX_OPEN_PER_SIDE - 2]]);
  assert.deepEqual(choose({ requests, limits: oneSlot, open, draw: 0 }), [0, 1, 2, 3]);
  assert.deepEqual(choose({ requests, limits: oneSlot, open, draw: 0.99 }), [0, 1, 2, 4]);
});
