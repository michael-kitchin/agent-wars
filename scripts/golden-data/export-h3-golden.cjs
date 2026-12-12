#!/usr/bin/env node
'use strict';

/**
 * Writes the h3-js golden files.
 *
 * Purpose: `npm run golden:h3 -- <output folder>` writes one `<functionName>.jsonl.gz` per function the game uses, plus `manifest.json`, for the Godot port to compare against.
 * When to use: After `npm run generated:extract`. The folder is required; there is no default.
 * Expected outcome: Identical output on every run: no timestamps, no random values, sorted inputs. The manifest holds the h3-js version, the app version, the case count per file, and the SHA-256 of each file's uncompressed text.
 * Exceptions: Exits 1 with one sentence when the folder is missing or a region manifest has not been extracted.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { buildCases, casesToText, H3_FUNCTION_NAMES } = require('./h3GoldenCases.cjs');

/**
 * Compresses text the same way on every platform.
 *
 * Purpose: gzip stores an operating-system byte, and the output should not depend on the machine that wrote it.
 * When to use: Each file.
 * Expected outcome: A gzip buffer with the operating-system byte set to 3.
 * Exceptions: None.
 */
function gzipStable(text) {
  const bytes = zlib.gzipSync(Buffer.from(text, 'utf8'), { level: 9 });
  bytes[9] = 3;
  return bytes;
}

/**
 * Runs the command.
 *
 * Purpose: The entry point, kept as a function so the file behaves the same when required.
 * When to use: The bottom of this file, once.
 * Expected outcome: The files and the manifest, or one sentence on stderr and exit code 1.
 * Exceptions: None.
 */
function main() {
  const outputDir = process.argv[2];
  if (!outputDir) {
    process.stderr.write('Pass the output folder, for example: npm run golden:h3 -- ../agent-wars-godot/reference/h3\n');
    process.exitCode = 1;
    return;
  }
  const repoRoot = path.resolve(__dirname, '..', '..');
  let cases;
  try {
    cases = buildCases(repoRoot);
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exitCode = 1;
    return;
  }
  fs.mkdirSync(outputDir, { recursive: true });
  const files = {};
  for (const name of H3_FUNCTION_NAMES) {
    const text = casesToText(cases[name]);
    fs.writeFileSync(path.join(outputDir, `${name}.jsonl.gz`), gzipStable(text));
    files[name] = { cases: cases[name].length, sha256: crypto.createHash('sha256').update(text, 'utf8').digest('hex') };
  }
  const manifest = {
    h3JsVersion: require('h3-js/package.json').version,
    appVersion: require(path.join(repoRoot, 'package.json')).version,
    files,
  };
  fs.writeFileSync(path.join(outputDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  process.stdout.write(`Wrote ${H3_FUNCTION_NAMES.length} golden files to ${outputDir}\n`);
}

main();
