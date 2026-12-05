/**
 * The talk system text names the one partner when there is one.
 *
 * Purpose: With AI-to-AI messages off, a commander can write only to the player, and its instructions must say so.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/talk/talkSystemText.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTalkSystemText } from './talkSystemText';

test('the talk system text names the one partner', () => {
  const text = buildTalkSystemText('Iberia', 'strategic', { agreementKinds: [], messagePartner: { label: 'France', code: 'h' } });
  assert.ok(text.includes('- Send one short message to France (h). In this match, that is the only side you can exchange messages with. A message is one or two sentences, at most'));
  assert.equal(text.includes('Send one short message to each other side.'), false);
  assert.equal(text.includes('\n\n\n'), false);
});

test('without a partner the talk system text keeps the bullet for every side', () => {
  const text = buildTalkSystemText('Iberia', 'strategic', { agreementKinds: [] });
  assert.ok(text.includes('- Send one short message to each other side.'));
});
