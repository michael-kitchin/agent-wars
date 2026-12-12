/**
 * The recording coverage check, on small synthetic recordings.
 *
 * Purpose: A complete set passes, an incomplete or non-full-detail recording is rejected, one match counts once, each mechanic has its evidence rule, and the command exits 1 for an unreadable file.
 * When to use: `npm run build:main`, then `node dist/main/recorder/recordingCoverage.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None. The temporary directory is removed afterward.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { buildCoverageReport } from './recordingCoverage';
import { collectRecordingFacts, type MechanicKey, type RecordingFacts } from './recordingCoverageFacts';

/**
 * The temporary directory of the synthetic recordings.
 *
 * Purpose: Every case writes its files here.
 * When to use: Inside the cases of this file.
 * Expected outcome: Removed after the last case.
 * Exceptions: None.
 */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-coverage-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

/**
 * A table snapshot from rows of objects with the same keys.
 *
 * Purpose: Recordings store tables as column names and row arrays, and the checks read columns by name.
 * When to use: `state`.
 * Expected outcome: One row array per object, in `columns` order. A key an object lacks is undefined.
 * Exceptions: None.
 */
function table(rows: readonly Record<string, unknown>[], columns: readonly string[]): { columns: string[]; rows: unknown[][] } {
  return { columns: [...columns], rows: rows.map((row) => columns.map((column) => row[column])) };
}

/**
 * The state payload of a frame or an input.
 *
 * Purpose: Frames and inputs share the tables the checks read, so one builder serves both.
 * When to use: Any case that needs a frame or a `resolution_input`.
 * Expected outcome: Three seats unless `seatCount` says otherwise, the first human and the rest AI, all still in the match, with the given units and cargo.
 * Exceptions: None.
 */
function state(options: {
  readonly mapId: string;
  readonly seatCount?: number;
  readonly units?: readonly Record<string, unknown>[];
  readonly assignments?: readonly Record<string, unknown>[];
}): { tables: Record<string, unknown> } {
  const seats = Array.from({ length: options.seatCount ?? 3 }, (_, index) => ({
    seat_id: index === 0 ? 'human' : `opponent${index}`,
    kind: index === 0 ? 'human' : 'ai',
    out_turn: null,
  }));
  return {
    tables: {
      game_config: table([{ key: 'game_map_id', value: options.mapId }], ['key', 'value']),
      seats: table(seats, ['seat_id', 'kind', 'out_turn']),
      units: table(options.units ?? [], ['id', 'unit_type', 'h3_index', 'is_mercenary']),
      unit_transport_assignments: table(options.assignments ?? [], ['land_unit_id', 'naval_unit_id']),
    },
  };
}

/**
 * The id of the next synthetic record.
 *
 * Purpose: Records in one file need rising ids.
 * When to use: `record` takes and raises it, and `completeLines` starts it over.
 * Expected outcome: Starts at 1 for each recording.
 * Exceptions: None.
 */
let nextId = 1;

/**
 * One record line.
 *
 * Purpose: Fills the columns every record needs, so a case names only what it is about.
 * When to use: Each synthetic event or frame.
 * Expected outcome: A record whose turn and scope follow `stepKey`. `extra` replaces any field.
 * Exceptions: None.
 */
function record(recordType: string, stepKey: string, payload: unknown, kind: 'event' | 'frame' = 'event', extra: Record<string, unknown> = {}): Record<string, unknown> {
  const turnNumber = Number(/^s(\d+)/.exec(stepKey)?.[1] ?? 1);
  return {
    line: 'record', recordId: nextId++, kind, recordType, formatVersion: 1, stepKey,
    scope: stepKey.includes('-b') ? 'tactical' : 'strategic', turnNumber, battleId: '', beatNumber: 0,
    visibility: 'engine', displayText: null, recordedAt: '2026-01-01T00:00:00.000Z', payload, ...extra,
  };
}

/**
 * The lines of one complete one-turn recording, plus any extra lines before its end.
 *
 * Purpose: The smallest recording that passes every per-file check, which a case then adds to or breaks.
 * When to use: The start of each case.
 * Expected outcome: Header, hex grid, and one finished turn on `mapId`, with `extraLines` before `match_ended`.
 * Exceptions: None.
 */
function completeLines(mapId: string, matchId: string, extraLines: readonly Record<string, unknown>[] = [], fullDetail = true): Record<string, unknown>[] {
  nextId = 1;
  const header = { line: 'header', format: 'agent-wars-recording', formatVersion: 1, appVersion: 't', matchId, playthroughId: 'p', exportedAt: 'x' };
  return [
    header,
    { line: 'static', hexes: { columns: [], rows: [] } },
    record('match_started', 's1', { appVersion: 't', matchId, firstRecordedTurn: 1, fullDetail }),
    record('random_draws', 's1', { kind: 'newGame', streams: [], draws: [] }),
    record('state', 's1', state({ mapId }), 'frame'),
    record('seat_view', 's1', { seatId: 'opponent1' }),
    record('seat_view', 's1', { seatId: 'opponent2' }),
    record('resolution_input', 's1', { kind: 'strategicTurn', ...state({ mapId }) }),
    record('random_draws', 's1', { kind: 'strategicTurn', streams: [], draws: [] }),
    record('resolution_input', 's1', { kind: 'orderGathering', ...state({ mapId }) }),
    record('strategic_resolution', 's1', {}),
    ...extraLines,
    record('match_ended', 's1', {}),
  ];
}

