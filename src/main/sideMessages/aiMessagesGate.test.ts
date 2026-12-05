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

/**
 * Runs a case with the env flag set or cleared, then restores it.
 *
 * Purpose: The flag is process-wide, so every case puts it back.
 * When to use: Each case that reads the gate.
 * Expected outcome: `runCase` sees the flag as asked.
 * Exceptions: Propagates a case error after the flag is restored.
 */
function withDisableTalkFlag(value: string | undefined, runCase: () => void): void {
  const previous = process.env.AGENT_WARS_DISABLE_TALK;
  try {
    if (value === undefined) delete process.env.AGENT_WARS_DISABLE_TALK;
    else process.env.AGENT_WARS_DISABLE_TALK = value;
    runCase();
  } finally {
    if (previous === undefined) delete process.env.AGENT_WARS_DISABLE_TALK;
    else process.env.AGENT_WARS_DISABLE_TALK = previous;
  }
}

test('AI messages are on in a new match', () => {
  withDisableTalkFlag(undefined, () => {
    withTempGameDb('aw-ai-messages-gate-default-', () => {
      assert.equal(areAiMessagesEnabled(), true);
    });
  });
});

test('a stored 0 turns AI messages off, and a stored 1 turns them on', () => {
  withDisableTalkFlag(undefined, () => {
    withTempGameDb('aw-ai-messages-gate-stored-', () => {
      upsertGameConfigValue(gameDbOps, 'ai_messages', '0');
      assert.equal(areAiMessagesEnabled(), false);
      upsertGameConfigValue(gameDbOps, 'ai_messages', '1');
      assert.equal(areAiMessagesEnabled(), true);
    });
  });
});

test('the env flag turns AI messages off even when the stored row is on', () => {
  withDisableTalkFlag('1', () => {
    withTempGameDb('aw-ai-messages-gate-env-', () => {
      upsertGameConfigValue(gameDbOps, 'ai_messages', '1');
      assert.equal(areAiMessagesEnabled(), false);
    });
  });
});

test('with no database open, AI messages are on', () => {
  withDisableTalkFlag(undefined, () => {
    assert.equal(areAiMessagesEnabled(), true);
  });
});
