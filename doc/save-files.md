# Save files

How a match becomes an `.agentwars` file, what that file contains, and which files this build will open.

The engine is the authority. The symbols named below are the ones to check when this page and the code disagree.

## What a save is

A save is a copy of the open match database, `GAME_DB_FILE_NAME` (`game-baseline-v12.sqlite`), written by `writeSaveFileFromOpenDatabase`. The copy is made with `VACUUM INTO` into a staging file under the app's user-data directory (`SAVE_STAGING_FILE_NAME`, `save-staging.agentwars`). The staging database is then opened with `journal_mode = DELETE`. If a `-wal` or `-shm` file is still beside it, the staging file and those journal files are deleted and the save fails with `SAVE_FAILED_MESSAGE` ("The game could not be saved."). The finished staging file is copied beside the player's chosen path and then takes that path's place. On Windows a rename does not replace an existing file, so the copy lands as a `.partial` file, any file already at the target is moved aside to `.replacing`, and the partial file is renamed onto the target. A failure puts the aside file back.

The file's SQLite `application_id` is `SAVE_APPLICATION_ID` (`0x41575356`). Two `game_config` rows record the write: `save_app_version` (`SAVE_APP_VERSION_CONFIG_KEY`) is `app.getVersion()`, and `save_written_at` (`SAVE_WRITTEN_AT_CONFIG_KEY`) is the UTC time of the write. A database that is inside a transaction fails the save with `SAVE_FAILED_MESSAGE` as well.

The operating-system dialogs use the filter name "Agent Wars save" and the extension `agentwars`.

## The open match database

The live match file (`GAME_DB_FILE_NAME`) is opened with `locking_mode = EXCLUSIVE` by `applyGameDbPragmas`. While the game is running, no other program can open that file. A save still works because `VACUUM INTO` uses the same connection. `claimSingleInstanceLock` allows one process per user-data directory, and a second launch brings the open window forward.

## What a save leaves out and keeps

`MACHINE_LOCAL_CONFIG_KEYS` in `src/main/gameDb/machineLocalConfigKeys.ts` lists the seven `game_config` rows that belong to this machine. A save deletes them before the file is written. A load copies this machine's current values of those same rows into the loaded match. They are:

| Key constant | `game_config` key |
| --- | --- |
| `OPENROUTER_API_KEY_CONFIG_KEY` | `openrouter_api_key` |
| `OPENROUTER_SELECTED_MODEL_CONFIG_KEY` | `openrouter_selected_model` |
| `OPENROUTER_SELECTED_REASONING_EFFORT_CONFIG_KEY` | `openrouter_selected_reasoning_effort` |
| `COMMANDER_MEMORY_CONFIG_KEY` | `openrouter_commander_memory` |
| `SEAT_API_KEYS_CONFIG_KEY` | `openrouter_seat_api_keys` |
| `SEAT_API_KEY_FLAGS_CONFIG_KEY` | `openrouter_seat_api_key_flags` |
| `HUMAN_NICKNAME_CONFIG_KEY` | `human_nickname` |

The `seats` table stays in the file. That includes each seat's `nickname`, `model_id`, `reasoning_effort`, `provider_sort`, `doctrine_choice`, `doctrine`, and `think_time_ms`. A loaded match keeps the nicknames it was saved with. `human_nickname` is only the name Game Options will use the next time a match starts. An in-flight commander request is not in the database, so it is not in the file. Loading stops those requests the same way starting a new match does (`stopModelWork` with `load_game`).

A new machine-local row has to be added to `MACHINE_LOCAL_CONFIG_KEYS` in the same change, or saves will carry it.

The match row `ai_only_battles` stays in the file. It is not one of those seven keys. A missing row reads as None (`aiOnlyBattlesFromStored`). The match row `ai_only_beat_limit` stays in the file too. A missing row reads as Unlimited (`aiOnlyBeatLimitFromStored`). The match row `hold_automatic_fire_against` stays in the file too. A missing row, as in every save made before 3.7.1, reads as empty lists (`readHoldAutomaticFireAgainstSeatIds`). The match rows `sight_cues` and `sight_cue_seen_units` stay in the file too. A missing `sight_cues` row reads as off (`sightCuesFromStored`).

