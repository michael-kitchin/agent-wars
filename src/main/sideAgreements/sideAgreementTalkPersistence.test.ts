/**
 * Storing the agreements of one talk reply.
 *
 * Purpose: The limits that depend on the match decide which entries are stored, changed, or dropped.
 * When to use: `npm run build:main`, then `node dist/main/sideAgreements/sideAgreementTalkPersistence.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None. The temporary match is closed afterward.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strategicStep, tacticalStep } from '../../shared/matchRecording';
import { AI_SEAT_IDS, HUMAN_SEAT_ID } from '../../shared/seatIds';
import { sideAgreementCaps, sideAgreementOnePerSideKinds, type SideAgreementLimits } from '../../shared/sideAgreementCapRules';
import {
  UNLIMITED_SIDE_AGREEMENT_OPTIONS,
  SIDE_AGREEMENT_REPLACED_BY_GAME_REASON,
  type SideAgreementOptions,
} from '../../shared/sideAgreementOptions';
import { SIDE_AGREEMENT_MAX_OPEN_PER_SIDE } from '../../shared/sideAgreements';
import { getScenarioHomeRegionHexes, listScenarioHomeRegions } from '../gameDb';
import { gameDbOps } from '../gameDb/dbConnection';
import { getSideAgreement, insertSideAgreement, listSideAgreementsForSeat } from '../gameDb/sideAgreementStore';
import type { TalkReplyAgreement } from '../openRouter/talk/sideAgreementReply';
import { decodeRecordPayload } from '../recorder/matchRecordCodec';
import { withSeatedTempGameDb } from '../testSupport/withSeatedTempGameDb';
import { persistTalkAgreements } from './sideAgreementTalkPersistence';
import type { ZoneCodeTranslator } from './sideAgreementZoneCodes';

const OWN = AI_SEAT_IDS[0];
const OTHER = AI_SEAT_IDS[1];
const ACTIVE = new Set<string>([HUMAN_SEAT_ID, OWN, OTHER]);
const FAKE_ZONES: ZoneCodeTranslator = {
  codeToH3: (code) => (code === 'D4' ? 'h-d4' : null),
  h3ToCode: () => null,
};
const EXCLUSIVE_PACTS = limitsFor({ non_aggression: 'exclusive' });

/**
 * The limits of this file's match for the given choices.
 *
 * Purpose: A commander here has two other sides.
 * When to use: The limit cases.
 * Expected outcome: Unlimited for every kind not named.
 * Exceptions: None.
 */
function limitsFor(overrides: Partial<SideAgreementOptions>): SideAgreementLimits {
  const options = { ...UNLIMITED_SIDE_AGREEMENT_OPTIONS, ...overrides };
  return { caps: sideAgreementCaps(options, 2), onePerSideKinds: sideAgreementOnePerSideKinds(options) };
}

/**
 * The largest listed home regions.
 *
 * Purpose: A global start needs regions that can hold opening units.
 * When to use: Before the match in this file.
 * Expected outcome: Up to `count` names.
 * Exceptions: None.
 */
function largestHomeRegions(count: number): string[] {
  return listScenarioHomeRegions()
    .map((name) => ({ name, hexes: getScenarioHomeRegionHexes(name).length }))
    .filter((region) => region.hexes > 0)
    .sort((a, b) => b.hexes - a.hexes || a.name.localeCompare(b.name))
    .slice(0, count)
    .map((region) => region.name);
}

/**
 * Runs a case on a match with one human and two AI seats.
 *
 * Purpose: Agreements need a counterpart that is a seat of the match.
 * When to use: Every case.
 * Expected outcome: `runCase` sees the seats `human`, `opponent`, and `opponent2`.
 * Exceptions: Propagates a reset or case error.
 */
function withMatch(runCase: () => void): void {
  const regions = largestHomeRegions(3);
  assert.equal(regions.length, 3);
  withSeatedTempGameDb('aw-agreement-persist-', {
    gameMapId: 'global',
    seats: [
      { kind: 'human', homeRegion: regions[0] },
      { kind: 'ai', homeRegion: regions[1] },
      { kind: 'ai', homeRegion: regions[2] },
    ],
  }, runCase);
}

