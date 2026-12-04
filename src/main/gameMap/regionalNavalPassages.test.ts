import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { test } from 'node:test';
import { gridDisk } from 'h3-js';
import { setLoadedStrategicFootprint } from '../../shared/loadedStrategicFootprint';
import { resetActiveGameMap } from '../../shared/activeGameMap';
import { isNativeNavalTransitTerrain } from '../../shared/navalStrategicEdges';
import {
  closeGameDatabaseForTests,
  getGameState,
  openGameDatabaseAtPathForTests,
  resetGameForNewMatch,
} from '../gameDb';
import { installSideGroupHomes } from '../regionScenario';
import { setActiveTerrainPackDirectory } from '../terrainMetadataPaths';
import { clearTacticalOriginAreas } from '../unitOrigin/tacticalOriginAreas';
import { clearLoadedGameMapForTests } from './loadGameMap';
import { regionManifestTextFromZip } from './regionPackExtract';
import { readRegionManifest, readRegionManifestText, resolveGeneratedRegionsDirectory } from './regionManifestRead';

/**
 * Passage ids each regional map must carry.
 *
 * Purpose: Mirrors `NAVAL_PASSAGES_BY_REGION` in `scripts/regional_pipeline/naval_passage_catalog.py`, so a pack that lost a passage fails here.
 * When to use: By the tests below. Change it together with that catalog.
 * Expected outcome: Region id to the passage ids its manifest lists, in manifest order.
 * Exceptions: None.
 */
const EXPECTED_PASSAGES: Readonly<Record<string, readonly string[]>> = {
  horn_and_great_lakes: ['bab_el_mandeb'],
  libya_egypt_sudan: ['suez_canal'],
  maghreb: ['strait_of_gibraltar'],
  northern_america: ['hudson_strait'],
  south_america: ['panama_canal'],
  southern_asia_west: ['strait_of_hormuz'],
  southern_europe: ['strait_of_gibraltar'],
  western_asia_north: ['turkish_straits'],
  western_europe: ['danish_straits', 'st_georges_channel'],
};

/**
 * Reads a shipped manifest from its zip.
 *
 * Purpose: The manifest test needs no extracted JSON.
 * When to use: Once per expected map.
 * Expected outcome: The parsed manifest.
 * Exceptions: Throws when the zip or manifest is unreadable.
 */
function shippedManifest(regionId: string): ReturnType<typeof readRegionManifestText> {
  const zipPath = path.join(process.cwd(), 'data', 'generated', 'regions', regionId, 'region_manifest.json.zip');
  return readRegionManifestText(regionManifestTextFromZip(zipPath), regionId);
}

test('every shipped regional manifest lists exactly the expected naval passages', () => {
  const regionsRoot = path.join(process.cwd(), 'data', 'generated', 'regions');
  const regionIds = fs.readdirSync(regionsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(regionsRoot, entry.name, 'region_manifest.json.zip')))
    .map((entry) => entry.name);
  assert.ok(regionIds.length >= 23, 'expected every regional pack');
  for (const regionId of regionIds) {
    const passages = shippedManifest(regionId).navalPassages;
    assert.deepEqual(passages.map((passage) => passage.id), EXPECTED_PASSAGES[regionId] ?? [], regionId);
    for (const passage of passages) {
      for (const [left, right] of passage.hexes.slice(1).map((hex, index) => [passage.hexes[index]!, hex] as const)) {
        assert.ok(gridDisk(left, 1).includes(right), `${regionId} ${passage.id} hexes ${left} and ${right} are not neighbors`);
      }
    }
  }
});

/**
 * Sails from a passage's first hex to its last over hexes ships may enter.
 *
 * Purpose: Proves the stored terrain of a seeded match lets a ship cross the passage.
 * When to use: After a match on the passage's map is seeded.
 * Expected outcome: True when a chain of neighboring transit hexes joins the two ends.
 * Exceptions: None.
 */
function shipsCanCross(
  passageHexes: readonly string[],
  terrainByHex: ReadonlyMap<string, { terrain: string; terrainKind: string }>
): boolean {
  const canEnter = (hex: string): boolean => {
    const row = terrainByHex.get(hex);
    return row !== undefined && isNativeNavalTransitTerrain(row.terrain, row.terrainKind);
  };
  const target = passageHexes[passageHexes.length - 1]!;
  const start = passageHexes[0]!;
  if (!canEnter(start) || !canEnter(target)) return false;
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === target) return true;
    for (const neighbor of gridDisk(current, 1)) {
      if (seen.has(neighbor) || !canEnter(neighbor)) continue;
      seen.add(neighbor);
      queue.push(neighbor);
    }
  }
  return false;
}

for (const [regionId, passageIds] of Object.entries(EXPECTED_PASSAGES)) {
  test(`ships can sail every ${regionId} passage in a seeded match`, (t) => {
    const root = resolveGeneratedRegionsDirectory();
    const manifestPath = root ? path.join(root, regionId, 'region_manifest.json') : '';
    if (!manifestPath || !fs.existsSync(manifestPath)) {
      t.skip(`${regionId} JSON is not extracted. Run npm run regional:extract`);
      return;
    }
    const manifest = readRegionManifest(manifestPath);
    const [human, ai] = manifest.sideGroups;
    assert.ok(human && ai, `${regionId} needs two side groups`);
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-passages-'));
    openGameDatabaseAtPathForTests(path.join(temp, 'match.sqlite'));
    try {
      const started = Date.now();
      resetGameForNewMatch({
        gameMapId: regionId,
        fogOfWarEnabled: false,
        seats: [
          { kind: 'human', sideGroupId: human!.id },
          { kind: 'ai', sideGroupId: ai!.id },
        ],
      });
      t.diagnostic(`${regionId} seeded in ${Date.now() - started} ms`);
      const terrainByHex = new Map(getGameState().hexes.map((hex) => [hex.h3Index, hex] as const));
      assert.deepEqual(manifest.navalPassages.map((passage) => passage.id), passageIds);
      for (const passage of manifest.navalPassages) {
        for (const hex of passage.hexes) {
          const row = terrainByHex.get(hex)!;
          assert.ok(isNativeNavalTransitTerrain(row.terrain, row.terrainKind), `${regionId} ${passage.id} ${hex} is ${row.terrainKind}`);
        }
        assert.ok(shipsCanCross(passage.hexes, terrainByHex), `${regionId} ${passage.id} does not join its seas`);
      }
    } finally {
      closeGameDatabaseForTests();
      clearLoadedGameMapForTests();
      setActiveTerrainPackDirectory(null);
      setLoadedStrategicFootprint(null);
      installSideGroupHomes(null);
      clearTacticalOriginAreas();
      resetActiveGameMap();
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });
}
