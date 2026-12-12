/**
 * One talk call against a fake chat transport.
 *
 * Purpose: The call sends two messages and no tools, keeps other sides' private messages out, limits a battle to the side being fought, offers only the agreement kinds the match allows, and records a talk consult only on the match it started on.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/talk/requestTalk.test.js`.
 * Expected outcome: The cases below. The generation case is last because it moves the process-wide match generation.
 * Exceptions: None. The temporary match is closed afterward.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { AI_SEAT_IDS, NEUTRAL_OWNER_ID, type AiSeatId } from '../../../shared/seatIds';
import { DEFAULT_SIDE_AGREEMENT_OPTIONS } from '../../../shared/sideAgreementOptions';
import type { TacticalBattleSnapshot } from '../../../shared/tacticalBattleTypes';
import { strategicStep } from '../../../shared/matchRecording';
import { gameDbOps } from '../../gameDb/dbConnection';
import { upsertGameConfigValue } from '../../gameDb/gameConfigRows';
import { persistSideAgreementOptions } from '../../gameDb/sideAgreementOptionsConfig';
import { insertSentSideMessage } from '../../gameDb/sideMessageStore';
import { listSideAgreementsForSeat } from '../../gameDb/sideAgreementStore';
import { advanceMatchGeneration, getMatchGeneration } from '../../matchGeneration';
import { decodeRecordPayload } from '../../recorder/matchRecordCodec';
import { withEnvValue } from '../../testSupport/withEnvValue';
import { withSeatedTempGameDbAsync } from '../../testSupport/withSeatedTempGameDb';
import { listMatchEventsOfType } from '../../recorder/matchRecordStore';
import type { OpenRouterChatTransport, OpenRouterChatTransportPayload } from '../openRouterChatTransport';
import { beginModelCall } from '../modelCallControl';
import { BASELINE_ORDERS_REQUEST_PROFILE } from '../ordersRequestProfile';
import { requestTalk, sentMessagesLogLine, type RequestTalkDeps } from './requestTalk';
import { persistTalkRound } from './talkRoundPersistence';
import { largestHomeRegions } from '../../testSupport/scenarioFixtures';

test('one sent message is singular', () => {
  assert.equal(sentMessagesLogLine(0), 'Sent no messages.');
  assert.equal(sentMessagesLogLine(1), 'Sent 1 message.');
  assert.equal(sentMessagesLogLine(2), 'Sent 2 messages.');
});

/**
 * Opens a global match with three AI seats.
 *
 * Purpose: Talk tests need more than one commander.
 * When to use: Each case in this file.
 * Expected outcome: `runCase` sees seats `opponent`, `opponent2`, and `opponent3`.
 * Exceptions: Propagates a reset or case error.
 */
async function withThreeAi(runCase: () => Promise<void>): Promise<void> {
  const regions = largestHomeRegions(3);
  assert.equal(regions.length, 3);
  await withSeatedTempGameDbAsync('aw-talk-call-', {
    gameMapId: 'global',
    seats: regions.map((homeRegion) => ({ kind: 'ai' as const, homeRegion })),
  }, runCase);
}

/**
 * A transport that returns one assistant message.
 *
 * Purpose: The test inspects the body and controls the reply.
 * When to use: Every case that should reach the model.
 * Expected outcome: `{ ok: true }` with the given content and cost.
 * Exceptions: None.
 */
function replyingPost(content: string, cost: number, onPost?: (payload: OpenRouterChatTransportPayload) => void): OpenRouterChatTransport {
  return async (payload) => {
    onPost?.(payload);
    return {
      ok: true,
      status: 200,
      headers: {},
      bodyText: JSON.stringify({ choices: [{ message: { content } }], usage: { cost } }),
    };
  };
}

/**
 * Dependencies with a fixed key and profile.
 *
 * Purpose: The call does not read a real key.
 * When to use: Every case.
 * Expected outcome: `readSeatApiKey` receives `test-key` when no seat map is stored.
 * Exceptions: None.
 */
function deps(post: OpenRouterChatTransport): RequestTalkDeps {
  return { loadKey: () => 'test-key', postOpenRouterChatWithTimeoutAndRetry: post, resolveOrdersRequestProfile: undefined };
}

