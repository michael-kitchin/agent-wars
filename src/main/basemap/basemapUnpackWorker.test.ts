/**
 * Unpack worker import contracts.
 *
 * Purpose: A packaged app runs the worker and its writer from `app.asar.unpacked`, where the rest of the app is not on disk.
 *   They may load only the modules the build unpacks beside them.
 * When to use: From the main-process node test run, after `npm run build:main`.
 * Expected outcome: The compiled writer loads only Node's `fs` and `path` and `fflate`. The compiled worker loads only `worker_threads` and the writer.
 * Exceptions: None. Assertions throw.
 */

import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { test } from 'node:test';

/**
 * Lists every module a compiled file loads with `require`.
 *
 * Purpose: The tests compare the list with what the packaged worker can reach.
 * When to use: With a compiled `.js` file next to this one.
 * Expected outcome: The distinct module names, sorted.
 * Exceptions: Throws when the file is missing.
 */
function requiredModules(fileName: string): string[] {
  const source = fs.readFileSync(path.join(__dirname, fileName), 'utf8');
  return [...new Set([...source.matchAll(/require\("([^"]+)"\)/g)].map((match) => match[1] ?? ''))].sort();
}

const REASON = 'the worker runs from app.asar.unpacked, so it cannot load other app modules';

test('the partition writer loads only fs, path, and fflate', () => {
  assert.deepEqual(requiredModules('basemapPartitionWrite.js'), ['fflate', 'fs', 'path'], REASON);
});

test('the worker entry loads only worker_threads and the partition writer', () => {
  assert.deepEqual(requiredModules('basemapUnpackWorker.js'), ['./basemapPartitionWrite', 'worker_threads'], REASON);
});
