/**
 * Unpacks one basemap partition into the user-data directory.
 *
 * Purpose: Shaded tiles are read from disk after the zip that holds them is unpacked. The zip is inflated and written in a worker
 *   thread (`basemapUnpackQueue.ts`), so the main thread keeps serving. A tile request goes ahead of work started in advance. A
 *   partition that this process already knows is current is not checked on disk again, so a folder deleted while the app runs
 *   needs a restart.
 * When to use: The first time a shaded tile or a battle prefetch needs a partition, when the index archive is first needed, and
 *   from the warm-up that unpacks a pack in advance.
 * Expected outcome: A directory whose ready file holds the zip's sha256. Concurrent callers for the same folder and hash share one unpack.
 * Exceptions: Throws when user data is missing, the zip is unreadable, or a member path is unsafe.
 */

import * as path from 'path';
import { logDebug, logError, logTrace } from '../logger';
import type { PartitionWriteResult } from './basemapPartitionWrite';
import { partitionWriteLock, runPartitionWrite, type BasemapUnpackPriority } from './basemapUnpackQueue';

const KNOWN_CURRENT = new Map<string, string>();
const COUNTED_RESULTS = new WeakSet<PartitionWriteResult>();

let userDataRootOverride: string | null = null;

/**
 * Counts an unpack for a test without a production branch on a global.
 *
 * Purpose: A concurrency test needs to see that two callers wrote once.
 * When to use: Tests pass `{ unpacks: { count: 0 } }`. Production passes nothing.
 * Expected outcome: `count` increments once per unpack that writes.
 * Exceptions: None.
 */
export interface BasemapUnpackCounter {
  /**
   * How many unpacks have written so far.
   *
   * Contract: Starts at whatever the caller set, usually 0.
   * When to use: Read it after the unpack promises settle.
   * Expected outcome: One increment per write, not per caller.
   * Exceptions: None.
   */
  count: number;
}

/**
 * Points unpacks at a temp directory.
 *
 * Purpose: Tests cannot use Electron's user-data path.
 * When to use: At the start of an unpack test. Pass null to clear it.
 * Expected outcome: Later unpacks read this path instead of Electron.
 * Exceptions: None.
 */
export function setBasemapUserDataRootForTests(root: string | null): void {
  logDebug('basemapPartitionExtract setBasemapUserDataRootForTests', { overridden: root !== null });
  userDataRootOverride = root;
}

/**
 * The user-data directory as of this call.
 *
 * Purpose: A test or the startup override can change the directory after the protocol is registered.
 * When to use: At the start of every unpack. Do not cache the result at registration time.
 * Expected outcome: The override, otherwise Electron's user-data path, otherwise null.
 * Exceptions: None. A missing Electron install returns null.
 */
export function basemapUserDataRoot(): string | null {
  if (userDataRootOverride) {
    logTrace('basemapPartitionExtract basemapUserDataRoot', { source: 'override' });
    return userDataRootOverride;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as Record<string, unknown> | string | undefined;
    if (!electron || typeof electron !== 'object') {
      logTrace('basemapPartitionExtract basemapUserDataRoot', { source: 'no-electron' });
      return null;
    }
    const app = electron.app as { getPath?: (name: string) => string } | undefined;
    if (!app || typeof app.getPath !== 'function') {
      logTrace('basemapPartitionExtract basemapUserDataRoot', { source: 'no-app-path' });
      return null;
    }
    logTrace('basemapPartitionExtract basemapUserDataRoot', { source: 'electron' });
    return app.getPath('userData');
  } catch (err) {
    logError('basemapPartitionExtract basemapUserDataRoot: failed', err);
    return null;
  }
}

/**
 * What one unpack needs, besides the path pieces that name the folder.
 *
 * Purpose: Both exported unpackers take one object, so a call reads the same everywhere.
 * When to use: As the argument of `unpackBasemapPartition` and `unpackBasemapIndexes`.
 * Expected outcome: `priority` defaults to `now`. A caller that is only warming up passes `background`.
 * Exceptions: None.
 */