/**
 * Writes lines as a gzip recording and returns its path.
 *
 * Purpose: The checks read real files, so each case goes through the same reader as the command.
 * When to use: `factsOf`.
 * Expected outcome: One gzip file in the temporary directory.
 * Exceptions: None.
 */
function write(name: string, lines: readonly Record<string, unknown>[]): string {
  const file = path.join(dir, `${name}.agentwars-recording`);
  fs.writeFileSync(file, gzipSync(Buffer.from(lines.map((line) => `${JSON.stringify(line)}\n`).join(''))));
  return file;
}

/**
 * Reads a file's facts.
 *
 * Purpose: Joins the write and the read, which every case does together.
 * When to use: Each case that judges or inspects one recording.
 * Expected outcome: The facts of the written file.
 * Exceptions: None.
 */
async function factsOf(name: string, lines: readonly Record<string, unknown>[]): Promise<RecordingFacts> {
  return collectRecordingFacts(write(name, lines));
}

test('a recording made without full detail is rejected and its mechanics do not count', async () => {
  const facts = await factsOf('nofull', completeLines('global', 'm1', [record('message_sent', 's1', {})], false));
  const report = buildCoverageReport([facts]);
  assert.deepEqual(report.files[0]!.reasons, ['Recorded without full detail.']);
  assert.equal(report.requirements.find((entry) => entry.label.startsWith('Messages'))!.met, false);
  assert.equal(report.passed, false);
});

test('a complete recording has no reasons, and a missing draws event names the step', async () => {
  const complete = await factsOf('complete', completeLines('global', 'm2'));
  assert.deepEqual(buildCoverageReport([complete]).files[0]!.reasons, []);
  const lines = completeLines('global', 'm3').filter((line) => !(line.recordType === 'random_draws' && (line.payload as { kind: string }).kind === 'strategicTurn'));
  const broken = buildCoverageReport([await factsOf('broken', lines)]);
  assert.match(broken.files[0]!.reasons.join(' '), /Turns missing .*: s1/);
});

/**
 * A frame at a step with the two AI seat views it needs.
 *
 * Purpose: A frame without its commander views is rejected, so later turns need both.
 * When to use: The full-set case.
 * Expected outcome: The frame, then a view for each of the two AI seats.
 * Exceptions: None.
 */
function framedStep(step: string, payload: ReturnType<typeof state>): Record<string, unknown>[] {
  return [record('state', step, payload, 'frame'), record('seat_view', step, { seatId: 'opponent1' }), record('seat_view', step, { seatId: 'opponent2' })];
}

/**
 * A battle beat at one step with its input, draws, and playback.
 *
 * Purpose: A beat counts only when it has all three events.
 * When to use: The full-set case. Pass a seat as `leadPartyId` for an AI-only battle, or null for the player's battle.
 * Expected outcome: The three events, in write order.
 * Exceptions: None.
 */
function beat(step: string, leadPartyId: string | null): Record<string, unknown>[] {
  return [
    record('resolution_input', step, { kind: 'tacticalBeat', context: { leadPartyId } }),
    record('random_draws', step, { kind: 'tacticalBeat', streams: [], draws: [] }),
    record('tactical_resolution', step, {}),
  ];
}

test('a full set passes, and two matches on the same region count once', async () => {
  const evidence = [
    record('message_sent', 's1', {}), record('agreement_recorded', 's1', {}),
    record('strategic_resolution', 's1', { missileLaunches: [{}], fortificationReports: [{}], airDropMoves: [{ infantryUnitIds: ['a'] }],
      airStrikeDiceRolls: [{ infrastructureType: 'urban' }, { infrastructureType: 'airport' }, { infrastructureType: 'seaport' }] }),
    record('resolution_input', 's1', { kind: 'battleStart', context: {} }),
    record('random_draws', 's1', { kind: 'battleStart', streams: [], draws: [] }),
    ...beat('s1-bB-t1', null),
    ...beat('s1-bB-t2', 'opponent1'),
    ...framedStep('s2', state({ mapId: 'global', units: [{ id: 'land', h3_index: 'a', is_mercenary: 1 }, { id: 'ship', unit_type: 'naval', h3_index: 'a' }], assignments: [{ land_unit_id: 'land', naval_unit_id: 'ship' }] })),
    ...framedStep('s3', state({ mapId: 'global', units: [{ id: 'land', h3_index: 'b', is_mercenary: 1 }] })),
  ];
  const full = await factsOf('full-global', completeLines('global', 'g1', evidence));
  const europe = await factsOf('regional-one', completeLines('western_europe', 'r1'));
  const sameRegion = await factsOf('regional-same', completeLines('western_europe', 'r2'));
  const asia = await factsOf('regional-two', completeLines('eastern_asia', 'r3'));
  assert.deepEqual(buildCoverageReport([full]).files[0]!.reasons, []);
  const oneRegion = buildCoverageReport([full, europe, sameRegion]);
  assert.equal(oneRegion.requirements.find((entry) => entry.label.startsWith('Two regional'))!.met, false);
  assert.equal(oneRegion.passed, false);
  const all = buildCoverageReport([full, europe, sameRegion, asia]);
  assert.deepEqual(all.requirements.filter((entry) => !entry.met), []);
  assert.equal(all.passed, true);
});

