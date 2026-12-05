/**
 * The agreement limits of the diplomacy situation text.
 *
 * Purpose: The commander reads its limits as a table and its dropped entries as a list, so both are checked for content and layout.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/talk/sideAgreementLimitText.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SideAgreementLimitNote } from '../../gameDb/sideAgreementLimitNotes';
import type { SideAgreementLimitRow } from '../../sideAgreements/sideAgreementLimitRows';
import { assertNoTripleBlankLines } from '../../testSupport/promptOutlineHelpers';
import { AI_SEAT_IDS, HUMAN_SEAT_ID } from '../../../shared/seatIds';
import { formatSideAgreementLimits } from './sideAgreementLimitText';

const SOUTH = AI_SEAT_IDS[1];
const NORTH = AI_SEAT_IDS[2];

const SIDES = [
  { seatId: HUMAN_SEAT_ID, label: 'France', code: 'h1' },
  { seatId: SOUTH, label: 'Southern France', code: 'a2' },
  { seatId: NORTH, label: 'British Isles', code: 'a3' },
] as const;

const NOTE: SideAgreementLimitNote = {
  turnNumber: 12,
  entries: [
    { cause: 'over_limit', kind: 'non_aggression', counterpartSeatId: HUMAN_SEAT_ID, cap: 1 },
    { cause: 'kind_unavailable', kind: 'ceasefire_in_place', counterpartSeatId: NORTH, cap: 0 },
  ],
};

/**
 * Builds the two limit rows of the cases.
 *
 * Purpose: Each case changes only whether a kind keeps one agreement per side.
 * When to use: Every case.
 * Expected outcome: A full non-aggression row held with the second AI seat, and an unused joint action row.
 * Exceptions: None.
 */
function rows(onePerSidePacts = false): readonly SideAgreementLimitRow[] {
  return [
    { kind: 'non_aggression', cap: 1, partnerSeatIds: [SOUTH], freeCount: 0, onePerSide: onePerSidePacts },
    { kind: 'joint_action', cap: 3, partnerSeatIds: [], freeCount: 3, onePerSide: false },
  ];
}

test('the text counts the other sides and lists one row per kind', () => {
  const text = formatSideAgreementLimits({ rows: rows(), otherSides: SIDES, note: null });
  assert.ok(text.startsWith('### Agreement limits\nYou have 3 other sides in this match: France (h1), Southern France (a2), British Isles (a3).\n'), text);
  assert.ok(text.includes('| Kind | Sides allowed at one time | Sides you hold it with now | More sides you may add |'), text);
  assert.ok(text.includes('| non_aggression | 1 | a2 | 0 |\n| joint_action | 3 | none | 3 |'), text);
  assert.ok(text.endsWith('These are the only kinds of agreement you can record. With any one side you may hold at most 5 proposed or active agreements of all kinds together.'), text);
  assert.equal(text.includes('### Not recorded'), false);
});

test('one other side is counted in the singular, and a partner outside the list is left out', () => {
  const text = formatSideAgreementLimits({ rows: rows(), otherSides: [SIDES[0]], note: null });
  assert.ok(text.includes('You have 1 other side in this match: France (h1).'), text);
  assert.ok(text.includes('| non_aggression | 1 | none | 0 |'), text);
});

test('each dropped entry gets a bullet, and an unavailable kind is not named', () => {
  const text = formatSideAgreementLimits({ rows: rows(), otherSides: SIDES, note: NOTE });
  const bullets = text.split('### Not recorded in your last diplomacy step\n')[1]!.split('\n');
  assert.deepEqual(bullets, [
    '- Turn 12: non_aggression with France (h1) was not recorded. You may hold non_aggression with at most 1 side at one time.',
    '- Turn 12: an agreement with British Isles (a3) was not recorded, because its kind cannot be used in this match.',
  ]);
});

test('a cap above one is worded in the plural, and an entry with a side that left is not listed', () => {
  const note: SideAgreementLimitNote = { turnNumber: 4, entries: [{ cause: 'over_limit', kind: 'joint_action', counterpartSeatId: SOUTH, cap: 2 }] };
  assert.ok(formatSideAgreementLimits({ rows: rows(), otherSides: SIDES, note }).includes('You may hold joint_action with at most 2 sides at one time.'));
  assert.equal(formatSideAgreementLimits({ rows: rows(), otherSides: [SIDES[0]], note }).includes('### Not recorded'), false);
});

test('the one-agreement-per-side paragraph names only those kinds and comes before the dropped list', () => {
  assert.equal(formatSideAgreementLimits({ rows: rows(), otherSides: SIDES, note: NOTE }).includes('One agreement per side'), false);
  const text = formatSideAgreementLimits({ rows: rows(true), otherSides: SIDES, note: NOTE });
  const lines = text.split('\n');
  const paragraph = lines.indexOf('One agreement per side applies to non_aggression: when you record a newer one with a side, the game ends the older one.');
  assert.notEqual(paragraph, -1, text);
  assert.equal(lines[paragraph - 1], '');
  assert.ok(paragraph < lines.indexOf('### Not recorded in your last diplomacy step'));
});

test('a kind with no room left gets an at-limit line after the table and before the per-side paragraph', () => {
  const text = formatSideAgreementLimits({ rows: rows(), otherSides: SIDES, note: null });
  const lines = text.split('\n');
  const heading = lines.indexOf('At their limit now:');
  assert.notEqual(heading, -1, text);
  assert.equal(lines[heading + 1], '- non_aggression: you hold it with as many sides as allowed. To make it with another side, end one you hold in the same reply.');
  assert.equal(lines.filter((line) => line.startsWith('- joint_action')).length, 0);
  assert.equal(lines[heading - 1], '');
  assert.equal(lines[heading + 2], '');
  assert.ok(lines[heading + 3]!.startsWith('These are the only kinds'));
  assert.ok(lines.lastIndexOf('| joint_action | 3 | none | 3 |') < heading);
});

test('rows that all have room add no at-limit paragraph', () => {
  const open: readonly SideAgreementLimitRow[] = [{ kind: 'joint_action', cap: 3, partnerSeatIds: [], freeCount: 3, onePerSide: false }];
  assert.equal(formatSideAgreementLimits({ rows: open, otherSides: SIDES, note: null }).includes('At their limit now'), false);
});

test('the layout has one blank line around each part and short lines', () => {
  const text = formatSideAgreementLimits({ rows: rows(true), otherSides: SIDES, note: NOTE });
  const lines = text.split('\n');
  assert.equal(lines[0], '### Agreement limits');
  assert.ok(lines[1]!.startsWith('You have'));
  const header = lines.findIndex((line) => line.startsWith('| Kind |'));
  assert.equal(lines[header - 1], '');
  const lastRow = lines.reduce((last, line, index) => (line.startsWith('|') ? index : last), -1);
  assert.equal(lines[lastRow + 1], '');
  const dropped = lines.indexOf('### Not recorded in your last diplomacy step');
  assert.equal(lines[dropped - 1], '');
  assert.ok(lines[dropped + 1]!.startsWith('- Turn'));
  assert.equal(text.startsWith('\n') || text.endsWith('\n'), false);
  assertNoTripleBlankLines(text);
  for (const line of lines) assert.ok(line.length <= 400, `${line.length} ${line}`);
});