The match row `ai_messages` (`AI_MESSAGES_CONFIG_KEY`) stays in the file too, stored as `'1'` or `'0'`. A missing or unreadable row, as in every save made before 3.9.0, reads as on (`aiMessagesFromStored`), so an older match keeps the talk it had. The match row `side_agreement_options` stays in the file too. A missing row, as in every save made before 3.8.0, reads as Unlimited for every agreement kind, and a 3.8.0 row's `default` reads as Unlimited for that kind (`sideAgreementOptionsFromStored`). The match rows `side_agreement_limit_note_<seat>` stay in the file too, one for each commander whose latest diplomacy step had an agreement a limit left out. A missing row reads as no note (`readSideAgreementLimitNote`). A change to an agreement choice, a knockout, and a new match remove these rows (`clearSideAgreementLimitNotes`).

The match row `queue_paused_hexes` stays in the file too. A missing row reads as no paused queues (`readPausedQueueHexes`), so the first turn after loading an older save reports every paused queue once.

The match row `campaign_objectives` stays in the file too. A missing row reads as no campaign (`readCampaignObjectives`), so the next strategic consult picks one. The optional objective fields `approach`, `liftLaunchedTurn`, `liftCancelledTurn`, `skippedTargetH3`, `skippedTurn`, and `nearestUnitReach` are absent in an older save. An absent `approach` reads as land, and an absent `nearestUnitReach` reads as a target measured the usual way.

The match row `operations` stays in the file too. A missing row reads as no operations (`readOperations`). The optional operation fields `purpose`, `minGroundUnits`, `sailWatch`, and `landingRepicked` are absent in an older save. An absent `purpose` reads as a raid, an absent `sailWatch` starts a new watch on the next advance, and an absent `landingRepicked` means no other landing has been tried yet.

The match row `postures` stays in the file too. A missing row reads as `overland` (`postureSettingsForSeat`). The match rows `operation_offers` and `operation_events` stay in the file too. A missing `operation_offers` row reads as no menu clocks (`readOperationOffer`). A missing `operation_events` row reads as no consult turn (`readOperationEventTurn`). The match row `operation_notes` stays in the file too. A missing row reads as no note (`readOperationNote`). A save copies `game_config` except the machine-local keys, so these rows travel with the save. They are not in `MACHINE_LOCAL_CONFIG_KEYS`.

The match row `match_id` stays in the file too. A missing row is filled the next time history is written (`ensureMatchId`). Starting a new match stores a new id (`resetGameForNewMatch`). A loaded match keeps the history the save carried. New rows follow it from the loaded turn.

The match row `playthrough_id` stays in the file too. A load replaces it with a new id (`storeNewPlaythroughId`), so the loaded match records to a new file. If that store fails, the saved id is deleted and the load continues, and the next export creates a new id (`ensurePlaythroughId`). If that delete also fails, the load fails after the database has already been replaced. See [match-recording.md](match-recording.md).

A match recorded in full detail (`AGENT_WARS_RECORD_FULL_DETAIL`) makes much larger saves, and those saves contain model prompts and replies.

The row `hold_automatic_fire_against_plan_picks` stays too. It names the attacks of each stored plan that the engine chose (`readPlanAttackPicks`). A missing row reads as none, so a later list change re-aims nothing in a plan an older save carried.

Options the player changes during a match in the Game Options dialog (`writeMatchOptions` in `src/main/gameDb/matchOptionsWrite.ts`) are the same `game_config` rows a new match writes, so they travel with the save with no format change.

## Version

`EXPECTED_USER_VERSION` in `src/main/gameDb.ts` is **26**. The match file includes `res_s_treasury` and `res_s_hire_orders` with the rest of the match tables. A save is loaded only when its SQLite `user_version` equals that number. There is no versioned migration.

