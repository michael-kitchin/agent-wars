#!/usr/bin/env node
'use strict';

/**
 * Contract tests for the h3-js golden cases.
 *
 * Purpose: The exporter must cover exactly the h3-js functions `src/` imports, build the same text every time, keep failing calls as error codes, and give `latLngToCell` enough points.
 * When to use: From `scripts/run-main-node-tests.cjs` as an extra CJS test, or directly with node.
 * Expected outcome: Exits 0 when every case below holds. The cases that build golden data are skipped when the region manifests are not extracted (`npm run regional:extract`).
 * Exceptions: Assertion failures abort the process via node:test.
 */

const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { test } = require('node:test');
const { buildCases, casesToText, findMissingRegionManifests, H3_FUNCTION_NAMES } = require('./h3GoldenCases.cjs');

const repoRoot = path.resolve(__dirname, '..', '..');

/**
 * Skips a test that needs region manifests this checkout has not extracted.
 *
 * Purpose: CI extracts only the global map, and other regional tests skip the same way.
 * When to use: First line of every test that calls `buildCases`.
 * Expected outcome: True when the test was marked skipped, so the caller returns.
 * Exceptions: None.
 */
function skipWithoutRegionManifests(t) {
  const missing = findMissingRegionManifests(repoRoot);
  if (missing.length === 0) return false;
  t.skip(`${missing.join(', ')} JSON is not extracted. Run npm run regional:extract`);
  return true;
}

/**
 * Lists the non-test TypeScript files under a directory.
 *
 * Purpose: The drift guard scans them for h3-js imports.
 * When to use: `importedH3Names`.
 * Expected outcome: Paths in directory order.
 * Exceptions: None.
 */
function sourceFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, out);
    else if (full.endsWith('.ts') && !full.endsWith('.test.ts') && !full.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

/**
 * Finds the h3-js names imported under `src/`, ignoring type-only imports.
 *
 * Purpose: A new h3-js call must also get golden cases.
 * When to use: The drift guard.
 * Expected outcome: A sorted list of function names.
 * Exceptions: None.
 */
function importedH3Names() {
  const names = new Set();
  for (const file of sourceFiles(path.join(repoRoot, 'src'))) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+'h3-js'/g)) {
      if (match[1]) continue;
      for (const part of match[2].split(',')) {
        const entry = part.trim();
        if (entry && !entry.startsWith('type ')) names.add(entry.split(/\s+as\s+/)[0].trim());
      }
    }
    assert.equal(/import\s+\*\s+as\s+\w+\s+from\s+'h3-js'/.test(text), false, `${file} imports h3-js as a namespace`);
  }
  return [...names].sort();
}

test('the exporter covers exactly the h3-js functions src imports', () => {
  assert.deepEqual([...H3_FUNCTION_NAMES].sort(), importedH3Names());
});

test('building twice gives identical text, and latLngToCell has enough cases', (t) => {
  if (skipWithoutRegionManifests(t)) return;
  const first = buildCases(repoRoot);
  const second = buildCases(repoRoot);
  for (const name of H3_FUNCTION_NAMES) assert.equal(casesToText(first[name]), casesToText(second[name]), name);
  assert.ok(first.latLngToCell.length >= 400);
});

test('distant global pairs include an error code, and no case is dropped', (t) => {
  if (skipWithoutRegionManifests(t)) return;
  const cases = buildCases(repoRoot);
  for (const name of ['gridPathCells', 'cellToLocalIj']) {
    assert.ok(cases[name].some((entry) => typeof entry.errorCode === 'number'), `${name} has no failing case`);
    assert.ok(cases[name].every((entry) => 'result' in entry !== 'errorCode' in entry));
  }
  assert.equal(cases.getRes0Cells.length, 1);
  assert.equal(cases.getPentagons.length, 7);
});
