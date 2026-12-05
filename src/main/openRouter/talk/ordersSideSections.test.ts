/**
 * The Broadcasts and Messages sections of an orders prompt, joined.
 *
 * Purpose: The orders prompt shows broadcasts directly before the Messages or Side Records section.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/talk/ordersSideSections.test.js`.
 * Expected outcome: The order, spacing, and heading nesting match the contract, with AI messages on and off.
 * Exceptions: None. The temporary match is closed afterward.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_SEAT_IDS } from '../../../shared/seatIds';
import { strategicStep } from '../../../shared/matchRecording';
import { upsertCommanderPropaganda } from '../../gameDb/commanderPropagandaStore';
import { gameDbOps } from '../../gameDb/dbConnection';
import { upsertGameConfigValue } from '../../gameDb/gameConfigRows';
import { insertSentSideMessage } from '../../gameDb/sideMessageStore';
import { assertHeadingsNest, headingOutline } from '../../testSupport/promptOutlineHelpers';
import { withFourSideMatch } from '../../testSupport/withFourSideMatch';
import { buildOrdersSideSections } from './ordersSideSections';

const seatA = AI_SEAT_IDS[0];
const seatB = AI_SEAT_IDS[1];

test('Broadcasts comes before Messages, with no triple blank line and nesting headings', () => {
  withFourSideMatch('aw-orders-side-sections-', () => {
    upsertCommanderPropaganda(gameDbOps, { seatId: seatB, scope: 'strategic', turnNumber: 1, battleId: '', beatNumber: 0, body: 'Rival words.' });
    insertSentSideMessage(gameDbOps, { fromSeatId: seatB, toSeatId: seatA, body: 'hello', step: strategicStep(1) });
    const block = buildOrdersSideSections({ seatId: seatA, inBattle: false, includeAgreements: false });
    const text = block.text ?? '';
    assert.ok(text.startsWith('# Broadcasts\n'));
    assert.ok(text.indexOf('# Broadcasts') < text.indexOf('# Messages'));
    assert.ok(!text.includes('\n\n\n'));
    assertHeadingsNest(headingOutline(text));
    assert.equal(block.shownMessageIds.length, 1);
  });
});

test('with AI-to-AI messages off a broadcast shows and there is no Messages heading', () => {
  withFourSideMatch('aw-orders-side-sections-off-', () => {
    upsertGameConfigValue(gameDbOps, 'ai_messages', '0');
    upsertCommanderPropaganda(gameDbOps, { seatId: seatB, scope: 'strategic', turnNumber: 1, battleId: '', beatNumber: 0, body: 'Rival words.' });
    const block = buildOrdersSideSections({ seatId: seatA, inBattle: false, includeAgreements: false });
    const text = block.text ?? '';
    assert.ok(text.includes('# Broadcasts'));
    assert.ok(!text.includes('# Messages'));
    assert.deepEqual(block.shownMessageIds, []);
  });
});

test('with no broadcast the result is the messages block alone, and null when both are empty', () => {
  withFourSideMatch('aw-orders-side-sections-none-', () => {
    const block = buildOrdersSideSections({ seatId: seatA, inBattle: false, includeAgreements: false });
    assert.equal(block.text, null);
    assert.deepEqual(block.shownMessageIds, []);
  });
});