/**
 * Stages of stored consultation events.
 *
 * Purpose: A talk call records `stage: talk` only when it reached the model on the open match.
 * When to use: After `requestTalk`.
 * Expected outcome: One object per consultation row.
 * Exceptions: None.
 */
function consultationPayloads(): unknown[] {
  return gameDbOps.getAll<{ payload: Buffer }>(
    `SELECT payload FROM match_records WHERE record_type = 'consultation' ORDER BY record_id`
  ).map((row) => decodeRecordPayload(row.payload));
}

/**
 * A battle snapshot with only the fields a talk call reads.
 *
 * Purpose: The battle cases need two parties and a beat without starting a battle.
 * When to use: The battle cases in this file.
 * Expected outcome: A snapshot whose lead is `leadPartyId` and whose opponent is `opposingPartyId`, on beat 1.
 * Exceptions: None.
 */
function battleBetween(leadPartyId: string, opposingPartyId: string): TacticalBattleSnapshot {
  return { battleId: 'tb-talk-test', tacticalTurnNumber: 1, leadPartyId, opposingPartyId } as unknown as TacticalBattleSnapshot;
}

test('in a battle a commander can message and set a stance only toward the side it is fighting', async () => {
  await withThreeAi(async () => {
    const seen: { body: Record<string, unknown> | null } = { body: null };
    const reply = JSON.stringify({
      messages: [{ to: 'a2', text: 'Stay out of this.' }, { to: 'a3', text: 'Yield the bridge.' }],
      stances: [{ toward: 'a2', stance: 'wary', reason: 'Watching.' }, { toward: 'a3', stance: 'hostile', reason: 'Fighting us.' }],
    });
    const result = await requestTalk(
      { seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: battleBetween(AI_SEAT_IDS[0], AI_SEAT_IDS[2]) },
      deps(replyingPost(reply, 0.01, (payload) => { seen.body = payload.body; }))
    );
    assert.equal(result.kind, 'spoke');
    if (result.kind === 'spoke') {
      assert.deepEqual(result.reply.messages.map((row) => row.toSeatId), [AI_SEAT_IDS[2]]);
      assert.deepEqual(result.reply.stances.map((row) => row.towardSeatId), [AI_SEAT_IDS[2]]);
      assert.equal(result.reply.droppedCount, 2);
    }
    const messages = (seen.body?.messages ?? []) as readonly { role: string; content: string }[];
    assert.match(messages[1]?.content ?? '', /During a battle you can write only to the side you are fighting, code a3/);
  });
});

test('a battle against Neutral does not call the model', async () => {
  await withThreeAi(async () => {
    let posts = 0;
    const result = await requestTalk(
      { seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: battleBetween(AI_SEAT_IDS[0], NEUTRAL_OWNER_ID) },
      deps(async () => {
        posts += 1;
        return { ok: false, error: 'should not post' };
      })
    );
    assert.deepEqual(result, { kind: 'silent', reason: 'no_recipients', costUsd: 0 });
    assert.equal(posts, 0);
  });
});

test('a deadline during the call is a timeout and a stop is a cancel', async () => {
  await withThreeAi(async () => {
    const deadline = beginModelCall('deadline', 'strategic', AI_SEAT_IDS[0]);
    const timedOut = await requestTalk(
      { seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: null, signal: deadline.signal },
      deps(async () => {
        deadline.abortForDeadline();
        return { ok: false, error: 'aborted' };
      })
    );
    assert.deepEqual(timedOut, { kind: 'silent', reason: 'timed_out', costUsd: 0 });
    deadline.end();
    const stopped = beginModelCall('stopped', 'strategic', AI_SEAT_IDS[0]);
    const cancelled = await requestTalk(
      { seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: null, signal: stopped.signal },
      deps(async () => {
        stopped.abort();
        return { ok: false, error: 'aborted' };
      })
    );
    assert.deepEqual(cancelled, { kind: 'silent', reason: 'cancelled', costUsd: 0 });
    stopped.end();
    const stored = consultationPayloads() as Array<{ outcome?: string }>;
    assert.deepEqual(stored.map((row) => row.outcome), ['wallClock', 'cancelled']);
  });
});

