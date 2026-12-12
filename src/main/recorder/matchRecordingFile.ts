/**
 * Reads a recording file. This module does not open the match database.
 *
 * Purpose: The summary command and the export test share one parser. The export's freshness check reads only the header.
 * When to use: A `.agentwars-recording` file, or the uncompressed fixture text.
 * Expected outcome: A header, the hex grid, and the history rows.
 * Exceptions: Throws `Error` with a plain sentence when the text is not a recording this build can read.
 */

import * as fs from 'fs';
import { pipeline } from 'node:stream/promises';
import { constants as zlibConstants, createGunzip, gunzipSync } from 'node:zlib';
import { logTrace } from '../logger';
import {
  RECORDING_FILE_FORMAT,
  RECORDING_FILE_FORMAT_VERSION,
  type MatchRecord,
  type ParsedRecording,
  type RecordingHeader,
  type RecordingStatic,
} from '../../shared/matchRecording';

/**
 * Parses recording text.
 *
 * Purpose: The fixture is stored uncompressed, and the file reader parses the same lines after gunzip.
 * When to use: One JSON object per line. Empty lines are skipped.
 * Expected outcome: The header, the static hex line, and every record line in order.
 * Exceptions: Throws when the first line is not a header of this format, when the file version is newer than this build, or when a line is not JSON. The message names the line number.
 */
export function parseRecordingLines(text: string): ParsedRecording {
  logTrace('matchRecordingFile parseRecordingLines', { length: text.length });
  return parseLineList(text.split('\n').filter((line) => line.length > 0));
}

/**
 * Reads a gzip-compressed recording file.
 *
 * Purpose: Recordings on disk are compressed. The fixture is not, and is parsed with `parseRecordingLines`. The bytes are split on newlines and each line is decoded alone, so a long match never becomes one string.
 * When to use: A path from the export or from the summary command.
 * Expected outcome: The parsed recording.
 * Exceptions: Throws when the file cannot be read, is cut off, is not gzip, or is not a recording this build can read.
 */
export function readRecordingFile(filePath: string): ParsedRecording {
  logTrace('matchRecordingFile readRecordingFile', { filePath });
  const bytes = gunzipSync(fs.readFileSync(filePath));
  const lines: string[] = [];
  let start = 0;
  while (start < bytes.length) {
    const newline = bytes.indexOf(0x0a, start);
    const end = newline < 0 ? bytes.length : newline;
    if (end > start) lines.push(bytes.toString('utf8', start, end));
    start = end + 1;
  }
  const recording = parseLineList(lines);
  requireAllRecords(recording.header, recording.records.length);
  return recording;
}

/**
 * Refuses a file that holds a different number of records than its header says.
 *
 * Purpose: A recording is several gzip parts in a row. A file cut exactly between two parts still decompresses without an error, so only the header's count shows that records are missing.
 * When to use: After the last line of a compressed file was read.
 * Expected outcome: Returns when the counts agree, or when the header was written before it carried a count.
 * Exceptions: Throws a plain sentence with both counts when they differ.
 */
function requireAllRecords(header: RecordingHeader, recordsRead: number): void {
  if (header.recordCount === undefined || header.recordCount === recordsRead) return;
  throw new Error(`The recording is incomplete: its header lists ${header.recordCount} records and it holds ${recordsRead}.`);
}

/**
 * Visits a gzip-compressed recording one line at a time, without holding the file.
 *
 * Purpose: A full-detail match decodes to hundreds of megabytes, so the coverage command must not load it. The reader is built on `pipeline` so an error in the file or the gzip stream rejects instead of being lost.
 * When to use: A path from the coverage command, or any reader that only needs a pass over the records.
 * Expected outcome: `header` is called once, then `record` for each history line in order. The hex line is checked and skipped. A file of several gzip parts reads like one.
 * Exceptions: Rejects when the file cannot be read, is cut off, is not gzip, is not a recording this build can read, or when a visitor throws.
 */