/**
 * Each mechanic with records that prove it.
 *
 * Purpose: One table drives a test per evidence rule.
 * When to use: The loop below.
 * Expected outcome: Every `MechanicKey` appears at least once. Airlift has two rules, so it appears twice.
 * Exceptions: None.
 */
const MECHANIC_CASES: readonly (readonly [MechanicKey, () => Record<string, unknown>[]])[] = [
  ['missiles', () => [record('strategic_resolution', 's1', { missileLaunches: [{}] })]],
  ['fortifications', () => [record('tactical_resolution', 's1', { fortificationReports: [{}] }, 'event')]],
  ['airlift', () => [record('strategic_resolution', 's1', { airDropMoves: [{ infantryUnitIds: ['x'] }] })]],
  ['airStrikeUrban', () => [record('strategic_resolution', 's1', { airStrikeDiceRolls: [{ infrastructureType: 'urban' }] })]],
  ['airStrikeAirport', () => [record('strategic_resolution', 's1', { airStrikeDiceRolls: [{ infrastructureType: 'airport' }] })]],
  ['airStrikeSeaport', () => [record('strategic_resolution', 's1', { airStrikeDiceRolls: [{ infrastructureType: 'seaport' }] })]],
  ['agreements', () => [record('agreement_recorded', 's1', {})]],
  ['messages', () => [record('message_sent', 's1', {})]],
  ['humanBattle', () => [record('resolution_input', 's1-bB-t1', { kind: 'tacticalBeat', context: { leadPartyId: null } })]],
  ['aiOnlyBattle', () => [record('resolution_input', 's1-bB-t1', { kind: 'tacticalBeat', context: { leadPartyId: 'opponent1' } })]],
  ['mercenaries', () => [record('state', 's2', state({ mapId: 'global', units: [{ id: 'u', h3_index: 'h', is_mercenary: 1 }] }), 'frame')]],
  ['sealift', () => [
    record('state', 's2', state({ mapId: 'global', units: [{ id: 'land', h3_index: 'a', is_mercenary: 0 }, { id: 'ship', unit_type: 'naval', h3_index: 'a' }], assignments: [{ land_unit_id: 'land', naval_unit_id: 'ship' }] }), 'frame'),
    record('state', 's3', state({ mapId: 'global', units: [{ id: 'land', h3_index: 'b', is_mercenary: 0 }] }), 'frame'),
  ]],
  ['airlift', () => [
    record('resolution_input', 's1', { kind: 'strategicTurn', ...state({ mapId: 'global', assignments: [{ land_unit_id: 'inf', naval_unit_id: 'air1' }] }) }),
    record('strategic_resolution', 's1', { resolvedFerryMoves: [{ unitId: 'air1' }] }),
  ]],
];

for (const [key, build] of MECHANIC_CASES) {
  test(`the evidence rule for ${key} matches one positive case`, async () => {
    const lines = completeLines('global', `mech-${key}`, build());
    const facts = await factsOf(`mech-${key}-${nextId}`, lines);
    assert.equal(facts.mechanics.has(key), true);
  });
}

test('cargo an air unit carried to another hex is not a sealift', async () => {
  const facts = await factsOf('air-cargo', completeLines('global', 'm4', [
    record('state', 's2', state({
      mapId: 'global',
      units: [{ id: 'land', unit_type: 'infantry', h3_index: 'a' }, { id: 'plane', unit_type: 'air', h3_index: 'a' }],
      assignments: [{ land_unit_id: 'land', naval_unit_id: 'plane' }],
    }), 'frame'),
    record('state', 's3', state({ mapId: 'global', units: [{ id: 'land', unit_type: 'infantry', h3_index: 'b' }] }), 'frame'),
  ]));
  assert.equal(facts.mechanics.has('sealift'), false);
});

test('the command exits 1 and says so for an unreadable file, and checks the others', () => {
  const bad = path.join(dir, 'bad.agentwars-recording');
  fs.writeFileSync(bad, 'not a recording');
  const cli = path.join(__dirname, 'recordingCoverageCli.js');
  const result = spawnSync(process.execPath, [cli, bad], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /REJECTED[^\n]*bad\.agentwars-recording/);
  assert.match(result.stdout, /The file could not be read\./);
  const none = spawnSync(process.execPath, [cli], { encoding: 'utf8' });
  assert.equal(none.status, 1);
  assert.match(none.stderr, /Pass the path of at least one recording file/);
});
