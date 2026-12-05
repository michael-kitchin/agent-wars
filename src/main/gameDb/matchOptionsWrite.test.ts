/**
 * Mid-match option changes.
 *
 * Purpose: The Game Options dialog stores its edits in the live match, so a bad request must store nothing and a good one must not disturb other rows.
 * When to use: `npm run build:main`, then `node dist/main/gameDb/matchOptionsWrite.test.js`.
 * Expected outcome: Valid updates are stored and read back by the snapshot. Refused updates leave every `game_config` row as it was.
 * Exceptions: None. Each temporary match is closed afterward.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MatchOptionsUpdate } from '../../shared/ipc/matchOptionsTypes';
import { AI_ONLY_BEAT_LIMIT_CONFIG_KEY } from '../../shared/aiOnlyBeatLimit';
import { bonusLevelOf } from '../../shared/bonusLevel';
import { originBonusSettingsFromSnapshot } from '../../shared/originBonusRules';
import { techBonusLevelOf } from '../../shared/techBonusRules';
import { weatherBonusLevelOf } from '../../shared/weatherBonusRules';
import { AI_SEAT_IDS, HUMAN_SEAT_ID } from '../../shared/seatIds';
import { DEFAULT_SIDE_AGREEMENT_OPTIONS } from '../../shared/sideAgreementOptions';
import { SIGHT_CUE_SEEN_UNITS_CONFIG_KEY, SIGHT_CUES_CONFIG_KEY } from '../../shared/sightCueSettings';
import { stageHumanSideMessage } from '../sideMessages/humanSideMessages';
import { dbGetAll, dbRun, getGameState, getScenarioHomeRegionHexes, listScenarioHomeRegions } from '../gameDb';
import { withSeatedTempGameDb } from '../testSupport/withSeatedTempGameDb';
import { gameDbOps } from './dbConnection';
import { readAiMessagesEnabled } from './gameConfigKv';
import { selectGameConfigValue, upsertGameConfigValue } from './gameConfigRows';
import { validateMatchOptionsUpdate, writeMatchOptions } from './matchOptionsWrite';
import { readSideAgreementLimitNote, writeSideAgreementLimitNote } from './sideAgreementLimitNotes';
import { readSideAgreementOptions } from './sideAgreementOptionsConfig';
import { ORIGIN_BONUS_CONFIG_KEY, TECH_BONUS_CONFIG_KEY, TERRAIN_BONUS_CONFIG_KEY, WEATHER_BONUS_CONFIG_KEY } from './originBonusConfig';

/**
 * The update every case starts from: the new-game defaults with every bonus off.
 *
 * Purpose: Each case changes only the fields it is about.
 * When to use: Spread it and override fields.
 * Expected outcome: A request the validator accepts at any turn.
 * Exceptions: None.
 */
const BASE_UPDATE: MatchOptionsUpdate = {
  victoryRule: 'last_side_standing',
  turnLimit: null,
  aiOnlyBattles: 'balanced',
  aiOnlyBeatLimit: 30,
  sightCues: true,
  aiMessages: true,
  originBonusLevel: 'off',
  techBonusLevel: 'off',
  terrainBonusLevel: 'off',
  weatherBonusLevel: 'off',
  sideAgreementOptions: DEFAULT_SIDE_AGREEMENT_OPTIONS,
};

/** The refusal for a missing or unlisted agreement choice. */
const AGREEMENT_REFUSAL = 'An agreement choice is not one of the offered choices.';

/**
 * Runs a case inside a fresh two-side global match.
 *
 * Purpose: The writer needs an open match with real `game_config` rows.
 * When to use: Every database case in this file.
 * Expected outcome: `runCase` sees a match at turn 1 with start month 7 and Deathmatch.
 * Exceptions: Propagates a reset or case error after cleanup.
 */