test('the talk body has two messages, no tools, and the other side code', async () => {
  await withThreeAi(async () => {
    const seen: { body: Record<string, unknown> | null } = { body: null };
    const result = await requestTalk(
      { seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: null },
      deps(replyingPost('{"messages":[],"stances":[]}', 0.02, (payload) => { seen.body = payload.body; }))
    );
    assert.equal(result.kind, 'spoke');
    const messages = (seen.body?.messages ?? []) as readonly { role: string; content: string }[];
    assert.equal(messages.length, 2);
    assert.equal(seen.body !== null && !('tools' in seen.body), true);
    assert.match(messages[1]?.content ?? '', /a2/);
    const stored = consultationPayloads() as Array<{ stage?: string }>;
    assert.equal(stored.length, 1);
    assert.equal(stored[0]?.stage, 'talk');
  });
});

test('a commander sees only messages it sent or received, with fog on or off', async () => {
  await withThreeAi(async () => {
    const step = strategicStep(1);
    insertSentSideMessage(gameDbOps, { fromSeatId: AI_SEAT_IDS[0], toSeatId: AI_SEAT_IDS[1], body: 'alpha-to-bravo', step });
    insertSentSideMessage(gameDbOps, { fromSeatId: AI_SEAT_IDS[1], toSeatId: AI_SEAT_IDS[0], body: 'bravo-to-alpha', step });
    insertSentSideMessage(gameDbOps, { fromSeatId: AI_SEAT_IDS[1], toSeatId: AI_SEAT_IDS[2], body: 'bravo-to-charlie', step });
    const texts: string[] = [];
    const post = replyingPost('{"messages":[],"stances":[]}', 0, (payload) => {
      const messages = payload.body.messages as readonly { content: string }[];
      texts.push(messages[1]?.content ?? '');
    });
    await requestTalk({ seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 2, battle: null }, deps(post));
    upsertGameConfigValue(gameDbOps, 'fog_of_war_enabled', '0');
    await requestTalk({ seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 2, battle: null }, deps(post));
    for (const text of texts) {
      assert.match(text, /alpha-to-bravo/);
      assert.match(text, /bravo-to-alpha/);
      assert.equal(text.includes('bravo-to-charlie'), false);
    }
  });
});

test('a valid reply is spoke, an unparsed reply is silent, and a rejection is failed', async () => {
  await withThreeAi(async () => {
    const spoke = await requestTalk(
      { seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: null },
      deps(replyingPost('{"messages":[{"to":"a2","text":"Hold."}],"stances":[]}', 0.4))
    );
    assert.equal(spoke.kind, 'spoke');
    if (spoke.kind === 'spoke') {
      assert.equal(spoke.reply.messages[0]?.text, 'Hold.');
      assert.ok(spoke.costUsd > 0);
    }
    const unparsed = await requestTalk(
      { seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: null },
      deps(replyingPost('not json', 0))
    );
    assert.deepEqual(unparsed, { kind: 'silent', reason: 'unparsed', costUsd: 0 });
    const failed = await requestTalk(
      { seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: null },
      deps(async () => ({ ok: false, error: 'provider down' }))
    );
    assert.equal(failed.kind, 'silent');
    if (failed.kind === 'silent') assert.equal(failed.reason, 'failed');
    const controller = new AbortController();
    controller.abort();
    let called = false;
    const cancelled = await requestTalk(
      { seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: null, signal: controller.signal },
      deps(async () => { called = true; return { ok: false, error: 'should not post' }; })
    );
    assert.equal(called, false);
    assert.equal(cancelled.kind, 'silent');
    if (cancelled.kind === 'silent') assert.equal(cancelled.reason, 'cancelled');
  });
});

test('a match with no other active seat does not call the model', async () => {
  await withThreeAi(async () => {
    gameDbOps.run(`UPDATE seats SET out_turn = 1 WHERE seat_id != ?`, [AI_SEAT_IDS[0]]);
    let called = false;
    const result = await requestTalk(
      { seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: null },
      deps(async () => { called = true; return { ok: false, error: 'should not post' }; })
    );
    assert.equal(called, false);
    assert.deepEqual(result, { kind: 'silent', reason: 'no_recipients', costUsd: 0 });
    assert.equal(consultationPayloads().length, 0);
  });
});

