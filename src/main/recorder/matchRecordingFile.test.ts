/**
 * The recording fixture and the line parser.
 *
 * Purpose: Format version 1 stays readable, and a newer layout or a broken line is refused with the line number.
 * When to use: `npm run build:main`, then `node dist/main/recorder/matchRecordingFile.test.js`.
 * Expected outcome: The fixture has one hex row and two records. Version 2 and a broken line throw. Both stance fixtures, before and after trust and threat, parse.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { parseRecordingLines, readRecordingFileSummary } from './matchRecordingFile';

/**
 * Writes gzip-compressed recording lines to a temporary file.
 *
 * Purpose: The summary tests need files whose header and records disagree, which the export never writes.
 * When to use: The summary tests below.
 * Expected outcome: The path of the file, inside a directory the callback owns. The directory is removed afterward.
 * Exceptions: Propagates a file error.
 */
function withRecordingFile(lines: readonly unknown[], body: (filePath: string) => void): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-recording-summary-'));
  try {
    const filePath = path.join(dir, 'summary.agentwars-recording');
    fs.writeFileSync(filePath, gzipSync(Buffer.from(lines.map((line) => `${JSON.stringify(line)}\n`).join(''), 'utf8')));
    body(filePath);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const SUMMARY_HEADER = {
  line: 'header',
  format: 'agent-wars-recording',
  formatVersion: 1,
  appVersion: '1.0.0',
  matchId: 'summary-match',
  playthroughId: 'summary-play',
  exportedAt: '2026-01-01T00:00:00.000Z',
};
const SUMMARY_STATIC = { line: 'static', hexes: { columns: [], rows: [] } };
const summaryRecord = (recordId: number): Record<string, unknown> => ({ line: 'record', recordId, kind: 'event', payload: {} });

test('the summary comes from the header counts without reading the records', () => {
  // The header claims more records than the file holds, so a match proves the records were not counted.
  withRecordingFile([{ ...SUMMARY_HEADER, recordCount: 7, lastRecordId: 42 }, SUMMARY_STATIC, summaryRecord(1)], (filePath) => {
    assert.deepEqual(readRecordingFileSummary(filePath), { count: 7, lastRecordId: 42 });
  });
  withRecordingFile([{ ...SUMMARY_HEADER, recordCount: 0, lastRecordId: null }, SUMMARY_STATIC], (filePath) => {
    assert.deepEqual(readRecordingFileSummary(filePath), { count: 0, lastRecordId: null });
  });
});

test('a header written before the counts existed is summarized from the record lines', () => {
  withRecordingFile([SUMMARY_HEADER, SUMMARY_STATIC, summaryRecord(3), summaryRecord(9)], (filePath) => {
    assert.deepEqual(readRecordingFileSummary(filePath), { count: 2, lastRecordId: 9 });
  });
  withRecordingFile([SUMMARY_HEADER, SUMMARY_STATIC], (filePath) => {
    assert.deepEqual(readRecordingFileSummary(filePath), { count: 0, lastRecordId: null });
  });
});

test('a file that is not a recording has no summary', () => {
  withRecordingFile([{ line: 'something else' }], (filePath) => {
    assert.throws(() => readRecordingFileSummary(filePath), /recording header/);
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-recording-summary-bad-'));
  try {
    const plain = path.join(dir, 'plain.agentwars-recording');
    fs.writeFileSync(plain, 'not a recording');
    assert.throws(() => readRecordingFileSummary(plain));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the format fixture parses, and a newer file or a broken line does not', () => {
  const fixturePath = path.join(__dirname, '..', '..', '..', 'src', 'main', 'fixtures', 'recording-format-1.jsonl');
  const text = fs.readFileSync(fixturePath, 'utf8');
  const recording = parseRecordingLines(text);
  assert.equal(recording.header.matchId, 'fixture-match');
  assert.equal(recording.header.playthroughId, '');
  assert.equal(recording.staticData.hexes.rows.length, 1);
  assert.equal(recording.records.length, 2);
  assert.equal(recording.records[1]?.kind, 'frame');
  const payload = recording.records[1]?.payload as { tables: { turn_state: { rows: unknown[] } } };
  assert.equal(payload.tables.turn_state.rows.length, 1);

  const newer = text.replace('"formatVersion":1', '"formatVersion":2');
  assert.throws(() => parseRecordingLines(newer), /newer Agent Wars/);
  const lines = text.split('\n').filter((line) => line.length > 0);
  assert.throws(() => parseRecordingLines(`${lines[0]}\n${lines[1]}\n{`), /Line 3 is not valid JSON/);
});

test('a stance event at format version 2 parses with its trust and threat', () => {
  const fixturePath = path.join(__dirname, '..', '..', '..', 'src', 'main', 'fixtures', 'recording-stance-scores.jsonl');
  const recording = parseRecordingLines(fs.readFileSync(fixturePath, 'utf8'));
  assert.equal(recording.records.length, 1);
  assert.equal(recording.records[0]?.recordType, 'stance_declared');
  assert.equal(recording.records[0]?.formatVersion, 2);
  const payload = recording.records[0]?.payload as { trust: number; threat: number };
  assert.deepEqual([payload.trust, payload.threat], [2, 3]);
});

test('a stance event at format version 1, written before trust and threat, still parses', () => {
  const fixturePath = path.join(__dirname, '..', '..', '..', 'src', 'main', 'fixtures', 'recording-stance-format-1.jsonl');
  const recording = parseRecordingLines(fs.readFileSync(fixturePath, 'utf8'));
  assert.equal(recording.records.length, 1);
  assert.equal(recording.records[0]?.recordType, 'stance_declared');
  assert.equal(recording.records[0]?.formatVersion, 1);
  const payload = recording.records[0]?.payload as Record<string, unknown>;
  assert.equal(payload.stance, 'wary');
  assert.equal('trust' in payload || 'threat' in payload, false);
});