function withMatch(prefix: string, runCase: () => void): void {
  const regions = listScenarioHomeRegions()
    .map((name) => ({ name, hexes: getScenarioHomeRegionHexes(name).length }))
    .filter((region) => region.hexes > 0)
    .sort((a, b) => b.hexes - a.hexes || a.name.localeCompare(b.name))
    .slice(0, 2)
    .map((region) => region.name);
  withSeatedTempGameDb(prefix, {
    gameMapId: 'global',
    seats: [
      { kind: 'human', homeRegion: regions[0] },
      { kind: 'ai', homeRegion: regions[1] },
    ],
    startMonth: 7,
  }, runCase);
}

/**
 * Moves the match to a turn.
 *
 * Purpose: Turn-limit checks depend on the current turn.
 * When to use: Before validating a request that names a limit.
 * Expected outcome: `turn_state.turn_number` is `turn`.
 * Exceptions: Propagates SQLite errors.
 */
function setTurn(turn: number): void {
  dbRun('UPDATE turn_state SET turn_number = ? WHERE id = 1', [turn]);
}

/**
 * Validates against the stored turn and writes only an accepted request.
 *
 * Purpose: The handler's order of work, without Electron.
 * When to use: Every case that expects a write or a refusal.
 * Expected outcome: The validator's result. The match is written only when it is ok.
 * Exceptions: Propagates a write error.
 */
function applyUpdate(update: unknown): ReturnType<typeof validateMatchOptionsUpdate> {
  const result = validateMatchOptionsUpdate(update, getGameState().turnNumber);
  if (result.ok) writeMatchOptions(result.update);
  return result;
}

/**
 * Every `game_config` row, sorted by key.
 *
 * Purpose: A refused request must leave every row as it was.
 * When to use: Before and after a refused request.
 * Expected outcome: Key and value pairs in key order.
 * Exceptions: Propagates SQLite errors.
 */
function configRows(): { key: string; value: string }[] {
  return dbGetAll<{ key: string; value: string }>('SELECT key, value FROM game_config ORDER BY key');
}

/**
 * Asserts that a request is refused and that nothing was written.
 *
 * Purpose: Shared by the refusal cases.
 * When to use: With a request the validator must refuse.
 * Expected outcome: `ok` is false with a reason, and the rows are unchanged.
 * Exceptions: Throws an assertion error otherwise.
 */
function assertRefused(update: unknown): void {
  const before = configRows();
  const result = applyUpdate(update);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.reason.length > 0);
  assert.deepEqual(configRows(), before);
}

test('a valid update stores every value, the snapshot reads it back, and the start month stays', () => {
  withMatch('aw-match-options-valid-', () => {
    const result = applyUpdate({
      victoryRule: 'most_city_hexes_at_turn_limit',
      turnLimit: 20,
      aiOnlyBattles: 'random',
      aiOnlyBeatLimit: null,
      sightCues: false,
      aiMessages: true,
      originBonusLevel: 'high',
      techBonusLevel: 'low',
      terrainBonusLevel: 'high',
      weatherBonusLevel: 'low',
      sideAgreementOptions: DEFAULT_SIDE_AGREEMENT_OPTIONS,
    });
    assert.equal(result.ok, true);
    const state = getGameState();
    assert.deepEqual(state.victory, { rule: 'most_city_hexes_at_turn_limit', turnLimit: 20 });
    assert.equal(state.aiOnlyBattles, 'random');
    assert.equal(state.aiOnlyBeatLimit, null);
    assert.equal(state.sightCues, false);
    assert.equal(state.originBonusLevel, 'high');
    assert.equal(state.techBonusLevel, 'low');
    assert.equal(state.terrainBonusLevel, 'high');
    assert.equal(state.weatherBonusLevel, 'low');
    assert.equal(state.startMonth, 7);
    assert.equal(selectGameConfigValue(gameDbOps, 'start_month'), '7');
  });
});

