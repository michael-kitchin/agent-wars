/**
 * What the current match allows for agreements.
 *
 * Purpose: The limits come from the stored choices and the number of sides still playing.
 * When to use: `npm run build:main`, then `node dist/main/sideAgreements/sideAgreementAvailability.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None. The temporary match is closed afterward.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UNLIMITED_SIDE_AGREEMENT_OPTIONS } from '../../shared/sideAgreementOptions';
import { gameDbOps } from '../gameDb/dbConnection';
import { persistSideAgreementOptions } from '../gameDb/sideAgreementOptionsConfig';
import { withFourSideMatch } from '../testSupport/withFourSideMatch';
import { readSideAgreementAvailability } from './sideAgreementAvailability';

test('with default choices every kind is open to all but one of the three other sides, one per side', () => {
  withFourSideMatch('aw-agreement-availability-default-', () => {
    const availability = readSideAgreementAvailability();
    assert.equal(availability?.opponentCount, 3);
    assert.deepEqual(Object.values(availability!.caps), [2, 2, 2, 2, 2]);
    assert.equal(availability!.onePerSideKinds.size, 5);
  });
});

test('the caps, the one-per-side kinds, and the available kinds follow the stored choices', () => {
  withFourSideMatch('aw-agreement-availability-stored-', () => {
    persistSideAgreementOptions(gameDbOps, { ...UNLIMITED_SIDE_AGREEMENT_OPTIONS, non_aggression: 'exclusive', no_entry_zone: 'off' });
    const availability = readSideAgreementAvailability();
    assert.equal(availability?.caps.non_aggression, 1);
    assert.equal(availability?.caps.no_entry_zone, 0);
    assert.deepEqual([...availability!.onePerSideKinds], ['non_aggression']);
    assert.equal(availability!.kinds.includes('no_entry_zone'), false);
  });
});

test('a match with no seats has no limits to apply', () => {
  withFourSideMatch('aw-agreement-availability-no-seats-', () => {
    gameDbOps.run('DELETE FROM seats');
    assert.equal(readSideAgreementAvailability(), null);
  });
});
