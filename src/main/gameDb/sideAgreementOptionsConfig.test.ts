/**
 * Storing a match's agreement choices.
 *
 * Purpose: The choices are one `game_config` row that travels with the match, and a missing or damaged row reads as Default.
 * When to use: `npm run build:main`, then `node dist/main/gameDb/sideAgreementOptionsConfig.test.js`.
 * Expected outcome: The cases below.
 * Exceptions: None. The temporary match is closed afterward.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SIDE_AGREEMENT_OPTIONS, SIDE_AGREEMENT_OPTIONS_CONFIG_KEY, UNLIMITED_SIDE_AGREEMENT_OPTIONS, type SideAgreementOptions } from '../../shared/sideAgreementOptions';
import { withSeatedTempGameDb } from '../testSupport/withSeatedTempGameDb';
import { getScenarioHomeRegionHexes, listScenarioHomeRegions } from '../gameDb';
import { gameDbOps } from './dbConnection';
import { upsertGameConfigValue } from './gameConfigRows';
import { persistSideAgreementOptions, readSideAgreementOptions } from './sideAgreementOptionsConfig';

/**
 * Runs a case on a match with one human and two AI seats.
 *
 * Purpose: The row belongs to a started match.
 * When to use: Every case.
 * Expected outcome: `runCase` sees a fresh match on the three largest home regions.
 * Exceptions: Propagates a reset or case error.
 */
function withMatch(runCase: () => void): void {
  const regions = listScenarioHomeRegions()
    .map((name) => ({ name, hexes: getScenarioHomeRegionHexes(name).length }))
    .sort((a, b) => b.hexes - a.hexes || a.name.localeCompare(b.name))
    .slice(0, 3)
    .map((region) => region.name);
  withSeatedTempGameDb('aw-agreement-options-', {
    gameMapId: 'global',
    seats: [
      { kind: 'human', homeRegion: regions[0] },
      { kind: 'ai', homeRegion: regions[1] },
      { kind: 'ai', homeRegion: regions[2] },
    ],
  }, runCase);
}

test('a fresh match reads default for every kind', () => {
  withMatch(() => {
    assert.deepEqual(readSideAgreementOptions(gameDbOps), DEFAULT_SIDE_AGREEMENT_OPTIONS);
  });
});

test('stored choices are read back', () => {
  withMatch(() => {
    const mixed: SideAgreementOptions = { ...DEFAULT_SIDE_AGREEMENT_OPTIONS, non_aggression: 'exclusive', joint_action: 'off' };
    persistSideAgreementOptions(gameDbOps, mixed);
    assert.deepEqual(readSideAgreementOptions(gameDbOps), mixed);
  });
});

test('a damaged row reads as unlimited', () => {
  withMatch(() => {
    upsertGameConfigValue({ run: gameDbOps.run }, SIDE_AGREEMENT_OPTIONS_CONFIG_KEY, 'not json');
    assert.deepEqual(readSideAgreementOptions(gameDbOps), UNLIMITED_SIDE_AGREEMENT_OPTIONS);
  });
});
