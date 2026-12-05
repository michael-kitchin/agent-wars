/**
 * Partition writer contracts.
 *
 * Purpose: A partition zip becomes a folder of tiles with a ready file, replaced in one rename.
 * When to use: From the main-process node test run.
 * Expected outcome: A current ready file skips the write, an unsafe member is refused with no leftovers, and a new hash replaces the folder.
 * Exceptions: None. Assertions throw.
 */

import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { test } from 'node:test';
import { zipSync } from 'fflate';
import { writePartitionFromZip } from './basemapPartitionWrite';

/**
 * Makes a temp folder with one zip in it.
 *
 * Purpose: Each test needs its own zip and parent folder.
 * When to use: At the start of a test.
 * Expected outcome: The temp root, the zip path, and the parent folder the partition is written under.
 * Exceptions: None.
 */
function makeZip(members: Record<string, Uint8Array>): { root: string; zipPath: string; parentDirectory: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'basemap-write-'));
  const zipPath = path.join(root, 'part.zip');
  fs.writeFileSync(zipPath, zipSync(members));
  return { root, zipPath, parentDirectory: path.join(root, 'out') };
}

test('a zip is written with its ready file, and a current ready file skips the write', () => {
  const { root, zipPath, parentDirectory } = makeZip({
    '0/0/0.webp': new Uint8Array([1]),
    '1/0/0.webp': new Uint8Array([2]),
  });
  const request = { zipPath, parentDirectory, folderName: 'z0_x0_y0', sha256: 'a'.repeat(64), readyName: 'partition.ready' };
  const first = writePartitionFromZip(request);
  assert.equal(first.wrote, true);
  assert.equal(first.memberCount, 2);
  assert.deepEqual([...fs.readFileSync(path.join(first.destination, '1', '0', '0.webp'))], [2]);
  assert.equal(fs.readFileSync(path.join(first.destination, 'partition.ready'), 'utf8'), 'a'.repeat(64));
  const second = writePartitionFromZip(request);
  assert.equal(second.wrote, false);
  assert.equal(second.memberCount, 0);
  fs.rmSync(root, { recursive: true, force: true });
});

test('a member with a parent segment is refused and leaves no temp folder', () => {
  const { root, zipPath, parentDirectory } = makeZip({ '../escape.webp': new Uint8Array([1]) });
  assert.throws(() =>
    writePartitionFromZip({ zipPath, parentDirectory, folderName: 'z0_x0_y0', sha256: 'a'.repeat(64), readyName: 'partition.ready' }),
  );
  assert.equal(fs.existsSync(path.join(parentDirectory, '.z0_x0_y0.extracting')), false);
  assert.equal(fs.existsSync(path.join(root, 'escape.webp')), false);
  assert.equal(fs.existsSync(path.join(parentDirectory, 'z0_x0_y0')), false);
  fs.rmSync(root, { recursive: true, force: true });
});

test('a changed sha256 replaces the folder', () => {
  const first = makeZip({ '0/0/0.webp': new Uint8Array([1]) });
  writePartitionFromZip({
    zipPath: first.zipPath,
    parentDirectory: first.parentDirectory,
    folderName: 'z0_x0_y0',
    sha256: 'a'.repeat(64),
    readyName: 'partition.ready',
  });
  fs.writeFileSync(first.zipPath, zipSync({ '2/0/0.webp': new Uint8Array([3]) }));
  const second = writePartitionFromZip({
    zipPath: first.zipPath,
    parentDirectory: first.parentDirectory,
    folderName: 'z0_x0_y0',
    sha256: 'b'.repeat(64),
    readyName: 'partition.ready',
  });
  assert.equal(second.wrote, true);
  assert.equal(fs.existsSync(path.join(second.destination, '0', '0', '0.webp')), false);
  assert.equal(fs.existsSync(path.join(second.destination, '2', '0', '0.webp')), true);
  assert.equal(fs.readFileSync(path.join(second.destination, 'partition.ready'), 'utf8'), 'b'.repeat(64));
  fs.rmSync(first.root, { recursive: true, force: true });
});
