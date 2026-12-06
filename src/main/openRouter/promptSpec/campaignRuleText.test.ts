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
import { LIFT_RAID_SHARE_WHILE_STRANDED } from '../../operations/liftRules';
import { CAMPAIGN_LIFT_REINFORCER_WINDOW_TURNS } from '../campaignSeaConstants';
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

test('the sea rules say half the force decides the land target and a short window decides the reinforcers', () => {
  const block = buildCampaignRuleBlock(true, true);
  assert.ok(block.includes('A city that fewer than half your ground units can reach within'));
  assert.ok(
    block.includes(`within ${CAMPAIGN_LIFT_REINFORCER_WINDOW_TURNS} turns or before the lift lands, whichever is sooner,`),
  );
  assert.equal(block.includes('can reach it first'), false);
});

test('the lift paragraph says raids keep room for campaign lifts only when operations are on', () => {
  assert.ok(buildCampaignRuleBlock(true, false).includes("a new sea operation may use only half of your posture's lift share"));
  assert.equal(buildCampaignRuleBlock(false, false).includes("a new sea operation may use only half of your posture's lift share"), false);
  assert.equal(
    LIFT_RAID_SHARE_WHILE_STRANDED,
    0.5,
    'the campaign rule text says "half"; update it with the constant',
  );
});