/**
 * Builds one reply entry.
 *
 * Purpose: Each case overrides only what it checks.
 * When to use: Every case.
 * Expected outcome: A new active non-aggression entry with the other AI seat that ends on turn 8.
 * Exceptions: None.
 */
function entry(overrides: Partial<TalkReplyAgreement> = {}): TalkReplyAgreement {
  return {
    agreementId: 0,
    withSeatId: OTHER,
    kind: 'non_aggression',
    terms: 'No strikes.',
    zoneCodes: [],
    againstSeatId: null,
    endTurn: 8,
    status: 'active',
    intent: 'keep',
    reason: 'Quiet.',
    ...overrides,
  };
}

/**
 * Reads the payloads of the agreement events in write order.
 *
 * Purpose: The cases check what was recorded.
 * When to use: After a persist call.
 * Expected outcome: One decoded payload per `agreement_recorded` row.
 * Exceptions: None.
 */
function recordedPayloads(): Array<{ previousStatus: string | null; status: string; startTurn: number; endTurn: number }> {
  return gameDbOps
    .getAll<{ payload: Buffer }>(`SELECT payload FROM match_records WHERE record_type = 'agreement_recorded' ORDER BY record_id`)
    .map((row) => decodeRecordPayload(row.payload) as { previousStatus: string | null; status: string; startTurn: number; endTurn: number });
}

/**
 * Stores entries for the commander on turn 5.
 *
 * Purpose: Every case persists at the same step.
 * When to use: Every case.
 * Expected outcome: The stored and dropped counts.
 * Exceptions: Propagates a SQLite error.
 */
function persist(agreements: TalkReplyAgreement[]): { storedCount: number; droppedCount: number } {
  const { storedCount, droppedCount } = persistTalkAgreements({ seatId: OWN, step: strategicStep(5), agreements, activeSeatIds: ACTIVE, zoneTranslator: FAKE_ZONES });
  return { storedCount, droppedCount };
}

/**
 * Stores entries for the commander on turn 5 with limits in force.
 *
 * Purpose: The limit cases also read what was not recorded.
 * When to use: The limit cases.
 * Expected outcome: The whole result. The draw defaults to the first choice.
 * Exceptions: Propagates a SQLite error.
 */
function persistWithLimits(agreements: TalkReplyAgreement[], limits: SideAgreementLimits, draw = 0): ReturnType<typeof persistTalkAgreements> {
  return persistTalkAgreements({
    seatId: OWN, step: strategicStep(5), agreements, activeSeatIds: ACTIVE, zoneTranslator: FAKE_ZONES, limits, random: () => draw,
  });
}

/**
 * The commander's agreements as short facts.
 *
 * Purpose: The limit cases check which agreements were stored and which were ended.
 * When to use: After a persist call.
 * Expected outcome: One `kind side status` line per row, in id order.
 * Exceptions: None.
 */
function storedLines(): string[] {
  return listSideAgreementsForSeat(gameDbOps, OWN).map((row) => `${row.kind} ${row.counterpartSeatId} ${row.status}`);
}

/**
 * Builds entries that differ only in their terms.
 *
 * Purpose: A case fills the room with one side without sending any entry twice.
 * When to use: The per-side limit cases.
 * Expected outcome: `count` entries with the other AI seat.
 * Exceptions: None.
 */
function distinctEntries(count: number): TalkReplyAgreement[] {
  return Array.from({ length: count }, (_unused, index) => entry({ terms: `Term ${index + 1}.` }));
}

test('a new active agreement is stored from the step turn and recorded as new', () => {
  withMatch(() => {
    assert.deepEqual(persist([entry()]), { storedCount: 1, droppedCount: 0 });
    const [row] = listSideAgreementsForSeat(gameDbOps, OWN);
    assert.deepEqual([row?.startTurn, row?.endTurn, row?.status], [5, 8, 'active']);
    assert.equal(recordedPayloads()[0]?.previousStatus, null);
    assert.equal(recordedPayloads().length, 1);
  });
});