`res_s_hire_orders.reserved_credits` is added on open when the column is missing (`ensureHireOrderReservedCreditsColumn`). `seats.nickname`, `seats.provider_sort`, and `seats.think_time_ms` are added on open the same way (`ensureSeatAddedColumns`). `think_time_ms` starts at 0. It is the milliseconds of consults the commander pool settled for that seat. A player stop adds nothing. A new match stores 0. The save version stays 26.

`pending_air_drop_orders` is created on every open that calls `ensureSeatAddedColumns` (`ensurePendingAirDropOrdersTable`, `CREATE TABLE IF NOT EXISTS`). It is not in `GAME_DB_REQUIRED_TABLES`, so an older file at version 26 still opens and gains the table. `match_records` is created on those same opens (`ensureMatchRecordsTable`, `CREATE TABLE IF NOT EXISTS`). It is not in `GAME_DB_REQUIRED_TABLES` either, so an older file at version 26 still opens and gains the history table. `side_messages` and `side_stances` are created on those same opens (`ensureSideMessageTables`, two `CREATE TABLE IF NOT EXISTS` statements). They are not in `GAME_DB_REQUIRED_TABLES` either, so an older file at version 26 still opens and gains both tables.

`side_stances.trust` and `side_stances.threat` (nullable integers from 0 to `RELATIONSHIP_SCALE_MAX`) are added on open when the columns are missing (`ensureSideStanceScoreColumns`), and a new table is created with them. `side_agreements` is created on those same opens (`ensureSideAgreementTable`, one `CREATE TABLE IF NOT EXISTS` and one `CREATE INDEX IF NOT EXISTS`), is not in `GAME_DB_REQUIRED_TABLES` either, and holds each AI commander's private agreements, so an older file at version 26 gains an empty table. `commander_propaganda` is created on those same opens (`ensureCommanderPropagandaTable`, one `CREATE TABLE IF NOT EXISTS`), is not in `GAME_DB_REQUIRED_TABLES` either, and holds each AI commander's broadcasts, so an older file at version 26 gains an empty table.

`resetGameForNewMatch` deletes all four tables. `side_stances` and `side_agreements` are copied into a history frame. `side_messages` is not, because each sent message is a `message_sent` event, and `commander_propaganda` is not, because each broadcast is a `commander_propaganda` event. What that table holds is in [match-recording.md](match-recording.md).

A NULL `provider_sort` reads as `throughput` (`DEFAULT_PROVIDER_SORT` in `src/shared/openRouterProviderSort.ts`). A null nickname means the default: Human for a human seat, and the short home name for an AI seat (`sideDisplayName` in `src/shared/sideNicknames.ts`). A match saved before nicknames has null. A new match also stores null when that AI name is still the short home name (`storedAiNickname`), so a name longer than 16 characters is not cut. A stored nickname is the cleaned value from `normalizeSideNickname`, at most `SIDE_NICKNAME_MAX_LENGTH` (16) characters.

`openrouter_commander_memory` may include a `nickname` and a `providerSort` on each remembered commander. A record written before `nickname` reads it as empty. A snapshot without `providerSort` reads as `throughput`. A blank remembered nickname, including one left empty because it only repeated the short home name, does not replace the name already on a new-game row. That field is not in a save, so it does not change `EXPECTED_USER_VERSION`.

