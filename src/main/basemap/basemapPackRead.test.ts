/**
 * Pack reader cache contracts.
 *
 * Purpose: The tile resolver reads pack folders, manifests, and indexes once per process. These tests use a temp pack, not the shipped world.
 * When to use: From the main-process node test run.
 * Expected outcome: A repeat request does not read the disk again, a different pack is never answered from another pack's cache, and a failed read is not kept.
 * Exceptions: None. Assertions throw.
 */

import assert from 'node:assert/strict';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { describe, test } from 'node:test';
import { zipSync } from 'fflate';
import { setTerrainMetadataPathOverrideForTests } from '../terrainMetadataPaths';
import { setBasemapUserDataRootForTests } from './basemapPartitionExtract';
import { readBasemapManifest } from './basemapPackRead';
import { resolveBasemapTile } from './basemapTileResolve';

/**
 * Writes a one-partition global pack and points the path override at it.
 *
 * Purpose: Resolver tests need a manifest, an index, shared tiles, and one shaded tile.
 * When to use: At the start of a cache test.
 * Expected outcome: The pack directory, a user-data directory, and a function that writes the manifest zip again.
 * Exceptions: None.
 */
function writeFixture(landBytes: number[] = [9, 9, 9]): { root: string; pack: string; writeManifest: () => void } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'basemap-pack-read-'));
  const pack = path.join(root, 'data', 'generated', 'basemap', 'global');
  const userData = path.join(root, 'user-data');
  fs.mkdirSync(pack, { recursive: true });
  fs.mkdirSync(userData, { recursive: true });
  const zipPath = path.join(pack, 'z0_x0_y0.zip');
  fs.writeFileSync(zipPath, zipSync({ '0/0/0.webp': new Uint8Array([1, 2, 3, 4]) }));
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex');
  const indexes = zipSync({
    'z0_x0_y0.json': new TextEncoder().encode(JSON.stringify({ flat: ['4/8/5'], shaded: ['0/0/0'] })),
  });
  fs.writeFileSync(path.join(pack, 'indexes.json.zip'), indexes);
  fs.writeFileSync(path.join(pack, 'land.webp'), Buffer.from(landBytes));
  fs.writeFileSync(path.join(pack, 'water.webp'), Buffer.from([8, 8, 8]));
  const manifest = {
    schema: 1,
    kind: 'global',
    mapId: 'global',
    zoomMin: 0,
    zoomMax: 7,
    settingsHash: 'a'.repeat(64),
    sourcesHash: 'b'.repeat(64),
    landTile: 'land.webp',
    waterTile: 'water.webp',
    indexesZip: 'indexes.json.zip',
    indexesSha256: crypto.createHash('sha256').update(indexes).digest('hex'),
    partitions: { z0_x0_y0: { zip: 'z0_x0_y0.zip', sha256 } },
  };
  const writeManifest = (): void => {
    fs.writeFileSync(
      path.join(pack, 'basemap_pack.json.zip'),
      zipSync({ 'basemap_pack.json': new TextEncoder().encode(JSON.stringify(manifest)) }),
    );
  };
  writeManifest();
  setTerrainMetadataPathOverrideForTests(root);
  setBasemapUserDataRootForTests(userData);
  return { root, pack, writeManifest };
}

/**
 * Removes a fixture and clears both test overrides.
 *
 * Purpose: Each test leaves no folder and no override behind.
 * When to use: At the end of every test in this file.
 * Expected outcome: The folder is gone and later tests see the default paths.
 * Exceptions: None.
 */
function cleanUp(root: string): void {
  fs.rmSync(root, { recursive: true, force: true });
  setBasemapUserDataRootForTests(null);
  setTerrainMetadataPathOverrideForTests(null);
}

describe('basemap pack read', { concurrency: 1 }, () => {
  test('a second request is served after the manifest zip is deleted', async () => {
    const fixture = writeFixture();
    const urls = [
      'agentwars-basemap://tiles/global/0/0/0.webp',
      'agentwars-basemap://tiles/global/4/8/5.webp',
      'agentwars-basemap://tiles/global/4/1/1.webp',
    ];
    const first = await Promise.all(urls.map((url) => resolveBasemapTile(url)));
    fs.rmSync(path.join(fixture.pack, 'basemap_pack.json.zip'));
    const second = await Promise.all(urls.map((url) => resolveBasemapTile(url)));
    assert.deepEqual(first.map((result) => result.status), [200, 200, 200]);
    assert.deepEqual(second.map((result) => result.status), [200, 200, 200]);
    assert.deepEqual(second.map((result) => result.body), first.map((result) => result.body));
    cleanUp(fixture.root);
  });

  test("a different fixture root is not served from another root's cache", async () => {
    const first = writeFixture([9, 9, 9]);
    const landA = await resolveBasemapTile('agentwars-basemap://tiles/global/4/8/5.webp');
    assert.deepEqual(landA.body, new Uint8Array([9, 9, 9]));
    cleanUp(first.root);
    const second = writeFixture([7, 7, 7]);
    const landB = await resolveBasemapTile('agentwars-basemap://tiles/global/4/8/5.webp');
    assert.deepEqual(landB.body, new Uint8Array([7, 7, 7]));
    cleanUp(second.root);
  });

  test('a corrupt manifest is not cached', () => {
    const fixture = writeFixture();
    fs.writeFileSync(path.join(fixture.pack, 'basemap_pack.json.zip'), Buffer.from([1, 2, 3]));
    assert.throws(() => readBasemapManifest(fixture.pack));
    assert.throws(() => readBasemapManifest(fixture.pack));
    fixture.writeManifest();
    assert.equal(readBasemapManifest(fixture.pack).schema, 1);
    cleanUp(fixture.root);
  });
});
