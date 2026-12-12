# Match recording

How one match keeps a history, and how that history becomes a file when the match ends.

The engine is the authority. The symbols named below are the ones to check when this page and the code disagree.

## What is recorded

History lives in `match_records`, in the open match database. `ensureMatchRecordsTable` creates the table on open, the same way `ensurePendingAirDropOrdersTable` does. `EXPECTED_USER_VERSION` stays 26, and the table is not in `GAME_DB_REQUIRED_TABLES`. An older file at version 26 gains the table when it is opened. A save copies the table with the rest of the match. See [save-files.md](save-files.md).

### Rows

A frame is a snapshot of the match tables at one step. An event is one thing that happened at that step and cannot be recovered by comparing frames.

Each row stores `record_id`, `kind` (`frame` or `event`), `record_type`, `format_version`, `step_key`, `scope` (`strategic` or `tactical`), `turn_number`, `battle_id` (empty outside a battle), `beat_number` (0 outside a battle), `visibility`, `display_text`, `recorded_at`, and a `payload`. The payload is zlib-compressed JSON. A frame's `record_type` is `state` (`MATCH_FRAME_RECORD_TYPE`) at format version `MATCH_FRAME_FORMAT_VERSION` (1).

### Event types

This build writes twenty-two event types, each at format version 1 except `stance_declared`, which is at 2 (`MATCH_EVENT_FORMAT_VERSIONS`):