test('the world map sends the agreement text and schema, and a battle sends neither', async () => {
  await withThreeAi(async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const schemaDeps: RequestTalkDeps = {
      ...deps(replyingPost('{"messages":[],"stances":[],"agreements":[]}', 0, (payload) => { bodies.push(payload.body); })),
      resolveOrdersRequestProfile: () => ({ ...BASELINE_ORDERS_REQUEST_PROFILE, structuredOutputs: true }),
    };
    await requestTalk({ seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: null }, schemaDeps);
    await requestTalk(
      { seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: battleBetween(AI_SEAT_IDS[0], AI_SEAT_IDS[2]) },
      schemaDeps
    );
    const systemOf = (body: Record<string, unknown>): string => ((body.messages as readonly { content: string }[])[0]?.content ?? '');
    const schemaOf = (body: Record<string, unknown>): string => JSON.stringify(body.response_format ?? null);
    assert.equal(bodies.length, 2);
    assert.ok(systemOf(bodies[0]).includes('Agreements:'));
    assert.ok(schemaOf(bodies[0]).includes('"agreements"'));
    assert.equal(systemOf(bodies[1]).includes('Agreements:'), false);
    assert.equal(schemaOf(bodies[1]).includes('"agreements"'), false);
  });
});

test('with every kind off, the world map offers no agreement text, field, or section', async () => {
  await withThreeAi(async () => {
    persistSideAgreementOptions(gameDbOps, {
      ...DEFAULT_SIDE_AGREEMENT_OPTIONS,
      non_aggression: 'off', ceasefire_in_place: 'off', no_entry_zone: 'off', joint_action: 'off', information_sharing: 'off',
    });
    const bodies: Array<Record<string, unknown>> = [];
    const reply = JSON.stringify({
      messages: [], stances: [],
      agreements: [{ id: 0, with: 'a2', kind: 'non_aggression', terms: 'No strikes.', zone: [], against: 'none', endTurn: 4, status: 'active', intent: 'keep', reason: '' }],
    });
    const result = await requestTalk(
      { seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: null },
      deps(replyingPost(reply, 0.01, (payload) => { bodies.push(payload.body); }))
    );
    assert.equal(result.kind, 'spoke');
    if (result.kind === 'spoke') assert.deepEqual(result.reply.agreements, []);
    const sent = JSON.stringify(bodies[0]?.messages ?? []) + JSON.stringify(bodies[0]?.response_format ?? null);
    assert.equal(sent.toLowerCase().includes('agreement'), false, sent);
  });
});