test('city hexes at turn 3 stores the limit, and Deathmatch deletes it again', () => {
  withMatch('aw-match-options-limit-', () => {
    setTurn(3);
    assert.equal(applyUpdate({ ...BASE_UPDATE, victoryRule: 'most_city_hexes_at_turn_limit', turnLimit: 40 }).ok, true);
    assert.equal(selectGameConfigValue(gameDbOps, 'turn_limit'), '40');
    assert.equal(applyUpdate({ ...BASE_UPDATE, turnLimit: 40 }).ok, true);
    assert.equal(selectGameConfigValue(gameDbOps, 'turn_limit'), undefined);
    assert.equal(selectGameConfigValue(gameDbOps, 'victory_rule'), 'last_side_standing');
  });
});

test('a limit equal to the current turn is accepted, since the match ends after that turn resolves', () => {
  withMatch('aw-match-options-equal-limit-', () => {
    setTurn(30);
    assert.equal(applyUpdate({ ...BASE_UPDATE, victoryRule: 'most_city_hexes_at_turn_limit', turnLimit: 30 }).ok, true);
    assert.equal(selectGameConfigValue(gameDbOps, 'turn_limit'), '30');
    setTurn(50);
    assert.equal(applyUpdate({ ...BASE_UPDATE, victoryRule: 'most_city_hexes_at_turn_limit', turnLimit: 50 }).ok, true);
    assert.equal(selectGameConfigValue(gameDbOps, 'turn_limit'), '50');
  });
});

test('a limit earlier than the current turn, or not offered, is refused', () => {
  withMatch('aw-match-options-refused-limit-', () => {
    setTurn(30);
    assertRefused({ ...BASE_UPDATE, victoryRule: 'most_city_hexes_at_turn_limit', turnLimit: 20 });
    assertRefused({ ...BASE_UPDATE, victoryRule: 'most_city_hexes_at_turn_limit', turnLimit: 35 });
    assertRefused({ ...BASE_UPDATE, victoryRule: 'most_city_hexes_at_turn_limit', turnLimit: null });
    setTurn(50);
    assertRefused({ ...BASE_UPDATE, victoryRule: 'most_city_hexes_at_turn_limit', turnLimit: 40 });
  });
});

test('a bad value of any field is refused', () => {
  withMatch('aw-match-options-refused-enum-', () => {
    assertRefused({ ...BASE_UPDATE, victoryRule: 'king_of_the_hill' });
    assertRefused({ ...BASE_UPDATE, aiOnlyBattles: 'sometimes' });
    assertRefused({ ...BASE_UPDATE, aiOnlyBeatLimit: 25 });
    assertRefused({ ...BASE_UPDATE, sightCues: 'yes' });
    assertRefused({ ...BASE_UPDATE, aiMessages: 'yes' });
    assertRefused({ ...BASE_UPDATE, weatherBonusLevel: 'extreme' });
    assertRefused(null);
  });
});

test('a bonus set to off stores its flag off and reads back off', () => {
  withMatch('aw-match-options-bonus-off-', () => {
    const allHigh = { originBonusLevel: 'high', techBonusLevel: 'high', terrainBonusLevel: 'high', weatherBonusLevel: 'high' } as const;
    assert.equal(applyUpdate({ ...BASE_UPDATE, ...allHigh }).ok, true);
    assert.equal(getGameState().originBonusEnabled, true);
    assert.equal(applyUpdate(BASE_UPDATE).ok, true);
    for (const key of [ORIGIN_BONUS_CONFIG_KEY, TERRAIN_BONUS_CONFIG_KEY, WEATHER_BONUS_CONFIG_KEY, TECH_BONUS_CONFIG_KEY]) {
      assert.equal(selectGameConfigValue(gameDbOps, key), '0', key);
    }
    const state = getGameState();
    assert.equal(bonusLevelOf(state.originBonusEnabled, state.originBonusLevel), 'off');
    assert.equal(bonusLevelOf(state.terrainBonusEnabled, state.terrainBonusLevel), 'off');
    assert.equal(weatherBonusLevelOf(state), 'off');
    assert.equal(techBonusLevelOf(originBonusSettingsFromSnapshot(state)), 'off');
  });
});

