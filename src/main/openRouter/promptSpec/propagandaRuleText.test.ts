/**
 * The propaganda paragraph of the orders reply contract.
 *
 * Purpose: The wording is fixed, differs only by the period noun, and avoids message and agreement vocabulary.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/promptSpec/propagandaRuleText.test.js`.
 * Expected outcome: The turn text matches the contract character for character and the beat text says "this beat".
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPropagandaFieldParagraph } from './propagandaRuleText';

test('the turn paragraph is the fixed contract text', () => {
  assert.equal(
    buildPropagandaFieldParagraph('turn'),
    'The "propaganda" field is one short broadcast, at most 280 characters, to the people of your own nation this turn. Speak as their leader, in one persona that fits your nation\'s history, culture, and way of speaking, and keep that persona from turn to turn. Give that persona a voice of its own, with its own sayings and images, not a generic call to the citizens. The Broadcasts section, when present, shows your recent broadcasts. Say something new each turn about what has just happened in the war. Never repeat or lightly reword one of those broadcasts, and do not open two in a row the same way. Rally your people and show them the war as you want them to see it. Every other AI commander can read it, so never reveal your plans or where your units are.'
  );
});

test('the beat paragraph speaks of this beat and keeps the persona from beat to beat', () => {
  const text = buildPropagandaFieldParagraph('beat');
  assert.ok(text.includes('this beat.'));
  assert.ok(text.includes('from beat to beat'));
  assert.ok(text.includes('Say something new each beat'));
});

test('neither paragraph uses agreement or message vocabulary', () => {
  for (const noun of ['turn', 'beat'] as const) {
    const text = buildPropagandaFieldParagraph(noun).toLowerCase();
    assert.ok(!text.includes('agreement'));
    assert.ok(!text.includes('message'));
  }
});
