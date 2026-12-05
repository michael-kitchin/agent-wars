/**
 * Talk prompt input follows who may exchange messages.
 *
 * Purpose: With AI-to-AI messages off, a commander addresses, reads, and counts only the player, and offers no agreement.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/talk/talkPromptInput.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None. Each temporary match is closed afterward, and the env flag is restored.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_SEAT_IDS, HUMAN_SEAT_ID, type OwnerId } from '../../../shared/seatIds';
import { strategicStep } from '../../../shared/matchRecording';
import type { TacticalBattleSnapshot } from '../../../shared/tacticalBattleTypes';
import { playerIdCodeFor } from '../../../shared/unitIds';
import { gameDbOps } from '../../gameDb/dbConnection';
import { upsertGameConfigValue } from '../../gameDb/gameConfigRows';
import { insertSentSideMessage, upsertSideStance } from '../../gameDb/sideMessageStore';
import { withFourSideMatch } from '../../testSupport/withFourSideMatch';
import { countUnreadPromptMessages, readSideMessageThreads, readTalkPromptInput, readTalkSides } from './talkPromptInput';

const seatA = AI_SEAT_IDS[0];
const seatB = AI_SEAT_IDS[1];

/**
 * Runs a case in a four-side match with AI-to-AI messages off and the env flag cleared.
 *
 * Purpose: Every case here starts from the same human-only match.
 * When to use: Each case in this file.
 * Expected outcome: The case runs inside the match, and the env flag is restored.
 * Exceptions: Propagates a case error after cleanup.
 */
function withHumanOnlyMatch(runCase: () => void): void {
  const previous = process.env.AGENT_WARS_DISABLE_TALK;
  delete process.env.AGENT_WARS_DISABLE_TALK;
  try {
    withFourSideMatch('aw-talk-input-', () => {
      upsertGameConfigValue(gameDbOps, 'ai_messages', '0');
      runCase();
    });
  } finally {
    if (previous === undefined) delete process.env.AGENT_WARS_DISABLE_TALK;
    else process.env.AGENT_WARS_DISABLE_TALK = previous;
  }
}

test('with AI-to-AI messages off, a commander can address only the human', () => {
  withHumanOnlyMatch(() => {
    const read = readTalkPromptInput({ seatId: seatA, turnNumber: 1, battle: null });
    assert.deepEqual(read.addressableSeatIds, [HUMAN_SEAT_ID]);
    assert.deepEqual(read.input.agreementKinds, []);
    assert.equal(read.input.agreements, null);
  });
});

test('with AI-to-AI messages off, only the human thread is shown and counted', () => {
  withHumanOnlyMatch(() => {
    const step = strategicStep(1);
    insertSentSideMessage(gameDbOps, { fromSeatId: HUMAN_SEAT_ID, toSeatId: seatA, body: 'from the player', step });
    insertSentSideMessage(gameDbOps, { fromSeatId: seatB, toSeatId: seatA, body: 'from the other AI', step });
    const threads = readSideMessageThreads(seatA);
    assert.deepEqual(threads.map((thread) => thread.sideCode), [playerIdCodeFor(HUMAN_SEAT_ID)]);
    assert.equal(countUnreadPromptMessages(seatA), 1);
  });
});

test('with AI-to-AI messages off, a stance toward another AI is not shown, and its record is', () => {
  withHumanOnlyMatch(() => {
    const stance = { stance: 'wary' as const, reason: 'massing', trust: 1, threat: 3, turnNumber: 1 };
    upsertSideStance(gameDbOps, { seatId: seatA, towardSeatId: seatB, ...stance });
    upsertSideStance(gameDbOps, { seatId: seatA, towardSeatId: HUMAN_SEAT_ID, ...stance });
    const sides = readTalkSides(seatA);
    const other = sides.find((side) => side.code === playerIdCodeFor(seatB));
    const human = sides.find((side) => side.code === playerIdCodeFor(HUMAN_SEAT_ID));
    assert.equal(other?.stance, null);
    assert.equal(other?.trust, null);
    assert.equal(human?.stance, 'wary');
  });
});

test('in a battle between two AI commanders with AI-to-AI messages off, no one can be addressed', () => {
  withHumanOnlyMatch(() => {
    const battle = { battleId: 'b-ai-ai', leadPartyId: seatA as OwnerId, opposingPartyId: seatB as OwnerId, tacticalTurnNumber: 1 } as TacticalBattleSnapshot;
    const read = readTalkPromptInput({ seatId: seatA, turnNumber: 1, battle });
    assert.deepEqual(read.addressableSeatIds, []);
  });
});

test('the talk prompt input carries the partner only in human-only mode', () => {
  withHumanOnlyMatch(() => {
    const read = readTalkPromptInput({ seatId: seatA, turnNumber: 1, battle: null });
    assert.equal(read.input.messagePartner?.code, playerIdCodeFor(HUMAN_SEAT_ID));
    upsertGameConfigValue(gameDbOps, 'ai_messages', '1');
    assert.equal(readTalkPromptInput({ seatId: seatA, turnNumber: 1, battle: null }).input.messagePartner, null);
  });
});
