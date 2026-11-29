/**
 * The note of agreements a commander's latest diplomacy reply could not record.
 *
 * Purpose: The next prompt tells the commander what was dropped, so the note must read back as it was written.
 * When to use: `npm run build:main`, then `node dist/main/gameDb/sideAgreementLimitNotes.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None. Each temporary match is closed afterward.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_SEAT_IDS, HUMAN_SEAT_ID } from '../../shared/seatIds';
import { withFourSideMatch } from '../testSupport/withFourSideMatch';
import { gameDbOps } from './dbConnection';
import { upsertGameConfigValue } from './gameConfigRows';
import {
  readSideAgreementLimitNote,
  SIDE_AGREEMENT_LIMIT_NOTE_KEY_PREFIX,
  writeSideAgreementLimitNote,
  type SideAgreementLimitNote,
} from './sideAgreementLimitNotes';

const OWN = AI_SEAT_IDS[0];

const NOTE: SideAgreementLimitNote = {
  turnNumber: 4,
  entries: [{ cause: 'over_limit', kind: 'non_aggression', counterpartSeatId: HUMAN_SEAT_ID, cap: 1 }],
};

test('a written note is read back', () => {
  withFourSideMatch('aw-agreement-note-', () => {
    writeSideAgreementLimitNote(gameDbOps, OWN, NOTE);
    assert.deepEqual(readSideAgreementLimitNote(OWN), NOTE);
    assert.equal(readSideAgreementLimitNote(AI_SEAT_IDS[1]), null);
  });
});

test('an empty note or null removes the stored one', () => {
  withFourSideMatch('aw-agreement-note-empty-', () => {
    for (const cleared of [{ turnNumber: 5, entries: [] }, null]) {
      writeSideAgreementLimitNote(gameDbOps, OWN, NOTE);
      writeSideAgreementLimitNote(gameDbOps, OWN, cleared);
      assert.equal(readSideAgreementLimitNote(OWN), null);
    }
  });
});

test('a damaged row, or one with no usable entry, reads as null', () => {
  withFourSideMatch('aw-agreement-note-damaged-', () => {
    for (const stored of ['not json', '{"turnNumber":4}', '{"turnNumber":4,"entries":[{"cause":"other"}]}']) {
      upsertGameConfigValue(gameDbOps, `${SIDE_AGREEMENT_LIMIT_NOTE_KEY_PREFIX}${OWN}`, stored);
      assert.equal(readSideAgreementLimitNote(OWN), null, stored);
    }
  });
});