test('a new agreement that starts closed, with a side that left, or with a bad zone is dropped', () => {
  withMatch(() => {
    const out = persistTalkAgreements({
      seatId: OWN,
      step: strategicStep(5),
      agreements: [entry({ status: 'ended' }), entry({ withSeatId: HUMAN_SEAT_ID }), entry({ kind: 'no_entry_zone', zoneCodes: ['ZZ'] })],
      activeSeatIds: new Set([OWN, OTHER]),
      zoneTranslator: FAKE_ZONES,
    });
    assert.deepEqual(out, { storedCount: 0, droppedCount: 3, notRecorded: [] });
    const zone = persist([entry({ kind: 'no_entry_zone', zoneCodes: ['D4'] })]);
    assert.equal(zone.storedCount, 1);
    assert.deepEqual(listSideAgreementsForSeat(gameDbOps, OWN)[0]?.zoneH3, ['h-d4']);
  });
});

test('an open agreement past the per-side limit is dropped, counting those stored earlier', () => {
  withMatch(() => {
    const first = SIDE_AGREEMENT_MAX_OPEN_PER_SIDE - 1;
    assert.deepEqual(persist(distinctEntries(first)), { storedCount: first, droppedCount: 0 });
    assert.deepEqual(persist([entry({ terms: 'Last.' }), entry({ terms: 'Over.' })]), { storedCount: 1, droppedCount: 1 });
    assert.equal(listSideAgreementsForSeat(gameDbOps, OWN).length, SIDE_AGREEMENT_MAX_OPEN_PER_SIDE);
  });
});

test('a new entry that repeats an open agreement updates it and adds no copy', () => {
  withMatch(() => {
    persist([entry()]);
    assert.deepEqual(persist([entry({ terms: 'NO STRIKES.', endTurn: 9, reason: 'Again.' })]), { storedCount: 1, droppedCount: 0 });
    const rows = listSideAgreementsForSeat(gameDbOps, OWN);
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0]?.startTurn, rows[0]?.endTurn, rows[0]?.reason], [5, 9, 'Again.']);
    assert.equal(recordedPayloads().length, 2);
  });
});

test('repeating an active deal as proposed keeps it active, and a repeat in the same reply adds no copy', () => {
  withMatch(() => {
    persist([entry()]);
    persist([entry({ status: 'proposed' })]);
    assert.equal(listSideAgreementsForSeat(gameDbOps, OWN)[0]?.status, 'active');
    assert.deepEqual(persist([entry({ terms: 'Fresh.' }), entry({ terms: 'Fresh.' })]), { storedCount: 2, droppedCount: 0 });
    assert.equal(listSideAgreementsForSeat(gameDbOps, OWN).length, 2);
  });
});

test('a proposal repeated as active is upgraded once, and an active deal sent by id as proposed stays active', () => {
  withMatch(() => {
    persist([entry({ status: 'proposed' })]);
    assert.deepEqual(persist([entry({ status: 'active' })]), { storedCount: 1, droppedCount: 0 });
    const [row] = listSideAgreementsForSeat(gameDbOps, OWN);
    assert.equal(row?.status, 'active');
    assert.equal(recordedPayloads().at(-1)?.previousStatus, 'proposed');
    persist([entry({ agreementId: row!.agreementId, status: 'proposed' })]);
    assert.equal(listSideAgreementsForSeat(gameDbOps, OWN)[0]?.status, 'active');
    assert.equal(listSideAgreementsForSeat(gameDbOps, OWN).length, 1);
  });
});

