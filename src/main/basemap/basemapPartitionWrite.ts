/**
 * Writes one partition zip into a folder, with no dependency on the rest of the app.
 *
 * Purpose: Inflating and writing a partition takes hundreds of milliseconds, so it runs in a worker thread. A worker started from
 *   a packaged app loads this file straight from disk, outside `app.asar`, so it can import only Node's `fs` and `path` and `fflate`.
 *   It never logs. The main thread logs what happened from the result or the error.
 * When to use: From the unpack worker, and inline from the unpack queue when the worker cannot start.
 * Expected outcome: A folder that holds every zip member and a ready file with the zip's sha256, replaced in one rename.
 * Exceptions: Throws when a member path is unsafe, the zip is unreadable, or the rename fails. The temp folder is removed first.
 */

import * as fs from 'fs';
import * as path from 'path';
import { unzipSync } from 'fflate';

/**
 * What to write and where.
 *
 * Purpose: One plain object crosses the thread boundary.
 * When to use: As the argument of `writePartitionFromZip`.
 * Expected outcome: Every field is a string.
 * Exceptions: None.
 */
export interface PartitionWriteRequest {
  /**
   * Absolute path of the zip to read.
   *
   * Contract: An existing file.
   * When to use: To read the archive.
   * Expected outcome: The archive bytes.
   * Exceptions: None.
   */
  readonly zipPath: string;
  /**
   * Folder that will hold the partition folder.
   *
   * Contract: Absolute. Created when missing.
   * When to use: To place the temp and final folders.
   * Expected outcome: `<parent>/<folderName>` holds the result.
   * Exceptions: None.
   */
  readonly parentDirectory: string;
  /**
   * Name of the partition folder inside the parent.
   *
   * Contract: A plain name, never a path.
   * When to use: To build the final and temp folder names.
   * Expected outcome: A folder under the parent.
   * Exceptions: None.
   */
  readonly folderName: string;
  /**
   * Lowercase sha256 of the zip.
   *
   * Contract: 64 hex characters.
   * When to use: Written to the ready file, and compared with it first.
   * Expected outcome: A matching ready file means the folder is current.
   * Exceptions: None.
   */
  readonly sha256: string;
  /**
   * Name of the ready file.
   *
   * Contract: `partition.ready` or `indexes.ready`.
   * When to use: Inside the final folder.
   * Expected outcome: A file holding `sha256`.
   * Exceptions: None.
   */
  readonly readyName: string;
}

/**
 * What a write did.
 *
 * Purpose: The main thread logs it and counts it.
 * When to use: The return value of `writePartitionFromZip`.
 * Expected outcome: `wrote` is false when the folder was already current.
 * Exceptions: None.
 */
export interface PartitionWriteResult {
  /**
   * The live partition folder.
   *
   * Contract: `<parentDirectory>/<folderName>`.
   * When to use: As the folder to read tiles from.
   * Expected outcome: Holds the members and the ready file.
   * Exceptions: None.
   */
  readonly destination: string;
  /**
   * Whether files were written.
   *
   * Contract: False when the ready file already held the sha256.
   * When to use: To count unpacks.
   * Expected outcome: True exactly when the folder was replaced.
   * Exceptions: None.
   */
  readonly wrote: boolean;
  /**
   * Number of zip members written.
   *
   * Contract: 0 when `wrote` is false.
   * When to use: Logging.
   * Expected outcome: A non-negative integer.
   * Exceptions: None.
   */
  readonly memberCount: number;
}

/**
 * Writes one archive when its ready file is missing or holds a different hash.
 *
 * Purpose: Readers see either the previous folder or the complete new one, never a half-written one.
 * When to use: Once per partition or index archive, from the worker or the inline fallback.
 * Expected outcome: The live folder with every member and the ready file. A current ready file returns at once with `wrote` false.
 * Exceptions: Throws when a member name is unsafe, the zip cannot be read, or the rename fails. The temp folder is removed on failure.
 */
export function writePartitionFromZip(request: PartitionWriteRequest): PartitionWriteResult {
  const { zipPath, parentDirectory, folderName, sha256, readyName } = request;
  const destination = path.join(parentDirectory, folderName);
  const readyPath = path.join(destination, readyName);
  if (fs.existsSync(readyPath) && fs.readFileSync(readyPath, 'utf8') === sha256) {
    return { destination, wrote: false, memberCount: 0 };
  }
  fs.mkdirSync(parentDirectory, { recursive: true });
  const temp = path.join(parentDirectory, `.${folderName}.extracting`);
  fs.rmSync(temp, { recursive: true, force: true });
  fs.mkdirSync(temp);
  try {
    const archive = unzipSync(new Uint8Array(fs.readFileSync(zipPath)));
    const memberNames = Object.keys(archive).sort();
    const writtenDirectories = new Set<string>();
    for (const memberName of memberNames) {
      const memberPath = path.join(temp, memberName);
      const relative = path.relative(temp, memberPath);
      if (memberName.includes('..') || memberName.includes('\\') || path.isAbsolute(memberName) || relative.startsWith('..') || path.isAbsolute(relative)) {
        throw new Error(`refused member ${memberName}`);
      }
      const memberDirectory = path.dirname(memberPath);
      if (!writtenDirectories.has(memberDirectory)) {
        fs.mkdirSync(memberDirectory, { recursive: true });
        writtenDirectories.add(memberDirectory);
      }
      const bytes = archive[memberName];
      if (!bytes) throw new Error(`${zipPath}: missing ${memberName}`);
      fs.writeFileSync(memberPath, bytes);
    }
    fs.writeFileSync(path.join(temp, readyName), sha256);
    publishExtract({ parentDirectory, folderName, temp });
    return { destination, wrote: true, memberCount: memberNames.length };
  } catch (err) {
    fs.rmSync(temp, { recursive: true, force: true });
    throw err;
  }
}

/**
 * Renames a finished extract over the live partition folder.
 *
 * Purpose: Readers see either the previous folder or the complete new one.
 * When to use: After every member and the ready file are in the temp folder.
 * Expected outcome: The live folder holds the new extract. A failed rename puts the previous folder back.
 * Exceptions: Rethrows the rename error after restoring the previous folder when that restore is possible.
 */
function publishExtract(args: { readonly parentDirectory: string; readonly folderName: string; readonly temp: string }): void {
  const destination = path.join(args.parentDirectory, args.folderName);
  const backup = path.join(args.parentDirectory, `.${args.folderName}.previous`);
  fs.rmSync(backup, { recursive: true, force: true });
  if (fs.existsSync(destination)) fs.renameSync(destination, backup);
  try {
    fs.renameSync(args.temp, destination);
  } catch (err) {
    if (!fs.existsSync(destination) && fs.existsSync(backup)) fs.renameSync(backup, destination);
    throw err;
  }
  fs.rmSync(backup, { recursive: true, force: true });
}
