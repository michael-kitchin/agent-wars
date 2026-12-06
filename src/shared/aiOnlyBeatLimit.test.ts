/**
 * Contracts for the AI-only beat limit.
 * Run with: node dist/shared/aiOnlyBeatLimit.test.js
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  aiOnlyBattleEndPresentation,
  aiOnlyBeatLimitForRequest,
  aiOnlyBeatLimitFromStored,
  aiOnlyBeatLimitReached,
  aiOnlyBeatLimitToStored,
  aiOnlyLeaveStartsNextTurn,
  aiOnlyTimedNoticeStillCloses,
  aiOnlyBeatsLeft,
  aiOnlyBeatsLeftIsUrgent,
  formatAiOnlyBeatLimitSentence,
  formatAiOnlyBeatsLeftLabel,
  formatAiOnlyBeatsLeftPrompt,
  formatAiOnlyExitSentence,
  formatAiOnlyQuietSentence,
} from './aiOnlyBeatLimit';

test('aiOnlyBeatLimitForRequest keeps null and a listed number, and stores 30 otherwise', () => {
  assert.equal(aiOnlyBeatLimitForRequest(null), null);
  assert.equal(aiOnlyBeatLimitForRequest(40), 40);
  assert.equal(aiOnlyBeatLimitForRequest(100), 100);
  assert.equal(aiOnlyBeatLimitForRequest(undefined), 30);
  assert.equal(aiOnlyBeatLimitForRequest(7), 30);
});

test('aiOnlyBeatLimitFromStored reads a listed string and treats anything else as unlimited', () => {
  assert.equal(aiOnlyBeatLimitFromStored('20'), 20);
  assert.equal(aiOnlyBeatLimitFromStored('unlimited'), null);
  assert.equal(aiOnlyBeatLimitFromStored(undefined), null);
  assert.equal(aiOnlyBeatLimitFromStored('7'), null);
});

test('aiOnlyBeatLimitToStored writes unlimited or the digits', () => {
  assert.equal(aiOnlyBeatLimitToStored(null), 'unlimited');
  assert.equal(aiOnlyBeatLimitToStored(50), '50');
});

test('aiOnlyBeatLimitReached is true only on a numbered limit that the beat has met', () => {
  assert.equal(aiOnlyBeatLimitReached(19, 20), false);
  assert.equal(aiOnlyBeatLimitReached(20, 20), true);
  assert.equal(aiOnlyBeatLimitReached(9999, null), false);
});

test('formatAiOnlyBeatLimitSentence names the beat count', () => {
  assert.equal(formatAiOnlyBeatLimitSentence(30), 'The battle reached its maximum of 30 beats.');
});

test('aiOnlyBattleEndPresentation times a beat limit, an exit, and a quiet ending while auto-advancing', () => {
  for (const reason of ['exit', 'quiet'] as const) {
    assert.equal(aiOnlyBattleEndPresentation(reason, true), 'timed_dialog');
    assert.equal(aiOnlyBattleEndPresentation(reason, false), 'dialog_until_ok');
  }
  assert.equal(aiOnlyBattleEndPresentation('beat_limit', false), 'dialog_until_ok');
  assert.equal(aiOnlyBattleEndPresentation('beat_limit', true), 'timed_dialog');
  assert.equal(aiOnlyBattleEndPresentation('idle', false), 'dialog_until_ok');
  assert.equal(aiOnlyBattleEndPresentation('idle', true), 'leave_now');
  assert.equal(aiOnlyBattleEndPresentation('elimination', true), 'leave_now');
});

test('aiOnlyLeaveStartsNextTurn starts a turn from a closed dialog or a timed notice', () => {
  const leave = aiOnlyLeaveStartsNextTurn;
  assert.equal(leave({ resultDialogOpen: true, endReason: 'exit', autoAdvance: true }), true);
  assert.equal(leave({ resultDialogOpen: true, endReason: 'quiet', autoAdvance: true }), true);
  assert.equal(leave({ resultDialogOpen: false, endReason: undefined, autoAdvance: true }), true);
  assert.equal(leave({ resultDialogOpen: true, endReason: 'beat_limit', autoAdvance: true }), true);
  assert.equal(leave({ resultDialogOpen: true, endReason: 'beat_limit', autoAdvance: false }), false);
  assert.equal(leave({ resultDialogOpen: true, endReason: 'idle', autoAdvance: true }), false);
  assert.equal(leave({ resultDialogOpen: true, endReason: undefined, autoAdvance: true }), false);
});

test('the disengaged sentences say how the battle ended', () => {
  assert.equal(formatAiOnlyExitSentence(), 'Disengaged: both commanders left the battle.');
  assert.equal(formatAiOnlyQuietSentence(3), 'Disengaged: 3 beats passed with no fighting.');
});

test('aiOnlyTimedNoticeStillCloses stops when the sentence is gone or auto-advance is off', () => {
  assert.equal(aiOnlyTimedNoticeStillCloses('The battle reached its maximum of 30 beats.', true), true);
  assert.equal(aiOnlyTimedNoticeStillCloses('The battle reached its maximum of 30 beats.', false), false);
  assert.equal(aiOnlyTimedNoticeStillCloses(null, true), false);
});

test('aiOnlyBeatsLeft counts down to 0 on the last beat', () => {
  assert.equal(aiOnlyBeatsLeft(1, 30), 29);
  assert.equal(aiOnlyBeatsLeft(30, 30), 0);
  assert.equal(aiOnlyBeatsLeft(31, 30), 0);
  assert.equal(aiOnlyBeatsLeft(25, null), null);
  assert.equal(aiOnlyBeatsLeft(1.5, 30), null);
  assert.equal(aiOnlyBeatsLeft(1, 30.5), null);
});

test('aiOnlyBeatsLeftIsUrgent is true at 5 and below', () => {
  assert.equal(aiOnlyBeatsLeftIsUrgent(6), false);
  assert.equal(aiOnlyBeatsLeftIsUrgent(5), true);
  assert.equal(aiOnlyBeatsLeftIsUrgent(0), true);
});

test('formatAiOnlyBeatsLeftLabel keeps one wording, including 0', () => {
  assert.equal(formatAiOnlyBeatsLeftLabel(5), ' (5 left)');
  assert.equal(formatAiOnlyBeatsLeftLabel(0), ' (0 left)');
});

test('formatAiOnlyBeatsLeftPrompt says the last beat still resolves', () => {
  const text = formatAiOnlyBeatsLeftPrompt(0);
  assert.ok(text.includes('Beats left before this battle ends on its own: 0.'));
  assert.ok(text.includes('This count is 0 on the last beat.'));
  assert.ok(text.includes('This beat still resolves'));
});
