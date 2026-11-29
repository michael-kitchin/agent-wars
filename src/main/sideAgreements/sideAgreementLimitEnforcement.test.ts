/**
 * Closing stored agreements that no longer fit the match.
 *
 * Purpose: After a change of the options or a knockout, the game ends what the limits no longer allow, newest kept.
 * When to use: `npm run build:main`, then `node dist/main/sideAgreements/sideAgreementLimitEnforcement.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None. Each temporary match is closed afterward.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_SEAT_IDS, HUMAN_SEAT_ID, type SeatId } from '../../shared/seatIds';
import {
  UNLIMITED_SIDE_AGREEMENT_OPTIONS,
  SIDE_AGREEMENT_ENDED_BY_GAME_REASON,
  SIDE_AGREEMENT_REPLACED_BY_GAME_REASON,
  type SideAgreementOptions,
} from '../../shared/sideAgreementOptions';
import { gameDbOps } from '../gameDb/dbConnection';
import { upsertGameConfigValue } from '../gameDb/gameConfigRows';
import { writeSeatKnockout } from '../gameDb/seatRosterStore';
import { persistSideAgreementOptions } from '../gameDb/sideAgreementOptionsConfig';
import { getSideAgreement, insertSideAgreement, type SideAgreementInsert, type SideAgreementRow } from '../gameDb/sideAgreementStore';
import { decodeRecordPayload } from '../recorder/matchRecordCodec';
import { withFourSideMatch } from '../testSupport/withFourSideMatch';
import { enforceSideAgreementLimits } from './sideAgreementLimitEnforcement';

const [OWN, SECOND, THIRD] = AI_SEAT_IDS;

/**
 * Runs a case on turn 5 of a four-side match.
 *
 * Purpose: The cases need agreements that began on earlier turns.
 * When to use: Every case.
 * Expected outcome: `runCase` sees turn 5.
 * Exceptions: Propagates a reset or case error.
 */
function onTurnFive(prefix: string, runCase: () => void): void {
  withFourSideMatch(prefix, () => {
    gameDbOps.run('UPDATE turn_state SET turn_number = ? WHERE id = 1', [5]);
    runCase();
  });
}

/**
 * Stores one open agreement of the first AI commander.
 *
 * Purpose: Each case sets only the fields it is about.
 * When to use: Building the stored state of a case.
 * Expected outcome: An active non-aggression agreement with the second AI seat from turn 1 to turn 9, unless overridden.
 * Exceptions: Propagates a SQLite error.
 */
function store(overrides: Partial<SideAgreementInsert> = {}): SideAgreementRow {
  return insertSideAgreement(gameDbOps, {
    seatId: OWN,
    counterpartSeatId: SECOND,
    kind: 'non_aggression',
    terms: 'No strikes.',
    zoneH3: [],
    againstSeatId: null,
    startTurn: 1,
    endTurn: 9,
    status: 'active',
    intent: 'keep',
    reason: 'Quiet.',
    ...overrides,
  });
}

/**
 * Stores choices that differ from Unlimited for some kinds.
 *
 * Purpose: Each case names only the kinds it restricts.
 * When to use: Before enforcing the limits.
 * Expected outcome: The match holds the choices.
 * Exceptions: Propagates a SQLite error.
 */
function choose(overrides: Partial<SideAgreementOptions>): void {
  persistSideAgreementOptions(gameDbOps, { ...UNLIMITED_SIDE_AGREEMENT_OPTIONS, ...overrides });
}

/**
 * Marks one seat as out of the match.
 *
 * Purpose: A knockout lowers the number of other sides.
 * When to use: The knockout cases.
 * Expected outcome: The seat is no longer active.
 * Exceptions: Propagates a SQLite error.
 */
function knockOut(seatId: SeatId): void {
  writeSeatKnockout(gameDbOps, { seatId, outTurn: 4, outBy: null, outReasons: ['no_city_hexes'], place: 4 });
}

/**
 * The stored status of one agreement.
 *
 * Purpose: Most cases check which row was closed.
 * When to use: After enforcing the limits.
 * Expected outcome: The status column.
 * Exceptions: None.
 */
