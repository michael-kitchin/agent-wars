import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { test } from 'node:test';
import { regionManifestTextFromZip } from './regionPackExtract';
import { compareManifestSchemaVersion, readRegionManifest, readRegionManifestText, resolveGeneratedRegionsDirectory } from './regionManifestRead';

const EXPECTED_INFANTRY: Readonly<Record<string, number>> = {
  australia_new_zealand: 9,
  caribbean: 12,
  central_america: 11,
  central_asia: 18,
  eastern_asia: 30,
  eastern_europe: 17,
  horn_and_great_lakes: 11,
  libya_egypt_sudan: 14,
  maghreb: 19,
  middle_africa_north: 9,
  middle_africa_south: 8,
  northern_america: 20,
  northern_europe: 25,
  south_america: 10,
  south_eastern_asia: 9,
  southern_africa: 17,
  southern_asia_east: 20,
  southern_asia_west: 35,
  southern_east_africa: 10,
  southern_europe: 40,
  west_africa_coast: 16,
  western_asia_north: 20,
  western_europe: 60,
};

/**
 * Builds the smallest manifest text the parser will accept.
 *
 * Purpose: Schema and economy failures do not need a real pack.
 * When to use: The out-of-date and bad-ratio tests.
 * Expected outcome: JSON text with the given schema and armor cost.
 * Exceptions: None.
 */
function manifestText(schema: string, armorCost: number): string {
  return JSON.stringify({
    schema_version: schema,
    region_id: 'western_europe',
    display_name: 'Western Europe',
    res_s: 3,
    res_t: 6,
    scalerank_policy: {
      urban_overlay_max: 7,
      major_airport_max: 5,
      major_seaport_max: 5,
      city_label_max: 6,
    },
    hexes: [],
    side_groups: [],
    economy: {
      infantry_cost: 10,
      armor_cost: armorCost,
      naval_cost: 50,
      air_cost: 30,
      missile_cost: 100,
      armor_min_urban_cells: 2,
      air_min_urban_cells: 4,
      naval_min_urban_cells: 5,
      advanced_min_urban_cells: 10,
      strategic_strike_urban_cells: 4,
      missile_range_hexes: 5,
    },
  });
}

/**
 * Builds a manifest text with two hexes and the given naval passages.
 *
 * Purpose: The passage parser needs hexes to check against.
 * When to use: The naval-passage tests.
 * Expected outcome: Valid manifest JSON whose `naval_passages` is the given value, or absent when undefined.
 * Exceptions: None.
 */
function manifestWithPassages(passages: unknown): string {
  const document = JSON.parse(manifestText('1.2.0', 20)) as Record<string, unknown>;
  document.hexes = [
    { h3_index: '83391afffffffff', role: 'sea' },
    { h3_index: '8339adfffffffff', role: 'sea' },
  ];
  if (passages !== undefined) document.naval_passages = passages;
  return JSON.stringify(document);
}

test('a manifest without naval passages has none', () => {
  assert.deepEqual(readRegionManifestText(manifestWithPassages(undefined), 'sample').navalPassages, []);
});

test('naval passages are read with their hexes in order', () => {
  const entry = { id: 'strait', display_name: 'Strait', hexes: ['8339adfffffffff', '83391afffffffff'] };
  const [passage] = readRegionManifestText(manifestWithPassages([entry]), 'sample').navalPassages;
  assert.deepEqual(passage, { id: 'strait', displayName: 'Strait', hexes: entry.hexes });
});

test('a naval passage with a hex off the map or without an id is rejected', () => {
  const offMap = { id: 'strait', display_name: 'Strait', hexes: ['8339adfffffffff', '8339a0fffffffff'] };
  assert.throws(() => readRegionManifestText(manifestWithPassages([offMap]), 'sample'), /is not on the map/);
  const noId = { display_name: 'Strait', hexes: ['8339adfffffffff'] };
  assert.throws(() => readRegionManifestText(manifestWithPassages([noId]), 'sample'), /needs an id/);
});

test('schema versions compare as integers', () => {
  assert.ok(compareManifestSchemaVersion('1.1.0', '1.2.0') < 0);
  assert.ok(compareManifestSchemaVersion('1.2.0', '1.10.0') < 0);
  assert.equal(compareManifestSchemaVersion('1.2.0', '1.2.0'), 0);
  assert.throws(() => compareManifestSchemaVersion('1.2.beta', '1.2.0'), /not an integer/);
});

test('a manifest older than 1.2.0 is out of date', () => {
  assert.throws(
    () => readRegionManifestText(manifestText('1.1.0', 20), 'sample'),
    /regional pack is out of date \(schema 1\.1\.0\)/
  );
});

test('armor that is not twice infantry is rejected', () => {
  assert.throws(
    () => readRegionManifestText(manifestText('1.2.0', 19), 'sample'),
    /economy\.armor_cost must be 2 × infantry_cost/
  );
});

test('missile cost and range are read from the economy block', () => {
  const manifest = readRegionManifestText(manifestText('1.2.0', 20), 'sample');
  assert.equal(manifest.rules.missileCost, 100);
  assert.equal(manifest.rules.missileRangeHexes, 5);
});

test('a missile cost that is not ten times infantry is rejected', () => {
  const text = manifestText('1.2.0', 20).replace('"missile_cost":100', '"missile_cost":90');
  assert.throws(
    () => readRegionManifestText(text, 'sample'),
    /economy\.missile_cost must be 10 × infantry_cost/
  );
});

test('every shipped regional manifest has the expected infantry cost', (t) => {
  const root = resolveGeneratedRegionsDirectory();
  if (!root) {
    t.skip('no regional packs');
    return;
  }
  const regionIds = fs.readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'qa')
    .map((entry) => entry.name)
    .filter((regionId) => {
      const directory = path.join(root, regionId);
      return fs.existsSync(path.join(directory, 'region_manifest.json'))
        || fs.existsSync(path.join(directory, 'region_manifest.json.zip'));
    });
  if (regionIds.length === 0) {
    t.skip('no regional packs');
    return;
  }
  for (const regionId of regionIds) {
    const directory = path.join(root, regionId);
    const jsonPath = path.join(directory, 'region_manifest.json');
    const zipPath = path.join(directory, 'region_manifest.json.zip');
    if (fs.existsSync(jsonPath)) {
      assert.equal(readRegionManifest(jsonPath).rules.infantryCost, EXPECTED_INFANTRY[regionId], regionId);
    }
    if (fs.existsSync(zipPath)) {
      const fromZip = readRegionManifestText(regionManifestTextFromZip(zipPath), regionId);
      assert.equal(fromZip.rules.infantryCost, EXPECTED_INFANTRY[regionId], regionId);
    }
  }
});
