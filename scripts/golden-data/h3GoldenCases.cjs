'use strict';

/**
 * Builds the h3-js golden cases the Godot port compares against.
 *
 * Purpose: The port replaces h3-js with pocketken.H3 and must prove the two agree on every call this game makes.
 * When to use: From `export-h3-golden.cjs`, and from `h3GoldenCases.test.cjs`.
 * Expected outcome: One list of cases per function, identical on every run. A failing call is a golden value too: its h3-js error code is recorded and the case is never dropped.
 * Exceptions: `loadMapCells` throws a sentence naming `npm run regional:extract` when a region manifest is missing.
 */

const fs = require('fs');
const path = require('path');
const h3 = require('h3-js');

/**
 * The 18 h3-js functions `src/` imports, in the order their files are written.
 *
 * Purpose: The drift guard in the test compares this list with the imports found under `src/`.
 * When to use: The exporter and the test.
 * Expected outcome: Sorted names.
 * Exceptions: None.
 */
const H3_FUNCTION_NAMES = [
  'cellToBoundary',
  'cellToCenterChild',
  'cellToChildren',
  'cellToLatLng',
  'cellToLocalIj',
  'cellToParent',
  'directedEdgeToBoundary',
  'directedEdgeToCells',
  'getPentagons',
  'getRes0Cells',
  'getResolution',
  'gridDisk',
  'gridDistance',
  'gridPathCells',
  'isPentagon',
  'isValidCell',
  'latLngToCell',
  'originToDirectedEdges',
];

/**
 * The maps the golden cases cover.
 *
 * Purpose: Resolutions come from the region manifests (`res_s`, `res_t`). The global map uses 1 and 4.
 * When to use: `loadMapCells`.
 * Expected outcome: Three maps in a fixed order.
 * Exceptions: None.
 */
const MAPS = [
  { id: 'global', regionId: null, strategicRes: 1, battleRes: 4 },
  { id: 'western_europe', regionId: 'western_europe', strategicRes: 3, battleRes: 6 },
  { id: 'eastern_asia', regionId: 'eastern_asia', strategicRes: 2, battleRes: 5 },
];

/**
 * Compares two strings by code point order.
 *
 * Purpose: Output must not depend on locale.
 * When to use: Sorting cell lists.
 * Expected outcome: A negative, zero, or positive number.
 * Exceptions: None.
 */
function byText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Returns the path of a region's extracted manifest.
 *
 * Purpose: The loader and the missing-manifest check look in the same place.
 * When to use: Regional entries of `MAPS` only.
 * Expected outcome: An absolute path. The file may not exist.
 * Exceptions: None.
 */
function regionManifestPath(repoRoot, regionId) {
  return path.join(repoRoot, 'data', 'generated', 'regions', regionId, 'region_manifest.json');
}

/**
 * Lists the regions the golden cases need whose manifests are not extracted.
 *
 * Purpose: `npm run build:main` extracts only the global map, so a fresh checkout such as CI has no region manifests.
 * When to use: Before `buildCases`, when missing manifests should skip work instead of throwing.
 * Expected outcome: Region ids in `MAPS` order, or an empty list when every manifest is present.
 * Exceptions: None.
 */
function findMissingRegionManifests(repoRoot) {
  return MAPS.filter((map) => map.regionId !== null && !fs.existsSync(regionManifestPath(repoRoot, map.regionId))).map(
    (map) => map.regionId,
  );
}

/**
 * Loads the cells of every map.
 *
 * Purpose: The global map has all 842 resolution-1 cells. A region has the cells of its manifest.
 * When to use: Once per build.
 * Expected outcome: Each map with its sorted cells, and its resolutions read from the manifest for a region.
 * Exceptions: Throws when a region manifest is missing, naming `npm run regional:extract`.
 */
function loadMapCells(repoRoot) {
  return MAPS.map((map) => {
    if (map.regionId === null) {
      const cells = h3.getRes0Cells().flatMap((cell) => h3.cellToChildren(cell, map.strategicRes));
      return { ...map, cells: [...new Set(cells)].sort(byText) };
    }
    const manifestPath = regionManifestPath(repoRoot, map.regionId);
    if (!fs.existsSync(manifestPath)) {
      throw new Error(`Missing ${manifestPath}. Run npm run regional:extract first.`);
    }
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    return {
      ...map,
      strategicRes: manifest.res_s,
      battleRes: manifest.res_t,
      cells: manifest.hexes.map((hex) => hex.h3_index).sort(byText),
    };
  });
}

