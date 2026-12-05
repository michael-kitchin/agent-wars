/**
 * Side message mode gate contracts.
 *
 * Purpose: The mode comes from the env flag, the stored AI-to-AI option, and the roster.
 * When to use: `npm run build:main`, then `node dist/main/sideMessages/sideMessageModeGate.test.js`.
 * Expected outcome: `all` with AI-to-AI on or no database, `human_only` with it off and a human seat, and `off` with no human seat or the env flag.
 * Exceptions: None. Each temporary match is closed afterward, and the env flag is restored.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gameDbOps } from '../gameDb/dbConnection';
import { upsertGameConfigValue } from '../gameDb/gameConfigRows';
import { writeSeatKnockout } from '../gameDb/seatRosterStore';
import { withFourSideMatch } from '../testSupport/withFourSideMatch';
import { AI_SEAT_IDS, HUMAN_SEAT_ID } from '../../shared/seatIds';
import { isHumanMessagingEnabled, mayExchangeSideMessages, readActiveHumanSeatId, readSideMessageMode } from './sideMessageModeGate';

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

test('with no database open the mode is all', () => {
  withDisableTalkFlag(undefined, () => {
    assert.equal(readSideMessageMode(), 'all');
    assert.equal(readActiveHumanSeatId(), null);
  });
});

test('a match with AI-to-AI messages on is all', () => {
  withDisableTalkFlag(undefined, () => {
    withFourSideMatch('aw-mode-gate-all-', () => {
      assert.equal(readSideMessageMode(), 'all');
      assert.equal(mayExchangeSideMessages(AI_SEAT_IDS[0], AI_SEAT_IDS[1]), true);
    });
  });
});

test('a match with AI-to-AI messages off and a human seat is human_only, and only the human pairs may exchange messages', () => {
  withDisableTalkFlag(undefined, () => {
    withFourSideMatch('aw-mode-gate-human-', () => {
      upsertGameConfigValue(gameDbOps, 'ai_messages', '0');
      assert.equal(readSideMessageMode(), 'human_only');
      assert.equal(readActiveHumanSeatId(), HUMAN_SEAT_ID);
      assert.equal(mayExchangeSideMessages(HUMAN_SEAT_ID, AI_SEAT_IDS[0]), true);
      assert.equal(mayExchangeSideMessages(AI_SEAT_IDS[0], HUMAN_SEAT_ID), true);
      assert.equal(mayExchangeSideMessages(AI_SEAT_IDS[0], AI_SEAT_IDS[1]), false);
    });
  });
});

test('a human seat that is out of the match counts as no human', () => {
  withDisableTalkFlag(undefined, () => {
    withFourSideMatch('aw-mode-gate-out-', () => {
      upsertGameConfigValue(gameDbOps, 'ai_messages', '0');
      writeSeatKnockout(gameDbOps, { seatId: HUMAN_SEAT_ID, outTurn: 2, outBy: AI_SEAT_IDS[0], outReasons: [], place: 4 });
      assert.equal(readActiveHumanSeatId(), null);
      assert.equal(readSideMessageMode(), 'off');
    });
  });
});

test('the env flag makes the mode off and turns human messaging off', () => {
  withDisableTalkFlag('1', () => {
    withFourSideMatch('aw-mode-gate-env-', () => {
      assert.equal(isHumanMessagingEnabled(), false);
      assert.equal(readSideMessageMode(), 'off');
    });
  });
});
