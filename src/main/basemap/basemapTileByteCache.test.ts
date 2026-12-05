/**
 * Shaded tile byte cache contracts.
 *
 * Purpose: Recent tiles answer from memory, the cache stays under its limit, and the resolver uses it.
 * When to use: From the main-process node test run.
 * Expected outcome: The least recently read entry leaves first, and a served tile survives its file being deleted.
 * Exceptions: None. Assertions throw.
 */

import assert from 'node:assert/strict';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { test } from 'node:test';
import { zipSync } from 'fflate';
import { setTerrainMetadataPathOverrideForTests } from '../terrainMetadataPaths';
import { setBasemapUserDataRootForTests } from './basemapPartitionExtract';
import { TileByteCache } from './basemapTileByteCache';
import { resolveBasemapTile } from './basemapTileResolve';

test('the least recently read entry is evicted first', () => {
  const cache = new TileByteCache(10);
  cache.set('a', new Uint8Array(4));
  cache.set('b', new Uint8Array(4));
  assert.ok(cache.get('a'));
  cache.set('c', new Uint8Array(4));
  assert.equal(cache.get('b'), undefined);
  assert.ok(cache.get('a'));
  assert.ok(cache.get('c'));
  assert.equal(cache.totalBytes, 8);
});

test('an entry larger than the cap is not stored', () => {
  const cache = new TileByteCache(10);
  cache.set('big', new Uint8Array(11));
  assert.equal(cache.size, 0);
  assert.equal(cache.totalBytes, 0);
});

test('a shaded tile is served from memory after its file is deleted', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'basemap-tile-bytes-'));
  const pack = path.join(root, 'data', 'generated', 'basemap', 'global');
  const userData = path.join(root, 'user-data');
  fs.mkdirSync(pack, { recursive: true });
  fs.mkdirSync(userData, { recursive: true });
  const zipPath = path.join(pack, 'z0_x0_y0.zip');
  fs.writeFileSync(zipPath, zipSync({ '0/0/0.webp': new Uint8Array([1, 2, 3, 4]) }));
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex');
  const indexes = zipSync({
    'z0_x0_y0.json': new TextEncoder().encode(JSON.stringify({ flat: [], shaded: ['0/0/0'] })),
  });
  fs.writeFileSync(path.join(pack, 'indexes.json.zip'), indexes);
  fs.writeFileSync(path.join(pack, 'land.webp'), Buffer.from([9]));
  fs.writeFileSync(path.join(pack, 'water.webp'), Buffer.from([8]));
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
  fs.writeFileSync(
    path.join(pack, 'basemap_pack.json.zip'),
    zipSync({ 'basemap_pack.json': new TextEncoder().encode(JSON.stringify(manifest)) }),
  );
  setTerrainMetadataPathOverrideForTests(root);
  setBasemapUserDataRootForTests(userData);
  try {
    const first = await resolveBasemapTile('agentwars-basemap://tiles/global/0/0/0.webp');
    assert.equal(first.status, 200);
    fs.rmSync(path.join(userData, 'generated-basemap', 'global', 'z0_x0_y0', '0', '0', '0.webp'));
    const second = await resolveBasemapTile('agentwars-basemap://tiles/global/0/0/0.webp');
    assert.equal(second.status, 200);
    assert.deepEqual(second.body, new Uint8Array([1, 2, 3, 4]));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    setBasemapUserDataRootForTests(null);
    setTerrainMetadataPathOverrideForTests(null);
  }
});