test('a repeat is still applied at the open limit, and not when its other side has left', () => {
  withMatch(() => {
    persist(distinctEntries(SIDE_AGREEMENT_MAX_OPEN_PER_SIDE));
    assert.deepEqual(persist([entry({ terms: 'Term 2.', reason: 'Still.' })]), { storedCount: 1, droppedCount: 0 });
    assert.equal(listSideAgreementsForSeat(gameDbOps, OWN).length, SIDE_AGREEMENT_MAX_OPEN_PER_SIDE);
    const without = new Set<string>([HUMAN_SEAT_ID, OWN]);
    const repeat = [entry({ terms: 'Term 1.' })];
    const result = persistTalkAgreements({ seatId: OWN, step: strategicStep(5), agreements: repeat, activeSeatIds: without, zoneTranslator: FAKE_ZONES });
    assert.deepEqual(result, { storedCount: 0, droppedCount: 1, notRecorded: [] });
  });
});

test('a no-entry zone repeated with the same hexes is one agreement', () => {
  withMatch(() => {
    const zone = (zoneCodes: string[]): TalkReplyAgreement => entry({ kind: 'no_entry_zone', zoneCodes });
    persist([zone(['D4'])]);
    persist([zone(['D4'])]);
    assert.equal(listSideAgreementsForSeat(gameDbOps, OWN).length, 1);
  });
});

test('a different kind, third side, or terms is a separate agreement, and a closing status on a new entry is still dropped', () => {
  withMatch(() => {
    persist([entry()]);
    assert.deepEqual(persist([entry({ kind: 'ceasefire_in_place' }), entry({ terms: 'Other terms.' })]), { storedCount: 2, droppedCount: 0 });
    assert.deepEqual(persist([entry({ status: 'broken_by_me' })]), { storedCount: 0, droppedCount: 1 });
    assert.equal(listSideAgreementsForSeat(gameDbOps, OWN).length, 3);
  });
});

test('an end turn far away is cut to the start plus nine', () => {
  withMatch(() => {
    persist([entry({ endTurn: 35 })]);
    assert.equal(listSideAgreementsForSeat(gameDbOps, OWN)[0]?.endTurn, 14);
  });
});

test('a change is stored and recorded once, and the same change again writes nothing new', () => {
  withMatch(() => {
    persist([entry({ status: 'proposed' })]);
    const id = listSideAgreementsForSeat(gameDbOps, OWN)[0]?.agreementId ?? 0;
    assert.deepEqual(persist([entry({ agreementId: id, status: 'active' })]), { storedCount: 1, droppedCount: 0 });
    assert.deepEqual(recordedPayloads().map((payload) => payload.previousStatus), [null, 'proposed']);
    persist([entry({ agreementId: id, status: 'active' })]);
    assert.equal(recordedPayloads().length, 2);
    assert.equal(getSideAgreement(gameDbOps, id)?.status, 'active');
  });
});

test('a change naming another side, another kind, another seat, or a closed agreement is dropped', () => {
  withMatch(() => {
    persist([entry()]);
    const id = listSideAgreementsForSeat(gameDbOps, OWN)[0]?.agreementId ?? 0;
    const theirs = insertSideAgreement(gameDbOps, {
      seatId: OTHER, counterpartSeatId: OWN, kind: 'non_aggression', terms: 'x', zoneH3: [], againstSeatId: null,
      startTurn: 5, endTurn: 8, status: 'active', intent: 'keep', reason: '',
    });
    const dropped = persist([
      entry({ agreementId: id, withSeatId: HUMAN_SEAT_ID }),
      entry({ agreementId: id, kind: 'ceasefire_in_place' }),
      entry({ agreementId: theirs.agreementId, withSeatId: OWN }),
      entry({ agreementId: 999 }),
    ]);
    assert.deepEqual(dropped, { storedCount: 0, droppedCount: 4 });
    persist([entry({ agreementId: id, status: 'ended' })]);
    assert.deepEqual(persist([entry({ agreementId: id, status: 'active' })]), { storedCount: 0, droppedCount: 1 });
  });
});

test('a tactical step stores nothing', () => {
  withMatch(() => {
    const out = persistTalkAgreements({ seatId: OWN, step: tacticalStep(5, 'b1', 1), agreements: [entry()], activeSeatIds: ACTIVE, zoneTranslator: FAKE_ZONES });
    assert.deepEqual(out, { storedCount: 0, droppedCount: 0, notRecorded: [] });
    assert.equal(listSideAgreementsForSeat(gameDbOps, OWN).length, 0);
  });
});