export async function visitRecordingFile(
  filePath: string,
  visit: {
    readonly header: (header: RecordingHeader) => void;
    readonly record: (record: MatchRecord) => void;
  }
): Promise<void> {
  logTrace('matchRecordingFile visitRecordingFile', { filePath });
  let lineNumber = 0;
  let header: RecordingHeader | null = null;
  const handleLine = (bytes: Buffer): void => {
    if (bytes.length === 0) return;
    const line = bytes.toString('utf8');
    lineNumber += 1;
    if (lineNumber === 1) {
      header = parseHeader(line, 1);
      visit.header(header);
    } else if (lineNumber === 2) parseStatic(line, 2);
    else visit.record(parseRecord(line, lineNumber));
  };
  await pipeline(fs.createReadStream(filePath), createGunzip(), async (source: AsyncIterable<Buffer>) => {
    let carry: Buffer = Buffer.alloc(0);
    for await (const chunk of source) {
      let bytes: Buffer = carry.length > 0 ? Buffer.concat([carry, chunk]) : chunk;
      let start = 0;
      for (let newline = bytes.indexOf(0x0a, start); newline >= 0; newline = bytes.indexOf(0x0a, start)) {
        handleLine(bytes.subarray(start, newline));
        start = newline + 1;
      }
      bytes = bytes.subarray(start);
      carry = Buffer.from(bytes);
    }
    handleLine(carry);
  });
  if (header === null) throw new Error('The recording is empty.');
  requireAllRecords(header, Math.max(0, lineNumber - 2));
}

/**
 * Parses the non-empty lines of a recording.
 *
 * Purpose: The fixture path and the file path share one parser.
 * When to use: From `parseRecordingLines` and `readRecordingFile`.
 * Expected outcome: The header, the static hex line, and every record line in order.
 * Exceptions: Throws when the first line is not a header of this format, when the file version is newer than this build, or when a line is not JSON.
 */
function parseLineList(lines: readonly string[]): ParsedRecording {
  if (lines.length === 0) throw new Error('The recording is empty.');
  const header = parseHeader(lines[0]!, 1);
  const staticData = parseStatic(lines[1], 2);
  const records = lines.slice(2).map((line, index) => parseRecord(line, index + 3));
  return { header, staticData, records };
}

/**
 * Parses the header line.
 *
 * Purpose: A different format or a newer layout is refused before any record is trusted.
 * When to use: The first non-empty line.
 * Expected outcome: The header.
 * Exceptions: Throws a plain sentence when the line is not this format or the version is newer.
 */
function parseHeader(line: string, lineNumber: number): RecordingHeader {
  const value = parseLine(line, lineNumber);
  if (!isRecord(value) || value.line !== 'header' || value.format !== RECORDING_FILE_FORMAT) {
    throw new Error('The recording does not start with an Agent Wars recording header.');
  }
  const formatVersion = value.formatVersion;
  if (typeof formatVersion !== 'number' || formatVersion > RECORDING_FILE_FORMAT_VERSION) {
    throw new Error('This recording was written by a newer Agent Wars.');
  }
  return {
    line: 'header',
    format: RECORDING_FILE_FORMAT,
    formatVersion,
    appVersion: typeof value.appVersion === 'string' ? value.appVersion : '',
    matchId: typeof value.matchId === 'string' ? value.matchId : '',
    playthroughId: typeof value.playthroughId === 'string' ? value.playthroughId : '',
    exportedAt: typeof value.exportedAt === 'string' ? value.exportedAt : '',
    ...headerRecordCounts(value),
  };
}

/**
 * The record count and last record id a header carries.
 *
 * Purpose: Files written before the counts existed must still parse, and a malformed count must not be trusted.
 * When to use: From `parseHeader` only.
 * Expected outcome: Both fields when the count is a non-negative integer and the id is an integer or null. Otherwise neither.
 * Exceptions: None.
 */
