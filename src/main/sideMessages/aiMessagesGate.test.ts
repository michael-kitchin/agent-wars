/**
 * The AI messages gate follows the stored choice and the env flag.
 *
 * Purpose: Every talk, message, and agreement path asks this one gate.
 * When to use: `npm run build:main`, then `node dist/main/sideMessages/aiMessagesGate.test.js`.
 * Expected outcome: On by default, off by the stored row, off by the env flag, and on with no database.
 * Exceptions: None. The temporary match is closed afterward, and the env flag is restored.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gameDbOps } from '../gameDb/dbConnection';
import { upsertGameConfigValue } from '../gameDb/gameConfigRows';
import { withTempGameDb } from '../testSupport/withTempGameDb';
import { areAiMessagesEnabled } from './aiMessagesGate';
import { withEnvValue } from '../testSupport/withEnvValue';

test('AI messages are on in a new match', () => {
  withEnvValue('AGENT_WARS_DISABLE_TALK', undefined, () => {
    withTempGameDb('aw-ai-messages-gate-default-', () => {
      assert.equal(areAiMessagesEnabled(), true);
    });
  });
});

test('a stored 0 turns AI messages off, and a stored 1 turns them on', () => {
  withEnvValue('AGENT_WARS_DISABLE_TALK', undefined, () => {
    withTempGameDb('aw-ai-messages-gate-stored-', () => {
      upsertGameConfigValue(gameDbOps, 'ai_messages', '0');
      assert.equal(areAiMessagesEnabled(), false);
      upsertGameConfigValue(gameDbOps, 'ai_messages', '1');
      assert.equal(areAiMessagesEnabled(), true);
    });
  });
});

test('the env flag turns AI messages off even when the stored row is on', () => {
  withEnvValue('AGENT_WARS_DISABLE_TALK', '1', () => {
    withTempGameDb('aw-ai-messages-gate-env-', () => {
      upsertGameConfigValue(gameDbOps, 'ai_messages', '1');
      assert.equal(areAiMessagesEnabled(), false);
    });
  });
});

test('with no database open, AI messages are on', () => {
  withEnvValue('AGENT_WARS_DISABLE_TALK', undefined, () => {
    assert.equal(areAiMessagesEnabled(), true);
  });
});