test('past the cap one new side is picked, and the other is reported', () => {
  withMatch(() => {
    const result = persistWithLimits([entry({ withSeatId: HUMAN_SEAT_ID }), entry()], EXCLUSIVE_PACTS);
    assert.deepEqual([result.storedCount, result.droppedCount], [1, 1]);
    const [row, ...others] = listSideAgreementsForSeat(gameDbOps, OWN);
    assert.equal(others.length, 0);
    assert.equal(result.notRecorded.length, 1);
    const [refused] = result.notRecorded;
    assert.deepEqual([refused?.cause, refused?.kind, refused?.cap], ['over_limit', 'non_aggression', 1]);
    assert.notEqual(row?.counterpartSeatId, refused?.counterpartSeatId);
  });
});

test('under exclusive a newer agreement with the same side replaces the older', () => {
  withMatch(() => {
    persist([entry()]);
    persistWithLimits([entry({ terms: 'No strikes on cities.' })], EXCLUSIVE_PACTS);
    const [older, newer] = listSideAgreementsForSeat(gameDbOps, OWN);
    assert.deepEqual([older?.status, older?.reason], ['ended', SIDE_AGREEMENT_REPLACED_BY_GAME_REASON]);
    assert.deepEqual([newer?.status, newer?.terms], ['active', 'No strikes on cities.']);
  });
});

test('under exclusive a new side is refused while the slot is taken', () => {
  withMatch(() => {
    persist([entry()]);
    const result = persistWithLimits([entry({ withSeatId: HUMAN_SEAT_ID })], EXCLUSIVE_PACTS);
    assert.deepEqual(result.notRecorded.map((refused) => refused.cause), ['over_limit']);
    assert.deepEqual(storedLines(), [`non_aggression ${OTHER} active`]);
  });
});

/**
 * Fills the room with one side using agreements of another kind.
 *
 * Purpose: The per-side limit can refuse an entry that its kind still allows.
 * When to use: The cases about which refusals are reported.
 * Expected outcome: `SIDE_AGREEMENT_MAX_OPEN_PER_SIDE` open information-sharing agreements with the side.
 * Exceptions: Propagates a persist error.
 */
function fillRoomWith(withSeatId: TalkReplyAgreement['withSeatId']): void {
  persist(Array.from({ length: SIDE_AGREEMENT_MAX_OPEN_PER_SIDE }, (_unused, index) =>
    entry({ withSeatId, kind: 'information_sharing', terms: `Share ${index + 1}.` })
  ));
}

test('an entry refused only for room with a side is not reported as a kind limit', () => {
  withMatch(() => {
    fillRoomWith(OTHER);
    fillRoomWith(HUMAN_SEAT_ID);
    const result = persistWithLimits([entry(), entry({ withSeatId: HUMAN_SEAT_ID })], EXCLUSIVE_PACTS);
    assert.deepEqual([result.storedCount, result.droppedCount, result.notRecorded], [0, 2, []]);
  });
});

test('an entry whose kind is full is reported even when its side has no room either', () => {
  withMatch(() => {
    persist([entry()]);
    fillRoomWith(HUMAN_SEAT_ID);
    const result = persistWithLimits([entry({ withSeatId: HUMAN_SEAT_ID })], EXCLUSIVE_PACTS);
    assert.deepEqual(result.notRecorded, [{ cause: 'over_limit', kind: 'non_aggression', counterpartSeatId: HUMAN_SEAT_ID, cap: 1 }]);
  });
});

test('under unlimited two agreements with one side both stay open', () => {
  withMatch(() => {
    persist([entry()]);
    persistWithLimits([entry({ terms: 'Other terms.' })], limitsFor({}));
    assert.deepEqual(storedLines(), [`non_aggression ${OTHER} active`, `non_aggression ${OTHER} active`]);
  });
});

