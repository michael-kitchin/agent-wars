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
import { isHumanMessagingEnabled, mayExchangeSideMessages, tryReadActiveHumanSeatId, readSideMessageMode } from './sideMessageModeGate';
import { withEnvValue } from '../testSupport/withEnvValue';

test('with no database open the mode is all', () => {
  withEnvValue('AGENT_WARS_DISABLE_TALK', undefined, () => {
    assert.equal(readSideMessageMode(), 'all');
    assert.equal(tryReadActiveHumanSeatId(), null);
  });
});

test('a match with AI-to-AI messages on is all', () => {
  withEnvValue('AGENT_WARS_DISABLE_TALK', undefined, () => {
    withFourSideMatch('aw-mode-gate-all-', () => {
      assert.equal(readSideMessageMode(), 'all');
      assert.equal(mayExchangeSideMessages(AI_SEAT_IDS[0], AI_SEAT_IDS[1]), true);
    });
  });
});

test('a match with AI-to-AI messages off and a human seat is human_only, and only the human pairs may exchange messages', () => {
  withEnvValue('AGENT_WARS_DISABLE_TALK', undefined, () => {
    withFourSideMatch('aw-mode-gate-human-', () => {
      upsertGameConfigValue(gameDbOps, 'ai_messages', '0');
      assert.equal(readSideMessageMode(), 'human_only');
      assert.equal(tryReadActiveHumanSeatId(), HUMAN_SEAT_ID);
      assert.equal(mayExchangeSideMessages(HUMAN_SEAT_ID, AI_SEAT_IDS[0]), true);
      assert.equal(mayExchangeSideMessages(AI_SEAT_IDS[0], HUMAN_SEAT_ID), true);
      assert.equal(mayExchangeSideMessages(AI_SEAT_IDS[0], AI_SEAT_IDS[1]), false);
    });
  });
});

test('a human seat that is out of the match counts as no human', () => {
  withEnvValue('AGENT_WARS_DISABLE_TALK', undefined, () => {
    withFourSideMatch('aw-mode-gate-out-', () => {
      upsertGameConfigValue(gameDbOps, 'ai_messages', '0');
      writeSeatKnockout(gameDbOps, { seatId: HUMAN_SEAT_ID, outTurn: 2, outBy: AI_SEAT_IDS[0], outReasons: [], place: 4 });
      assert.equal(tryReadActiveHumanSeatId(), null);
      assert.equal(readSideMessageMode(), 'off');
    });
  });
});

test('the env flag makes the mode off and turns human messaging off', () => {
  withEnvValue('AGENT_WARS_DISABLE_TALK', '1', () => {
    withFourSideMatch('aw-mode-gate-env-', () => {
      assert.equal(isHumanMessagingEnabled(), false);
      assert.equal(readSideMessageMode(), 'off');
    });
  });
});
