/**
 * Unpacks a whole basemap pack in the background, before any tile asks for it.
 *
 * Purpose: The first view of an area otherwise waits for its partition to unpack. Unpacking the global pack at launch, and a
 *   region's pack when that region's map is first shown, means the tiles are on disk by the time the player pans there.
 * When to use: Once at launch for `global`, and when the renderer asks for a regional map's native zoom.
 * Expected outcome: Every partition that has a zip is unpacked with `background` priority, one after another, so a tile request
 *   waits for at most the one job already running. A pack that is already unpacked costs a few ready-file checks.
 * Exceptions: None. A failed partition is logged and counted, and the rest continue.
 */

import * as path from 'path';
import { logDebug, logError, logInfo } from '../logger';
import { globalPackDirectory, readBasemapManifest, regionalPackDirectory } from './basemapPackRead';
import { unpackBasemapIndexes, unpackBasemapPartition } from './basemapPartitionExtract';

/**
 * What one warm-up did.
 *
 * Purpose: Logs and tests read the outcome.
 * When to use: The result of `startBasemapWarmup`.
 * Expected outcome: `partitionCount` counts partitions that have a zip. `failedCount` counts those that did not unpack.
 * Exceptions: None.
 */
export interface BasemapWarmupSummary {
  /**
   * The pack that was warmed.
   *
   * Contract: `global` or a region id.
   * When to use: Logging.
   * Expected outcome: The id that was asked for.
   * Exceptions: None.
   */
  readonly mapId: string;
  /**
   * Partitions with a zip.
   *
   * Contract: A non-negative integer. 0 when the pack is missing or its manifest is unreadable.
   * When to use: Logging and tests.
   * Expected outcome: The number of unpacks attempted.
   * Exceptions: None.
   */
  readonly partitionCount: number;
  /**
   * Partitions that failed to unpack.
   *
   * Contract: At most `partitionCount`.
   * When to use: Logging and tests.
   * Expected outcome: 0 on a healthy pack.
   * Exceptions: None.
   */
  readonly failedCount: number;
}

const WARMUPS = new Map<string, Promise<BasemapWarmupSummary>>();

/**
 * Forgets finished and running warm-ups.
 *
 * Purpose: Each test starts with no warm-up on record.
 * When to use: Tests only.
 * Expected outcome: The next `startBasemapWarmup` starts a new warm-up.
 * Exceptions: None.
 */
export function resetBasemapWarmupForTests(): void {
  WARMUPS.clear();
}

/**
 * Starts unpacking one pack in the background, once per pack in this process.
 *
 * Purpose: See the file comment.
 * When to use: At launch for `global`, and when a regional map is shown.
 * Expected outcome: The summary once every partition has been tried. A second call for the same pack returns the first call's promise.
 *   A map with no pack resolves with nothing to do.
 * Exceptions: None. The promise never rejects.
 */
export function startBasemapWarmup(mapId: string): Promise<BasemapWarmupSummary> {
  const packDirectory = mapId === 'global' ? globalPackDirectory() : regionalPackDirectory(mapId);
  if (!packDirectory) {
    logDebug('basemapWarmup startBasemapWarmup: no pack', { mapId });
    return Promise.resolve({ mapId, partitionCount: 0, failedCount: 0 });
  }
  const running = WARMUPS.get(packDirectory);
  if (running) return running;
  const started = warmPack(mapId, packDirectory);
  WARMUPS.set(packDirectory, started);
  return started;
}

/**
 * Unpacks the indexes and then every partition of one pack, one at a time.
 *
 * Purpose: Awaiting each unpack keeps at most one warm-up job queued, so a tile job never waits behind more than one.
 * When to use: From `startBasemapWarmup` only.
 * Expected outcome: The summary, after an info line with the counts and the elapsed time.
 * Exceptions: None. Failures are logged.
 */
async function warmPack(mapId: string, packDirectory: string): Promise<BasemapWarmupSummary> {
  const startedAtMs = Date.now();
  let manifest;
  try {
    manifest = readBasemapManifest(packDirectory);
  } catch (err) {
    logError('basemapWarmup warmPack: manifest unreadable', { mapId, err });
    return { mapId, partitionCount: 0, failedCount: 0 };
  }
  try {
    await unpackBasemapIndexes({
      mapId,
      zipPath: path.join(packDirectory, manifest.indexesZip),
      sha256: manifest.indexesSha256,
      priority: 'background',
    });
  } catch (err) {
    logError('basemapWarmup warmPack: indexes failed', { mapId, err });
  }
  const keys = Object.keys(manifest.partitions).sort().filter((key) => manifest.partitions[key]?.zip);
  let failedCount = 0;
  for (const key of keys) {
    const entry = manifest.partitions[key];
    if (!entry?.zip || !entry.sha256) continue;
    try {
      await unpackBasemapPartition({
        mapId,
        partitionKey: key,
        zipPath: path.join(packDirectory, entry.zip),
        sha256: entry.sha256,
        priority: 'background',
      });
    } catch (err) {
      failedCount += 1;
      logError('basemapWarmup warmPack: partition failed', { mapId, key, err });
    }
  }
  logInfo('basemapWarmup warmPack: finished', { mapId, partitionCount: keys.length, failedCount, elapsedMs: Date.now() - startedAtMs });
  return { mapId, partitionCount: keys.length, failedCount };
}
