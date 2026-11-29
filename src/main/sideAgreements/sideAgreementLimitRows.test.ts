/**
 * A commander's limits as table rows.
 *
 * Purpose: The prompt table shows what the engine will accept, so both read the same limits.
 * When to use: `npm run build:main`, then `node dist/main/sideAgreements/sideAgreementLimitRows.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None. Each temporary match is closed afterward.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_SEAT_IDS } from '../../shared/seatIds';
import { DEFAULT_SIDE_AGREEMENT_OPTIONS } from '../../shared/sideAgreementOptions';
import { gameDbOps } from '../gameDb/dbConnection';
import { persistSideAgreementOptions } from '../gameDb/sideAgreementOptionsConfig';
import { insertSideAgreement } from '../gameDb/sideAgreementStore';
import { withFourSideMatch } from '../testSupport/withFourSideMatch';
import { readSideAgreementLimitRows } from './sideAgreementLimitRows';

const [OWN, SECOND] = AI_SEAT_IDS;

test('default choices give one unused row per kind, each one per side', () => {
  withFourSideMatch('aw-agreement-rows-default-', () => {
    const rows = readSideAgreementLimitRows(OWN, 1);
    assert.equal(rows?.length, 5);
    for (const row of rows!) {
      assert.deepEqual([row.cap, row.partnerSeatIds, row.freeCount, row.onePerSide], [2, [], 2, true], row.kind);
    }
  });
});

test('an exclusive kind shows its partner, and a kind that is off has no row', () => {
  withFourSideMatch('aw-agreement-rows-stored-', () => {
    persistSideAgreementOptions(gameDbOps, { ...DEFAULT_SIDE_AGREEMENT_OPTIONS, non_aggression: 'exclusive', no_entry_zone: 'off' });
    insertSideAgreement(gameDbOps, {
      seatId: OWN, counterpartSeatId: SECOND, kind: 'non_aggression', terms: 'No strikes.', zoneH3: [], againstSeatId: null,
      startTurn: 1, endTurn: 5, status: 'active', intent: 'keep', reason: '',
    });
    const rows = readSideAgreementLimitRows(OWN, 2)!;
    const pact = rows.find((row) => row.kind === 'non_aggression');
    assert.deepEqual([pact?.cap, pact?.partnerSeatIds, pact?.freeCount, pact?.onePerSide], [1, [SECOND], 0, true]);
    assert.equal(rows.some((row) => row.kind === 'no_entry_zone'), false);
    assert.deepEqual(readSideAgreementLimitRows(OWN, 9)!.find((row) => row.kind === 'non_aggression')?.partnerSeatIds, []);
  });
});

test('a match with no seats has no rows to show', () => {
  withFourSideMatch('aw-agreement-rows-no-seats-', () => {
    gameDbOps.run('DELETE FROM seats');
    assert.equal(readSideAgreementLimitRows(OWN, 1), null);
  });
});
