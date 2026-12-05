/**
 * Storing a closed talk round.
 *
 * Purpose: Messages and changed stances are written together, and a moved match generation stores nothing.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/talk/talkRoundPersistence.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None. The temporary match is closed afterward.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_SEAT_IDS, HUMAN_SEAT_ID, type SeatId } from '../../../shared/seatIds';
import { strategicStep } from '../../../shared/matchRecording';
import { DEFAULT_SIDE_AGREEMENT_OPTIONS } from '../../../shared/sideAgreementOptions';
import { getScenarioHomeRegionHexes, listScenarioHomeRegions } from '../../gameDb';
import { gameDbOps } from '../../gameDb/dbConnection';
import { upsertGameConfigValue } from '../../gameDb/gameConfigRows';
import { writeSeatKnockout } from '../../gameDb/seatRosterStore';
import { listSentSideMessages, listSideStances } from '../../gameDb/sideMessageStore';
import { advanceMatchGeneration, getMatchGeneration } from '../../matchGeneration';
import { decodeRecordPayload } from '../../recorder/matchRecordCodec';
import { withSeatedTempGameDb } from '../../testSupport/withSeatedTempGameDb';
import { readSideAgreementLimitNote } from '../../gameDb/sideAgreementLimitNotes';
import { persistSideAgreementOptions } from '../../gameDb/sideAgreementOptionsConfig';
import { listSideAgreementsForSeat } from '../../gameDb/sideAgreementStore';
import * as sideAgreementAvailability from '../../sideAgreements/sideAgreementAvailability';
import type { TalkSeatResult } from './requestTalk';
import type { TalkReplyAgreement } from './sideAgreementReply';
import { persistTalkRound } from './talkRoundPersistence';

const step = strategicStep(4);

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

function spoke(to: SeatId, text: string, stance: boolean, agreements: TalkReplyAgreement[] = []): TalkSeatResult {
  return {
    kind: 'spoke',
    costUsd: 0.1,
    reply: {
      messages: [{ toSeatId: to, text }],
      stances: stance ? [{ towardSeatId: to, stance: 'wary', reason: 'massing', trust: 1, threat: 3 }] : [],
      agreements,
      droppedCount: 0,
    },
  };
}

function eventTypes(): string[] {
  return gameDbOps.getAll<{ record_type: string }>(
    `SELECT record_type FROM match_records WHERE record_type IN ('message_sent', 'stance_declared') ORDER BY record_id`
  ).map((row) => row.record_type);
}

test('a closed round stores messages, stances, and events, and skips a seat that is out', () => {
  const regions = largestHomeRegions(3);
  assert.equal(regions.length, 3);
  withSeatedTempGameDb('aw-talk-persist-', {
    gameMapId: 'global',
    seats: [
      { kind: 'human', homeRegion: regions[0] },
      { kind: 'ai', homeRegion: regions[1] },
      { kind: 'ai', homeRegion: regions[2] },
    ],
  }, () => {
    const generation = getMatchGeneration();
    const results = new Map([
      [AI_SEAT_IDS[0], spoke(HUMAN_SEAT_ID, 'from-a', true)],
      [AI_SEAT_IDS[1], spoke(AI_SEAT_IDS[0], 'from-b', true)],
    ]);
    const stored = persistTalkRound(step, results, generation);
    assert.equal(stored.get(AI_SEAT_IDS[0])?.[0]?.text, 'from-a');
    assert.equal(listSentSideMessages(gameDbOps).length, 2);
    const storedStance = listSideStances(gameDbOps, AI_SEAT_IDS[0])[0];
    assert.equal(storedStance?.stance, 'wary');
    assert.deepEqual([storedStance?.trust, storedStance?.threat], [1, 3]);
    const stanceEvent = decodeRecordPayload(gameDbOps.getOne<{ payload: Buffer }>(
      `SELECT payload FROM match_records WHERE record_type = 'stance_declared' ORDER BY record_id LIMIT 1`
    )?.payload ?? Buffer.alloc(0)) as { trust?: number; threat?: number };
    assert.deepEqual([stanceEvent.trust, stanceEvent.threat], [1, 3]);
    assert.deepEqual(eventTypes(), ['message_sent', 'stance_declared', 'message_sent', 'stance_declared']);

    gameDbOps.run(`UPDATE seats SET out_turn = 2 WHERE seat_id = ?`, [AI_SEAT_IDS[0]]);
    const skipped = persistTalkRound(step, new Map([[AI_SEAT_IDS[1], spoke(AI_SEAT_IDS[0], 'too-late', false)]]), generation);
    assert.equal(skipped.size, 0);
    assert.equal(listSentSideMessages(gameDbOps).filter((row) => row.body === 'too-late').length, 0);

    const again = persistTalkRound(step, new Map([[AI_SEAT_IDS[0], spoke(HUMAN_SEAT_ID, 'again', true)]]), generation);
    assert.equal(again.get(AI_SEAT_IDS[0])?.[0]?.text, 'again');
    assert.equal(eventTypes().filter((type) => type === 'stance_declared').length, 2);

    const moved = getMatchGeneration();
    advanceMatchGeneration('new_game');
    const dropped = persistTalkRound(step, new Map([[AI_SEAT_IDS[0], spoke(HUMAN_SEAT_ID, 'stale', false)]]), moved);
    assert.equal(dropped.size, 0);
    assert.equal(listSentSideMessages(gameDbOps).some((row) => row.body === 'stale'), false);
    const payload = decodeRecordPayload(gameDbOps.getOne<{ payload: Buffer }>(
      `SELECT payload FROM match_records WHERE record_type = 'message_sent' ORDER BY record_id LIMIT 1`
    )?.payload ?? Buffer.alloc(0));
    assert.equal((payload as { text?: string }).text, 'from-a');
  });
});

/**
 * Builds a new active agreement entry with the other AI seat.
 *
 * Purpose: The agreement cases need one valid entry in a spoken reply.
 * When to use: The agreement cases below.
 * Expected outcome: A non-aggression entry that ends on turn 8.
 * Exceptions: None.
 */
