/**
 * Writes a finished match to a standalone recording file.
 *
 * Purpose: The portable copy of a finished match's history. A save of a finished match is a match file; this is the history alone.
 * When to use: After the match has ended and no deferred consult is still pending, and before a new match deletes the rows.
 * Expected outcome: One gzip file under `userData/recordings`. A second call with no new rows leaves the file untouched.
 * Exceptions: None from `exportFinishedMatchRecordingIfNeeded`. `writeMatchRecordingFile` throws on a file error.
 */

import * as fs from 'fs';
import * as path from 'path';
import { gzipSync } from 'node:zlib';
import type { BasicDbOps } from '../gameDb/dbOps';
import { gameDbOps, hasDbHandle } from '../gameDb/dbConnection';
import { ensurePlaythroughId, readMatchId } from '../gameDb/gameConfigKv';
import { selectGameConfigValue } from '../gameDb/gameConfigRows';
import { logDebug, logError } from '../logger';
import { RECORDING_FILE_EXTENSION, RECORDING_FILE_FORMAT, RECORDING_FILE_FORMAT_VERSION } from '../../shared/matchRecording';
import { readMatchTable } from './matchFrameCapture';
import { readRecordingFileSummary } from './matchRecordingFile';
import { isRecorderEnabled, refreshCurrentFramePayload } from './matchRecorder';
import { countMatchRecords, lastMatchRecordId, matchHasEventOfType, readMatchRecord } from './matchRecordStore';

/**
 * What the finished-match export needs from the app.
 *
 * Contract: `deferredConsultPending` is true only while a playback consult can still add rows.
 * When to use: `exportFinishedMatchRecordingIfNeeded`.
 * Expected outcome: The directory, the version, the clock, and whether to wait.
 * Exceptions: None.
 */
export interface FinishedMatchExportDeps {
  /**
   * The app's user-data directory.
   *
   * Contract: The directory that contains `recordings`.
   * When to use: The export.
   * Expected outcome: Files are written under `recordings` inside it.
   * Exceptions: None.
   */
  readonly userDataDir: string;
  /**
   * The app version stored in the header.
   *
   * Contract: `app.getVersion()`, or a test string.
   * When to use: The header line.
   * Expected outcome: That version.
   * Exceptions: None.
   */
  readonly appVersion: string;
  /**
   * The clock for `exportedAt`.
   *
   * Contract: Returns the current time.
   * When to use: The header line.
   * Expected outcome: An ISO timestamp.
   * Exceptions: None.
   */
  readonly now: () => Date;
  /**
   * Whether a deferred consult can still add rows.
   *
   * Contract: True while the pending slot is held. Callers pass false when the match is about to be deleted.
   * When to use: The export. This module does not import the consult module.
   * Expected outcome: The export waits when this is true.
   * Exceptions: None.
   */
  readonly deferredConsultPending: boolean;
}

/**
 * A file name that is safe on Windows.
 *
 * Purpose: A match id is usually a UUID, and a surprising character must not become a path.
 * When to use: The export path.
 * Expected outcome: `recording-{matchId}-{playthroughId}.agentwars-recording`, with characters outside letters, digits, and hyphen replaced by a hyphen in each id.
 * Exceptions: None.
 */
export function recordingFileName(matchId: string, playthroughId: string): string {
  const clean = (value: string): string => value.replace(/[^A-Za-z0-9-]/g, '-');
  return `recording-${clean(matchId)}-${clean(playthroughId)}.${RECORDING_FILE_EXTENSION}`;
}

/**
 * How many bytes of encoded lines are gathered before they are compressed as one gzip part.
 *
 * Purpose: A long full-detail match decodes to hundreds of megabytes, so the file is written in parts instead of from one buffer.
 * When to use: The default for `writeMatchRecordingFile`.
 * Expected outcome: 4 MiB.
 * Exceptions: None.
 */
const RECORDING_PART_BYTES = 4 * 1024 * 1024;

/**
 * Writes one recording file.
 *
 * Purpose: Tests and the finished-match helper share the line layout and the atomic replace.
 * When to use: When the caller has already decided the file should be written.
 * Expected outcome: Gzip-compressed JSON lines at `targetPath`, as several gzip parts in a row. Only the record ids are listed up front. Each record is read, encoded, and released in turn, so no more than one part of lines is held. The write lands in a temporary file, which is then renamed over the target. A failed write or rename closes and removes the temporary file and leaves the old file in place.
 * Exceptions: Throws when the database read or the file write fails, or when a listed record is missing.
 */