/**
 * Calls one h3-js function and records the outcome.
 *
 * Purpose: A call that throws is a golden value. The h3-js error code is stored, never dropped.
 * When to use: Every case.
 * Expected outcome: `{ args, result }` or `{ args, errorCode }`.
 * Exceptions: Throws when an error carries no numeric code, because that would not be a golden value.
 */
function runCase(name, args) {
  try {
    return { args, result: h3[name](...args) };
  } catch (err) {
    if (typeof err.code !== 'number') throw err;
    return { args, errorCode: err.code };
  }
}

/**
 * Adds a case to a function's list.
 *
 * Purpose: Keeps the builders short.
 * When to use: The per-function builders.
 * Expected outcome: The case is appended in call order.
 * Exceptions: See `runCase`.
 */
function add(cases, name, args) {
  cases[name].push(runCase(name, args));
}

/**
 * Every pentagon at resolutions 1 to 6.
 *
 * Purpose: Pentagons are where H3 differs most from a plain hexagon grid.
 * When to use: The per-function builders.
 * Expected outcome: Resolutions in order, each in h3-js's own order.
 * Exceptions: None.
 */
function pentagonsUpTo6() {
  return [1, 2, 3, 4, 5, 6].flatMap((res) => h3.getPentagons(res));
}

/**
 * Builds the `latLngToCell` points.
 *
 * Purpose: An even spread, both sides of the 180 degree meridian, the poles, pentagon centers, and the center of every cell of every map.
 * When to use: `buildCases`.
 * Expected outcome: More than 400 cases at resolutions 1 to 6.
 * Exceptions: None.
 */
function addLatLngToCell(cases, maps) {
  const count = 300;
  for (let i = 0; i < count; i += 1) {
    const lat = (Math.asin(1 - (2 * (i + 0.5)) / count) * 180) / Math.PI;
    const lng = ((((i * 137.50776405003785) % 360) + 540) % 360) - 180;
    add(cases, 'latLngToCell', [lat, lng, (i % 6) + 1]);
  }
  let step = 0;
  for (let lat = -60; lat <= 60; lat += 20) {
    for (const lng of [179.9999, -179.9999, 180, -180]) {
      add(cases, 'latLngToCell', [lat, lng, (step % 6) + 1]);
      step += 1;
    }
  }
  for (const lat of [90, -90, 89.9999, -89.9999]) {
    for (const lng of [0, 90, 180, -90]) {
      add(cases, 'latLngToCell', [lat, lng, (step % 6) + 1]);
      step += 1;
    }
  }
  for (const pentagon of pentagonsUpTo6()) {
    const [lat, lng] = h3.cellToLatLng(pentagon);
    add(cases, 'latLngToCell', [lat, lng, h3.getResolution(pentagon)]);
  }
  for (const map of maps) {
    for (const cell of map.cells) {
      const [lat, lng] = h3.cellToLatLng(cell);
      add(cases, 'latLngToCell', [lat, lng, map.strategicRes]);
    }
  }
}

/**
 * Builds the per-cell cases of the simple functions.
 *
 * Purpose: `cellToLatLng`, `cellToBoundary`, `getResolution`, `isPentagon`, and `isValidCell` run on every map cell and every pentagon at resolutions 1 to 6. `isValidCell` also gets invalid strings.
 * When to use: `buildCases`.
 * Expected outcome: One case per cell and function.
 * Exceptions: None.
 */
function addCellFunctions(cases, maps) {
  const cells = [...maps.flatMap((map) => map.cells), ...pentagonsUpTo6()];
  for (const cell of cells) {
    for (const name of ['cellToLatLng', 'cellToBoundary', 'getResolution', 'isPentagon', 'isValidCell']) add(cases, name, [cell]);
  }
  const invalid = ['', 'xyz', '0', 'ffffffffffffffff', '8001fffffffffff', '81083fffffffffff', '81083ffffffffffg', '1234567890abcde', '85283473fffffff'.toUpperCase()];
  for (const text of invalid) add(cases, 'isValidCell', [text]);
}

/**
 * Builds the child, parent, and disk cases.
 *
 * Purpose: Children and center children go to the battle resolution, parents come from the first and last child, and disks cover distances 0 to 3 for every map cell and pentagon.
 * When to use: `buildCases`.
 * Expected outcome: Cases in map order, then cell order.
 * Exceptions: None.
 */
function addHierarchyFunctions(cases, maps) {
  for (const map of maps) {
    for (const cell of map.cells) {
      add(cases, 'cellToChildren', [cell, map.battleRes]);
      add(cases, 'cellToCenterChild', [cell, map.battleRes]);
      const children = h3.cellToChildren(cell, map.battleRes);
      add(cases, 'cellToParent', [children[0], map.strategicRes]);
      add(cases, 'cellToParent', [children[children.length - 1], map.strategicRes]);
    }
  }
  for (const cell of [...maps.flatMap((map) => map.cells), ...pentagonsUpTo6()]) {
    for (let k = 0; k <= 3; k += 1) add(cases, 'gridDisk', [cell, k]);
  }
}