test('with some kinds restricted, one reply is offered, stored, and reported under those limits', async () => {
  await withThreeAi(async () => {
    persistSideAgreementOptions(gameDbOps, {
      ...DEFAULT_SIDE_AGREEMENT_OPTIONS, non_aggression: 'exclusive', ceasefire_in_place: 'off', no_entry_zone: 'off',
    });
    const proposal = (withCode: string, kind: string) => (
      { id: 0, with: withCode, kind, terms: 'No strikes.', zone: [], against: 'none', endTurn: 4, status: 'active', intent: 'keep', reason: '' }
    );
    const reply = JSON.stringify({
      messages: [], stances: [],
      agreements: [proposal('a2', 'non_aggression'), proposal('a3', 'non_aggression'), proposal('a2', 'ceasefire_in_place')],
    });
    const bodies: Array<Record<string, unknown>> = [];
    const schemaDeps: RequestTalkDeps = {
      ...deps(replyingPost(reply, 0.01, (payload) => { bodies.push(payload.body); })),
      resolveOrdersRequestProfile: () => ({ ...BASELINE_ORDERS_REQUEST_PROFILE, structuredOutputs: true }),
    };
    const call = { seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: null };
    const result = await requestTalk(call, schemaDeps);
    const [system, user] = (bodies[0]?.messages as readonly { content: string }[]).map((message) => message.content);
    for (const kind of ['non_aggression', 'joint_action', 'information_sharing']) assert.ok(system?.includes(kind), kind);
    for (const kind of ['ceasefire_in_place', 'no_entry_zone']) assert.equal(`${system}${user}`.includes(kind), false, kind);
    const format = bodies[0]?.response_format as {
      json_schema: { schema: { properties: { agreements: { items: { properties: { kind: { enum: string[] } } } } } } };
    };
    assert.deepEqual(
      format.json_schema.schema.properties.agreements.items.properties.kind.enum,
      ['non_aggression', 'joint_action', 'information_sharing']
    );
    assert.match(user ?? '', /### Agreement limits/);
    assert.match(user ?? '', /\|\s*non_aggression\s*\|\s*1\s*\|/);
    assert.equal(result.kind, 'spoke');

    persistTalkRound(strategicStep(1), new Map([[AI_SEAT_IDS[0], result]]), getMatchGeneration());
    assert.deepEqual(listSideAgreementsForSeat(gameDbOps, AI_SEAT_IDS[0]).map((row) => row.kind), ['non_aggression']);
    await requestTalk({ ...call, turnNumber: 2 }, schemaDeps);
    const next = (bodies[1]?.messages as readonly { content: string }[])[1]?.content ?? '';
    assert.match(next, /### Not recorded in your last diplomacy step/);
    assert.match(next, /You may hold non_aggression with at most 1 side at one time\./);
    assert.match(next, /because its kind cannot be used in this match\./);
  });
});

test('with full prompt logging on, one talk call writes both prompt files', async () => {
  await withThreeAi(async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-talk-log-'));
    const previousCwd = process.cwd();
    const previousFlag = process.env.AGENT_WARS_LOG_FULL_PROMPTS;
    try {
      process.chdir(dir);
      process.env.AGENT_WARS_LOG_FULL_PROMPTS = '1';
      const bodies: Array<Record<string, unknown>> = [];
      await requestTalk(
        { seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: null },
        deps(replyingPost('{"messages":[],"stances":[],"agreements":[]}', 0, (payload) => { bodies.push(payload.body); }))
      );
      const messages = bodies[0]?.messages as readonly { content: string }[];
      assert.equal(fs.readFileSync(path.join(dir, 'debug-last-talk-system-prompt-1.txt'), 'utf8'), messages[0]?.content);
      assert.equal(fs.readFileSync(path.join(dir, 'debug-last-talk-user-prompt-1.txt'), 'utf8'), messages[1]?.content);
    } finally {
      process.chdir(previousCwd);
      if (previousFlag === undefined) delete process.env.AGENT_WARS_LOG_FULL_PROMPTS;
      else process.env.AGENT_WARS_LOG_FULL_PROMPTS = previousFlag;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

test('full detail records the request text the model received, and with the flag off writes no exchange row', async () => {
  await withThreeAi(async () => {
    const received: string[] = [];
    const post = replyingPost('{"messages":[],"stances":[]}', 0, (payload) => {
      received.push(JSON.stringify(payload.body.messages));
    });
    await requestTalk({ seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: null }, deps(post));
    assert.equal(listMatchEventsOfType(gameDbOps, 'consultation_exchange').length, 0);
    await withEnvValue('AGENT_WARS_RECORD_FULL_DETAIL', '1', async () => {
      received.length = 0;
      await requestTalk({ seatId: AI_SEAT_IDS[0], modelId: 'test-model', turnNumber: 1, battle: null }, deps(post));
      const rows = listMatchEventsOfType(gameDbOps, 'consultation_exchange');
      assert.equal(rows.length, 1);
      const payload = rows[0]!.payload as { stage: string; requests: { messages: unknown[]; reply: { ok: boolean } | null }[] };
      assert.equal(payload.stage, 'talk');
      assert.equal(JSON.stringify(payload.requests[0]!.messages), received[0]);
      assert.equal(payload.requests[0]!.reply?.ok, true);
      assert.equal(JSON.stringify(payload).includes('test-key'), false);
    });
  });
});

test('a talk call that finishes after the match generation moves writes no consultation', async () => {
  await withThreeAi(async () => {
    const before = consultationPayloads().length;
    await requestTalk(
      { seatId: AI_SEAT_IDS[0] as AiSeatId, modelId: 'test-model', turnNumber: 1, battle: null },
      deps(replyingPost('{"messages":[],"stances":[]}', 0, () => { advanceMatchGeneration('new_game'); }))
    );
    assert.equal(consultationPayloads().length, before);
  });
});
