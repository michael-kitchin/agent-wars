/**
 * Contract tests for the pact sentences of the campaign rules.
 *
 * Purpose: The campaign rules name only the pact kinds the match offers, and none when it offers none.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/promptSpec/campaignRuleText.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCampaignRuleBlock } from './campaignRuleText';

test('with both pact kinds the sentence names them', () => {
  assert.ok(buildCampaignRuleBlock(true, true).includes('non_aggression or ceasefire_in_place agreement'));
});

test('with one pact kind the sentence names only that kind', () => {
  const block = buildCampaignRuleBlock(true, true, ['ceasefire_in_place']);
  assert.ok(block.includes('active ceasefire_in_place agreement'));
  assert.equal(block.includes('non_aggression'), false);
});

test('with no pact kind the rules say nothing about agreements', () => {
  const block = buildCampaignRuleBlock(true, true, []);
  assert.equal(block.includes('agreement'), false);
  assert.equal(block, buildCampaignRuleBlock(true, false));
});