/**
 * Adds one pair to the three grid-path functions.
 *
 * Purpose: `gridDistance`, `gridPathCells`, and `cellToLocalIj` are called on the same pairs, and many distant pairs fail.
 * When to use: `addPairCases`.
 * Expected outcome: Three cases.
 * Exceptions: None.
 */
function addPair(cases, a, b) {
  add(cases, 'gridDistance', [a, b]);
  add(cases, 'gridPathCells', [a, b]);
  add(cases, 'cellToLocalIj', [a, b]);
}

/**
 * Builds the pair cases.
 *
 * Purpose: Every map cell with each neighbor within 2 and five cells spread across its map by a fixed stride. Battle-resolution pairs inside 10 parents per map, and pairs that cross the 180 degree meridian.
 * When to use: `buildCases`.
 * Expected outcome: Failing pairs are recorded with their error code.
 * Exceptions: None.
 */
function addPairCases(cases, maps) {
  for (const map of maps) {
    const known = new Set(map.cells);
    const stride = Math.max(1, Math.floor(map.cells.length / 5));
    map.cells.forEach((cell, index) => {
      for (const near of h3.gridDisk(cell, 2)) if (near !== cell && known.has(near)) addPair(cases, cell, near);
      for (let j = 1; j <= 5; j += 1) addPair(cases, cell, map.cells[(index + j * stride) % map.cells.length]);
    });
    const parentStride = Math.max(1, Math.floor(map.cells.length / 10));
    for (let p = 0; p < 10; p += 1) {
      const children = h3.cellToChildren(map.cells[Math.min(p * parentStride, map.cells.length - 1)], map.battleRes);
      const inside = new Set(children);
      for (const child of children) {
        for (const near of h3.gridDisk(child, 2)) if (near !== child && inside.has(near)) addPair(cases, child, near);
      }
    }
  }
  for (let res = 1; res <= 4; res += 1) {
    for (let lat = -60; lat <= 60; lat += 15) {
      const east = h3.latLngToCell(lat, 179.99, res);
      const west = h3.latLngToCell(lat, -179.99, res);
      addPair(cases, east, west);
      for (const near of h3.gridDisk(east, 2)) if (near !== east) addPair(cases, east, near);
    }
  }
}

/**
 * Builds the directed edge cases.
 *
 * Purpose: Edges of every map cell and pentagon, then each distinct edge to its two cells and its boundary.
 * When to use: `buildCases`.
 * Expected outcome: Edges in the order they were first produced.
 * Exceptions: None.
 */
function addEdgeFunctions(cases, maps) {
  const edges = new Set();
  for (const cell of [...maps.flatMap((map) => map.cells), ...pentagonsUpTo6()]) {
    add(cases, 'originToDirectedEdges', [cell]);
    for (const edge of h3.originToDirectedEdges(cell)) edges.add(edge);
  }
  for (const edge of [...edges].sort(byText)) {
    add(cases, 'directedEdgeToCells', [edge]);
    add(cases, 'directedEdgeToBoundary', [edge]);
  }
}

/**
 * Builds every golden case.
 *
 * Purpose: See the module comment.
 * When to use: The exporter and the test.
 * Expected outcome: One array of cases per function name, in `H3_FUNCTION_NAMES` order. Two calls give identical results.
 * Exceptions: See `loadMapCells`.
 */
function buildCases(repoRoot) {
  const maps = loadMapCells(repoRoot);
  const cases = Object.fromEntries(H3_FUNCTION_NAMES.map((name) => [name, []]));
  addLatLngToCell(cases, maps);
  addCellFunctions(cases, maps);
  addHierarchyFunctions(cases, maps);
  addPairCases(cases, maps);
  addEdgeFunctions(cases, maps);
  add(cases, 'getRes0Cells', []);
  for (let res = 0; res <= 6; res += 1) add(cases, 'getPentagons', [res]);
  return cases;
}

/**
 * Turns a list of cases into the text of a JSON-lines file.
 *
 * Purpose: One case per line, with full double precision.
 * When to use: The exporter, and the test that builds twice.
 * Expected outcome: Lines end with a newline.
 * Exceptions: None.
 */
function casesToText(cases) {
  return cases.map((entry) => `${JSON.stringify(entry)}\n`).join('');
}

module.exports = { H3_FUNCTION_NAMES, buildCases, casesToText, findMissingRegionManifests };