test('a save without the sight cue and AI-only rows accepts the write and reads it back', () => {
  withMatch('aw-match-options-missing-rows-', () => {
    for (const key of [SIGHT_CUES_CONFIG_KEY, 'ai_only_battles', AI_ONLY_BEAT_LIMIT_CONFIG_KEY]) dbRun('DELETE FROM game_config WHERE key = ?', [key]);
    assert.equal(applyUpdate({ ...BASE_UPDATE, aiOnlyBattles: 'random', aiOnlyBeatLimit: 50, sightCues: false }).ok, true);
    const state = getGameState();
    assert.equal(state.aiOnlyBattles, 'random');
    assert.equal(state.aiOnlyBeatLimit, 50);
    assert.equal(state.sightCues, false);
  });
});

test('a write that fails partway rolls back, so no row changes', () => {
  withMatch('aw-match-options-rollback-', () => {
    const before = configRows();
    dbRun(
      "CREATE TEMP TRIGGER fail_sight_cues BEFORE INSERT ON game_config WHEN NEW.key = 'sight_cues' BEGIN SELECT RAISE(ABORT, 'forced failure'); END"
    );
    try {
      const update = { ...BASE_UPDATE, victoryRule: 'most_city_hexes_at_turn_limit', turnLimit: 40, aiOnlyBattles: 'random' } as const;
      const result = validateMatchOptionsUpdate(update, getGameState().turnNumber);
      assert.equal(result.ok, true);
      if (result.ok) assert.throws(() => writeMatchOptions(result.update), /forced failure/);
    } finally {
      dbRun('DROP TRIGGER fail_sight_cues');
    }
    assert.deepEqual(configRows(), before);
  });
});

test('turning sight cues back on forgets what each side saw, and leaving them on keeps it', () => {
  withMatch('aw-match-options-sight-cues-', () => {
    const seen = () => selectGameConfigValue(gameDbOps, SIGHT_CUE_SEEN_UNITS_CONFIG_KEY);
    upsertGameConfigValue(gameDbOps, SIGHT_CUE_SEEN_UNITS_CONFIG_KEY, '{"ai1":["u1"]}');
    assert.equal(applyUpdate({ ...BASE_UPDATE, sightCues: true }).ok, true);
    assert.equal(seen(), '{"ai1":["u1"]}');
    assert.equal(applyUpdate({ ...BASE_UPDATE, sightCues: false }).ok, true);
    assert.equal(seen(), '{"ai1":["u1"]}');
    assert.equal(applyUpdate({ ...BASE_UPDATE, sightCues: true }).ok, true);
    assert.equal(seen(), undefined);
  });
});

test('an unlisted agreement choice is refused, and nothing is stored', () => {
  withMatch('aw-match-options-refused-agreement-', () => {
    const before = configRows();
    const result = applyUpdate({ ...BASE_UPDATE, sideAgreementOptions: { ...DEFAULT_SIDE_AGREEMENT_OPTIONS, non_aggression: 'sometimes' } });
    assert.deepEqual(result, { ok: false, reason: AGREEMENT_REFUSAL });
    assert.deepEqual(configRows(), before);
  });
});

test('a request with no agreement choices is refused', () => {
  withMatch('aw-match-options-missing-agreement-', () => {
    const request: Record<string, unknown> = { ...BASE_UPDATE };
    delete request.sideAgreementOptions;
    assert.deepEqual(applyUpdate(request), { ok: false, reason: AGREEMENT_REFUSAL });
  });
});

test('only a changed agreement choice clears the notes of what the limits left out', () => {
  withMatch('aw-match-options-note-', () => {
    writeSideAgreementLimitNote(gameDbOps, AI_SEAT_IDS[0], {
      turnNumber: 1,
      entries: [{ cause: 'over_limit', kind: 'non_aggression', counterpartSeatId: HUMAN_SEAT_ID, cap: 0 }],
    });
    assert.equal(applyUpdate({ ...BASE_UPDATE, sightCues: false }).ok, true);
    assert.equal(readSideAgreementLimitNote(AI_SEAT_IDS[0])?.entries.length, 1);
    const changed = { ...DEFAULT_SIDE_AGREEMENT_OPTIONS, joint_action: 'off' } as const;
    assert.equal(applyUpdate({ ...BASE_UPDATE, sideAgreementOptions: changed }).ok, true);
    assert.equal(readSideAgreementLimitNote(AI_SEAT_IDS[0]), null);
  });
});