function headerRecordCounts(value: Record<string, unknown>): Pick<RecordingHeader, 'recordCount' | 'lastRecordId'> {
  const { recordCount, lastRecordId } = value;
  if (!Number.isInteger(recordCount) || (recordCount as number) < 0) return {};
  if (lastRecordId !== null && !Number.isInteger(lastRecordId)) return {};
  return { recordCount: recordCount as number, lastRecordId: lastRecordId as number | null };
}

/**
 * How much of a compressed recording is inflated to find the header.
 *
 * Purpose: The header is a few hundred bytes. This prefix is far more than enough, and small enough to cost nothing.
 * When to use: `readRecordingFileSummary`.
 * Expected outcome: 64 KiB.
 * Exceptions: None.
 */
const HEADER_PREFIX_BYTES = 64 * 1024;

/**
 * The record count and last record id of a recording file, without parsing its records.
 *
 * Purpose: The finished-match export checks whether its file is current after every automatic save. A long match's
 *   recording inflates to hundreds of megabytes, and holding all of it in Electron's main process stalled the app for
 *   minutes. The export now writes both numbers into the header, so this reads only the start of the file.
 * When to use: Before deciding whether to rewrite a recording.
 * Expected outcome: The header's `recordCount` and `lastRecordId`. A file written before those fields existed is
 *   scanned line by line instead; only the last line is parsed, and no line is kept.
 * Exceptions: Throws when the file cannot be read, is not gzip, or does not start with a recording header this build reads.
 */
export function readRecordingFileSummary(filePath: string): { count: number; lastRecordId: number | null } {
  logTrace('matchRecordingFile readRecordingFileSummary', { filePath });
  const header = parseHeader(readFirstLine(filePath), 1);
  if (header.recordCount !== undefined && header.lastRecordId !== undefined) {
    return { count: header.recordCount, lastRecordId: header.lastRecordId };
  }
  logTrace('matchRecordingFile readRecordingFileSummary: header has no counts, scanning lines', { filePath });
  return scanRecordCounts(gunzipSync(fs.readFileSync(filePath)));
}

/**
 * The first line of a compressed recording, from an inflated prefix of the file.
 *
 * Purpose: The header can be read without inflating the records.
 * When to use: `readRecordingFileSummary`.
 * Expected outcome: The first non-empty line. A prefix with no newline falls back to inflating the whole file.
 * Exceptions: Throws when the file cannot be read or is not gzip.
 */
function readFirstLine(filePath: string): string {
  const fd = fs.openSync(filePath, 'r');
  let prefix: Buffer;
  try {
    const buffer = Buffer.alloc(HEADER_PREFIX_BYTES);
    prefix = buffer.subarray(0, fs.readSync(fd, buffer, 0, HEADER_PREFIX_BYTES, 0));
  } finally {
    fs.closeSync(fd);
  }
  // A sync flush returns what the prefix inflates to instead of failing on the cut-off stream.
  const start = gunzipSync(prefix, { finishFlush: zlibConstants.Z_SYNC_FLUSH });
  const text = firstNonEmptyLine(start) ?? firstNonEmptyLine(gunzipSync(fs.readFileSync(filePath)));
  if (text === undefined) throw new Error('The recording is empty.');
  return text;
}

/**
 * The first non-empty line of some bytes, when a newline ends it.
 *
 * Purpose: A prefix may stop partway through the header, and that partial line must not be parsed.
 * When to use: `readFirstLine`.
 * Expected outcome: The line, or undefined when no complete non-empty line is present.
 * Exceptions: None.
 */
function firstNonEmptyLine(bytes: Buffer): string | undefined {
  let start = 0;
  while (start < bytes.length) {
    const newline = bytes.indexOf(0x0a, start);
    if (newline < 0) return undefined;
    if (newline > start) return bytes.toString('utf8', start, newline);
    start = newline + 1;
  }
  return undefined;
}

/**
 * Counts record lines and reads the last one's id, keeping no line.
 *
 * Purpose: Files written before the header counts existed. Keeping every line in memory is what stalled the app.
 * When to use: `readRecordingFileSummary`, when the header has no counts.
 * Expected outcome: Non-empty lines after the header and hex grid, and the id of the last of them, or null when there are none.
 * Exceptions: Throws when the last line is not JSON or not a history record.
 */
