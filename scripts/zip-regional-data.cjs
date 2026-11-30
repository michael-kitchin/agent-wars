/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');
const { resolvePythonExecutable } = require('./resolve-python.cjs');
const { zipJsonFile } = require('./generated-data-zip-helpers.cjs');
const { REGIONAL_JSON_FILES, REGIONS_DIR_SEGMENTS } = require('./generated-regional-manifest.cjs');

/**
 * Purpose: Split the command line into region ids and regional JSON names.
 * When to use: At the start of `main`, before any folder is read.
 * Expected outcome: `regions` lists each `--region <id>` value, or is empty for every region. `files` is every regional file when no names were passed, otherwise only the named files.
 * Exceptions: Throws before any file is touched when a name is not in `REGIONAL_JSON_FILES` or `--region` has no value.
 */
function parseArguments(scriptName, argv) {
  const regions = [];
  const requested = [];
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--region') {
      const regionId = argv[index + 1];
      if (!regionId || regionId.startsWith('--')) throw new Error(`${scriptName}: --region needs a region id`);
      regions.push(regionId);
      index += 1;
      continue;
    }
    if (!REGIONAL_JSON_FILES.includes(value)) {
      throw new Error(`${scriptName}: unknown regional file ${value}`);
    }
    requested.push(value);
  }
  return { regions, files: requested.length === 0 ? [...REGIONAL_JSON_FILES] : requested };
}

/**
 * Purpose: Archive present regional JSON files.
 * When to use: After regional generation, and not as part of the global data pack. Pass file names, or `--region <id>` one or more times, to limit the zip.
 * Expected outcome: One `<file>.zip` beside each present named JSON file in each selected region. The `qa` folder is skipped.
 * Exceptions: Throws when Python is missing, a zip command fails, a file name is unknown, or a named region has no folder.
 */
function main() {
  const { regions, files: jsonFiles } = parseArguments('zip-regional-data', process.argv.slice(2));
  const regionsDir = path.join(process.cwd(), ...REGIONS_DIR_SEGMENTS);
  if (!fs.existsSync(regionsDir)) {
    console.log(`zip-regional-data: ${regionsDir} does not exist; nothing to do.`);
    return;
  }
  const pythonCmd = resolvePythonExecutable();
  if (!pythonCmd) {
    throw new Error('zip-regional-data: no Python found.');
  }
  const folders = fs.readdirSync(regionsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'qa')
    .filter((entry) => regions.length === 0 || regions.includes(entry.name))
    .map((entry) => path.join(regionsDir, entry.name));
  const missing = regions.filter((regionId) => !folders.some((folder) => path.basename(folder) === regionId));
  if (missing.length > 0) {
    throw new Error(`zip-regional-data: no region folder for ${missing.join(', ')}`);
  }
  for (const folder of folders) {
    for (const jsonFilename of jsonFiles) {
      const jsonPath = path.join(folder, jsonFilename);
      if (!fs.existsSync(jsonPath) || !fs.statSync(jsonPath).isFile()) continue;
      zipJsonFile(pythonCmd, folder, jsonFilename);
    }
  }
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