test('a changed agreement choice is stored with the other options', () => {
  withMatch('aw-match-options-agreement-', () => {
    const changed = { ...DEFAULT_SIDE_AGREEMENT_OPTIONS, joint_action: 'off' } as const;
    assert.equal(applyUpdate({ ...BASE_UPDATE, sideAgreementOptions: changed }).ok, true);
    assert.deepEqual(readSideAgreementOptions(gameDbOps), changed);
  });
});

test("turning AI-to-AI messages off stores 0 and keeps the player's drafts", () => {
  withMatch('aw-match-options-ai-messages-off-', () => {
    assert.equal(stageHumanSideMessage(AI_SEAT_IDS[0], 'a draft').success, true);
    assert.equal(dbGetAll("SELECT message_id FROM side_messages WHERE status = 'staged'").length, 1);
    assert.equal(applyUpdate({ ...BASE_UPDATE, aiMessages: false }).ok, true);
    assert.equal(selectGameConfigValue(gameDbOps, 'ai_messages'), '0');
    assert.equal(readAiMessagesEnabled(gameDbOps), false);
    assert.equal(dbGetAll("SELECT message_id FROM side_messages WHERE status = 'staged'").length, 1);
  });
});

test("turning AI-to-AI messages back on marks unread AI-to-AI messages seen and leaves the player's messages unread", () => {
  withMatch('aw-match-options-ai-messages-on-', () => {
    const insert = `INSERT INTO side_messages (from_seat_id, to_seat_id, status, body, scope, turn_number, battle_id, beat_number, seen_by_recipient)
       VALUES (?, ?, 'sent', ?, 'strategic', 1, '', 0, 0)`;
    dbRun(insert, [HUMAN_SEAT_ID, AI_SEAT_IDS[0], 'from the player']);
    dbRun(insert, [AI_SEAT_IDS[1], AI_SEAT_IDS[0], 'between commanders']);
    assert.equal(applyUpdate({ ...BASE_UPDATE, aiMessages: false }).ok, true);
    assert.equal(dbGetAll("SELECT message_id FROM side_messages WHERE seen_by_recipient = 0").length, 2);
    assert.equal(applyUpdate({ ...BASE_UPDATE, aiMessages: true }).ok, true);
    assert.equal(selectGameConfigValue(gameDbOps, 'ai_messages'), '1');
    assert.equal(dbGetAll("SELECT message_id FROM side_messages WHERE status = 'sent'").length, 2);
    const unread = dbGetAll("SELECT body FROM side_messages WHERE seen_by_recipient = 0") as Array<{ body: string }>;
    assert.deepEqual(unread.map((row) => row.body), ['from the player']);
  });
});

test('a write that leaves AI messages on keeps unread messages unread', () => {
  withMatch('aw-match-options-ai-messages-stay-on-', () => {
    dbRun(
      `INSERT INTO side_messages (from_seat_id, to_seat_id, status, body, scope, turn_number, battle_id, beat_number, seen_by_recipient)
       VALUES (?, ?, 'sent', 'delivered', 'strategic', 1, '', 0, 0)`,
      [HUMAN_SEAT_ID, AI_SEAT_IDS[0]]
    );
    assert.equal(applyUpdate({ ...BASE_UPDATE, aiMessages: true }).ok, true);
    assert.equal(dbGetAll("SELECT message_id FROM side_messages WHERE seen_by_recipient = 0").length, 1);
  });
});

test('a non-boolean AI-to-AI messages choice is refused', () => {
  withMatch('aw-match-options-ai-messages-refused-', () => {
    const before = configRows();
    assert.deepEqual(applyUpdate({ ...BASE_UPDATE, aiMessages: 'yes' }), { ok: false, reason: 'The AI-to-AI messages choice must be on or off.' });
    assert.deepEqual(configRows(), before);
  });
});