`turn_notes_history.message_text` is no longer written and is kept so older saves and older builds still open the file. `own_loss_json` and `enemy_loss_json` hold a loss summary per unit with an optional `attribution` (`LossAttribution` in `src/shared/lossAttributionTypes.ts`: the victim's owner, the loss hex, the responsible owners, and the killer unit types). Rows written before it existed have none and print as `by unknown side` with no hex (`parsePlayerLossSummaryJson` in `src/shared/lossSummaryJson.ts`). It is JSON inside an existing column, so it does not change `EXPECTED_USER_VERSION`.

None of these additions changes `EXPECTED_USER_VERSION`. Bump the version when `getFullDdl` changes in any other way. That bump makes every earlier save unloadable, and it also makes the on-disk match database from the previous schema fail validation on the next launch.

Strategic `turn_notes_history` rows with a non-empty `battle_id` hold the units a tactical battle destroyed in that battle (`writeBattleParentLossNotes`). They use the existing columns and primary key, so the save version stays 26. A save made before this change has none, so its earlier battles show no Battle lines.

A save stores no version of the game rules. A loaded match plays by the rules of the build that opened it, from its next end of turn. A side that has already lost the loaded map's share of its home's original urban cells (80% on the global map, 90% on a regional map) is knocked out at the end of the first turn after the load (`computeHomeLossProgress` in `src/main/gameActions/homeControlProgress.ts`).

The agreement limits apply as soon as a match still being played is opened, by a load or at launch. The game ends the open agreements that its choices and the sides still in it do not allow (`enforceSideAgreementLimits`), such as a joint action against a side that has left in a match saved before 3.8.0. A finished match is left as recorded. See [commander-messages.md](commander-messages.md).

A save keeps its own `hexes` rows, but a regional match reads its map from the installed pack. When a match database is opened, by a load or at launch, `reconcileSavedHexesWithFootprint` (`src/main/gameDb/seeding/footprintReconcile.ts`) matches those rows to the pack's manifest in one transaction. A map hex the save has no row for is inserted from the pack's terrain, with no controller. A saved naval passage hex (a strait or canal that the pack names) that the pack stores as `coastal` is raised to `coastal`, so ships can use the passage in an older save. A saved passage hex that is already water or coastal keeps its terrain, so a pack change never lowers a saved hex to water under a land unit.

A saved hex that is no longer on the map is deleted with its `res_s_control`, `res_s_infrastructure`, `res_t_feature_overrides`, `res_s_build_queue`, `res_s_build_progress`, and `player_hex_intel` rows, unless a unit stands on it. Such a hex is kept and logged. A failure is logged, the transaction rolls back, and the match opens as saved. The global map has no manifest footprint and is not changed. Hex codes come from the sorted map, so after a pack adds or drops hexes, a code in text written before the load (a commander's memory, its strategy notes, or a message) can name a different hex.

Regional maps used 90% from 3.3.0 through 3.5.0 and 80% in 3.6.0 and 3.6.1. A regional side that has lost at least 80% but less than 90% of its home is therefore not knocked out for home control.

An open battle travels in the `game_config` row `tactical_battle_snapshot_json_v1`. An AI-only battle saved before 3.7.0 has no `quietBeatStreak` and no `lastBeatActivity`. Both read as absent, so its quiet-beat count starts at 0 on the next beat, and its commanders see no last-beat count until that beat completes. A stored `aiOnlyEndReason` of `idle` still shows its sentence.

A change to the shape of any JSON a save carries in `game_config` needs a new versioned key, or the same bump. An older or newer app would misread the old shape. When `EXPECTED_USER_VERSION` or `MACHINE_LOCAL_CONFIG_KEYS` changes, update this document in the same change.

## What load accepts

`inspectSaveFile` reads the chosen file without touching the open match. The first failing check is the one the player sees:

| Check | Sentence |
| --- | --- |
| The file is not a database, or its `application_id` is not `SAVE_APPLICATION_ID`, or `validateGameDatabaseOrThrow` rejects the schema | `SAVE_NOT_A_SAVE_MESSAGE`: "This file is not an Agent Wars save." |
| `user_version` is not `EXPECTED_USER_VERSION` | `saveWrongVersionMessage`. When the file has `save_app_version`, "This save was made by Agent Wars {saved}. Agent Wars {current} cannot load it." Otherwise "This save was made by a different version of Agent Wars. Agent Wars {current} cannot load it." |
| `hexes` or `seats` has no rows, or `turn_state` has no row for id 1 | `SAVE_NO_MATCH_MESSAGE`: "This save has no match in it." |
| `game_map_id` is missing or empty, which means the global map, or it is a key of `REGIONAL_RULES_BY_ID` | Accepted. The global map is not a catalog row, and it is still accepted. |
| `game_map_id` is anything else | `SAVE_UNKNOWN_MAP_MESSAGE`: "This save uses a map this version of Agent Wars does not have." |

A file that passes is copied to `LOAD_STAGING_FILE_NAME` (`load-staging.agentwars`) under user data. This machine's current values of the seven keys are read from the open match and written into that copy. When the match database is not open, the load stops and the copy is deleted, so a closed database is not treated as an empty key list. A rejected copy is closed before it is deleted, and any `-wal` or `-shm` file beside the staging path is deleted with it.

`replaceGameDatabaseWithStagedFile` copies the open database to `canonicalPath + BEFORE_LOAD_BACKUP_SUFFIX` (`.before-load`), then puts the staged file in its place. The next load overwrites that backup. When the staged match cannot be opened, the previous file is copied back. A fog refresh failure is logged and does not by itself reject the load or replace the match file. The player then sees `LOAD_FAILED_MESSAGE`, or the map-load sentence when the failure was a map. When that previous file cannot be reopened, the player sees `DATABASE_REPLACE_ROLLBACK_FAILED_MESSAGE`: "The previous match could not be reopened. Restart Agent Wars."

Before that replacement, a finished open match is exported. See [match-recording.md](match-recording.md). After a successful replacement, `resetMatchMemoryAfterDatabaseReplace` reloads the seat roster and the other match-scoped memory, releases the in-memory battle, and restores a battle the file had open. It does not run the end-battle path. A loaded match that is still being played stores a new playthrough id (`storeNewPlaythroughId`), and a loaded finished match keeps its id, because it cannot be played on and its recording already names that id. The window then reloads. The result matches quitting and launching again with that file on disk.

## When a save is refused

`matchSaveBlocker` refuses before any file is written. A database that is not ready, or a match with no hexes or no seats, uses `SAVE_NOTHING_TO_SAVE_MESSAGE`. A finished match (`game_over` of `1`) is saved like any other, with its result and its whole history, so it can be loaded and replayed. The menu tip for it is `SAVE_FINISHED_MATCH_TOOLTIP`. The recording under `userData/recordings` is a separate, history-only copy of a finished match. See [match-recording.md](match-recording.md). A missing turn row, or a phase other than `planning`, uses `SAVE_BUSY_MESSAGE`: "The match can be saved once this turn finishes resolving." The same busy sentence is used when Ready is still in flight, including a check after the dialog returns. Load uses `LOAD_BUSY_MESSAGE`: "A saved game can be loaded once this turn finishes resolving." A second save or load started while one is in progress uses `SAVE_LOAD_IN_PROGRESS_MESSAGE`. An unexpected failure in the save or load request uses `SAVE_FAILED_MESSAGE` or `LOAD_FAILED_MESSAGE`.

The menu's own tips, for the new-game screen and for a turn that is still resolving, are the longer sentences in [ux/save-and-load.md](ux/save-and-load.md). Those two cases are decided in the renderer before a request is sent.

## Automatic saves

`maybeWriteTurnStartAutoSave` writes one file per strategic turn, and one file per tactical turn, when the open turn's key is not the key already written. The key is `s{turn}` or `s{turn}-b{battleId}-t{tacticalTurn}` (`turnStartKey`). The folder is `userData/autosaves` (`AUTOSAVE_DIRECTORY_NAME`). `pruneAutoSaves` keeps the five newest names that start with `autosave-` and end with `.agentwars` (`AUTOSAVE_KEEP_COUNT`). A save or load already in progress skips the automatic save, because both use the same staging file.

`withAutoSaveAfter` calls the history boundary before and after the handler. Each call writes a frame only when the step differs from the latest frame's step, and writes the final frame and `match_ended` when the match has just ended ([match-recording.md](match-recording.md)). The automatic save is written after those frames. After that save, the same wrapper exports a finished match when no deferred consult is still pending. See [match-recording.md](match-recording.md). It wraps these handlers: `game:newGame`, `game:commitHumanTacticalDraftOrders`, `game:startTacticalBattle`, `game:endTacticalBattle`, `game:ready`, and `game:resolveMeleeIntercept`. `game:notifyResolutionPlaybackComplete` does not write one. `forgetAutoSaveTurnKey` runs after the new-game database reset, so the new match can write its own first file. `rememberCurrentAutoSaveTurnKey` runs after the battle is restored on launch, and again after a load, so opening a match does not immediately write another file for the turn it already holds.
