/**
 * The agreement gate for orders consults.
 *
 * Purpose: A battle never uses agreements, and a run with talk off uses none on the world map either.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/sideAgreementGate.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None. The environment variable is restored.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SIDE_AGREEMENT_OPTIONS, type SideAgreementOptions } from '../../shared/sideAgreementOptions';
import { gameDbOps } from '../gameDb/dbConnection';
import { persistSideAgreementOptions } from '../gameDb/sideAgreementOptionsConfig';
import { withFourSideMatch } from '../testSupport/withFourSideMatch';
import { upsertGameConfigValue } from '../gameDb/gameConfigRows';
import { holdAutomaticFireAgainstWording, offeredPactKinds, sideAgreementKindsOffered, sideAgreementsEnabled, sideAgreementsShownInBattle } from './sideAgreementGate';

/**
 * Runs a case on a fresh match with the talk stage on.
 *
 * Purpose: With talk on, only the stored choices decide the gates.
 * When to use: The cases that read a match.
 * Expected outcome: The case runs inside the match, and the environment variable is restored.
 * Exceptions: Propagates a case error after cleanup.
 */
function withTalkOnMatch(runCase: () => void): void {
  const previous = process.env.AGENT_WARS_DISABLE_TALK;
  try {
    delete process.env.AGENT_WARS_DISABLE_TALK;
    withFourSideMatch('aw-agreement-gate-', runCase);
  } finally {
    if (previous === undefined) delete process.env.AGENT_WARS_DISABLE_TALK;
    else process.env.AGENT_WARS_DISABLE_TALK = previous;
  }
}

test('tactical is always off, and strategic follows the talk switch', () => {
  const previous = process.env.AGENT_WARS_DISABLE_TALK;
  try {
    delete process.env.AGENT_WARS_DISABLE_TALK;
    assert.equal(sideAgreementsEnabled('strategic'), true);
    assert.equal(sideAgreementsEnabled('tactical'), false);
    process.env.AGENT_WARS_DISABLE_TALK = '1';
    assert.equal(sideAgreementsEnabled('strategic'), false);
    assert.equal(sideAgreementsEnabled('tactical'), false);
  } finally {
    if (previous === undefined) delete process.env.AGENT_WARS_DISABLE_TALK;
    else process.env.AGENT_WARS_DISABLE_TALK = previous;
  }
});

test('a battle shows agreements only while talk is enabled', () => {
  const previous = process.env.AGENT_WARS_DISABLE_TALK;
  try {
    delete process.env.AGENT_WARS_DISABLE_TALK;
    assert.equal(sideAgreementsShownInBattle(), true);
    process.env.AGENT_WARS_DISABLE_TALK = '1';
    assert.equal(sideAgreementsShownInBattle(), false);
  } finally {
    if (previous === undefined) delete process.env.AGENT_WARS_DISABLE_TALK;
    else process.env.AGENT_WARS_DISABLE_TALK = previous;
  }
});

test('with default choices the gates are open and both pact kinds are offered', () => {
  withTalkOnMatch(() => {
    assert.deepEqual([sideAgreementsEnabled('strategic'), sideAgreementsShownInBattle()], [true, true]);
    assert.deepEqual(offeredPactKinds(), ['non_aggression', 'ceasefire_in_place']);
  });
});

test('with every kind off the gates are closed and no pact kind is offered', () => {
  withTalkOnMatch(() => {
    const allOff: SideAgreementOptions = {
      non_aggression: 'off', ceasefire_in_place: 'off', no_entry_zone: 'off', joint_action: 'off', information_sharing: 'off',
    };
    persistSideAgreementOptions(gameDbOps, allOff);
    assert.equal(sideAgreementKindsOffered(), false);
    assert.deepEqual([sideAgreementsEnabled('strategic'), sideAgreementsShownInBattle()], [false, false]);
    assert.deepEqual(offeredPactKinds(), []);
  });
});

test('a pact kind that is off is not offered, and the gates stay open', () => {
  withTalkOnMatch(() => {
    persistSideAgreementOptions(gameDbOps, { ...DEFAULT_SIDE_AGREEMENT_OPTIONS, non_aggression: 'off' });
    assert.deepEqual([sideAgreementsEnabled('strategic'), sideAgreementsShownInBattle()], [true, true]);
    assert.deepEqual(offeredPactKinds(), ['ceasefire_in_place']);
  });
});

test('with AI-to-AI messages off and a human player, agreements and promises stay off and the list is in the Messages section', () => {
  withTalkOnMatch(() => {
    upsertGameConfigValue(gameDbOps, 'ai_messages', '0');
    assert.equal(sideAgreementsEnabled('strategic'), false);
    assert.equal(sideAgreementsShownInBattle(), false);
    assert.deepEqual(holdAutomaticFireAgainstWording(), { messagesSectionShown: true, promisesAllowed: false });
  });
});
