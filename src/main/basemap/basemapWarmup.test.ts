/**
 * Basemap warm-up contracts.
 *
 * Purpose: A pack is unpacked in the background before any tile asks for it, once per pack per run.
 * When to use: From the main-process node test run.
 * Expected outcome: Every partition with a zip is unpacked, a repeat call shares the first result, and a bad partition does not stop the rest.
 * Exceptions: None. Assertions throw.
 */

import assert from 'node:assert/strict';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, describe, test } from 'node:test';
import { zipSync } from 'fflate';
import { setTerrainMetadataPathOverrideForTests } from '../terrainMetadataPaths';
import { setBasemapUserDataRootForTests } from './basemapPartitionExtract';
import { resetBasemapWarmupForTests, startBasemapWarmup } from './basemapWarmup';

/**
 * Writes one pack folder with a manifest, an index archive, and the listed partitions.
 *
 * Purpose: The warm-up reads the manifest and unpacks what it lists.
 * When to use: At the start of a test, once for the global pack and once for a region.
 * Expected outcome: The pack folder. A partition set to null has no zip.
 * Exceptions: None.
 */
function writePack(args: { readonly folder: string; readonly mapId: string; readonly partitions: Record<string, boolean> }): void {
  fs.mkdirSync(args.folder, { recursive: true });
  const indexes = zipSync({ 'z0_x0_y0.json': new TextEncoder().encode(JSON.stringify({ flat: [], shaded: [] })) });
  fs.writeFileSync(path.join(args.folder, 'indexes.json.zip'), indexes);
  fs.writeFileSync(path.join(args.folder, 'land.webp'), Buffer.from([9]));
  fs.writeFileSync(path.join(args.folder, 'water.webp'), Buffer.from([8]));
  const partitions: Record<string, { zip: string | null; sha256: string | null }> = {};
  for (const [key, hasZip] of Object.entries(args.partitions)) {
    if (!hasZip) {
      partitions[key] = { zip: null, sha256: null };
      continue;
    }
    const zipName = `${key}.zip`;
    fs.writeFileSync(path.join(args.folder, zipName), zipSync({ '0/0/0.webp': new Uint8Array([1]) }));
    partitions[key] = { zip: zipName, sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(args.folder, zipName))).digest('hex') };
  }
  const manifest = {
    schema: 1,
    kind: args.mapId === 'global' ? 'global' : 'regional',
    mapId: args.mapId,
    zoomMin: args.mapId === 'global' ? 0 : 8,
    zoomMax: args.mapId === 'global' ? 7 : 9,
    settingsHash: 'a'.repeat(64),
    sourcesHash: 'b'.repeat(64),
    landTile: 'land.webp',
    waterTile: 'water.webp',
    indexesZip: 'indexes.json.zip',
    indexesSha256: crypto.createHash('sha256').update(indexes).digest('hex'),
    partitions,
  };
  fs.writeFileSync(
    path.join(args.folder, 'basemap_pack.json.zip'),
    zipSync({ 'basemap_pack.json': new TextEncoder().encode(JSON.stringify(manifest)) }),
  );
}

/**
 * Builds a root holding a global pack and one regional pack, and points both test overrides at it.
 *
 * Purpose: Every test needs the same two packs.
 * When to use: At the start of a test.
 * Expected outcome: The root, the user-data folder, and the pack folders.
 * Exceptions: None.
 */
function makeRoot(): { root: string; userData: string; globalFolder: string; regionFolder: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'basemap-warmup-'));
  const basemap = path.join(root, 'data', 'generated', 'basemap');
  const globalFolder = path.join(basemap, 'global');
  const regionFolder = path.join(basemap, 'regions', 'test_region');
  writePack({ folder: globalFolder, mapId: 'global', partitions: { z0_x0_y0: true, z0_x1_y0: true, z3_x0_y0: false } });
  writePack({ folder: regionFolder, mapId: 'test_region', partitions: { z5_x0_y0: true, z5_x1_y0: true } });
  const userData = path.join(root, 'user-data');
  fs.mkdirSync(userData);
  setTerrainMetadataPathOverrideForTests(root);
  setBasemapUserDataRootForTests(userData);
  resetBasemapWarmupForTests();
  return { root, userData, globalFolder, regionFolder };
}

describe('basemap warm-up', { concurrency: 1 }, () => {
  afterEach(() => {
    setBasemapUserDataRootForTests(null);
    setTerrainMetadataPathOverrideForTests(null);
    resetBasemapWarmupForTests();
  });

  test('the global warm-up unpacks every partition that has a zip', async () => {
    const fixture = makeRoot();
    const summary = await startBasemapWarmup('global');
    assert.deepEqual(summary, { mapId: 'global', partitionCount: 2, failedCount: 0 });
    for (const key of ['z0_x0_y0', 'z0_x1_y0']) {
      assert.equal(fs.existsSync(path.join(fixture.userData, 'generated-basemap', 'global', key, 'partition.ready')), true);
    }
    assert.equal(fs.existsSync(path.join(fixture.userData, 'generated-basemap', 'global', 'indexes', 'indexes.ready')), true);
    fs.rmSync(fixture.root, { recursive: true, force: true });
  });

  test("a second warm-up of the same pack returns the first one's result", async () => {
    const fixture = makeRoot();
    const first = startBasemapWarmup('global');
    const second = startBasemapWarmup('global');
    assert.equal(second, first);
    await first;
    fs.rmSync(fixture.root, { recursive: true, force: true });
  });

  test('a region warm-up unpacks that region only', async () => {
    const fixture = makeRoot();
    const summary = await startBasemapWarmup('test_region');
    assert.deepEqual(summary, { mapId: 'test_region', partitionCount: 2, failedCount: 0 });
    assert.equal(fs.existsSync(path.join(fixture.userData, 'generated-basemap', 'global')), false);
    assert.equal(fs.existsSync(path.join(fixture.userData, 'generated-basemap', 'test_region', 'z5_x1_y0', 'partition.ready')), true);
    fs.rmSync(fixture.root, { recursive: true, force: true });
  });

  test('a missing zip is counted as failed and the rest still unpack', async () => {
    const fixture = makeRoot();
    fs.rmSync(path.join(fixture.globalFolder, 'z0_x0_y0.zip'));
    const summary = await startBasemapWarmup('global');
    assert.deepEqual(summary, { mapId: 'global', partitionCount: 2, failedCount: 1 });
    assert.equal(fs.existsSync(path.join(fixture.userData, 'generated-basemap', 'global', 'z0_x1_y0', 'partition.ready')), true);
    fs.rmSync(fixture.root, { recursive: true, force: true });
  });

  test('a map with no pack resolves with nothing to do', async () => {
    const fixture = makeRoot();
    assert.deepEqual(await startBasemapWarmup('no_such_region'), { mapId: 'no_such_region', partitionCount: 0, failedCount: 0 });
    fs.rmSync(fixture.root, { recursive: true, force: true });
  });
});