function statusOf(row: SideAgreementRow): string | undefined {
  return getSideAgreement(gameDbOps, row.agreementId)?.status;
}

test('default choices close nothing', () => {
  onTurnFive('aw-agreement-enforce-default-', () => {
    store();
    store({ counterpartSeatId: THIRD, startTurn: 3 });
    assert.deepEqual(enforceSideAgreementLimits({ cause: 'options_changed' }), { closedCount: 0 });
  });
});

test('exclusive keeps the newest partner and ends the older with the game reason', () => {
  onTurnFive('aw-agreement-enforce-exclusive-', () => {
    const older = store();
    const newer = store({ counterpartSeatId: THIRD, startTurn: 3 });
    choose({ non_aggression: 'exclusive' });
    assert.deepEqual(enforceSideAgreementLimits({ cause: 'options_changed' }), { closedCount: 1 });
    const closed = getSideAgreement(gameDbOps, older.agreementId);
    assert.deepEqual([closed?.status, closed?.reason, closed?.endTurn], ['ended', SIDE_AGREEMENT_ENDED_BY_GAME_REASON, 5]);
    assert.equal(statusOf(newer), 'active');
  });
});

test('off closes every agreement of that kind and no other', () => {
  onTurnFive('aw-agreement-enforce-off-', () => {
    const pact = store();
    const sharing = store({ kind: 'information_sharing', counterpartSeatId: THIRD });
    choose({ non_aggression: 'off' });
    enforceSideAgreementLimits({ cause: 'options_changed' });
    assert.deepEqual([statusOf(pact), statusOf(sharing)], ['ended', 'active']);
  });
});

test('a proposed agreement counts like an active one', () => {
  onTurnFive('aw-agreement-enforce-proposed-', () => {
    const proposed = store({ status: 'proposed' });
    const active = store({ counterpartSeatId: THIRD, startTurn: 2 });
    choose({ non_aggression: 'exclusive' });
    enforceSideAgreementLimits({ cause: 'options_changed' });
    assert.deepEqual([statusOf(proposed), statusOf(active)], ['ended', 'active']);
  });
});

test('the human counts as a side', () => {
  onTurnFive('aw-agreement-enforce-human-', () => {
    const withHuman = store({ counterpartSeatId: HUMAN_SEAT_ID, startTurn: 2 });
    const withAi = store();
    choose({ non_aggression: 'exclusive' });
    enforceSideAgreementLimits({ cause: 'options_changed' });
    assert.deepEqual([statusOf(withHuman), statusOf(withAi)], ['active', 'ended']);
  });
});

test('a closed agreement writes an event', () => {
  onTurnFive('aw-agreement-enforce-event-', () => {
    const pact = store();
    choose({ non_aggression: 'off' });
    enforceSideAgreementLimits({ cause: 'options_changed' });
    const newest = gameDbOps.getOne<{ recordType: string; payload: Buffer }>(
      'SELECT record_type AS recordType, payload FROM match_records ORDER BY record_id DESC LIMIT 1'
    );
    assert.equal(newest?.recordType, 'agreement_recorded');
    const payload = decodeRecordPayload(newest!.payload) as { agreementId: number; status: string };
    assert.deepEqual([payload.agreementId, payload.status], [pact.agreementId, 'ended']);
  });
});

test('a second call closes nothing', () => {
  onTurnFive('aw-agreement-enforce-twice-', () => {
    store();
    choose({ non_aggression: 'off' });
    assert.deepEqual(enforceSideAgreementLimits({ cause: 'options_changed' }), { closedCount: 1 });
    assert.deepEqual(enforceSideAgreementLimits({ cause: 'options_changed' }), { closedCount: 0 });
  });
});