export function writeMatchRecordingFile(args: {
  ops: BasicDbOps;
  targetPath: string;
  appVersion: string;
  exportedAt: string;
  /** Bytes of lines per gzip part. Defaults to `RECORDING_PART_BYTES`; a test passes a small number. */
  partBytes?: number;
}): void {
  logDebug('matchRecordingExport writeMatchRecordingFile', { directory: path.dirname(args.targetPath) });
  const matchId = readMatchId(args.ops) ?? '';
  const playthroughId = ensurePlaythroughId(args.ops);
  const recordIds = args.ops
    .getAll<{ record_id: number }>('SELECT record_id FROM match_records ORDER BY record_id')
    .map((row) => row.record_id);
  const header = {
    line: 'header',
    format: RECORDING_FILE_FORMAT,
    formatVersion: RECORDING_FILE_FORMAT_VERSION,
    appVersion: args.appVersion,
    matchId,
    playthroughId,
    exportedAt: args.exportedAt,
    // The freshness check reads these instead of the records. See `readRecordingFileSummary`.
    recordCount: recordIds.length,
    lastRecordId: recordIds.at(-1) ?? null,
  };
  const staticLine = { line: 'static', hexes: readMatchTable(args.ops, 'hexes') };
  const partBytes = args.partBytes ?? RECORDING_PART_BYTES;
  const tmp = `${args.targetPath}.tmp`;
  fs.mkdirSync(path.dirname(args.targetPath), { recursive: true });
  const fd = fs.openSync(tmp, 'w');
  let open = true;
  try {
    // Each line is encoded on its own, and the lines of one part are compressed together.
    const pending: Buffer[] = [];
    let pendingBytes = 0;
    const flush = (): void => {
      if (pendingBytes === 0) return;
      fs.writeFileSync(fd, gzipSync(Buffer.concat(pending)));
      pending.length = 0;
      pendingBytes = 0;
    };
    const add = (line: unknown): void => {
      const encoded = encodeLine(line);
      pending.push(encoded);
      pendingBytes += encoded.length;
      if (pendingBytes >= partBytes) flush();
    };
    add(header);
    add(staticLine);
    for (const recordId of recordIds) {
      const record = readMatchRecord(args.ops, recordId);
      if (!record) throw new Error('A recorded row disappeared while the recording was being written.');
      add({
        line: 'record',
        recordId: record.recordId,
        kind: record.kind,
        recordType: record.recordType,
        formatVersion: record.formatVersion,
        stepKey: record.stepKey,
        scope: record.scope,
        turnNumber: record.turnNumber,
        battleId: record.battleId,
        beatNumber: record.beatNumber,
        visibility: record.visibility,
        displayText: record.displayText,
        recordedAt: record.recordedAt,
        payload: record.payload,
      });
    }
    flush();
    open = false;
    fs.closeSync(fd);
    fs.renameSync(tmp, args.targetPath);
  } catch (err) {
    if (open) fs.closeSync(fd);
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

/**
 * Encodes one recording line.
 *
 * Purpose: The file is built from one buffer per line, so a long match never needs a single string for the whole file.
 * When to use: Each header, hex grid, and record line while writing.
 * Expected outcome: The line as UTF-8 JSON followed by a newline.
 * Exceptions: Throws when the value cannot be turned into JSON.
 */
function encodeLine(line: unknown): Buffer {
  return Buffer.from(`${JSON.stringify(line)}
`, 'utf8');
}

/**
 * Writes the recording of a finished match when it is missing or stale.
 *
 * Purpose: The file is written once the match is over and no deferred consult is still adding rows, then rewritten if more rows arrive.
 * When to use: After an automatic save, after the player ends the match, after a deferred consult, and before a new match deletes a finished one.
 * Expected outcome: Nothing while the match is running or a consult is pending. Otherwise one file per playthrough, replaced when the record count or the last record id differs, except that a file holding more records than the database is kept. The latest frame is refreshed before a write.
 * Exceptions: None. A failure is logged with the directory only.
 */
export function exportFinishedMatchRecordingIfNeeded(deps: FinishedMatchExportDeps): void {
  const directory = path.join(deps.userDataDir, 'recordings');
  try {
    logDebug('matchRecordingExport exportFinishedMatchRecordingIfNeeded', {
      directory,
      deferredConsultPending: deps.deferredConsultPending,
    });
    if (!isRecorderEnabled() || !hasDbHandle() || deps.deferredConsultPending) return;
    if (selectGameConfigValue(gameDbOps, 'game_over') !== '1') return;
    if (!listHasMatchEnded()) return;
    const matchId = readMatchId(gameDbOps) ?? '';
    const playthroughId = ensurePlaythroughId(gameDbOps);
    const targetPath = path.join(directory, recordingFileName(matchId, playthroughId));
    const count = countMatchRecords(gameDbOps);
    const lastId = lastMatchRecordId(gameDbOps);
    const tail = fs.existsSync(targetPath) ? recordingTail(targetPath) : null;
    if (tail && tail.count === count && tail.lastRecordId === lastId) return;
    if (tail && tail.count > count) {
      logDebug('matchRecordingExport kept a longer recording', { directory, fileCount: tail.count, count });
      return;
    }
    refreshCurrentFramePayload();
    writeMatchRecordingFile({
      ops: gameDbOps,
      targetPath,
      appVersion: deps.appVersion,
      exportedAt: deps.now().toISOString(),
    });
  } catch (err) {
    logError('matchRecordingExport could not write the recording', { directory, err });
  }
}

/**
 * Whether the history already contains the match end.
 *
 * Purpose: The export waits until `match_ended` exists, so the file is not a partial ending.
 * When to use: `exportFinishedMatchRecordingIfNeeded`.
 * Expected outcome: True when a `match_ended` row exists.
 * Exceptions: Propagates a SQLite error, which the export catches.
 */
function listHasMatchEnded(): boolean {
  return matchHasEventOfType(gameDbOps, 'match_ended');
}

/**
 * The record count and last record id stored in a recording file.
 *
 * Purpose: A file is current only when both match the database. This runs after every automatic save of a finished
 *   match, so it must not parse the records: holding a long match's history in the main process froze the app for minutes.
 * When to use: Before deciding to replace an existing file.
 * Expected outcome: The count and the last record's id from `readRecordingFileSummary`, or null when the file cannot be
 *   read. An empty file has a null last id.
 * Exceptions: None. A bad file returns null so it is rewritten.
 */
function recordingTail(filePath: string): { count: number; lastRecordId: number | null } | null {
  try {
    return readRecordingFileSummary(filePath);
  } catch (err) {
    // A damaged, truncated, or foreign file at the target path. The caller rewrites it from the database.
    logError('matchRecordingExport could not read the recording summary; rewriting it', { file: path.basename(filePath), err });
    return null;
  }
}