function scanRecordCounts(bytes: Buffer): { count: number; lastRecordId: number | null } {
  let lineCount = 0;
  let lastStart = 0;
  let lastEnd = 0;
  let start = 0;
  while (start < bytes.length) {
    const newline = bytes.indexOf(0x0a, start);
    const end = newline < 0 ? bytes.length : newline;
    if (end > start) {
      lineCount += 1;
      lastStart = start;
      lastEnd = end;
    }
    start = end + 1;
  }
  const count = Math.max(0, lineCount - 2);
  if (count === 0) return { count, lastRecordId: null };
  return { count, lastRecordId: parseRecord(bytes.toString('utf8', lastStart, lastEnd), lineCount).recordId };
}

/**
 * Parses the static hex line.
 *
 * Purpose: The hex grid is written once, ahead of the history.
 * When to use: The second non-empty line.
 * Expected outcome: The hex table. A missing line is an empty table.
 * Exceptions: Throws when the line is not JSON.
 */
function parseStatic(line: string | undefined, lineNumber: number): RecordingStatic {
  if (line === undefined) return { line: 'static', hexes: { columns: [], rows: [] } };
  const value = parseLine(line, lineNumber);
  if (!isRecord(value) || value.line !== 'static' || !isRecord(value.hexes)) {
    throw new Error(`Line ${lineNumber} is not the hex grid.`);
  }
  const columns = Array.isArray(value.hexes.columns) ? value.hexes.columns.filter((column) => typeof column === 'string') : [];
  const rows = Array.isArray(value.hexes.rows) ? value.hexes.rows.filter(Array.isArray) : [];
  return { line: 'static', hexes: { columns, rows } };
}

/**
 * Parses one history line.
 *
 * Purpose: Each record line is one `match_records` row with a decoded payload.
 * When to use: Every line after the header and the hex grid.
 * Expected outcome: A `MatchRecord`.
 * Exceptions: Throws when the line is not JSON or is not a record line.
 */
function parseRecord(line: string, lineNumber: number): MatchRecord {
  const value = parseLine(line, lineNumber);
  if (!isRecord(value) || value.line !== 'record') throw new Error(`Line ${lineNumber} is not a history record.`);
  const kind = value.kind === 'frame' || value.kind === 'event' ? value.kind : 'event';
  const scope = value.scope === 'tactical' ? 'tactical' : 'strategic';
  return {
    recordId: typeof value.recordId === 'number' ? value.recordId : 0,
    kind,
    recordType: typeof value.recordType === 'string' ? value.recordType : '',
    formatVersion: typeof value.formatVersion === 'number' ? value.formatVersion : 1,
    stepKey: typeof value.stepKey === 'string' ? value.stepKey : '',
    scope,
    turnNumber: typeof value.turnNumber === 'number' ? value.turnNumber : 0,
    battleId: typeof value.battleId === 'string' ? value.battleId : '',
    beatNumber: typeof value.beatNumber === 'number' ? value.beatNumber : 0,
    visibility: typeof value.visibility === 'string' ? value.visibility : 'engine',
    displayText: typeof value.displayText === 'string' ? value.displayText : null,
    recordedAt: typeof value.recordedAt === 'string' ? value.recordedAt : '',
    payload: value.payload,
  };
}

/**
 * Parses one line of JSON.
 *
 * Purpose: The error names the line so a broken fixture is easy to find.
 * When to use: Every non-empty line.
 * Expected outcome: The JSON value.
 * Exceptions: Throws when the line is not JSON.
 */
function parseLine(line: string, lineNumber: number): unknown {
  try {
    return JSON.parse(line) as unknown;
  } catch {
    throw new Error(`Line ${lineNumber} is not valid JSON.`);
  }
}

/**
 * Narrows a JSON value to an object record.
 *
 * Purpose: The line parsers read fields without assuming the value is an object.
 * When to use: After `parseLine`.
 * Expected outcome: True for a non-null object.
 * Exceptions: None.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
