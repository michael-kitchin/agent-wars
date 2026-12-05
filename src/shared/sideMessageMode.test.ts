/**
 * Side message mode contracts.
 *
 * Purpose: The pure rule decides who may message whom.
 * When to use: `npm run build:main`, then `node dist/shared/sideMessageMode.test.js`.
 * Expected outcome: Every combination of the three inputs maps to the documented mode, and the pair rule follows the mode.
 * Exceptions: None. Assertions throw.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatMessagingAvailable, seatsMayExchangeMessages, sideMessageModeFor, type SideMessageMode } from './sideMessageMode';

test('the mode follows the env flag, the AI-to-AI option, and the human seat', () => {
  const cases: ReadonlyArray<readonly [boolean, boolean, boolean, SideMessageMode]> = [
    [true, true, true, 'off'],
    [true, true, false, 'off'],
    [true, false, true, 'off'],
    [true, false, false, 'off'],
    [false, true, true, 'all'],
    [false, true, false, 'all'],
    [false, false, true, 'human_only'],
    [false, false, false, 'off'],
  ];
  for (const [talkDisabledByEnv, aiToAiMessages, humanSeatActive, expected] of cases) {
    assert.equal(sideMessageModeFor({ talkDisabledByEnv, aiToAiMessages, humanSeatActive }), expected);
  }
});

test('a pair of seats may exchange messages according to the mode', () => {
  const pair = (mode: SideMessageMode, first: string, second: string, human: string | null): boolean =>
    seatsMayExchangeMessages({ mode, firstSeatId: first, secondSeatId: second, activeHumanSeatId: human });
  assert.equal(pair('all', 'h', 'a', 'h'), true);
  assert.equal(pair('all', 'a', 'b', 'h'), true);
  assert.equal(pair('all', 'a', 'a', 'h'), false);
  assert.equal(pair('human_only', 'h', 'a', 'h'), true);
  assert.equal(pair('human_only', 'a', 'h', 'h'), true);
  assert.equal(pair('human_only', 'a', 'b', 'h'), false);
  assert.equal(pair('human_only', 'a', 'b', null), false);
  assert.equal(pair('off', 'h', 'a', 'h'), false);
});

test('the chat panel has something to offer unless nobody can message', () => {
  assert.equal(chatMessagingAvailable({ aiToAiMessages: true, humanSeatActive: true }), true);
  assert.equal(chatMessagingAvailable({ aiToAiMessages: true, humanSeatActive: false }), true);
  assert.equal(chatMessagingAvailable({ aiToAiMessages: false, humanSeatActive: true }), true);
  assert.equal(chatMessagingAvailable({ aiToAiMessages: false, humanSeatActive: false }), false);
});