function agreementEntry(): TalkReplyAgreement {
  return {
    agreementId: 0,
    withSeatId: AI_SEAT_IDS[1],
    kind: 'non_aggression',
    terms: 'No strikes.',
    zoneCodes: [],
    againstSeatId: null,
    endTurn: 8,
    status: 'active',
    intent: 'keep',
    reason: 'Quiet.',
  };
}

/**
 * Runs a case on a match with one human and two AI seats.
 *
 * Purpose: The agreement cases need a second AI seat as the counterpart.
 * When to use: The agreement cases below.
 * Expected outcome: `runCase` sees the seats `human`, `opponent`, and `opponent2`.
 * Exceptions: Propagates a reset or case error.
 */
function withAgreementMatch(runCase: () => void): void {
  const regions = largestHomeRegions(3);
  withSeatedTempGameDb('aw-talk-persist-agreements-', {
    gameMapId: 'global',
    seats: [
      { kind: 'human', homeRegion: regions[0] },
      { kind: 'ai', homeRegion: regions[1] },
      { kind: 'ai', homeRegion: regions[2] },
    ],
  }, runCase);
}

test('a spoken strategic reply stores its agreement and event beside the message and stance', () => {
  withAgreementMatch(() => {
    const results = new Map([[AI_SEAT_IDS[0], spoke(HUMAN_SEAT_ID, 'hello', true, [agreementEntry()])]]);
    persistTalkRound(step, results, getMatchGeneration());
    assert.equal(listSentSideMessages(gameDbOps).length, 1);
    assert.equal(listSideStances(gameDbOps, AI_SEAT_IDS[0]).length, 1);
    assert.equal(listSideAgreementsForSeat(gameDbOps, AI_SEAT_IDS[0]).length, 1);
    const events = gameDbOps.getAll<{ record_type: string }>(`SELECT record_type FROM match_records WHERE record_type = 'agreement_recorded'`);
    assert.equal(events.length, 1);
  });
});

test('a failed agreement insert rolls back the messages of the round', () => {
  withAgreementMatch(() => {
    gameDbOps.run('DROP TABLE side_agreements');
    const results = new Map([[AI_SEAT_IDS[0], spoke(HUMAN_SEAT_ID, 'hello', false, [agreementEntry()])]]);
    const stored = persistTalkRound(step, results, getMatchGeneration());
    assert.equal(stored.size, 0);
    assert.equal(listSentSideMessages(gameDbOps).length, 0);
  });
});

test('a reply saved while the limits cannot be read is stored without a cap, and its old note is removed', (t) => {
  withAgreementMatch(() => {
    persistSideAgreementOptions(gameDbOps, { ...DEFAULT_SIDE_AGREEMENT_OPTIONS, non_aggression: 'exclusive' });
    const generation = getMatchGeneration();
    const both = [agreementEntry(), { ...agreementEntry(), withSeatId: HUMAN_SEAT_ID }];
    persistTalkRound(step, new Map([[AI_SEAT_IDS[0], spoke(HUMAN_SEAT_ID, 'two', false, both)]]), generation);
    assert.equal(readSideAgreementLimitNote(AI_SEAT_IDS[0])?.entries.length, 1);

    // The reader answers null for a closed database or a read error, which the open test match cannot produce on its own.
    t.mock.method(sideAgreementAvailability, 'readSideAgreementAvailability', () => null);
    const more = [{ ...agreementEntry(), withSeatId: HUMAN_SEAT_ID, terms: 'No strikes on cities.' }];
    persistTalkRound(strategicStep(5), new Map([[AI_SEAT_IDS[0], spoke(HUMAN_SEAT_ID, 'again', false, more)]]), generation);
    assert.equal(listSideAgreementsForSeat(gameDbOps, AI_SEAT_IDS[0]).length, 2);
    assert.equal(readSideAgreementLimitNote(AI_SEAT_IDS[0]), null);
  });
});