| `record_type` | When it is written |
| --- | --- |
| `match_started` | Written on the first step boundary of a match, including when another row was stored first. The payload has `appVersion`, `matchId`, `firstRecordedTurn`, and `fullDetail` (whether `AGENT_WARS_RECORD_FULL_DETAIL` was on when the row was written). |
| `orders_committed` | Strategic orders that were about to resolve. One event for the human seat when any of the six pending order tables has a row, and one event for each owner in the orders gathered for Ready. The human seat is not in that gathered set. |
| `strategic_resolution` | A finished Ready, or a finished melee resolve. The payload is the resolution result. |
| `tactical_orders_committed` | The drafts of one tactical beat, immediately after a successful commit. |
| `tactical_resolution` | The playback of that beat, in the same call. |
| `consultation` | One model consult, from the summary already written to the consult log. `stage` is `orders` or `talk`. A consult that finishes after New or Load has replaced the database is not stored on the replacement, including when the loaded file still has this match's id. Creating the match id during the consult does not drop it, and stopping the model does not drop it. |
| `commander_strategy` | The strategy line of that consult, when the line is not blank. The same New or Load rule as `consultation` applies. `display_text` is the line. |
| `commander_propaganda` | The broadcast of that consult (`propaganda` in the orders reply), when it is not blank (`recordCommanderPropaganda`, `src/main/recorder/matchRecordingEvents.ts`). The payload has `seatId` and `propaganda`. Visibility is `everyone`, because a broadcast is public to every AI commander and to the player. `display_text` is the broadcast. The same New or Load rule as `consultation` applies. The row is written next to `commander_strategy` by `markSuccessfulConsultation`. Replay reads the newest one of each seat at a step (`readDispatches`). |
| `match_ended` | The match is over. The payload has `winner` and `reason` as stored, including an empty `winner` for a tie. |
| `message_sent` | A side message was sent. The payload has `messageId`, `fromSeatId`, `toSeatId`, and `text`. Visibility is the sender and the recipient. `display_text` is the text. |
| `stance_declared` | A commander changed its private stance or the reason for it. The payload (format version 2) has `seatId`, `towardSeatId`, `stance`, `reason`, `trust`, `threat`, and `previousStance`. `trust` and `threat` are each null when the commander did not report them. A change to the trust or the threat alone is also an event. Visibility is that commander. |
| `side_statistics` | Every side's numbers at one strategic step, written directly after that step's frame. The payload is `TurnStatistics` (`src/shared/matchStatistics.ts`): per seat the built units, mercenaries, hexes, production per turn, stored points, treasury, upkeep, units lost, and model cost, every stored stance row as a relationship report, the hexes taken, and `postures`, one report per AI seat still in the match (seat id, posture, whether it was declared, and whether its lead activity ran). `postures` is absent from events recorded before 3.4.0. When a finished match's recording is written, the last step's event has its sides, stances, and posture reports read again (`refreshedTurnStatistics`, from `exportFinishedMatchRecordingIfNeeded`); a save or an export of a running match does not rewrite it. `unitsLost` and `hexesTaken` are differences from the previous turn, which `src/main/matchStatistics/turnDifferences.ts` keeps in memory, so both are null for the first turn after a load and after a gap. A loss resolved in turn N is in `unitsLost` of turn N+1's event, while its `losses_attributed` event is at strategic step N. A turn with a battle has a second strategic frame and so a second event. Readers use the last one for each turn. A tactical step writes none. Visibility is `engine`, because the event holds every side's numbers without fog and every commander's private scores. |
| `losses_attributed` | Every owner's losses from one loss capture, with who was responsible for each unit. The payload is `AttributedLossesRecord` (`src/shared/lossHistory.ts`): a `source` and `byOwner`, the six cause buckets for each victim owner as `attributeTurnLosses` returns them, the human seat and Neutral included. Each lost unit keeps its attribution (`ownerId`, `lossH3Index`, `responsibleOwnerIds`, `killerUnits`) as the commanders' loss notes store it. There are three sources. `strategicTurn` is written by `captureStrategicTurnLossNote` at the strategic step of the turn that resolved. `tacticalBeat` is written by `captureTacticalBeatLossNote` at the tactical step of the beat that resolved (`tacticalTurnNumber - 1`, at least 1). `battleParents` is written by `writeBattleParentLossNotes` when a battle deletes strategic parents, at the tactical step of the beat in progress, once per call with the units that call added, each in its owner's `other` bucket. The first two are written once per capture, before the per-seat note loop, so a match with no active AI seat still records them. Nothing is written when no owner lost a unit. The event ignores fog of war, so its visibility is `engine`. |
| `view_snapshot` | The `GameStateSnapshot` the screen is given, written directly after each frame by `recordReplayViewsIfNeeded` (`src/main/replay/replayRecording.ts`). The payload is `{ view, seatId, snapshot }`. The `all` view (`seatId` null, visibility `engine`) is always written. The `player` view (visibility `seats:` plus the human seat) is written while a human seat is still in the match. A stored snapshot has no `hexes` list. It has `hexWeather` in its place, one `[h3Index, weather]` pair for each hex that had a `weather` field, because weather changes during a match and every other hex field is fixed. The `all` view also leaves out `visibleHexes`, `exploredHexes`, and `staleHexes`, which the reader rebuilds with `withEveryHexVisible`. |
| `resolution_view` | The result the renderer received for one resolution, written inside the handler's work so the automatic save and the export include it. The payload is `{ kind, result }`, where `kind` is `strategic` or `tactical` and `result` is the Ready result, the melee-intercept resolve result, or the tactical commit result as the handler had it when it recorded the resolution. Visibility is `engine`. |
| `agreement_recorded` | A commander recorded a private agreement, or changed a stored field of one (`recordSideAgreementRecorded`, `src/main/recorder/sideAgreementRecordingEvents.ts`). The payload has `agreementId`, `seatId`, `counterpartSeatId`, `kind`, `terms`, `zoneH3`, `againstSeatId`, `startTurn`, `endTurn`, `status`, `intent`, `reason`, and `previousStatus` (null for a new agreement). An identical resend writes nothing. The game also writes it when it ends an agreement the match no longer allows, or one a newer agreement replaces, with `status` `ended` and a `reason` from `SIDE_AGREEMENT_GAME_CLOSE_REASONS` (`endSideAgreementByGame`). Visibility is that commander. It has no display text. |
| `agreement_decision` | A commander decided to keep or break an active agreement in its strategic orders reply (`recordSideAgreementDecision`). The payload has `agreementId`, `seatId`, `counterpartSeatId`, `decision`, and `reason`. Visibility is that commander. It has no display text. |
| `hold_automatic_fire_against_changed` | A commander's orders reply changed its `holdAutomaticFireAgainst` list (`recordHoldAutomaticFireAgainstChanged`, `src/main/recorder/holdAutomaticFireAgainstRecordingEvents.ts`). The payload has `seatId`, `sparedSeatIds`, and `previousSeatIds`. A reply that leaves the list as it was writes nothing. Visibility is that commander. It has no display text. |
| `resolution_input` | Full detail only. The match state just before one piece of work resolves (`captureResolutionInput`, `src/main/recorder/resolutionDetailRecording.ts`). The payload is `{ kind, context, tables, strategicPreviousHexes }`. `kind` is `orderGathering`, `strategicTurn`, `meleeDecision`, or `battleStart` at a strategic step, or `tacticalBeat` or `battleExit` at a battle step. Visibility is `engine`. See [Full detail](#full-detail). |
| `random_draws` | Full detail only. Every random draw the same work made, in call order (`runWithResolutionDetail`). The payload is `{ kind, seatId, streams, draws }`. `kind` also has `newGame` and `agreementLimits`, and `seatId` is null except for `agreementLimits`. Written even when empty, except for `agreementLimits`. Visibility is `engine`. See [Full detail](#full-detail). |
| `seat_view` | Full detail only. What one AI commander can see, written directly after each frame's all-sides `view_snapshot`, for every active AI seat, including in a match with no human seat (`recordSeatViews`, `src/main/replay/replayRecording.ts`). The payload is `{ seatId, snapshot }`, stored like the player's snapshot: no `hexes` list, a `hexWeather` list, and the fog lists kept. It is read without the terrain mask, as a consultation reads it. Visibility is `seats:` plus that seat's id. It is not a `view_snapshot`, because replay treats a `view_snapshot` whose visibility names a seat as the player's view (`headerIsInView`, `src/main/replay/replayReading.ts`). |
| `consultation_exchange` | Full detail only. Every request one consult sent and the reply to each, written directly after that consult's `consultation` event and only when at least one request was sent (`recordConsultationExchange`, `src/main/recorder/matchRecordingEvents.ts`, called from `recordFinishedConsultation`). The payload is `{ stage, seatId, modelId, stateAtStart, requests }`. Visibility matches the `consultation` event. See [Full detail](#full-detail). |

### Stored views, human orders, and the match id

`view_snapshot` and `resolution_view` exist so a past turn can be shown again exactly as it was. Replay hands back the stored pictures and recomputes nothing, so it cannot drift from what the player saw. A match that began in an earlier build can be replayed from the first turn recorded by this build.

Human strategic orders are copied from `pending_orders`, `pending_ranged_orders`, `pending_air_orders`, `pending_missile_launches`, `pending_ferry_orders`, and `pending_air_drop_orders` before resolution clears them. The human seat writes no event when those tables are empty. An AI owner writes one event for each set of orders it returned, even an empty one.

`match_id` in `game_config` (`MATCH_ID_CONFIG_KEY`) names the match. `ensureMatchId` writes one when the row is missing. `resetGameForNewMatch` deletes `match_records` and stores a new id.

## When a frame is written

`recordStepBoundary` writes a frame when the step key changes. The step key is `s{turn}` on the world map and `s{turn}-b{battleId}-t{beat}` inside a battle (`stepKeyText`). The frame is the database at that moment. A consult that runs after the frame, and any later write that stays on the same step, shows up in the next frame.

`withAutoSaveAfter` calls the boundary before the handler and again after it, and then writes the automatic save. The before call is what records a match that was loaded or resumed, at the turn it already holds. That first boundary writes `match_started` even if another row was stored first. Opening the app does not write a history row by itself. The first wrapped action does.

Ready records the human order tables and the step before resolution, writes `orders_committed` after resolution succeeds (including a turn that then waits on a melee decision), and writes `strategic_resolution` and the next step's frame only when the turn finished. Melee resolve writes `strategic_resolution` and the next frame, and does not write another orders event. A tactical commit records the beat's step before the commit, then the two tactical events after a successful commit that has playback.

When `game_over` is `1` and `match_ended` is missing, the boundary writes one frame for the current step if that call did not already write one, then writes `match_ended`. A second call for the same ended step writes nothing.

`AGENT_WARS_DISABLE_RECORDER` turns the recorder off when the flag is `1`, `true`, `yes`, or `on`. Nothing is written while it is on.

## Full detail

`AGENT_WARS_RECORD_FULL_DETAIL` (`isFullDetailRequested`, `src/main/recorder/fullDetailFlag.ts`) adds the events a replay needs to compare a resolution exactly: `resolution_input`, `random_draws`, `seat_view`, and `consultation_exchange`. With the flag on, recordings are much larger and hold prompts and replies, so treat them as private. [reference-matches.md](reference-matches.md) is the guide for playing matches with it on.

The flag is off by default and is read on every call, so a match can be resumed with it on or off. It is stored on `match_started` as `fullDetail` when that row is written, which can be later than the first turn when the flag was switched on after play began. A recorder turned off with `AGENT_WARS_DISABLE_RECORDER` writes none of it.

### The state before a resolution

A frame is the state at the start of a step. Orders, standing orders, and queued edits change the state afterward, and neither the frame nor `orders_committed` shows that. `resolution_input` is the state read just before the work runs. Its payload has three parts besides `kind`:

- `tables` is a frame (`buildFramePayload`) plus `turn_notes_history`, `side_messages`, and `commander_propaganda` (`buildFullStatePayload`), which briefings read.
- `strategicPreviousHexes` is the in-memory map from unit id to the hex it came from (`listStrategicPreviousHexes`). The map is never saved, and it decides which side of a battle a unit enters from.
- `context` holds what the tables do not, such as the melee decision and the chosen hex for `meleeDecision`. It is null for a kind that has nothing to add.

### Kinds of work

`runWithResolutionDetail` wraps one synchronous call, reads the input first, runs the work through `captureRandomDraws` (`src/main/randomDrawCapture.ts`), and writes `resolution_input` then `random_draws` only when the call succeeded. A failed turn writes nothing, and an error thrown by the work reaches its caller unchanged. A wrapped call made from inside another wrapped call writes nothing, so the outer event keeps the draws. Every kind but `orderGathering` goes through this wrapper. `KIND_RULES` says which events each kind writes.

- `strategicTurn` wraps the strategic part of Ready (`handleGameReady`). A turn that pauses for a melee decision has succeeded, so its first part is recorded here. If the app restarts during the pause, the turn is planned and resolved again at the same step (`repairStrandedStrategicResolutionPhaseOnDbBootstrap`), so the last `strategicTurn` pair before the `strategic_resolution` is the one that counts.
- `orderGathering` is read before the commanders' orders are gathered, because gathering empties the stored AI orders and updates standing orders. It is written only after the turn succeeds and has no `random_draws`, because gathering draws nothing. A commander that is still planning can store its orders during the wait, so compare `orderGathering` with `orders_committed` only for the seats listed in `context.seatsWithStoredPlan`.
- `meleeDecision` wraps the player's choice to fight or ignore (`handleResolveMeleeIntercept`). The choice is recorded nowhere else.
- `battleStart` wraps starting a battle from an enclosing hex (`startTacticalBattleForEnclosingHex`, called from `main.ts`), with `context.enclosingStrategicH3Index`. It is recorded at the strategic step before the battle exists. Opening positions use a seed built from the battle id, which contains a timestamp, so the `battlePlacement` draws here cannot be rebuilt from the match seed. The check for which hexes can offer a battle (`filterMeleeCandidateHexesWithTacticalEntry`) runs the same placement during Ready with a fixed probe id. Its `battlePlacement` draws therefore appear inside `strategicTurn`. They only test whether a battle is possible.
- `tacticalBeat` wraps the commit of one beat (`registerTacticalCommitIpcHandler`), at the beat's step. `context` is `{ battleId, leadPartyId, opposingPartyId, storedDrafts }`. `storedDrafts` are the commanders' buffered battle plans (`listTacticalDrafts`, `src/main/openRouter/tacticalDraftStore.ts`), read before the commit consumes them. In an AI-only battle they are where both sides' orders come from, and `tactical_orders_committed` does not hold them. `leadPartyId` is null in a battle the player fights, and set in an AI-only battle.
- `battleExit` wraps leaving a battle, at the battle's step. It always counts as succeeded.
- `newGame` writes only `random_draws`, at step `s1`, after the reset (`resetGameForNewMatch`, called from `newGameIpcHandler.ts`). It holds the `gameSeed` draw and each random commander's `doctrine` draw. The state before a new match belongs to the previous match, and the reset clears `match_records`, so no input is written. `match_started` follows at the next step boundary and keeps the earlier row.
- `agreementLimits` wraps the choice of which agreements to store when a commander's reply goes past a cap (`persistTalkRound`). It writes only `random_draws`, only when a draw was made, with the commander's `seatId`. The call runs inside a transaction, so a rollback removes the row too.

### Model requests and replies

A consult's requests and replies are kept by a `ConsultExchangeLog` (`src/main/openRouter/consultExchangeLog.ts`), created before the consult changes any stored state (before `expireAndUpdateStatus` in the orders flow, and before `readTalkPromptInput` in the talk call). `stateAtStart` is the full state at that moment, because state can change between the start of the turn and a later consult, and the port compares briefing text exactly.

Each request is noted in `postOrdersChatRequest` as `{ requestLabel, settings, sharedMessageCount, messages, reply }`:

- `settings` is the body without its messages, or null when it equals the previous request's.
- `messages` holds only the messages after the first `sharedMessageCount`, because a consult resends its whole conversation each round.
- `reply` is `{ ok, status, bodyText }` with the raw text when the request succeeded. A failed reply keeps only its HTTP status (null when no response arrived), and `reply` itself is null when the consult ended before the send returned. The error is left out because provider error text can contain account details, and telemetry already holds the error.

To rebuild request N, take request N-1's full messages, keep the first `sharedMessageCount`, and append `messages`. The body is copied when the request is sent, because the tool loop keeps adding to the same array.

The low-level transport can resend a request after a network error or with a lower token limit. Those resends appear in the telemetry `attempts` of the `consultation` event, not as separate requests here. The requests here are the ones `postOrdersChatRequest` sent, including its own retries without the cache mark, the schema, or the required tool choice.

### Random draws

`random_draws` holds two lists:

- `streams` has one entry per generator, each with a `purpose`, a `seed` (null for an unseeded source), and `skippedDraws`, the draws burned before the first recorded one.
- `draws` is one flat list of `[streamIndex, value]` in call order across all streams, so the order between streams can be checked too. `value` is the generator's number from 0 up to, not including, 1.

Recording a draw does not change its value or the order of the draws. A melee resume replays the first part's draws by skipping them, so only its new draws appear.

`purpose` is a `RandomDrawPurpose`:

| `purpose` | What it decides | Seeded |
| --- | --- | --- |
| `combat` | Combat rolls (`createCombatRng`) | Yes |
| `headOnContact` | Which hex two units that trade places fight in (`headOnInitiative.ts`) | Yes |
| `fortificationPlacement` | Which cells a finished fortification covers (`pickCellsToFortify`) | Yes |
| `mercenaryOrder` | The order of mercenary hires and desertions (`shuffleWithSeed`) | Yes |
| `doctrine` | The doctrine of each random commander in a new match (`resetGameForNewMatch`) | Yes |
| `battlePlacement` | Opening positions in a battle (`computeTacticalBattleSnapshot.ts`) | Yes, from the battle id |
| `gameSeed` | The match seed itself (`gameConfigKv.ts`) | No |
| `agreementLimits` | Which agreements to store when a reply goes past a cap (`sideAgreementTalkPersistence.ts`) | No |

Choices computed directly from a hash of the match seed use no generator. They are derived from `game_seed` and the state, and are not recorded as draws.

## Which tables a frame includes

`MATCH_TABLE_RECORDING_POLICY` in `src/main/recorder/matchFramePolicy.ts` classifies every match table. A frame copies each table whose mode is `frame`. Five tables are excluded:

| Table | Reason |
| --- | --- |
| `hexes` | Terrain does not change during a match. The recording file writes it once. |
| `turn_notes_history` | A growing log. Strategies are commander_strategy events, and losses with who was responsible are losses_attributed events. |
| `match_records` | The history itself. |
| `side_messages` | A growing log. Each sent message is a `message_sent` event. `side_stances` and `side_agreements` are frame tables. |
| `commander_propaganda` | A growing log. Each broadcast is a `commander_propaganda` event. |

A new table has to be added to `MATCH_TABLE_RECORDING_POLICY` in the same change, as a frame table or with an exclusion reason. `matchFramePolicy.test.ts` fails when `sqlite_master` and the policy disagree.

`FRAME_EXCLUDED_CONFIG_KEYS` is every `MACHINE_LOCAL_CONFIG_KEYS` entry plus `SAVE_APP_VERSION_CONFIG_KEY` and `SAVE_WRITTEN_AT_CONFIG_KEY`. Those `game_config` rows are never in a frame and never in a recording file. A new machine-local key has to be added to `MACHINE_LOCAL_CONFIG_KEYS` in the same change.

When the player changes match options during a turn in the Game Options dialog (`writeMatchOptions`), the current turn's frame keeps the `game_config` rows it was recorded with, and the next frame records the new ones. No event records the change.

## Who may be shown a row

The `visibility` column is `everyone`, `engine`, or `seats:` plus seat ids:

- **`everyone`:** `match_started`, `match_ended`, and `commander_propaganda`.
- **`engine`:** frames, statistics, attributed losses, resolutions, both tactical events, `resolution_input`, `random_draws`, the all-sides `view_snapshot`, `resolution_view`, and a consult with no seat.
- **`seats:` plus the human seat id:** the player's `view_snapshot`.
- **`seats:` plus the owner's id:** a strategic orders event, a strategy, a `seat_view`, and a consult that names a seat.

A `consultation_exchange` has the visibility of its `consultation`. The rows with other rules, such as messages and agreements, give theirs in the event table above. Text that is not one of those forms, including an empty seat list, reads back as `engine` (`parseVisibilityText`).

## The recording file

A finished match can be saved as a match file, which carries its whole history ([save-files.md](save-files.md)). The recording file is the history alone: a portable copy, a gzip file under `userData/recordings`, named `recording-{matchId}-{playthroughId}.agentwars-recording` (`recordingFileName`, `RECORDING_FILE_EXTENSION`). Characters in the id outside letters, digits, and hyphen become hyphens.

`playthrough_id` in `game_config` (`PLAYTHROUGH_ID_CONFIG_KEY`) names one run of the match. A new match stores a new id (`resetGameForNewMatch`), and so does loading a save of a match that is still being played (`storeNewPlaythroughId`). Loading a finished match keeps its id. Relaunching the app keeps the id. A match played to an ending twice from one save therefore leaves two files, and each holds the whole history from the match start.

### When the file is written

`exportFinishedMatchRecordingIfNeeded` writes the file when the recorder is on, the database is open, `game_over` is `1`, and a `match_ended` row exists. It does nothing while `deferredConsultPending` is true. `withAutoSaveAfter` passes that flag from the deferred-consult slot, after the automatic save, so a playback consult that can still add rows holds the file. Ending the match passes the pending flag too (`hasDeferredPlaybackConsultPending`), so a consult that is still running holds the file. The export after the slot clears writes it.

A missing file is written. A file whose record count and last record id both match `match_records` is left as it is. The check reads those two numbers from the header (`readRecordingFileSummary`), inflating only the start of the file. A file written before the header carried them is scanned line by line, and only its last line is parsed. Neither path keeps the records: this check runs after every automatic save of a finished match, and holding a long match's history in the main process stalled the app for minutes. A file that holds more records than `match_records` is kept, so a save made before the last consult finished never shortens it. Any other file, or one that cannot be read, is replaced.

Before a write, the latest frame is replaced with a fresh snapshot when that frame is still the current step (`refreshCurrentFramePayload`). At a strategic step, the newest `side_statistics` event there is rewritten in place too, with fresh sides, relationship reports, and posture reports, its recorded `unitsLost` and `hexesTaken` kept, and a seat recorded as strangle and acting kept acting, because the missile launches are not read again (`refreshedTurnStatistics`). This happens only for a finished match's recording, not on a save. These are the only updates of a history row (`src/main/recorder/matchRecordRewrite.ts`). The view snapshots are not rewritten, so replay's last step shows the screen at the last boundary.

The new file is written to a temporary name and renamed over the old one. A failed rename leaves the old file. A failure is logged with the directory only. A failed read of the step or the human orders is logged and writes nothing for that step.

Starting a new match, when the open match is already over, exports first with that flag false, including one whose consult has not been pushed yet, because the reset deletes `match_records`. Loading a save does the same before the open database is replaced. A match that is still running is not exported, and New Game deletes its history. A deferred consult that is skipped or abandoned clears its slot and then tries the same export, so a finished match still gets a file when that consult will not add rows.

### Layout

The file is JSON lines, gzip-compressed. The format name is `agent-wars-recording` (`RECORDING_FILE_FORMAT`) and the layout version is `RECORDING_FILE_FORMAT_VERSION` (1). Three line kinds:

| `line` | What it holds |
| --- | --- |
| `header` | `format`, `formatVersion`, `appVersion`, `matchId`, `playthroughId`, `exportedAt`, `recordCount`, `lastRecordId`. A file written before `playthroughId` existed reads that field as empty. A file written before `recordCount` and `lastRecordId` existed has neither, and the export counts its record lines instead. |
| `static` | The `hexes` table, once. |
| `record` | One `match_records` row, in `record_id` order, with the payload decoded. |

### Large recordings

A full-detail match stores several full states per turn and per battle beat and can decode to hundreds of megabytes, so neither the export nor the coverage command holds the whole history.

`writeMatchRecordingFile` writes one record at a time. It lists only the record ids first, then reads, encodes, and releases each record, and compresses the lines in gzip parts of about 4 MiB (`RECORDING_PART_BYTES`) that follow each other in the one file. A failed write closes and deletes the temporary file. The lines are the same as before and `RECORDING_FILE_FORMAT_VERSION` is still 1, so an earlier build can read the file.

Every reader (`src/main/recorder/matchRecordingFile.ts`) accepts several gzip parts in a row:

- `readRecordingFileSummary` inflates only the start of the file, for the header check.
- `visitRecordingFile` reports the header, then each record in turn, and never holds the file. `recording:coverage` uses it.
- `readRecordingFile` loads the whole decoded file. `recording:summary` uses it.

`readRecordingFile` and `visitRecordingFile` refuse a file that is cut off or invalid. A file cut exactly between two parts still decompresses, so both also compare the number of records read with the header's `recordCount` and refuse a file that differs. A file whose header has no `recordCount` skips that comparison.

### Format versions

A file whose `formatVersion` is newer than this build is refused: "This recording was written by a newer Agent Wars." Each payload has its own format version (`MATCH_FRAME_FORMAT_VERSION` for a frame, `MATCH_EVENT_FORMAT_VERSIONS` for an event).

Raising a payload version does not raise the file layout version. Raise a payload's version when a field is renamed, removed, or changes meaning. Adding a field does not need one.

When you raise it, keep a recording file written at the old version in `src/main/fixtures`, and keep a test that parses it. An old fixture stays in `src/main/fixtures` and keeps parsing. `recording-stance-format-1.jsonl` holds a `stance_declared` event at version 1, before `trust` and `threat`, and `recording-stance-scores.jsonl` one at version 2 (`matchRecordingFile.test.ts`).

## Recording commands

Both commands read recording files and never open the match database. Build the main process first (`npm run build:main`).

### Totals of one file

`npm run recording:summary -- <path>` prints the totals of one file (`recordingSummaryCli.ts`). With no path, or a file that cannot be read, it prints one sentence on stderr and exits with code 1.

The totals are the frame count, the event count, the last turn, the elapsed time from the first record to the last, that time divided by the last turn, the summed consult wall-clock time divided by the last turn, the recording file's size in bytes, the JSON length of the frame payloads, in characters, one consult row per seat and stage, one subtotal row per stage, and a Total row. A missing or non-numeric consult field counts as zero. Costs print with four decimals.

The elapsed time includes any time the app sat idle, so a pilot run should be played without pauses. The consult wall-clock total adds overlapping consults, so it is not elapsed time. Talk cost and orders cost are the `costUsd` sums on the stage rows. Subtracting one run's orders row from the other's stays a human step.

### Coverage for the Godot port

`npm run recording:coverage -- <file> [<file> ...]` checks recordings against the coverage the Godot port needs (`src/main/recorder/recordingCoverageCli.ts`). It reads each file with `visitRecordingFile`, one at a time, and keeps only facts (`collectRecordingFacts`), never a list of records.

It prints a report and exits with code 0 only when every file is complete and the set covers every requirement. With no path, it prints one sentence on stderr and exits with code 1. A file that cannot be read is listed as rejected with the reader's reason, and the other files are still checked.

#### Checks on each file

A file that fails any check is rejected with its reasons, and its mechanics do not count (`completenessReasons`, `src/main/recorder/recordingCoverage.ts`):

| Check | Rule |
| --- | --- |
| Full detail | `match_started.fullDetail` is `true`. Otherwise the file is rejected as recorded without full detail, and no other check runs. |
| From the start | `firstRecordedTurn` is 1, and a `random_draws` of kind `newGame` exists. |
| Finished | A `match_ended` event exists. |
| Turns | Every step with a `strategic_resolution` has a `resolution_input` of kind `orderGathering`, and a `resolution_input` and a `random_draws` of kind `strategicTurn`. |
| Melee decisions | Every `resolution_input` of kind `meleeDecision` has a `random_draws` of that kind at its step. |
| Battle starts | The battles in the `tactical_resolution` steps of one turn do not outnumber the `battleStart` inputs, or the `battleStart` draws, at that turn's strategic step. |
| Beats | Every step with a `tactical_resolution` has an input and draws of kind `tacticalBeat`. |
| Views | Every frame's step has a `seat_view` for each seat in that frame whose `kind` is `ai` and whose `out_turn` is null. |
| Consultations | For each step, seat, and stage, there are at least as many `consultation_exchange` events as `consultation` events with `modelCalls` above 0. |

The per-step checks also catch a match that was resumed with the flag off.

#### Requirements of the set

The set must then show each requirement in at least one accepted file (`mapRequirements` and `MECHANIC_REQUIREMENTS`). One match passed twice counts once.

| Requirement | Evidence |
| --- | --- |
| One global match, three or more sides | The first frame's `game_config` has no `game_map_id`, or `global`, and its `seats` table has three or more rows. |
| Two regional matches on different maps, three or more sides | Two other distinct `game_map_id` values, each with three or more seats. |
| Sealift | A land unit assigned to a naval unit in `unit_transport_assignments` of one frame, and in a later frame alive, unassigned, and on a different hex. |
| Airlift | An `airDropMoves` entry with `infantryUnitIds`, or a `resolvedFerryMoves` unit that carries a land unit in the same step's `strategicTurn` input. |
| Missiles | A non-empty `missileLaunches`. |
| Air strikes on urban, airport, and seaport | One requirement each: an `airStrikeDiceRolls` entry with that `infrastructureType`. Every strike on infrastructure records one, hit or miss, because the target always fires back. |
| Fortifications | A non-empty `fortificationReports`. |
| Mercenaries | A unit with `is_mercenary` 1 in a frame. |
| Agreements, and messages | One requirement each: an `agreement_recorded` event, and a `message_sent` event. |
| Human battle | A `tacticalBeat` input whose context has a null `leadPartyId`. |
| AI-only battle | A `tacticalBeat` input whose context has a `leadPartyId`. |

Combat evidence is read from both `strategic_resolution` and `tactical_resolution`, and table columns by name.

## What a turn's outcome depends on

A recorded turn should hold everything its outcome depends on. This table lists each input that the rules documents and the code show, and where a reader finds it. The check was made by reading `combat-rules-v3.md`, `hybrid-ai.md`, `ai-tools.md`, and `commander-messages.md` against `src/main/`, so a new input of this kind belongs here.

| Input | Where it is recorded | Notes |
| --- | --- | --- |
| Units, control, production, treasury, infrastructure, weather settings, match options | `resolution_input` `tables` | The classified tables of a frame, plus `turn_notes_history`, `side_messages`, and `commander_propaganda`. The machine-local `game_config` rows (API keys, the Nickname setting) are left out. The names used in the match are in `seats`, the player's included. |
| Terrain | The recording's `static` line, plus the generated packs of the same version | The `hexes` table is written once. Cell-level terrain, roads, rail, and weather come from the generated packs that ship with the version named by `match_started`. |
| Weather | The weather options (`game_config`) in `tables`, plus the climate pack | `weatherMatch.ts` reads the climate pack for the hex and the turn, using the match's starting month. The month the player chose is an option, so `game_config` holds it. |
| Human orders | `orders_committed`, and the pending tables in `resolution_input` | The pending tables are cleared by resolution, so `orders_committed` copies them first. |
| AI orders, including standing orders and operations | `orders_committed` per owner. What they were built from is the `resolution_input` of kind `orderGathering` | Standing orders and operation state are tables, so the input holds them as they were before gathering changed them. Compare only the seats in `context.seatsWithStoredPlan`, because a commander that was still planning can store orders during the wait. |
| The melee decision | `resolution_input` `context`, kind `meleeDecision` | `pendingMeleeIntercept` is memory only, and the first part of the turn rebuilds it. The `strategicTurn` input that comes before the pause holds everything it was built from. |
| Battle orders from the player | `tactical_orders_committed` | |
| Battle orders from commanders | `resolution_input` `context.storedDrafts`, or the player's payload | `tacticalDrafts` is memory only. The drafts are copied before the commit consumes them. |
| Previous hexes, for battle entry sides | `strategicPreviousHexes` | Memory only. Written with each input. |
| Random draws | `random_draws` | Every generator of the match goes through `createSeededRng` or `createUnseededRandom`. The only `Math.random` calls left are the retry delays of `malformedCompletionRetry.ts` and `openRouterChatTransport.ts`, which do not change a result. |
| Choices made from a hash of the match seed, such as which AI-only battle is offered and where a unit is born | Not draws. Derived from `game_seed` and the state | `game_seed` is a `game_config` row, so it is in every input. Where a fortification goes and the order of mercenary hires and desertions are different: they seed a generator from such a hash, so their draws are in `random_draws` (`fortificationPlacement`, `mercenaryOrder`). |
| Opening positions in a battle | `random_draws`, kind `battleStart`, and the next frame | The seed comes from the battle id, which contains `Date.now()` (`startTacticalBattleForEnclosingHex`). The id is in the saved battle snapshot, and the draws are recorded, so the positions can be checked without the clock. |
| The active battle | `game_config` in `tables` | `writeTacticalBattleSnapshotToGameConfig` runs in `commitActiveTacticalBattle` on every change, so the saved copy is current when an input is read. |
| Callback stash and transport baseline | `game_config` in `tables` | Written when the battle starts (`stashOpponentCallbackSubscriptionsForTacticalBattle`, `captureTacticalTransportBaselineForParentUnitIds`) and removed when it ends. Both copy the memory value, so an input read during a battle holds them. |
| Hold-automatic-fire picks (`stagedPicks`) | Result: the saved plan picks in `game_config`. Source: the commander's reply in `consultation_exchange` | The staged map is filled while a reply is merged and saved only when the plan is stored, so it only decides which rows a later list change re-aims. |
| What a briefing was built from | `consultation_exchange` `stateAtStart` | Taken before the consult changes any stored state. |
| Briefing text and reply | `consultation_exchange` `requests` | The body is the one actually sent, so the model's settings, the cache mark, and the token limit are in it. |
| Model capability and credit limits | `consultation_exchange` `settings` | `openRouterModelCapabilities.ts` (rejected schema, tool choice, and cache mark sets) and `openRouterCreditLimits.ts` (`sessionAffordableMaxTokens`) change the request body, so the sent body shows their effect. A consult skipped because credits ran out writes no exchange. |
| The attack mix a callback trigger compares with (`lastAttackMixBySeat`) | Not recorded | It only decides whether a commander is consulted, and the consultations themselves are recorded. |
| Statistics carry-over (`spentMissiles`, `turnDifferences`, `destroyedBattleParents`) | Not recorded | They feed the statistics events and the battle popup. No rule reads them. A missile launch is also in the `units` rows before and after, and in `losses_attributed`. |
| Time limits | Not recorded | See [Time limits](#time-limits). |

### Time limits

A limit that reads the clock can make a result depend on the machine's speed. Each `Date.now()` and `performance.now()` in `src/main/` was checked.

- The tool loop's wall clock (`REQUEST_ORDERS_MAX_WALL_CLOCK_MS`) and the model timeouts decide whether a commander's reply arrives in time. A late reply is not an engine calculation. What the commander returned, or that it failed, is in `orders_committed` and in `consultation_exchange`, so a replay starts from that result and never from the clock.
- The march preview's budget (`MAX_NEARBY_FALLBACK_BUDGET_MS`, 20 ms, in `humanMarchPreviewGroundRoute.ts`) can cut off the search for a nearby hex, so the preview the player sees can differ between machines. The preview changes nothing in the match. The order the player then sends is what resolves, and `orders_committed` holds it.
- Resolution, pathfinding, and the AI engine have no time limit. `lastTouchedAtMs` in `pathfindingStateful.ts` is stored but never read, and the cache evicts by insertion order. The `Date.now()` calls that remain only time log lines and ids.

### Known gaps

- The weather and terrain packs are not copied into the recording. A replay needs the pack of the version named by `match_started`.
- A commander that finished planning during the wait can have stored a plan after `orderGathering` was read. `context.seatsWithStoredPlan` lists the seats that had finished by then. For any other seat, `orders_committed` and `consultation_exchange` hold what it planned.

## What is derived, not stored

A frame is the tables. These are not their own events, because a later reader gets them by comparing frames or by reading the resolution payload: captures, production, treasury, knockouts, and the start and end of a battle. A unit's disappearance is found by comparing frames. Who destroyed it is the `losses_attributed` event. Per-turn counts read from the live match at each strategic step, such as upkeep and production capacity, are the `side_statistics` event, described in [match-statistics.md](match-statistics.md). Upkeep comes from `readMercenaryFunds`. Production capacity is a SQL sum in `sideStatisticsRead.ts` that follows the top bar's rule.