test('a replacement fits at the per-side limit', () => {
  withMatch(() => {
    const others = Array.from({ length: SIDE_AGREEMENT_MAX_OPEN_PER_SIDE - 1 }, (_unused, index) =>
      entry({ kind: 'information_sharing', terms: `Share ${index + 1}.` })
    );
    persist([entry(), ...others]);
    const result = persistWithLimits([entry({ terms: 'Newer pact.' })], EXCLUSIVE_PACTS);
    assert.deepEqual([result.storedCount, result.droppedCount], [1, 0]);
    const open = listSideAgreementsForSeat(gameDbOps, OWN).filter((row) => row.status === 'active');
    assert.equal(open.length, SIDE_AGREEMENT_MAX_OPEN_PER_SIDE);
    assert.equal(listSideAgreementsForSeat(gameDbOps, OWN)[0]?.status, 'ended');
  });
});

test('the reply records as many agreements as the limits allow, whatever the draw', () => {
  for (const draw of [0, 0.99]) {
    withMatch(() => {
      persist(Array.from({ length: SIDE_AGREEMENT_MAX_OPEN_PER_SIDE - 1 }, (_unused, index) =>
        entry({ kind: 'information_sharing', terms: `Share ${index + 1}.` })
      ));
      const reply = [entry({ kind: 'information_sharing', terms: 'Last.' }), entry(), entry({ withSeatId: HUMAN_SEAT_ID })];
      const result = persistWithLimits(reply, EXCLUSIVE_PACTS, draw);
      assert.deepEqual(result.notRecorded.map((refused) => [refused.kind, refused.counterpartSeatId]), [['non_aggression', OTHER]]);
      assert.deepEqual(storedLines().slice(-2), [`information_sharing ${OTHER} active`, `non_aggression ${HUMAN_SEAT_ID} active`]);
    });
  }
});

test('a new entry of a kind that is off is dropped as unavailable', () => {
  withMatch(() => {
    const joint = entry({ kind: 'joint_action', againstSeatId: HUMAN_SEAT_ID });
    const result = persistWithLimits([joint], limitsFor({ joint_action: 'off' }));
    assert.deepEqual(result.notRecorded, [{ cause: 'kind_unavailable', kind: 'joint_action', counterpartSeatId: OTHER, cap: 0 }]);
    assert.deepEqual(storedLines(), []);
  });
});

test('ending an agreement frees its slot for a new one in the same reply', () => {
  withMatch(() => {
    persist([entry()]);
    const id = listSideAgreementsForSeat(gameDbOps, OWN)[0]?.agreementId ?? 0;
    const reply = [entry({ withSeatId: HUMAN_SEAT_ID }), entry({ agreementId: id, status: 'ended' })];
    assert.deepEqual(persistWithLimits(reply, EXCLUSIVE_PACTS).notRecorded, []);
    assert.deepEqual(storedLines(), [`non_aggression ${OTHER} ended`, `non_aggression ${HUMAN_SEAT_ID} active`]);
  });
});

test('an entry that would be dropped anyway does not take the slot', () => {
  for (const draw of [0, 0.99]) {
    withMatch(() => {
      const reply = [entry({ withSeatId: HUMAN_SEAT_ID, status: 'ended' }), entry()];
      const result = persistWithLimits(reply, EXCLUSIVE_PACTS, draw);
      assert.deepEqual([result.storedCount, result.droppedCount, result.notRecorded], [1, 1, []]);
      assert.deepEqual(storedLines(), [`non_aggression ${OTHER} active`]);
    });
  }
});

test('without limits there is no cap and no replacement', () => {
  withMatch(() => {
    const result = persistTalkAgreements({
      seatId: OWN, step: strategicStep(5), agreements: [entry({ withSeatId: HUMAN_SEAT_ID }), entry()], activeSeatIds: ACTIVE, zoneTranslator: FAKE_ZONES,
    });
    assert.deepEqual(result, { storedCount: 2, droppedCount: 0, notRecorded: [] });
  });
});
