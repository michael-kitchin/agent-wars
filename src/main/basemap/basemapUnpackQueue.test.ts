/**
 * Unpack queue contracts.
 *
 * Purpose: Partition unpacks run one at a time in a worker thread, tile requests first, and keep working when the worker is lost.
 * When to use: From the main-process node test run.
 * Expected outcome: Order follows priority, repeated locks share a job, a failed job does not stop the next, and the fallback gives the same result.
 * Exceptions: None. Assertions throw.
 */

import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, describe, test } from 'node:test';
import { zipSync } from 'fflate';
import { writePartitionFromZip, type PartitionWriteRequest } from './basemapPartitionWrite';
import {
  basemapUnpackWorkerPath,
  partitionWriteLock,
  runPartitionWrite,
  setBasemapUnpackWorkerDisabledForTests,
  terminateBasemapUnpackWorkerForTests,
  type BasemapUnpackPriority,
} from './basemapUnpackQueue';

/**
 * Writes a temp folder holding one zip per job.
 *
 * Purpose: Each job needs its own zip and its own destination folder.
 * When to use: At the start of a test.
 * Expected outcome: The temp root and a function that builds the request for one named job.
 * Exceptions: None.
 */
function makeJobs(): { root: string; request: (name: string) => PartitionWriteRequest } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'basemap-queue-'));
  return {
    root,
    request: (name) => {
      const zipPath = path.join(root, `${name}.zip`);
      if (!fs.existsSync(zipPath)) fs.writeFileSync(zipPath, zipSync({ [`0/0/${name.length}.webp`]: new Uint8Array([name.length]) }));
      return { zipPath, parentDirectory: path.join(root, 'out'), folderName: name, sha256: name.padEnd(64, '0'), readyName: 'partition.ready' };
    },
  };
}

/**
 * Queues one job and records its name when it finishes.
 *
 * Purpose: The order tests compare the order jobs finish in.
 * When to use: In the priority tests.
 * Expected outcome: The job's promise, which pushes `name` onto `finished` when it resolves.
 * Exceptions: None.
 */
function queueNamed(args: {
  readonly name: string;
  readonly priority: BasemapUnpackPriority;
  readonly request: PartitionWriteRequest;
  readonly finished: string[];
}): Promise<unknown> {
  return runPartitionWrite({ lock: partitionWriteLock(args.request), request: args.request, priority: args.priority }).then((result) => {
    args.finished.push(args.name);
    return result;
  });
}

describe('basemap unpack queue', { concurrency: 1 }, () => {
  afterEach(() => {
    setBasemapUnpackWorkerDisabledForTests(false);
  });

  test('a job runs in the worker and writes the partition', async () => {
    const jobs = makeJobs();
    const request = jobs.request('one');
    const result = await runPartitionWrite({ lock: partitionWriteLock(request), request, priority: 'now' });
    assert.equal(result.wrote, true);
    assert.equal(result.memberCount, 1);
    assert.equal(fs.readFileSync(path.join(result.destination, 'partition.ready'), 'utf8'), request.sha256);
    fs.rmSync(jobs.root, { recursive: true, force: true });
  });

  test('a tile job runs before queued warm-up jobs', async () => {
    const jobs = makeJobs();
    const finished: string[] = [];
    const all = [
      queueNamed({ name: 'b1', priority: 'background', request: jobs.request('b1'), finished }),
      queueNamed({ name: 'b2', priority: 'background', request: jobs.request('b2'), finished }),
      queueNamed({ name: 'b3', priority: 'background', request: jobs.request('b3'), finished }),
      queueNamed({ name: 'n1', priority: 'now', request: jobs.request('n1'), finished }),
    ];
    await Promise.all(all);
    assert.deepEqual(finished, ['b1', 'n1', 'b2', 'b3']);
    fs.rmSync(jobs.root, { recursive: true, force: true });
  });

  test('a repeated lock shares one job, and a tile request promotes a queued warm-up job', async () => {
    const jobs = makeJobs();
    const finished: string[] = [];
    const b1 = queueNamed({ name: 'b1', priority: 'background', request: jobs.request('b1'), finished });
    const b2 = queueNamed({ name: 'b2', priority: 'background', request: jobs.request('b2'), finished });
    const b3 = runPartitionWrite({ lock: partitionWriteLock(jobs.request('b3')), request: jobs.request('b3'), priority: 'background' });
    const b3Promoted = runPartitionWrite({ lock: partitionWriteLock(jobs.request('b3')), request: jobs.request('b3'), priority: 'now' });
    void b3.then(() => finished.push('b3'));
    assert.equal(b3Promoted, b3);
    await Promise.all([b1, b2, b3]);
    assert.deepEqual(finished, ['b1', 'b3', 'b2']);
    fs.rmSync(jobs.root, { recursive: true, force: true });
  });

  test('a failed job rejects and the next job still runs', async () => {
    const jobs = makeJobs();
    const missing: PartitionWriteRequest = { ...jobs.request('gone'), zipPath: path.join(jobs.root, 'does-not-exist.zip') };
    const failing = runPartitionWrite({ lock: partitionWriteLock(missing), request: missing, priority: 'now' });
    const next = jobs.request('after');
    const following = runPartitionWrite({ lock: partitionWriteLock(next), request: next, priority: 'now' });
    await assert.rejects(failing);
    assert.equal((await following).wrote, true);
    fs.rmSync(jobs.root, { recursive: true, force: true });
  });

  test('a terminated worker is replaced on the next job', async () => {
    const jobs = makeJobs();
    const first = jobs.request('first');
    await runPartitionWrite({ lock: partitionWriteLock(first), request: first, priority: 'now' });
    await terminateBasemapUnpackWorkerForTests();
    const second = jobs.request('second');
    assert.equal((await runPartitionWrite({ lock: partitionWriteLock(second), request: second, priority: 'now' })).wrote, true);
    fs.rmSync(jobs.root, { recursive: true, force: true });
  });

  test('with the worker disabled, jobs run inline with the same result', async () => {
    const jobs = makeJobs();
    const request = jobs.request('inline');
    setBasemapUnpackWorkerDisabledForTests(true);
    const result = await runPartitionWrite({ lock: partitionWriteLock(request), request, priority: 'now' });
    assert.deepEqual(result, { destination: path.join(request.parentDirectory, request.folderName), wrote: true, memberCount: 1 });
    assert.equal(writePartitionFromZip(request).wrote, false);
    fs.rmSync(jobs.root, { recursive: true, force: true });
  });

  test('the worker path moves out of app.asar only', () => {
    const inside = path.join('C:', 'app', 'resources', 'app.asar', 'dist', 'main', 'basemap');
    const unpacked = path.join('C:', 'app', 'resources', 'app.asar.unpacked', 'dist', 'main', 'basemap');
    const dev = path.join('C:', 'repo', 'dist', 'main', 'basemap');
    assert.equal(basemapUnpackWorkerPath(inside), path.join(unpacked, 'basemapUnpackWorker.js'));
    assert.equal(basemapUnpackWorkerPath(unpacked), path.join(unpacked, 'basemapUnpackWorker.js'));
    assert.equal(basemapUnpackWorkerPath(dev), path.join(dev, 'basemapUnpackWorker.js'));
  });
});