test('a round notes what the limits left out, keeps the note while the seat is silent, and clears it on its next reply', () => {
  withAgreementMatch(() => {
    persistSideAgreementOptions(gameDbOps, { ...DEFAULT_SIDE_AGREEMENT_OPTIONS, non_aggression: 'exclusive' });
    const generation = getMatchGeneration();
    const both = [agreementEntry(), { ...agreementEntry(), withSeatId: HUMAN_SEAT_ID }];
    persistTalkRound(step, new Map([[AI_SEAT_IDS[0], spoke(HUMAN_SEAT_ID, 'two', false, both)]]), generation);
    assert.equal(listSideAgreementsForSeat(gameDbOps, AI_SEAT_IDS[0]).length, 1);
    assert.equal(readSideAgreementLimitNote(AI_SEAT_IDS[0])?.entries.length, 1);

    persistTalkRound(strategicStep(5), new Map([[AI_SEAT_IDS[1], spoke(HUMAN_SEAT_ID, 'other seat', false)]]), generation);
    assert.equal(readSideAgreementLimitNote(AI_SEAT_IDS[0])?.turnNumber, 4);

    persistTalkRound(strategicStep(6), new Map([[AI_SEAT_IDS[0], spoke(HUMAN_SEAT_ID, 'quiet', false)]]), generation);
    assert.equal(readSideAgreementLimitNote(AI_SEAT_IDS[0]), null);
  });
});

test('a round that finishes after AI-to-AI messages were turned off stores its message to the human and no agreement', () => {
  withAgreementMatch(() => {
    const generation = getMatchGeneration();
    upsertGameConfigValue(gameDbOps, 'ai_messages', '0');
    const results = new Map([[AI_SEAT_IDS[0], spoke(HUMAN_SEAT_ID, 'still talking', true, [agreementEntry()])]]);
    const stored = persistTalkRound(step, results, generation);
    assert.equal(stored.get(AI_SEAT_IDS[0])?.length, 1);
    assert.equal(listSentSideMessages(gameDbOps).length, 1);
    assert.equal(listSideStances(gameDbOps, AI_SEAT_IDS[0]).length, 1);
    assert.equal(listSideAgreementsForSeat(gameDbOps, AI_SEAT_IDS[0]).length, 0);
    assert.equal(readSideAgreementLimitNote(AI_SEAT_IDS[0]), null);
    assert.deepEqual(eventTypes(), ['message_sent', 'stance_declared']);
  });
});

test('with AI-to-AI messages off, a message and a stance toward another AI are not stored', () => {
  withAgreementMatch(() => {
    upsertGameConfigValue(gameDbOps, 'ai_messages', '0');
    const result: TalkSeatResult = {
      kind: 'spoke',
      costUsd: 0.1,
      reply: {
        messages: [
          { toSeatId: HUMAN_SEAT_ID, text: 'to you' },
          { toSeatId: AI_SEAT_IDS[1], text: 'to the other AI' },
        ],
        stances: [
          { towardSeatId: HUMAN_SEAT_ID, stance: 'wary', reason: 'massing', trust: 1, threat: 3 },
          { towardSeatId: AI_SEAT_IDS[1], stance: 'wary', reason: 'massing', trust: 1, threat: 3 },
        ],
        agreements: [],
        droppedCount: 0,
      },
    };
    const stored = persistTalkRound(step, new Map([[AI_SEAT_IDS[0], result]]), getMatchGeneration());
    assert.deepEqual(stored.get(AI_SEAT_IDS[0])?.map((message) => message.toSeatId), [HUMAN_SEAT_ID]);
    assert.deepEqual(listSentSideMessages(gameDbOps).map((message) => message.toSeatId), [HUMAN_SEAT_ID]);
    assert.deepEqual(listSideStances(gameDbOps, AI_SEAT_IDS[0]).map((row) => row.towardSeatId), [HUMAN_SEAT_ID]);
  });
});

test('with AI-to-AI messages off and the human out of the match, nothing is stored', () => {
  withAgreementMatch(() => {
    upsertGameConfigValue(gameDbOps, 'ai_messages', '0');
    writeSeatKnockout(gameDbOps, { seatId: HUMAN_SEAT_ID, outTurn: 2, outBy: AI_SEAT_IDS[0], outReasons: [], place: 3 });
    const stored = persistTalkRound(step, new Map([[AI_SEAT_IDS[0], spoke(AI_SEAT_IDS[1], 'hello', true)]]), getMatchGeneration());
    assert.equal(stored.size, 0);
    assert.equal(listSentSideMessages(gameDbOps).length, 0);
    assert.equal(listSideStances(gameDbOps, AI_SEAT_IDS[0]).length, 0);
  });
});
