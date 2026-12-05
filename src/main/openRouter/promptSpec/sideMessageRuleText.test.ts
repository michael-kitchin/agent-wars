/**
 * The orders message rules with talk on and off.
 *
 * Purpose: Talk off drops the whole block. Talk on keeps the source and trust bullets, including the one that names loss lines as game records.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/promptSpec/sideMessageRuleText.test.js`.
 * Expected outcome: The talk-on block ends with the closing sentence about propaganda. The talk-off block is the empty string.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SIDE_AGREEMENT_ORDERS_BULLETS } from './diplomacyRuleText';
import { sideMessageRuleBlock } from './sideMessageRuleText';

/** The closing sentence of the rule block while AI messages are on. */
const CLOSING =
  'You answer messages in the diplomacy step, not in your orders. Apart from your propaganda, which every AI commander can read, nothing in your orders reply is sent to another side.';

test('with talk off the rule block is empty', () => {
  const on = sideMessageRuleBlock({ talkStageEnabled: true });
  assert.equal(sideMessageRuleBlock({ talkStageEnabled: false }), '');
  assert.equal(sideMessageRuleBlock({ talkStageEnabled: false, includeAgreements: true, battleTruce: true }), '');
  assert.ok(on.endsWith(CLOSING));
  assert.equal(on.includes('A loss line in Recent Turn Notes, or in Recent Beat Notes during a battle, is a fact reported by the game'), true);
  assert.equal(on.includes('Read the cause before you call it an attack'), true);
  assert.equal(on.includes('"Return fire" means your units attacked first'), true);
  assert.equal(/\d/.test(on), false);
});

test('agreement bullets are added only on request, after the trust bullets and before the closing line', () => {
  const plain = sideMessageRuleBlock({ talkStageEnabled: true });
  assert.equal(sideMessageRuleBlock({ talkStageEnabled: true, includeAgreements: false }), plain);
  const withAgreements = sideMessageRuleBlock({ talkStageEnabled: true, includeAgreements: true });
  for (const bullet of SIDE_AGREEMENT_ORDERS_BULLETS) assert.ok(withAgreements.includes('    - ' + bullet));
  assert.ok(withAgreements.endsWith(CLOSING));
  assert.ok(withAgreements.indexOf('A loss line in Recent Turn Notes') < withAgreements.indexOf(SIDE_AGREEMENT_ORDERS_BULLETS[0]));
  assert.equal(/\d/.test(withAgreements), false);
});

test('the battle truce bullets are added only for a battle that asks for them', () => {
  const sentence = 'holding fire while the other side keeps shooting loses your units';
  const plain = sideMessageRuleBlock({ talkStageEnabled: true });
  assert.equal(sideMessageRuleBlock({ talkStageEnabled: true, battleTruce: false }), plain);
  assert.equal(plain.includes(sentence), false);
  const battle = sideMessageRuleBlock({ talkStageEnabled: true, battleTruce: true });
  assert.ok(battle.includes(sentence));
  assert.ok(battle.endsWith(CLOSING));
  assert.equal(/\d/.test(battle), false);
});

test('a battle with no agreements keeps the shot count and drops the agreement text', () => {
  const countOnly = sideMessageRuleBlock({ talkStageEnabled: true, battleTruce: true, battleAgreements: false });
  assert.ok(countOnly.includes('count of the attack shots'));
  assert.equal(countOnly.toLowerCase().includes('agreement'), false);
  assert.ok(sideMessageRuleBlock({ talkStageEnabled: true, battleTruce: true }).includes('Messages section lists your own agreements'));
});

test('the message rule block for one partner names the one side, not each other side', () => {
  const one = sideMessageRuleBlock({ talkStageEnabled: true, onePartner: true });
  assert.ok(one.includes('The Messages section of the situation shows the recent messages between you and the one side you can exchange messages with.'));
  assert.equal(one.includes('between you and each other side'), false);
  assert.ok(one.endsWith(CLOSING));
});