test('exclusive keeps only the newest agreement with one side', () => {
  onTurnFive('aw-agreement-enforce-one-per-side-', () => {
    const older = store({ terms: 'No strikes.' });
    const newer = store({ terms: 'No strikes on cities.', startTurn: 3 });
    choose({});
    assert.deepEqual(enforceSideAgreementLimits({ cause: 'options_changed' }), { closedCount: 0 });
    choose({ non_aggression: 'exclusive' });
    enforceSideAgreementLimits({ cause: 'options_changed' });
    assert.deepEqual([statusOf(older), statusOf(newer)], ['ended', 'active']);
    assert.equal(getSideAgreement(gameDbOps, older.agreementId)?.reason, SIDE_AGREEMENT_REPLACED_BY_GAME_REASON);
  });
});

test('opening an unfinished match ends what the limits no longer allow', () => {
  onTurnFive('aw-agreement-enforce-opened-', () => {
    const pact = store();
    choose({ non_aggression: 'off' });
    assert.deepEqual(enforceSideAgreementLimits({ cause: 'match_opened' }), { closedCount: 1 });
    assert.equal(statusOf(pact), 'ended');
  });
});

test('opening a finished match leaves its agreements as recorded', () => {
  onTurnFive('aw-agreement-enforce-finished-', () => {
    const pact = store();
    choose({ non_aggression: 'off' });
    upsertGameConfigValue(gameDbOps, 'game_over', '1');
    assert.deepEqual(enforceSideAgreementLimits({ cause: 'match_opened' }), { closedCount: 0 });
    assert.equal(statusOf(pact), 'active');
  });
});

test('a database error partway through leaves every agreement open', () => {
  onTurnFive('aw-agreement-enforce-atomic-', () => {
    const first = store();
    const second = store({ counterpartSeatId: THIRD, startTurn: 2 });
    choose({ non_aggression: 'off' });
    gameDbOps.run(`CREATE TRIGGER refuse_second_close BEFORE UPDATE ON side_agreements
      WHEN OLD.agreement_id = ${second.agreementId} BEGIN SELECT RAISE(ABORT, 'refused'); END`);
    assert.deepEqual(enforceSideAgreementLimits({ cause: 'options_changed' }), { closedCount: 0 });
    assert.deepEqual([statusOf(first), statusOf(second)], ['active', 'active']);
    assert.equal(gameDbOps.getOne<{ total: number }>(`SELECT COUNT(*) AS total FROM match_records WHERE record_type = 'agreement_recorded'`)?.total, 0);
    gameDbOps.run('DROP TRIGGER refuse_second_close');
    assert.deepEqual(enforceSideAgreementLimits({ cause: 'options_changed' }), { closedCount: 2 });
  });
});

test('a knocked-out partner lowers the count by itself and its agreement is not rewritten', () => {
  onTurnFive('aw-agreement-enforce-partner-out-', () => {
    const withOut = store();
    const withIn = store({ counterpartSeatId: THIRD, startTurn: 2 });
    choose({ non_aggression: 'limited' });
    knockOut(SECOND);
    assert.deepEqual(enforceSideAgreementLimits({ cause: 'knockout' }), { closedCount: 0 });
    assert.deepEqual([statusOf(withOut), statusOf(withIn)], ['active', 'active']);
  });
});

test('a knockout of another side lowers the cap', () => {
  onTurnFive('aw-agreement-enforce-other-out-', () => {
    const older = store();
    const newer = store({ counterpartSeatId: THIRD, startTurn: 2 });
    choose({ non_aggression: 'limited' });
    knockOut(HUMAN_SEAT_ID);
    assert.deepEqual(enforceSideAgreementLimits({ cause: 'knockout' }), { closedCount: 1 });
    assert.deepEqual([statusOf(older), statusOf(newer)], ['ended', 'active']);
  });
});

test('a joint action against a side that has left is closed', () => {
  onTurnFive('aw-agreement-enforce-against-out-', () => {
    const joint = store({ kind: 'joint_action', againstSeatId: THIRD });
    knockOut(THIRD);
    enforceSideAgreementLimits({ cause: 'knockout' });
    const closed = getSideAgreement(gameDbOps, joint.agreementId);
    assert.deepEqual([closed?.status, closed?.reason], ['ended', SIDE_AGREEMENT_ENDED_BY_GAME_REASON]);
  });
});