interface UnpackArgs {
  /**
   * Pack id, `global` or a region id.
   *
   * Contract: Contains no `..`, backslash, leading slash, or colon.
   * When to use: To place the folder under the user-data directory.
   * Expected outcome: `<userData>/generated-basemap/<mapId>/`.
   * Exceptions: A bad id rejects the unpack.
   */
  readonly mapId: string;
  /**
   * Absolute path of the zip.
   *
   * Contract: An existing file.
   * When to use: As the archive to inflate.
   * Expected outcome: Read in the worker.
   * Exceptions: A missing file rejects the unpack.
   */
  readonly zipPath: string;
  /**
   * Lowercase sha256 of the zip.
   *
   * Contract: 64 hex characters.
   * When to use: Compared with the ready file and written to it.
   * Expected outcome: A matching ready file means no write.
   * Exceptions: None.
   */
  readonly sha256: string;
  /**
   * Who is waiting.
   *
   * Contract: `now` or `background`. Omitted means `now`.
   * When to use: `background` for work started in advance.
   * Expected outcome: A `now` job runs before queued `background` jobs.
   * Exceptions: None.
   */
  readonly priority?: BasemapUnpackPriority;
  /**
   * Counts writes for a test.
   *
   * Contract: Optional.
   * When to use: Tests only.
   * Expected outcome: Incremented once per write, not per caller.
   * Exceptions: None.
   */
  readonly counter?: BasemapUnpackCounter;
}

/**
 * Unpacks one partition zip if its ready file does not already hold `sha256`.
 *
 * Purpose: Shaded tile bytes live beside each other under the partition key.
 * When to use: When an index lists the tile as shaded, from battle prefetch, and from the warm-up.
 * Expected outcome: `<userData>/generated-basemap/<mapId>/<partitionKey>/` including `partition.ready`.
 *   A second call with the same hash does not write. Two overlapping calls write once.
 * Exceptions: Rejects when the key or a zip member contains `..`, or when user data or the zip is missing.
 */
export function unpackBasemapPartition(args: UnpackArgs & { readonly partitionKey: string }): Promise<string> {
  try {
    refusePathPart(args.partitionKey, 'partition');
    refusePathPart(args.mapId, 'map');
  } catch (err) {
    return Promise.reject(err);
  }
  return unpackFolder({ ...args, folderName: args.partitionKey, readyName: 'partition.ready' });
}

/**
 * Unpacks the index archive for one pack.
 *
 * Purpose: The index says which tiles are flat or shaded. It is small and is unpacked on the first request.
 * When to use: Before reading `<key>.json`.
 * Expected outcome: `<userData>/generated-basemap/<mapId>/indexes/` with `indexes.ready` holding `sha256`.
 * Exceptions: Rejects when the archive is unreadable or a member path is unsafe.
 */
export function unpackBasemapIndexes(args: UnpackArgs): Promise<string> {
  try {
    refusePathPart(args.mapId, 'map');
  } catch (err) {
    return Promise.reject(err);
  }
  return unpackFolder({ ...args, folderName: 'indexes', readyName: 'indexes.ready' });
}

/**
 * Queues one write unless this process already knows the folder is current.
 *
 * Purpose: Both unpackers share the check, the queue call, and the bookkeeping.
 * When to use: From the two exported unpackers, after their path checks.
 * Expected outcome: The live folder. The counter goes up once per write, even when two callers share the job.
 * Exceptions: Rejects when user data is missing or the write fails. A failure is logged.
 */
async function unpackFolder(args: UnpackArgs & { readonly folderName: string; readonly readyName: string }): Promise<string> {
  const root = basemapUserDataRoot();
  if (!root) {
    const err = new Error('basemap unpack needs a user-data directory');
    logError('basemapPartitionExtract unpack: no user data', err);
    throw err;
  }
  const parentDirectory = path.join(root, 'generated-basemap', args.mapId);
  const destination = path.join(parentDirectory, args.folderName);
  if (KNOWN_CURRENT.get(destination) === args.sha256) {
    logTrace('basemapPartitionExtract unpack: known current', { destination });
    return destination;
  }
  logDebug('basemapPartitionExtract unpack', { mapId: args.mapId, folderName: args.folderName, zipPath: args.zipPath });
  const request = {
    zipPath: args.zipPath,
    parentDirectory,
    folderName: args.folderName,
    sha256: args.sha256,
    readyName: args.readyName,
  };
  try {
    const result = await runPartitionWrite({ lock: partitionWriteLock(request), request, priority: args.priority ?? 'now' });
    KNOWN_CURRENT.set(destination, args.sha256);
    if (result.wrote && !COUNTED_RESULTS.has(result)) {
      COUNTED_RESULTS.add(result);
      if (args.counter) args.counter.count += 1;
    }
    return result.destination;
  } catch (err) {
    logError('basemapPartitionExtract unpack: failed', { mapId: args.mapId, folderName: args.folderName, err });
    throw err;
  }
}

function refusePathPart(value: string, label: string): void {
  if (value.includes('..') || value.includes('\\') || value.startsWith('/') || value.includes(':')) {
    throw new Error(`refused ${label} path`);
  }
}
