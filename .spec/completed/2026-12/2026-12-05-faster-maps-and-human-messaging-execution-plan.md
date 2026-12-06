# Faster Maps and Human Messaging Execution Plan

**Audience:** A coding agent that runs this plan from start to finish without asking questions.

**Goal:** Make the world map faster to pan and zoom, and give the human player back their messages with AI commanders whatever the AI-to-AI option says. The version stays **3.9.0**. Do not change the version or write release notes.

The work has two independent tracks.

**Track A: the map (Phases 1–6).**

1. **Cache the pack lookups.** Every tile request today scans the basemap folders, unzips and parses the pack manifest, and reads and parses a partition index, all synchronously on Electron's main thread. Packs do not change while the app runs, so each of these is read once and kept in memory.
2. **Unpack in a background thread.** The first request for a tile in a new partition today inflates the whole partition zip and writes every tile file synchronously on the main thread. That moves to a `worker_threads` worker. Tile requests jump ahead of background work.
3. **Warm up in advance.** At launch the worker unpacks every global partition not already unpacked. When a regional map is shown, it unpacks that region's pack the same way.

**Track B: messaging (Phases 7–11).**

1. **Human messaging at all times.** While the human seat is still in the match, the player can always message AI commanders, and AI commanders can always message the player. This holds whether the AI-to-AI option is checked or not, as it did before 3.9.0. An observer (no active human seat) cannot send, as before.
2. **The option narrows to AI-to-AI.** The Game Options checkbox is renamed **AI-to-AI messages**. Unchecked, AI commanders do not message each other, and no agreements of any kind can be made, exactly as 3.9.0 does today. The 3.9.0 agreement wording and limits keep working.

**Shape:**

- Phase 0 records a baseline, including a timing of tile requests.
- Phases 1–6 are Track A. Phases 7–11 are Track B. Phase 12 updates the docs, runs the final checks, and hands off.
- Each phase needs only the phases before it **in its own track**, plus Phase 0. Each phase is verified by its own tests. Phases 2 and 4 also re-run the timing script.

**Tech:** TypeScript (Electron main, renderer, and shared modules), Node `worker_threads`, `fflate`, `better-sqlite3`, `node:test` test files, ESLint with the local `orienting-comments` and `seat-id-literals` rules, `scripts/check-circular-deps.cjs`, electron-builder.

**Shell:** Windows PowerShell. Working directory `F:\Projects\Personal\agent-wars-public`. Run one command at a time. Do not chain with `&&`. Search with `Get-ChildItem -Recurse src -Include *.ts | Select-String -Pattern '<text>' -SimpleMatch`.

---

## How to Use This Plan

- Run the phases in order, back to back. Do not pause between phases for review.
- **Targeted testing only.** Every phase ends with the Phase Check: the static checks plus the tests that phase names. Never run `npm test`, `npm run ui:smoke`, or `npm run doc:shots`. Never run test files the phase does not name. The user runs the full test, review, and fix pass afterwards.
- **Stop only when a check fails** and you cannot fix it within the phase's rules. Then:
  1. revert that phase (see Backup and Revert);
  2. record the failure in the Defect Inventory;
  3. stop, and tell the user which phase failed and why.
- If a plan detail turns out to be wrong (a symbol name, a line number, or a file that already holds what a step asks for), correct it and record the correction in the Completion Log. Stop only if a Locked Decision would have to change.
- Never commit, push, stash, or run `git checkout`, `git restore`, `git reset`, `git mv`, `git rm`, or `git clean`. The user reviews every change.
- Read the whole phase before you edit anything. Each phase lists the files it **Edits** and the files it **Adds**.
  - Do not edit other files, with two exceptions. You may remove an import that lint reports unused in a listed file. You may fix a test that fails only because of a change the phase names, including a test fixture that no longer compiles because a signature changed.
  - Record every such file in the Completion Log.
- Find code by the quoted text or the symbol name, not by a line number. Line numbers in this plan were taken on 2026-12-05 and may have drifted.
- Keep each file's line endings as they are. The source files use CRLF.
- **Code blocks are sketches** unless marked **Exact**.
  - Write the real code from the file you just read. When a sketch and the file disagree, the file wins; record the difference in the Completion Log.
  - Copy text marked **Exact** character for character, including punctuation and spacing.
  - In Exact text, `${name}` means the value of that variable or constant, interpolated in a template literal.
  - Exact screen or prompt wording is written as a TypeScript string in the quoting style the file already uses. Escape an apostrophe or a double quote the way the lines around it do.

### Backup and Revert

Nothing is committed. Before each phase, copy every file the phase **edits** into a backup folder outside the repo. Set `$step` to the phase number and `$files` to that phase's **Edits** list.

```powershell
$step = '1'
$files = @('src/main/basemap/basemapPackRead.ts')
$backup = Join-Path $env:TEMP "aw-maps-messages\step-$step"
foreach ($f in $files) {
  $dest = Join-Path $backup $f
  New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
  Copy-Item $f $dest -Force
}
```

When a phase fixes a test file outside its list, copy that file into the same backup folder before you edit it, and add it to `$files`.

To revert a phase, copy the backups back, then delete every file the phase **added**:

```powershell
foreach ($f in $files) { Copy-Item (Join-Path $backup $f) $f -Force }
```

A phase that edits a file under `src/shared`, `src/renderer`, or `static` rebuilds `static/renderer.js`. To revert it, restore its files, delete its added files, then run `npm run build:renderer` once more.

---

## Verification

### Native Module

Tests that open a database load `better-sqlite3` under Node, and `npm install` builds it for Electron. Phase 0 runs `npm run rebuild:native:node`. Phase 12 runs `npm run rebuild:native:electron` last, so the app starts again.

- **Native module lock.** If a rebuild fails with `EBUSY` on `better_sqlite3.node`:
  1. close any running Electron app;
  2. rename `node_modules/better-sqlite3/build/Release/better_sqlite3.node` to `better_sqlite3.node.locked`;
  3. run the rebuild again;
  4. delete the `.locked` file.

### Phase Check

Every phase from 1 to 12 ends with the Phase Check, run from the repo root:

```powershell
npm run build:main
npm run lint
npm run check:circular
```

- **New files.** When the phase adds a file under `src`, also run `npm run naming:check`. If it rejects a name, rename the new file or symbol; never edit the naming rules. Record a rename in the Completion Log and use the new name in every later phase.
- **Shared or renderer files.** When the phase edits or adds a file under `src/shared`, `src/renderer`, or `static`, also run `npm run check:renderer-types` and then `npm run build:renderer`.
- **Tests.** Then run every test file the phase lists under **Tests to Run**, and no others. All must pass.
  - Run a test under `src/main` with `node dist/main/<path>.test.js`.
  - Run a test under `src/shared` with `node dist/shared/<path>.test.js`.
- `check:circular` must print **no** new cycle.
- A static check or a named test that already failed in Phase 0 is not yours to fix. A **new** failure is.
- Never refresh `scripts/renderer-typecheck-baseline.json`, `scripts/circular-deps-baseline.json`, or any other baseline file to make a check pass.
- **No test may call a real model.** Do not start the app.
- Record each Phase Check result in the Completion Log.

### Tile Timing Script

Phases 0, 2, and 4 time the tile resolver against the real global pack. The script lives **outside the repo**. It loads the compiled resolver from `dist`, points user data at a fresh temp folder, and prints three numbers:

- **cold ms:** the time to serve the first tile of the largest global partition (`z0_x0_y0`, about 1,070 tiles). The partition has to be unpacked first.
- **cold max event-loop delay:** the longest time the main thread was blocked while that happened. This is the stall a player feels.
- **warm ms per tile:** the average time per request for 48 zoom-6 tiles that are already unpacked.

Write it once, in Phase 0, to `$env:TEMP\aw-maps-messages\tileTiming.cjs`. **Exact**:

```js
const path = require('path');
const { monitorEventLoopDelay } = require('perf_hooks');
const repo = process.argv[2];
const userData = process.argv[3];
const resolver = require(path.join(repo, 'dist/main/basemap/basemapTileResolve.js'));
const extract = require(path.join(repo, 'dist/main/basemap/basemapPartitionExtract.js'));
extract.setBasemapUserDataRootForTests(userData);
(async () => {
  const delay = monitorEventLoopDelay({ resolution: 5 });
  delay.enable();
  let started = process.hrtime.bigint();
  await resolver.resolveBasemapTile('agentwars-basemap://tiles/global/2/2/1.webp');
  const coldMs = Number(process.hrtime.bigint() - started) / 1e6;
  delay.disable();
  console.log(`cold ms ${coldMs.toFixed(1)}`);
  console.log(`cold max event-loop delay ms ${(delay.max / 1e6).toFixed(1)}`);
  const urls = [];
  for (let x = 20; x < 28; x += 1) for (let y = 10; y < 16; y += 1) urls.push(`agentwars-basemap://tiles/global/6/${x}/${y}.webp`);
  for (const url of urls) await resolver.resolveBasemapTile(url);
  started = process.hrtime.bigint();
  for (let round = 0; round < 3; round += 1) for (const url of urls) await resolver.resolveBasemapTile(url);
  const warmMs = Number(process.hrtime.bigint() - started) / 1e6 / (3 * urls.length);
  console.log(`warm ms per tile ${warmMs.toFixed(3)}`);
  process.exit(0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

Run it like this. Each run uses a new empty user-data folder:

```powershell
$timing = Join-Path $env:TEMP 'aw-maps-messages'
$userData = Join-Path $timing ("user-data-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force $userData | Out-Null
node (Join-Path $timing 'tileTiming.cjs') (Get-Location).Path $userData
```

Run it from `$timing` if Node complains about the working directory. Record the three numbers in the Completion Log. Timings on 2026-12-05, before any change, were cold about 610 ms, warm about 5.4 ms per tile. The cold max event-loop delay was not measured then, but it should be close to the cold time, because the unpack is synchronous.

---

## Evidence From the Code

### Track A: Tile Serving

- **The call path.** `main.ts` registers `protocol.handle('agentwars-basemap', (request) => handleBasemapProtocol(request))` inside `app.whenReady()`. `handleBasemapProtocol` (`src/main/basemap/basemapProtocolHandler.ts`) calls `resolveBasemapTile(rawUrl)` (`src/main/basemap/basemapTileResolve.ts`).
- **What one request does today**, in `resolveBasemapTile` and `serveTile`:
  1. `knownBasemapMapIds()` (`basemapPackRead.ts`). This calls `resolveBasemapRoot()` (each call runs `pathCandidates` and `fs.existsSync` on each candidate), then `globalPackDirectory()`, `fs.readdirSync` on `regions/`, and `regionalPackDirectory(name)` for each of the 23 regions. Every one of those resolves the root again and stats the manifest zip. **Measured: 4.1 ms of the 5.4 ms.**
  2. `globalPackDirectory()` or `regionalPackDirectory(mapId)` again.
  3. `readBasemapManifest(pack)`: reads `basemap_pack.json.zip`, runs `unzipSync`, `JSON.parse`, and validates it. Measured 0.2 ms.
  4. `unpackBasemapIndexes(...)`: checks `indexes.ready` on disk (`existsSync` and `readFileSync`).
  5. `readPartitionIndex(indexDirectory, key)`: `existsSync`, `readFileSync`, `JSON.parse`, then three `Array.includes` calls on lists of up to a few hundred strings. Measured 0.3–0.4 ms.
  6. For a shaded tile, `unpackBasemapPartition(...)` checks `partition.ready` on disk, then `existsSync` and `readFileSync` on the tile file.
- **Shared tiles are already cached.** `readSharedTile` keeps `land.webp` and `water.webp` in `SHARED_BYTE_CACHE`.
- **The unpack is synchronous.** `unpackPartitionNow` in `basemapPartitionExtract.ts` calls `writePartition`, which reads the whole zip, runs `unzipSync`, writes every member with `fs.writeFileSync`, writes the ready file, and renames the temp folder into place (`publishExtract`). It returns `Promise.resolve(...)` only after all of that. Measured: 610 ms for `z0_x0_y0` (1,068 tiles), 156 ms for a zoom-3 partition. The global pack has about 60 partition zips, about 17 MB. Regional packs total 341 MB; the largest, `eastern_europe`, is 115 MB.
- **Concurrent callers already share one unpack.** `IN_FLIGHT` (a `Map<string, Promise<string>>`) is keyed `${mapId}/${partitionKey}` or `${mapId}/indexes`.
- **The ready file holds the zip's sha256.** When it matches, `writePartition` returns without writing. `BasemapUnpackCounter` lets tests count writes.
- **Battle prefetch** (`basemapPrefetch.ts`, `startBasemapPrefetch`) unpacks the regional partitions a battle will need. `basemapIpc.ts` starts it from `game:basemapPrefetch` without waiting.
- **The renderer asks for the native zoom** of each map through `game:basemapNativeZoom`. The handler is `nativeZoomForMap(mapId)` in `basemapIpc.ts`. It returns 9 when `regionalPackDirectory(mapId)` finds a pack. `setBasemapGameMap` in `src/renderer/map/basemapLayer.ts` calls it every time the shown map changes.
- **Paths in tests.** `setTerrainMetadataPathOverrideForTests(root)` (`src/main/terrainMetadataPaths.ts`) changes what `pathCandidates` returns. `setBasemapUserDataRootForTests(dir)` changes the user-data folder. `basemapPack.test.ts` builds a fixture pack under a new `fs.mkdtempSync` folder for every test, so every cache keyed by a path is naturally separate between tests.
- **Packaging.** `electron-builder.config.cjs` and `electron-builder.ci.cjs` both pass `files` (including `dist` and `node_modules`) to `buildElectronBuilderConfig` in `scripts/electronBuilderBaseConfig.cjs`, which returns the config object. The app is packed into `app.asar` (electron-builder's default). No module in `src` uses `worker_threads` yet. `scripts/electron-builder-config.test.cjs` loads both configs and checks their contracts; `npm test` runs it through `scripts/run-main-node-tests.cjs`.
- **Fresh user data in UI runs.** `scripts/ui-smoke/ui-smoke.cjs` starts the app with a new temp folder in `AGENT_WARS_USER_DATA_DIR` every run. With the warm-up, each smoke run also unpacks the global pack (about 17 MB) into that folder in the background. That is accepted: it exercises the worker in every smoke run.
- **Compiled output.** `npm run build:main` runs `tsc -p tsconfig.main.json` into `dist/main`, as CommonJS. A worker script compiled to `dist/main/basemap/<name>.js` can be started with `new Worker(path.join(__dirname, '<name>.js'))` from another module in the same folder.

### Track B: Messaging

- **One option, stored as `ai_messages`.** `src/shared/aiMessagesSetting.ts` holds `AI_MESSAGES_CONFIG_KEY`, the defaults, `aiMessagesFromStored`, `AGREEMENTS_NEED_AI_MESSAGES_TOOLTIP`, and `agreementSelectsDisabled`. `areAiMessagesEnabled()` in `src/main/sideMessages/aiMessagesGate.ts` returns false when `AGENT_WARS_DISABLE_TALK` is set. Otherwise it returns the stored option, or true when no database is open or the row is missing.
- **What the option gates today (3.9.0).** Every caller of `areAiMessagesEnabled()` and of `isTalkStageEnabled()` (`src/main/openRouter/commanderPoolRounds.ts`, which only returns `areAiMessagesEnabled()`):

  | Caller | File | Today, with the option off |
  | --- | --- | --- |
  | `openCommanderTalkRoundAt` | `openRouter/commanderPoolRounds.ts` | No talk round opens |
  | `buildStrategicContextCoaching` | `openRouter/promptSpec/coachingTextStrategic.ts` | No message rule block |
  | `buildTacticalContextCoaching`, the `exitBattleBullet` call | `openRouter/promptSpec/coachingTextTactical.ts` | No message rule block, no truce bullets |
  | `sideAgreementsEnabled`, `sideAgreementsShownInBattle`, `holdAutomaticFireAgainstWording` | `openRouter/sideAgreementGate.ts` | No agreements anywhere |
  | `battleOrdersTruceText`, `buildOrdersMessagesBlock` | `openRouter/talk/ordersMessagesBlock.ts` | Side Records section instead of Messages |
  | `countUnreadPromptMessages` | `openRouter/talk/talkPromptInput.ts` | 0 |
  | `persistTalkRound` | `openRouter/talk/talkRoundPersistence.ts` | Stores nothing |
  | `stageHumanSideMessage`, `sendStagedHumanSideMessages` | `sideMessages/humanSideMessages.ts` | Refuses with `SIDE_MESSAGE_AI_MESSAGES_OFF`; sends nothing |
  | `buildSideMessageThreadSnapshot` | `ipc/sideMessageIpcHandler.ts` | `canSend: false` |
  | `writeMatchOptions` | `gameDb/matchOptionsWrite.ts` | Turning off deletes staged drafts (`deleteStagedSideMessages`); turning on marks every sent message seen (`markSentSideMessagesSeen`), both in `gameDb/sideMessageDrafts.ts` |
  | `syncChatPanelVisibility` | `renderer/chat/chatPanelVisibility.ts` | Passes `aiMessages` to `chatPanelShouldShow` (`src/shared/chatPanelState.ts`), which hides the panel |

- **Before 3.9.0** (commit `5ae9e2e`), `chatPanelShouldShow` had no `aiMessages` input, `canSend` was `viewerSeatId !== null && recipientSeatIds.length > 0`, and `humanSideMessages.ts` had no gate. Observers saw the history and could not send.
- **Who the human is.** `activeHumanSeatId(seats)` in `src/shared/observeModeControls.ts` returns the seat id of the human seat whose `outTurn` is null, or null. It takes `{ seatId, kind, outTurn }` rows, which both the main roster (`readSeatRoster(gameDbOps)` in `src/main/gameDb/seatRosterStore.ts`) and the renderer snapshot (`S.gameState.seats`) provide. `consoleReports.ts` and `topBar.ts` already call it from the renderer. `HUMAN_SEAT_ID` and `AI_SEAT_IDS` are in `src/shared/seatIds.ts`.
- **Talk prompt inputs.** `readTalkPromptInput` (`talkPromptInput.ts`) computes `addressableSeatIds`. On the world map these are the other active seats; in a battle, only the opponent. It also computes `sideCodes`, threads (`readSideMessageThreads`), sides (`readTalkSides`), and `agreementKinds` (`availability?.kinds`, where **undefined means every kind is offered**). `requestTalk` (`requestTalk.ts`) returns `silent`/`no_recipients` without calling the model when `sideCodes` is empty. It builds the reply schema with `includeAgreements: battle === null && agreementKinds?.length !== 0`, and builds the system text with `buildTalkSystemText` (`talkSystemText.ts`).
- **Talk system text with no kinds.** When `agreementKinds` is `[]`, `buildTalkSystemText` has no Agreements block. Instead it adds `unavailableDealsBullet`, which lists all five kinds as not allowed. That is the right text when AI-to-AI messages are off.
- **Battle parties.** `battleOpponentSeatId(seatId, battle)` (`talk/battleOpponentSeat.ts`) reads `battle.leadPartyId` and `battle.opposingPartyId`. `getActiveTacticalBattleSnapshotRef()` (`src/main/tacticalBattle/activeTacticalBattleRef.ts`) returns the battle in progress, or null. `ordersMessagesBlock.ts` already imports both.
- **The commander popup's message lines** come from the messages `persistTalkRound` stores. Once AI commanders can again store a message to the human, the popup shows it with no renderer change.
- **The prompts never say which side is human.** `SIDE_MESSAGE_SOURCE_BULLETS` (`promptSpec/sideMessageRuleText.ts`) says each other commander "is either a human player or another AI model". This plan keeps that.

### Files Near the Size Limit

| File | Lines | Plan |
| --- | --- | --- |
| `src/main/main.ts` | 523 | Phase 5 adds at most 3 lines |
| `src/main/openRouter/talk/talkPrompt.ts` | 462 | Phase 10 adds one optional field |
| `src/main/openRouter/promptSpec/coachingTextStrategic.ts` | 454 | Phase 10 changes one call in place |
| `src/main/openRouter/talk/talkPromptInput.ts` | 420 | Phases 9 and 10 add under 40 lines |
| `static/newGameChrome.css` | 748 | One comment changes in place; the line count must not grow |
| `scripts/ui-smoke/ui-smoke-new-game-checks.cjs` | 620 | In-place edits only; the line count must not grow |
| `src/main/openRouter/talk/ordersMessagesBlock.test.ts` | 486 | Phases 9 and 10 add one test and rename three; it stays under 600 |
| `src/main/openRouter/consultPromptParts.ts` | 602 | Not edited |
| `src/renderer/chrome/controlTooltipText.ts` | 663 | Not edited; the tooltips are attributes in `static/index.html` |

---

## Questions Settled With the User

These answers are final. They are the source of the Locked Decisions.

| Question | Answer |
| --- | --- |
| Which map improvements? | Cache the pack lookups, and unpack partitions in a background thread. Do not serve tiles straight from the zips. |
| Unpack in advance? | Yes. At launch, every global partition. When a regional map is shown, that region's pack. A tile request jumps ahead of warm-up work. |
| With AI-to-AI messages unchecked, which agreements are possible? | None. Keep the 3.9.0 rule: agreements need AI-to-AI messages, and the five agreement dropdowns stay disabled. |
| With AI-to-AI messages unchecked, how do AI commanders talk to the player? | Fully. The diplomacy step still runs. Each AI can address only the human, can start a conversation, and can reply. Its prompts show only its thread with the human. An unread human message still causes a consult. |
| When can the player not message? | In observer mode: when the match has no human seat that is still in it. |
| Version and release notes? | No version change and no release notes. Update the docs only. |

---

## Non-Goals

- **No serving tiles from inside the zips.** Partitions are still unpacked to `<userData>/generated-basemap/`.
- **No renderer change for the map.** The theme filter and Leaflet options are not touched.
- **No change to the pack format, the pack builder, or the Python pipeline.**
- **No change to agreement rules, kinds, limits, or their wording.** Agreements stay gated on the AI-to-AI option.
- **No rename of stored identifiers.** The config key `ai_messages`, the snapshot field `aiMessages`, `MatchOptionsUpdate.aiMessages`, the checkbox id `new-game-ai-messages-checkbox`, `areAiMessagesEnabled`, and `AGREEMENTS_NEED_AI_MESSAGES_TOOLTIP` keep their names, so saves and tests keep working. Their comments change to say the option is about AI-to-AI messages.
- **No prompt text that names the human.** The human-only wording names the one side a commander may write to, by label and code, and nothing more.
- **No version bump and no release notes.** Do not edit `package.json`'s version, `README.md`'s version history, or anything under `doc/release-notes/`.
- **Files not to edit:** `src/main/openRouter/consultPromptParts.ts`, `src/renderer/chrome/controlTooltipText.ts`, anything under `.spec/completed/`, and the historical documents named in `AGENTS.md`.
- Do not "improve" code next to a phase's target. Make only the edits listed.

---

## Conventions

These come from `.cursor/rules/` and `AGENTS.md`.

- **Orienting comments (rule 04).** Every new or changed declaration has a JSDoc block:
  - a one-line summary;
  - `Purpose:` (or `Contract:` for types and fields);
  - `When to use:`, `Expected outcome:`, and `Exceptions:`.

  Update every comment whose behavior this plan changes. No generic filler. A file-level block heads every new file, in the style of `src/main/basemap/basemapPartitionExtract.ts`.
- **Logging (rule 02).** A new exported function under `src/main` logs with `logDebug` when it writes or decides, or `logTrace` when it only reads or formats. A caught exception logs with `logError`. A module under `src/shared` or `src/renderer` never imports the main-process logger. **Never log message text.** Log lengths, ids, seat ids, counts, and flags.
  - **One exception:** `basemapPartitionWrite.ts` and `basemapUnpackWorker.ts` (Phases 3 and 4) run inside the worker thread and must not import the logger (Locked Decision A6). They return what happened, and the main-thread caller logs it. Their file comments say so.
- **No plan vocabulary (rule 12)** in code, comments, test names, or `doc/`. Do not write "Phase", "Track A", "Locked Decision", or "warm-up plan" there. "Warm-up" as a plain word for unpacking in advance is fine.
- **Size limits (rule 09).**
  - Each added source or test file stays under 600 lines.
  - An edited file under 600 lines stays under 600. Record every final line count in the Completion Log.
  - **A file already over 600 lines is edited in place only, and its line count must not grow.**
  - **Tests over 600 lines.** If a test in a file over 600 lines fails because of this plan, delete that one test from the big file, add its corrected version to a new sibling test file with the same test name, and record the move.
- **Arguments (rule 10).** Every new function takes one parameter object or at most three parameters. `unpackBasemapPartition` changes to one parameter object in Phase 4 for this reason.
- **Mutability (rule 13).** New fields are `readonly`. New collections that callers receive are `readonly` arrays, `ReadonlySet`, or `ReadonlyMap`. Module-level caches are private `Map`s.
- **Names (rule 14).** New files and functions use camelCase. New types use PascalCase. String-literal unions use snake_case values, as `TalkSilenceReason` does. Use the names this plan gives.
- **Seat ids.** Production code never writes a seat id as a string literal; use `HUMAN_SEAT_ID` and `AI_SEAT_IDS`. Tests take seat ids from the same constants.
- **Reuse (rule 06).**
  - `readSideMessageMode()` and `mayExchangeSideMessages(...)` (Phase 7) are the only main-process readers of who may message whom. `areAiMessagesEnabled()` stays the only reader of the AI-to-AI option itself, and agreements use it directly.
  - `activeHumanSeatId` in `src/shared/observeModeControls.ts` is the only way to find the active human seat.
  - `unpackBasemapPartition` and `unpackBasemapIndexes` stay the only ways to unpack. The worker queue (Phase 4) is private to them.
- **Tests (rule 03).** Test contracts, not private helpers. Copy the structure of the test file next to the one you add. A test that needs a match uses `withSeatedTempGameDb` (`src/main/testSupport/withSeatedTempGameDb.ts`) or `withFourSideMatch` (`src/main/testSupport/withFourSideMatch.ts`). See `humanSideMessages.test.ts` and `sideMessageIpcHandler.test.ts` for how a match with and without a human seat is built. Write each new test before the code it covers, and run it once to see it fail.
- **Env-flag tests.** A test that sets `AGENT_WARS_DISABLE_TALK` restores it in `finally`, as `aiMessagesGate.test.ts` does.
- **Docs.** Phase 12 updates `doc/`. Do not edit docs earlier.

### Prompt Formatting

Every prompt text this plan adds or changes stays readable for humans and agents:

- **Headings nest.** No new heading is added by this plan.
- **Blank lines.** Never two blank lines in a row, and no blank line at the start or end of a block.
- **Tests.** Each wording test in Phase 10 also asserts that the built prompt contains no `\n\n\n`.

### Words Used in This Plan

| Word | Meaning |
| --- | --- |
| AI-to-AI on | `areAiMessagesEnabled()` is true: the env flag is not set, and the stored option is on or missing |
| AI-to-AI off | The opposite of AI-to-AI on |
| active human | `activeHumanSeatId(roster)` is not null |
| observer | The match is loaded and there is no active human |
| mode | The value of `readSideMessageMode()`: `all`, `human_only`, or `off` |
| partner | A seat this commander may exchange messages with: `mayExchangeSideMessages(own, other)` is true |
| tile job | An unpack a tile request or a battle prefetch is waiting on (priority `now`) |
| warm-up job | An unpack started in advance (priority `background`) |

---

## Locked Decisions

### Track A

**A1. What is cached, and for how long.** Packs on disk are treated as unchanging while the app runs. After regenerating a pack, restart the app. Every cache lives for the whole process and is keyed by absolute paths, so a test that uses a different fixture folder gets fresh entries without any reset hook.

| Cached value | Where | Key | Stored on a miss? |
| --- | --- | --- | --- |
| Basemap root | `resolveBasemapRoot` | the `pathCandidates(...)` list joined with `\u0000` | yes, including null |
| Global pack directory | `globalPackDirectory` | the root | yes, including null |
| Regional pack directory | `regionalPackDirectory` | root + `\u0000` + map id | yes, including null |
| Known map ids | `knownBasemapMapIds` | the root | yes |
| Parsed manifest | `readBasemapManifest` | the pack directory | **no** (a corrupt manifest throws on every request, as today) |
| Partition lookup | new `readPartitionIndexLookup` | the index file path | yes, including null (no index file) |
| Partition known current | `basemapPartitionExtract.ts` (Phase 4) | the destination folder | yes; value is the sha256 |
| Shaded tile bytes | new `basemapTileByteCache.ts` (Phase 2) | the tile file path | yes; least recently used is evicted |

`resolveBasemapRoot` still calls `pathCandidates` on every call (no file access, so it is cheap). It only skips `selectBasemapRoot` when the candidate list is the one it saw last.

**A2. The partition lookup.** `readPartitionIndexLookup(indexDirectory, partitionKey)` returns `BasemapPartitionLookup | null`, where `BasemapPartitionLookup` is `{ readonly flat: ReadonlySet<string>; readonly shaded: ReadonlySet<string> }`. It is built from `readPartitionIndex`, which stays as it is. `serveTile` uses `.has(tileKey)` instead of `.includes(tileKey)`.

**A3. The shaded-tile byte cache.**

- Module `src/main/basemap/basemapTileByteCache.ts`. It exports the class `TileByteCache` with `constructor(maxBytes: number)`, `get(key): Uint8Array | undefined`, `set(key, bytes): void`, and the getters `totalBytes` and `size`.
- It evicts the least recently used entry until `totalBytes <= maxBytes`. A `Map` in insertion order does this: `get` deletes and re-inserts.
- An entry larger than `maxBytes` is not stored.
- One shared instance, `SHADED_TILE_BYTES`, uses `BASEMAP_TILE_BYTE_CACHE_MAX_BYTES = 32 * 1024 * 1024`. Shaded tiles average about 2 KB, so this holds over ten thousand tiles.
- On a miss, `serveTile` reads the tile with `await fs.promises.readFile(tilePath)`, not `readFileSync`. A missing file (`ENOENT`) logs the existing `serveTile: shaded tile missing` error and returns 404. Any other read error propagates, so the protocol handler logs it and returns 404.

**A4. One worker, one job at a time, two priorities.**

- Module `src/main/basemap/basemapUnpackQueue.ts` owns one `Worker`, created lazily on the first job from `basemapUnpackWorkerPath(__dirname)` (A7).
- **Keeping the process alive.** Call `worker.ref()` when a job is posted to it, and `worker.unref()` when the queue is empty after a job finishes. A running job must keep the process alive: an awaited job on an unref'd worker lets a test process exit before the job answers. An idle worker must not keep it alive, so test processes and the app can exit.
- **`runPartitionWrite({ lock, request, priority })`** returns `Promise<PartitionWriteResult>`. `priority` is `'now' | 'background'` (type `BasemapUnpackPriority`).
- **The lock** is `${destination}\u0000${sha256}`, where `destination` is `path.join(request.parentDirectory, request.folderName)`. Callers build it with the exported `partitionWriteLock(request)`, so a lock never mixes two user-data folders or two hashes.
- **Deduplication.** A job whose `lock` is already queued or running returns the same promise. If the earlier job is queued as `background` and the new one is `now`, the queued job moves to the end of the `now` queue. A running job is never interrupted.
- **One failure, one rejection.** The worker can emit both `error` and `exit` for one failure. Reject the running job on the first of them only.
- **Order.** When the worker is idle, it takes the oldest `now` job. If there is none, it takes the oldest `background` job.
- **A failed job** (the worker posts `{ ok: false, error }`) rejects with `new Error(error)`. The next job still runs.
- **A dead worker.** If the worker emits `error` or `exit` while a job runs, that job rejects, the worker reference is dropped, and the next job creates a new worker.
- **Fallback.** If `new Worker(...)` throws, log it once with `logError`. Set `workerUnavailable = true` for the rest of the process. Run this job and every later job inline with `writePartitionFromZip`, still one at a time and in priority order. Tiles then appear as slowly as before this plan, but they still appear.
- **Test hooks (exported):** `setBasemapUnpackWorkerDisabledForTests(disabled: boolean)` forces the inline path. `terminateBasemapUnpackWorkerForTests(): Promise<void>` terminates an idle worker so the next job must create a new one.
- The `IN_FLIGHT` map in `basemapPartitionExtract.ts` is removed, because the queue now deduplicates.

**A5. What `unpackBasemapPartition` and `unpackBasemapIndexes` do (Phase 4).**

- New signatures:
  - `unpackBasemapPartition({ mapId, partitionKey, zipPath, sha256, priority, counter? })`. `priority` defaults to `'now'` when omitted.
  - `unpackBasemapIndexes({ mapId, zipPath, sha256, priority, counter? })`, also defaulting to `'now'`.
- Path checks (`refusePathPart`) and the user-data lookup still run on the main thread before anything is queued.
- **The in-memory ready cache.** If `KNOWN_CURRENT.get(destination) === sha256`, return `destination` at once, with no disk access and no job. Otherwise queue the job with `partitionWriteLock(request)`. When it resolves, set `KNOWN_CURRENT.set(destination, sha256)` and, if `result.wrote`, increment `counter.count`. Log with `logDebug` (map id, folder name, `wrote`, member count, elapsed ms). A rejected job logs with `logError` and rethrows, as `writePartition` does today.
- The worker still checks the ready file on disk first, as `writePartition` does today, and returns `wrote: false` when it already holds the sha256.

**A6. The worker-safe writer.** `src/main/basemap/basemapPartitionWrite.ts` holds the body of today's `writePartition` and `publishExtract`, unchanged in behavior. It exports:

- `interface PartitionWriteRequest { readonly zipPath: string; readonly parentDirectory: string; readonly folderName: string; readonly sha256: string; readonly readyName: string }`;
- `interface PartitionWriteResult { readonly destination: string; readonly wrote: boolean; readonly memberCount: number }`;
- `writePartitionFromZip(request: PartitionWriteRequest): PartitionWriteResult`, which throws on any failure after removing its temp folder, as today.

It imports **only** `fs`, `path`, and `fflate`, nothing from this repo. `basemapUnpackWorker.ts` imports **only** `worker_threads` and `./basemapPartitionWrite`. A test enforces both (Phase 6). Anything else would break the packaged worker (A7).

**A7. Packaging the worker.**

- `basemapUnpackWorkerPath(moduleDirectory: string): string` returns `path.join(moduleDirectory, 'basemapUnpackWorker.js')`, with the path segment exactly `app.asar` replaced by `app.asar.unpacked`. The match uses the same segment rule as `isInsideAppAsar` in `basemapPackRead.ts`, so `app.asar.unpacked` is never changed again.
- There are two electron-builder configs: `electron-builder.config.cjs` (local and release builds) and `electron-builder.ci.cjs` (CI). Both call `buildElectronBuilderConfig`, so the setting goes there, once, and every build gets it.
- `scripts/electronBuilderBaseConfig.cjs` defines and exports this constant. **Exact**:

  ```js
  const BASEMAP_WORKER_ASAR_UNPACK = [
    'dist/main/basemap/basemapUnpackWorker.js',
    'dist/main/basemap/basemapPartitionWrite.js',
    'node_modules/fflate/**/*',
  ];
  ```

  `buildElectronBuilderConfig` always sets `asarUnpack: BASEMAP_WORKER_ASAR_UNPACK` in the object it returns, beside `files`. Neither config file changes.

**A8. Warm-up.**

- Module `src/main/basemap/basemapWarmup.ts` exports `startBasemapWarmup(mapId: string): Promise<BasemapWarmupSummary>`. The summary is `{ readonly mapId: string; readonly partitionCount: number; readonly failedCount: number }`.
- It resolves the pack directory: `globalPackDirectory()` for `global`, otherwise `regionalPackDirectory(mapId)`. With no pack it resolves `{ mapId, partitionCount: 0, failedCount: 0 }` and logs with `logDebug`.
- **Once per pack per process.** A second call with the same pack directory returns the first call's promise.
- It reads the manifest, unpacks the indexes with priority `background`, then **awaits each partition in turn**, in sorted key order, skipping partitions whose `zip` is null. Each unpack uses priority `background`. Awaiting each one keeps at most one warm-up job queued, so a tile job waits for at most one warm-up job.
- A failed partition logs with `logError` (map id, key) and the warm-up continues. A failed manifest read logs and resolves with `partitionCount: 0`.
- At the end it logs with `logInfo`: map id, partition count, failed count, elapsed ms.
- **Triggers:**
  - `main.ts`, directly after the `protocol.handle('agentwars-basemap', ...)` line: `void startBasemapWarmup('global').catch((err) => logError('main basemap warm-up failed', err));`
  - `nativeZoomForMap` in `basemapIpc.ts`: when `regionalPackDirectory(mapId)` finds a pack, also call `void startBasemapWarmup(mapId).catch(...)` before returning `{ nativeZoom: 9 }`.
- Battle prefetch (`startBasemapPrefetch`) uses priority `now`.
- Test hook: `resetBasemapWarmupForTests()` clears the once-per-pack map.

### Track B

**B1. The three modes.** A pure rule in `src/shared/sideMessageMode.ts`:

```ts
export type SideMessageMode = 'all' | 'human_only' | 'off';
export function sideMessageModeFor(input: {
  readonly talkDisabledByEnv: boolean;
  readonly aiToAiMessages: boolean;
  readonly humanSeatActive: boolean;
}): SideMessageMode;
```

1. `talkDisabledByEnv` → `off`.
2. Else `aiToAiMessages` → `all`.
3. Else `humanSeatActive` → `human_only`.
4. Else → `off`.

Also in that file:

- `seatsMayExchangeMessages(input: { readonly mode: SideMessageMode; readonly firstSeatId: string; readonly secondSeatId: string; readonly activeHumanSeatId: string | null }): boolean`.
  - False when the two ids are equal, or the mode is `off`.
  - True in `all`.
  - In `human_only`, true only when `activeHumanSeatId` is not null and equals one of the two ids.
- `chatMessagingAvailable(input: { readonly aiToAiMessages: boolean; readonly humanSeatActive: boolean }): boolean` returns `aiToAiMessages || humanSeatActive`.

**B2. The main-process wrapper.** `src/main/sideMessages/sideMessageModeGate.ts` exports:

- `isHumanMessagingEnabled(): boolean`: true unless `AGENT_WARS_DISABLE_TALK` is set.
- `readActiveHumanSeatId(): string | null`: `activeHumanSeatId(readSeatRoster(gameDbOps))`, or null when no database is open or the read throws (log that with `logError`).
- `readSideMessageMode(): SideMessageMode`: `sideMessageModeFor({ talkDisabledByEnv: !isHumanMessagingEnabled(), aiToAiMessages: areAiMessagesEnabled(), humanSeatActive: readActiveHumanSeatId() !== null })`. With no database open this is `all`, which keeps today's behavior for prompt tests that run without a database.
- `mayExchangeSideMessages(firstSeatId: string, secondSeatId: string): boolean`: `seatsMayExchangeMessages` with the current mode and active human.

All four log with `logTrace`.

**B3. AI-to-AI off means all of this, and nothing else changes:**

- the talk round opens whenever the mode is not `off`;
- an AI commander's addressable seats are only its partners. In `human_only` that is the human, or nobody in a battle against another AI (then `requestTalk` stays silent with `no_recipients` and calls no model);
- every agreement gate is false, exactly as in 3.9.0, because the gates read `areAiMessagesEnabled()` directly;
- the talk prompt offers no agreement kind (`agreementKinds: []`), so its system text carries the existing unavailable-deals bullet, and the reply schema has no agreements field;
- threads in every prompt show only partners. A non-partner side keeps its record line, but its stance, reason, trust, and threat are not shown;
- unread messages from partners count toward consults;
- `persistTalkRound` stores only messages and stances between partners, and stores agreements and limit notes only when AI-to-AI is on;
- earlier AI-to-AI messages and stances are kept untouched in the database.

**B4. Human messaging.**

- `stageHumanSideMessage` and `sendStagedHumanSideMessages` are refused only when `isHumanMessagingEnabled()` is false. Their other checks (no human seat, bad recipient, blank text) stay.
- The refusal constant `SIDE_MESSAGE_AI_MESSAGES_OFF` is renamed `SIDE_MESSAGES_TURNED_OFF`. Its text, **Exact**: `Messages are turned off.`
- `canSend` in `buildSideMessageThreadSnapshot` is `viewerSeatId !== null && recipientSeatIds.length > 0 && isHumanMessagingEnabled()`.
- `writeMatchOptions` no longer deletes staged drafts when AI-to-AI turns off. `deleteStagedSideMessages` is deleted, with its tests.
- When AI-to-AI turns back on, only messages between two AI seats are marked seen. `markSentSideMessagesSeen` becomes `markAiToAiSideMessagesSeen`. Its SQL, **Exact**:

  ```sql
  UPDATE side_messages SET seen_by_recipient = 1 WHERE status = 'sent' AND seen_by_recipient = 0 AND from_seat_id <> ? AND to_seat_id <> ?
  ```

  It is run with `[HUMAN_SEAT_ID, HUMAN_SEAT_ID]`. A human message still waiting for its commander stays unread, so it still causes a consult.

**B5. Battle talk.** New `src/main/openRouter/talk/battleTalkGate.ts` exports `isBattleTalkEnabled(): boolean`:

- `all` → true;
- `off` → false;
- `human_only` → true only when `getActiveTacticalBattleSnapshotRef()` is not null and the active human seat is its `leadPartyId` or `opposingPartyId`.

`buildTacticalContextCoaching` keeps `talkStageEnabled: isTalkStageEnabled()` for the message rule block, because the Messages section can still show the human thread in any battle. Its `battleTruce` and the `exitBattleBullet` argument use `isBattleTalkEnabled()`. In `ordersMessagesBlock.ts`, `battleOrdersTruceText` returns null unless `mayExchangeSideMessages(seatId, opponentSeatId)`.

**B6. `isTalkStageEnabled()`** returns `readSideMessageMode() !== 'off'`. In `sideAgreementGate.ts`, the `isTalkStageEnabled()` calls in `sideAgreementsEnabled` and `sideAgreementsShownInBattle` become `areAiMessagesEnabled()`, and the import from `./commanderPoolRounds` is removed. `holdAutomaticFireAgainstWording` changes as B6a says.

**B6a. The hold-fire wording has two separate answers.** `HoldAutomaticFireAgainstWording` (`promptSpec/holdAutomaticFireAgainstRuleText.ts`) has a field `aiMessagesOn` that today decides two things:

- which section the orders system prompt says shows the stored list (`Messages` or `Side Records`);
- through `holdFirePromisesAllowed`, whether commanders may be asked to promise to hold fire.

In `human_only` those differ. The orders prompt has a Messages section, but no agreement can be made. So:

- rename the field `aiMessagesOn` to `messagesSectionShown`, and keep its meaning: true shows `SECTION_TITLE_MESSAGES`, false shows `SECTION_TITLE_SIDE_RECORDS`;
- rename `holdFirePromisesAllowed`'s first parameter from `aiMessagesOn` to `aiToAiMessagesOn`. Its logic does not change;
- `holdAutomaticFireAgainstWording()` returns `{ messagesSectionShown: readSideMessageMode() !== 'off', promisesAllowed: holdFirePromisesAllowed(areAiMessagesEnabled(), kinds) }`.

The section named then always matches what `buildOrdersMessagesBlock` writes. That function writes Side Records exactly when the mode is `off`.

**B7. Prompt wording in `human_only`.** Everything else is unchanged.

- **Talk system text.** `buildTalkSystemText`'s options gain `messagePartner?: { readonly label: string; readonly code: string }`. When present, the first bullet of `What you may do in this step:` is, **Exact**:

  `Send one short message to ${label} (${code}). In this match, that is the only side you can exchange messages with. A message is one or two sentences, at most ${SIDE_MESSAGE_MAX_CHARS} characters. Longer text is cut off.`

  `readTalkPromptInput` sets `input.messagePartner` to that seat's `{ label: homeRegion, code: playerIdCodeFor(seatId) }` when the mode is `human_only` and `addressableSeatIds.length === 1`. Otherwise it sets null. `requestTalk` passes `messagePartner: prepared.input.messagePartner ?? undefined`.
- **Orders Messages section.** When the mode is `human_only` and the human's side is in `sides` (found by `playerIdCodeFor(HUMAN_SEAT_ID)`), the intro sentence is, **Exact**:

  `These are the most recent messages between you and ${label} (${code}), the only side you exchange messages with in this match. Lines marked (new) arrived since your last orders.`
- **Orders message rule block.** `sideMessageRuleBlock` gains `onePartner?: boolean`. When true, its first line under `- Messages from other sides:` is, **Exact**:

  `The Messages section of the situation shows the recent messages between you and the one side you can exchange messages with.`

  Both coaching builders pass `onePartner: readSideMessageMode() === 'human_only'`.

**B8. The screen.**

- `chatPanelShouldShow`'s input `aiMessages` is replaced by `messagingAvailable: boolean`. `syncChatPanelVisibility` passes `chatMessagingAvailable({ aiToAiMessages: S.gameState?.aiMessages !== false, humanSeatActive: activeHumanSeatId(S.gameState?.seats ?? []) !== null })`. An observer still sees the panel, read-only, when AI-to-AI is on.
- **Checkbox label, Exact:** `AI-to-AI messages`
- **Checkbox tooltip, Exact:** `Leave this checked to let AI commanders send messages to each other and make agreements. Uncheck it and they can still exchange messages with you, but not with each other, and no one can make agreements. You can change this during a match.`
- **Agreement-dropdown tooltip while unchecked** (`AGREEMENTS_NEED_AI_MESSAGES_TOOLTIP`), **Exact:** `Agreements need AI-to-AI messages. Check AI-to-AI messages to use them.`
- **Game Options button tooltip, Exact:** `Nickname, victory rule, turn limit, AI-only battles, beat limit, bonuses, agreements, fog of war, Sight cues, AI-to-AI messages, and Auto-start AI.`
- **Validation reason in `matchOptionsWrite.ts`, Exact:** `The AI-to-AI messages choice must be on or off.`

---

## Phase 0 — Baseline

### Steps

1. Run `git status`. It must be clean, or hold only this plan file. Otherwise stop and tell the user.
2. Run `npm run rebuild:native:node` (see Native Module).
3. Run `npm run build:main`, `npm run lint`, `npm run check:circular`, `npm run naming:check`, and `npm run check:renderer-types`. Record each result. A failure here is the baseline, not yours to fix.
4. Run every test file named in any **Tests to Run** list below that already exists. Record which pass. A test that fails here is baseline.
5. Write the Tile Timing Script, Exact, to `$env:TEMP\aw-maps-messages\tileTiming.cjs`. Run it once and record the three numbers as the baseline.
6. Record in the Phase 0 Inventory: the line counts of every file named in this plan's **Edits** lists, and every `.ts` file under `src` (outside `.test.ts`) that contains `areAiMessagesEnabled`, `isTalkStageEnabled`, `unpackBasemapPartition`, or `unpackBasemapIndexes`.

### Verification

Phase 0 changes no file in the repo.

---

## Phase 1 — Cache the Pack Lookups

**Edits:** `src/main/basemap/basemapPackRead.ts`, `src/main/basemap/basemapTileResolve.ts`
**Adds:** `src/main/basemap/basemapPackRead.test.ts`

### Steps

1. In `basemapPackRead.ts`, add private module-level caches per A1, and use them in `resolveBasemapRoot`, `globalPackDirectory`, `regionalPackDirectory`, `knownBasemapMapIds`, and `readBasemapManifest`.
   - `regionalPackDirectory` still rejects an id that fails `/^[a-z0-9_]+$/` **before** it looks at the cache, and does not cache that rejection.
   - `knownBasemapMapIds` returns the same frozen array on every call for one root (`Object.freeze`).
   - `readBasemapManifest` stores the parsed manifest only after `parseManifest` succeeds.
2. Add `BasemapPartitionLookup` (an interface, in `basemapPackRead.ts` beside the readers) and `readPartitionIndexLookup(indexDirectory, partitionKey)` per A2. Cache it by `path.join(indexDirectory, `${partitionKey}.json`)`. Keep `readPartitionIndex` unchanged.
3. In `basemapTileResolve.ts`, `serveTile` uses `readPartitionIndexLookup` and `.has(tileKey)`. The order of checks stays: unlisted → water; flat → land; else shaded.
4. Update the comments of every changed function, and the file comment of `basemapPackRead.ts`. They say the value is read once per process and that a pack changed on disk needs a restart. Change the `readBasemapManifest` comment "On each tile request that has chosen a pack. The file is small." to say it is parsed once per pack.

### Tests

Add `basemapPackRead.test.ts`, named for the module it covers, as the naming contract requires. Copy `writeFixture` from `basemapPack.test.ts` into it (a test file may not import another test file). Wrap the tests in `describe('basemap pack read', { concurrency: 1 }, ...)`. Each test removes its folder and clears both test overrides at the end, as the existing tests do.

1. `a second request is served after the manifest zip is deleted`. Resolve `global/0/0/0`, `global/4/8/5`, and `global/4/1/1` once. Delete `basemap_pack.json.zip` from the fixture pack. Resolve all three again: same status and same bytes as before.
2. `a different fixture root is not served from another root's cache`. Write fixture A and resolve `global/4/8/5` (land `[9,9,9]`). Write fixture B, but change its `land.webp` to `[7,7,7]` before resolving. Resolving `global/4/8/5` now returns `[7,7,7]`.
3. `a corrupt manifest is not cached`. Write a fixture and overwrite `basemap_pack.json.zip` with the bytes `[1,2,3]`. `readBasemapManifest(pack)` throws twice in a row. Write a valid manifest zip back (re-run the fixture's manifest step). `readBasemapManifest(pack).schema` is 1.

### Tests to Run

- `node dist/main/basemap/basemapPackRead.test.js`
- `node dist/main/basemap/basemapPack.test.js`
- `node dist/main/basemap/basemapPrefetch.test.js`
- `node dist/main/basemap/basemapVectorRead.test.js` (`basemapVectorRead.ts` also calls `resolveBasemapRoot`)
- `node dist/main/basemapRasterCatalog.test.js`

### Verification

All named tests pass. Record the line counts of the two edited files.

---

## Phase 2 — Read Shaded Tiles Without Blocking, and Keep Them in Memory

**Edits:** `src/main/basemap/basemapTileResolve.ts`
**Adds:** `src/main/basemap/basemapTileByteCache.ts`, `src/main/basemap/basemapTileByteCache.test.ts`

### Steps

1. Add `basemapTileByteCache.ts` with `TileByteCache`, `BASEMAP_TILE_BYTE_CACHE_MAX_BYTES`, and the shared `SHADED_TILE_BYTES` instance per A3. `set` and eviction log with `logTrace` (key length is enough; never log bytes).
2. In `serveTile`, after the partition unpack:
   1. look up `SHADED_TILE_BYTES.get(tilePath)`. On a hit, return it;
   2. otherwise `await fs.promises.readFile(tilePath)`, store a `Uint8Array` copy in the cache, and return it;
   3. on `ENOENT`, log and return 404, as today. Remove the `fs.existsSync(tilePath)` call.
3. Update `serveTile`'s and `resolveBasemapTile`'s comments.

### Tests

`basemapTileByteCache.test.ts`:

1. `the least recently read entry is evicted first`. Use a cache of 10 bytes. Set `a` (4 bytes), `b` (4 bytes), get `a`, set `c` (4 bytes). Then `b` is gone, `a` and `c` remain, and `totalBytes` is 8.
2. `an entry larger than the cap is not stored`. With a 10-byte cache, set 11 bytes: `size` is 0.
3. `a shaded tile is served from memory after its file is deleted`. Use the fixture pattern from `basemapPack.test.ts`. Resolve `global/0/0/0`, delete `<userData>/generated-basemap/global/z0_x0_y0/0/0/0.webp`, resolve again: status 200, bytes `[1,2,3,4]`.

### Tests to Run

- `node dist/main/basemap/basemapTileByteCache.test.js`
- `node dist/main/basemap/basemapPackRead.test.js`
- `node dist/main/basemap/basemapPack.test.js`

### Verification

All named tests pass. Run the Tile Timing Script with a new user-data folder. **warm ms per tile must be below 1.0.** Record all three numbers. If warm time is not below 1.0, find which call is still slow before going on. Time each function as the Evidence section did, with a temporary script outside the repo. Record the finding in the Completion Log.

---

## Phase 3 — Move the Partition Writer Into a Worker-Safe Module

Behavior does not change. Everything still runs on the main thread.

**Edits:** `src/main/basemap/basemapPartitionExtract.ts`
**Adds:** `src/main/basemap/basemapPartitionWrite.ts`, `src/main/basemap/basemapPartitionWrite.test.ts`

### Steps

1. Add `basemapPartitionWrite.ts` per A6. Move into it the body of `writePartition` from the ready-file check on, and all of `publishExtract`, unchanged except:
   - it takes `PartitionWriteRequest` instead of resolving the user-data root (the caller passes `parentDirectory`);
   - it returns `PartitionWriteResult`; `memberCount` is the number of zip members written, or 0 when the ready file was current;
   - it has no logging. Its file comment says it runs inside the unpack worker, that it imports only `fs`, `path`, and `fflate`, and that its callers log;
   - the member-name safety check is kept exactly.
2. In `basemapPartitionExtract.ts`, `writePartition` keeps resolving the user-data root and logging. It calls `writePartitionFromZip`, then increments `counter.count` when `result.wrote`. It logs `logTrace('… unpack: current', …)` when `!result.wrote`, and catches and logs errors as today before rethrowing.

### Tests

`basemapPartitionWrite.test.ts`. Build a zip with `zipSync` in a temp folder.

1. `a zip is written with its ready file, and a current ready file skips the write`. The first call returns `wrote: true` and `memberCount` equal to the member count, and every member file exists. The second call with the same sha256 returns `wrote: false` and `memberCount: 0`.
2. `a member with a parent segment is refused and leaves no temp folder`. Zip a member named `../escape.webp`. The call throws, and neither `.<folder>.extracting` nor `<parent>/../escape.webp` exists.
3. `a changed sha256 replaces the folder`. Write once, write again with a different sha256 and a zip with a different member. The old member is gone, the new one exists, and the ready file holds the new hash.

### Tests to Run

- `node dist/main/basemap/basemapPartitionWrite.test.js`
- `node dist/main/basemap/basemapPack.test.js`
- `node dist/main/basemap/basemapPackRead.test.js`

### Verification

All named tests pass. `basemapPartitionWrite.ts` has no `import` other than `fs`, `path`, and `fflate`.

---

## Phase 4 — Unpack in a Worker Thread

**Edits:** `src/main/basemap/basemapPartitionExtract.ts`, `src/main/basemap/basemapTileResolve.ts`, `src/main/basemap/basemapPrefetch.ts`, `src/main/basemap/basemapPack.test.ts`
**Adds:** `src/main/basemap/basemapUnpackWorker.ts`, `src/main/basemap/basemapUnpackQueue.ts`, `src/main/basemap/basemapUnpackQueue.test.ts`

### Steps

1. Add `basemapUnpackWorker.ts`. Its file comment says it is the worker thread's entry and imports only `worker_threads` and `./basemapPartitionWrite`.

   ```ts
   import { parentPort } from 'worker_threads';
   import { writePartitionFromZip, type PartitionWriteRequest } from './basemapPartitionWrite';

   parentPort?.on('message', (message: { readonly jobId: number; readonly request: PartitionWriteRequest }) => {
     try {
       const result = writePartitionFromZip(message.request);
       parentPort?.postMessage({ jobId: message.jobId, ok: true, result });
     } catch (err) {
       parentPort?.postMessage({ jobId: message.jobId, ok: false, error: err instanceof Error ? err.message : String(err) });
     }
   });
   ```

2. Add `basemapUnpackQueue.ts` per A4 and A7. It exports:
   - `BasemapUnpackPriority`, `runPartitionWrite`, `partitionWriteLock`, `basemapUnpackWorkerPath`;
   - `setBasemapUnpackWorkerDisabledForTests`, `terminateBasemapUnpackWorkerForTests`.

   Keep the queue state in one private object: the worker, the running job, the `now` and `background` arrays, and the map from lock to job. Every function that changes that state is short and named for what it does (`enqueueJob`, `startNextJob`, `finishRunningJob`, `failRunningJob`). Log enqueue, start, finish, and failure with `logDebug`: lock, priority, queue lengths, elapsed ms.
3. In `basemapPartitionExtract.ts`, per A5:
   - change both exported functions to one parameter object;
   - remove `IN_FLIGHT`, `unpackPartitionNow`, and `writePartition`;
   - add the private `KNOWN_CURRENT` map;
   - route every write through `runPartitionWrite`, with `lock: partitionWriteLock(request)` (A4). The old `${mapId}/${partitionKey}` lock string goes away;
   - update the file comment: the zip is inflated and written in a worker thread, tile requests come first, and a partition known to be current in this process is not checked on disk again.
4. Update the callers: `serveTile` (`priority: 'now'`, for both the indexes and the partition), `startBasemapPrefetch` (`priority: 'now'`), and the four `unpackBasemapPartition` calls in `basemapPack.test.ts` (keep each test's meaning; the counter goes in the object).

### Tests

`basemapUnpackQueue.test.ts`, inside `describe('basemap unpack queue', { concurrency: 1 }, ...)`. Build zips with `zipSync` in a temp folder. Every test calls `setBasemapUnpackWorkerDisabledForTests(false)` at the end.

1. `a job runs in the worker and writes the partition`. Its result matches what `writePartitionFromZip` returns for the same zip.
2. `a tile job runs before queued warm-up jobs`. Queue background jobs `b1`, `b2`, `b3` (three different zips and locks), then a `now` job `n1`, without awaiting. Push each label into an array when its promise resolves. The order is `b1, n1, b2, b3`. `b1` started at once because the worker was idle.
3. `a repeated lock shares one job, and a tile request promotes a queued warm-up job`. Queue background `b1`, `b2`, and `b3`. Then queue a `now` job with `b3`'s lock and request. The two `b3` promises are the same promise (`strictEqual`). The order is `b1, b3, b2`, which shows `b3` moved ahead of `b2`.
4. `a failed job rejects and the next job still runs`. A job whose `zipPath` does not exist rejects. The next valid job resolves.
5. `a terminated worker is replaced on the next job`. Run one job, call `terminateBasemapUnpackWorkerForTests()`, run another: it resolves.
6. `with the worker disabled, jobs run inline with the same result`.
7. `the worker path moves out of app.asar only`. Check these inputs:
   - `path.join('C:', 'app', 'resources', 'app.asar', 'dist', 'main', 'basemap')` becomes the same path with `app.asar.unpacked`;
   - a path that already contains `app.asar.unpacked` is unchanged;
   - a dev path with no `app.asar` is unchanged.
8. `a partition known to be current is not checked on disk again`. Use the fixture from `basemapPack.test.ts`. Unpack with a counter, delete `partition.ready`, and unpack again with the same sha256: the counter is still 1, and `partition.ready` does not exist again.

### Tests to Run

- `node dist/main/basemap/basemapUnpackQueue.test.js`
- `node dist/main/basemap/basemapPartitionWrite.test.js`
- `node dist/main/basemap/basemapPack.test.js`
- `node dist/main/basemap/basemapPackRead.test.js`
- `node dist/main/basemap/basemapTileByteCache.test.js`
- `node dist/main/basemap/basemapPrefetch.test.js`

### Verification

All named tests pass, and each test process exits by itself. If a test process hangs after its tests pass, the worker is not `unref()`'d when the queue empties. If a test fails with a pending promise that never settles, the worker is not `ref()`'d while a job runs. Fix either before going on (A4).

Run the Tile Timing Script with a new user-data folder:

- **cold max event-loop delay must be below 100 ms.** It was about the full cold time before.
- **cold ms** may stay about the same, because the work still has to be done, just off the main thread.
- **warm ms per tile must still be below 1.0.**

Record all three.

---

## Phase 5 — Warm Up the Global Pack and the Current Region

**Edits:** `src/main/main.ts`, `src/main/basemap/basemapIpc.ts`
**Adds:** `src/main/basemap/basemapWarmup.ts`, `src/main/basemap/basemapWarmup.test.ts`

### Steps

1. Add `basemapWarmup.ts` per A8. Key the once-per-pack map by the pack directory.
2. In `main.ts`, add the global trigger per A8 and its import. Keep `main.ts` under 600 lines.
3. In `basemapIpc.ts`, add the regional trigger per A8 inside `nativeZoomForMap`. Update its comment: asking for the native zoom of a regional map also starts unpacking that region in the background, once per run.

### Tests

`basemapWarmup.test.ts`. Build a global fixture with **three** partitions (`z0_x0_y0`, `z0_x1_y0` with zips; `z3_x0_y0` with `zip: null`), and a regional fixture `regions/test_region` with two partitions. Follow `basemapPack.test.ts` for the manifest layout. Call `resetBasemapWarmupForTests()` at the start of each test.

1. `the global warm-up unpacks every partition that has a zip`. The summary is `{ mapId: 'global', partitionCount: 2, failedCount: 0 }`. Both folders have `partition.ready`, and `indexes/indexes.ready` exists.
2. `a second warm-up of the same pack returns the first one's result`. Both promises are the same (`strictEqual`).
3. `a region warm-up unpacks that region only`. The summary for `test_region` has `partitionCount: 2`. No global partition folder exists.
4. `a missing zip is counted as failed and the rest still unpack`. Delete one partition's zip before warming: `failedCount: 1`, and the other partition is unpacked.
5. `a map with no pack resolves with nothing to do`. `startBasemapWarmup('no_such_region')` resolves to `partitionCount: 0`.

The two trigger lines in `main.ts` and `nativeZoomForMap` only hand off to `startBasemapWarmup`, so they get no test of their own (rule 03). The Manual Checklist covers them.

### Tests to Run

- `node dist/main/basemap/basemapWarmup.test.js`
- `node dist/main/basemap/basemapUnpackQueue.test.js`
- `node dist/main/basemap/basemapPack.test.js`

### Verification

All named tests pass. `main.ts` stays under 600 lines.

---

## Phase 6 — Package the Worker

**Edits:** `scripts/electronBuilderBaseConfig.cjs`, `scripts/electron-builder-config.test.cjs`
**Adds:** `src/main/basemap/basemapUnpackWorker.test.ts`

### Steps

1. In `scripts/electronBuilderBaseConfig.cjs`, add the Exact `BASEMAP_WORKER_ASAR_UNPACK` constant from A7 with a comment. The comment says why: the unpack worker runs as a plain file, and it and its one dependency must sit outside `app.asar`. Set `asarUnpack: BASEMAP_WORKER_ASAR_UNPACK` in the object `buildElectronBuilderConfig` returns, and add the constant to `module.exports`.
2. In `scripts/electron-builder-config.test.cjs`, add a contract function in the style of the existing ones (for example `testGeneratedTerrainResourcesContract`). It asserts that `buildConfig.asarUnpack` and `ciBuildConfig.asarUnpack` both `deepStrictEqual` `BASEMAP_WORKER_ASAR_UNPACK`. Call it wherever the file calls its other contract functions.

### Tests

`basemapUnpackWorker.test.ts` covers the module `basemapUnpackWorker.ts`. It reads the **compiled** files next to it: `path.join(__dirname, 'basemapPartitionWrite.js')` and `path.join(__dirname, 'basemapUnpackWorker.js')`. It collects every `require("…")` argument with the regex `/require\("([^"]+)"\)/g`.

1. `the partition writer loads only fs, path, and fflate`. The set is exactly `{ 'fs', 'path', 'fflate' }`.
2. `the worker entry loads only worker_threads and the partition writer`. The set is exactly `{ 'worker_threads', './basemapPartitionWrite' }`.

Each test's message names A7's reason in plain words: the worker runs from `app.asar.unpacked`, so it cannot load other app modules.

### Tests to Run

- `node dist/main/basemap/basemapUnpackWorker.test.js`
- `node scripts/electron-builder-config.test.cjs`

### Verification

Both named tests pass. Then run, **Exact**:

```powershell
node -e "console.log(JSON.stringify(require('./electron-builder.config.cjs').asarUnpack)); console.log(JSON.stringify(require('./electron-builder.ci.cjs').asarUnpack))"
```

Both lines print the three entries from A7. Do **not** run `npm run dist` or any packaging script. The user does that (Manual Checklist).

---

## Phase 7 — The Message Mode Rules

**Edits:** none
**Adds:** `src/shared/sideMessageMode.ts`, `src/shared/sideMessageMode.test.ts`, `src/main/sideMessages/sideMessageModeGate.ts`, `src/main/sideMessages/sideMessageModeGate.test.ts`

### Steps

1. Add the shared rule per B1. It imports nothing from `src/main` and does not log.
2. Add the main wrapper per B2. It imports `isEnvFlagEnabled` (`../envFlag`), `areAiMessagesEnabled` (`./aiMessagesGate`), `gameDbOps` and `hasDbHandle` (`../gameDb/dbConnection`), `readSeatRoster` (`../gameDb/seatRosterStore`), `activeHumanSeatId` (`../../shared/observeModeControls`), and the shared rule.

### Tests

`src/shared/sideMessageMode.test.ts`. All eight combinations of `sideMessageModeFor`, in one table-driven test. Then:

- `seatsMayExchangeMessages` in each mode, for human–AI, AI–AI, the same seat twice, and `human_only` with a null active human;
- `chatMessagingAvailable` for its four combinations.

`src/main/sideMessages/sideMessageModeGate.test.ts`:

1. `with no database open the mode is all`.
2. `a match with AI-to-AI on is all`.
3. `a match with AI-to-AI off and a human seat is human_only, and only the human pairs may exchange messages`.
4. `a match with AI-to-AI off and no human seat is off`.
5. `a human seat that is out of the match counts as no human`. Knock the human seat out with `writeSeatKnockout` (`src/main/gameDb/seatRosterStore.ts`). AI-to-AI off now gives `off`.
6. `the env flag makes the mode off and turns human messaging off`. Restore the flag in `finally`.

### Tests to Run

- `node dist/shared/sideMessageMode.test.js`
- `node dist/main/sideMessages/sideMessageModeGate.test.js`

### Verification

All named tests pass. `check:circular` prints no new cycle.

---

## Phase 8 — Human Messages Are Always Available to a Player

**Edits:** `src/main/sideMessages/humanSideMessages.ts`, `src/main/ipc/sideMessageIpcHandler.ts`, `src/main/gameDb/matchOptionsWrite.ts`, `src/main/gameDb/sideMessageDrafts.ts`, `src/main/sideMessages/humanSideMessages.test.ts`, `src/main/ipc/sideMessageIpcHandler.test.ts`, `src/main/gameDb/matchOptionsWrite.test.ts`
**Adds:** none

### Steps

1. `humanSideMessages.ts`, per B4: swap the gate, rename the constant, and set its Exact text. Update the comments that say "AI messages".
2. `sideMessageIpcHandler.ts`: change `canSend` per B4, and its comment ("While AI messages are off, nobody can send" becomes "While the talk env flag is set, nobody can send").
3. `sideMessageDrafts.ts`: delete `deleteStagedSideMessages`. Rename `markSentSideMessagesSeen` to `markAiToAiSideMessagesSeen` with the Exact SQL and parameters from B4. Rewrite the file comment: it now only covers turning AI-to-AI messages back on, and human messages are never touched.
4. `matchOptionsWrite.ts`: remove the `deleteStagedSideMessages` line and its import, call `markAiToAiSideMessagesSeen`, and set the Exact validation reason from B8.
5. Tests:
   - In `humanSideMessages.test.ts`, replace `with AI messages off, staging is refused and sending sends nothing` with `with AI-to-AI messages off, a player can still stage and send a message`.
   - Add `with the talk env flag set, staging is refused and sending sends nothing`, which checks the Exact `Messages are turned off.`.
   - In `matchOptionsWrite.test.ts`, replace `turning AI messages off stores 0 and deletes staged drafts` with `turning AI-to-AI messages off stores 0 and keeps the player's drafts`.
   - Change `turning AI messages back on keeps sent messages and marks the unread ones seen` to `turning AI-to-AI messages back on marks unread AI-to-AI messages seen and leaves the player's messages unread`. Insert one unread AI-to-AI message and one unread human-to-AI message.
   - Update any assertion of the validation reason.
   - In `sideMessageIpcHandler.test.ts`, add `with AI-to-AI messages off, a player can still send`.

### Tests to Run

- `node dist/main/sideMessages/humanSideMessages.test.js`
- `node dist/main/ipc/sideMessageIpcHandler.test.js`
- `node dist/main/gameDb/matchOptionsWrite.test.js`
- `node dist/main/sideMessages/aiMessagesGate.test.js`

### Verification

All named tests pass. A search of `src` for `deleteStagedSideMessages`, `markSentSideMessagesSeen`, and `SIDE_MESSAGE_AI_MESSAGES_OFF` finds nothing.

---

## Phase 9 — The Talk Round and Prompts Follow the Mode

**Edits:**

- `src/main/openRouter/commanderPoolRounds.ts`
- `src/main/openRouter/sideAgreementGate.ts`
- `src/main/openRouter/talk/talkPromptInput.ts`
- `src/main/openRouter/talk/talkRoundPersistence.ts`
- `src/main/openRouter/talk/ordersMessagesBlock.ts`
- `src/main/openRouter/promptSpec/coachingTextTactical.ts`
- `src/main/openRouter/promptSpec/holdAutomaticFireAgainstRuleText.ts`
- `src/main/openRouter/talk/talkRoundPersistence.test.ts`
- `src/main/openRouter/talk/ordersMessagesBlock.test.ts`
- `src/main/openRouter/sideAgreementGate.test.ts`
- `src/main/openRouter/promptSpec/holdAutomaticFireAgainstRuleText.test.ts`

**Adds:**

- `src/main/openRouter/talk/battleTalkGate.ts`
- `src/main/openRouter/talk/battleTalkGate.test.ts`
- `src/main/openRouter/talk/talkPromptInput.test.ts`

### Steps

1. `commanderPoolRounds.ts`: `isTalkStageEnabled()` per B6, with its comment. Keep the `logTrace`.
2. `sideAgreementGate.ts` and `holdAutomaticFireAgainstRuleText.ts`: per B6 and B6a. Update each function comment to say agreements need AI-to-AI messages, and update the `messagesSectionShown` field's `Contract:` comment. Update the three test calls in `holdAutomaticFireAgainstRuleText.test.ts` that pass `aiMessagesOn` to pass `messagesSectionShown`.
3. `talkPromptInput.ts`:
   1. `readSideMessageThreads`: keep only seats for which `mayExchangeSideMessages(seatId, seat.seatId)` holds, before reading their threads.
   2. `countUnreadPromptMessages`: return 0 when `readSideMessageMode() === 'off'`, instead of `!areAiMessagesEnabled()`. Keep the log shape, renaming the flag to `mode`.
   3. `sideFromRoster`, or `readTalkSides` right after it: for a side that is not own and not a partner, set `stance`, `stanceReason`, `trust`, and `threat` to null. The `record` stays.
   4. `readTalkPromptInput`:
      - `addressableSeatIds` also requires `mayExchangeSideMessages(args.seatId, seatId)`;
      - add `const agreementsAllowed = areAiMessagesEnabled();`;
      - `agreementsHidden` also becomes true when `!agreementsAllowed`;
      - `agreementKinds` is `agreementsAllowed ? availability?.kinds : []`.
   5. Update the comments of every changed function, including the `readTalkPromptInput` comment's "On the world map those are the other active seats" sentence.
4. `talkRoundPersistence.ts`, per B3:
   - the early return checks `readSideMessageMode() === 'off'`;
   - skip a message or a stance when `!mayExchangeSideMessages(seatId, other)`;
   - the strategic agreements block, including `writeSideAgreementLimitNote`, runs only when `areAiMessagesEnabled()`.
5. Add `battleTalkGate.ts` per B5.
6. `ordersMessagesBlock.ts`:
   - `buildOrdersMessagesBlock` returns `buildSideRecordsBlock(args)` when `readSideMessageMode() === 'off'`;
   - `battleOrdersTruceText` per B5. Replace its `isTalkStageEnabled()` check with the partner check after `opponentSeatId` is known.
7. `coachingTextTactical.ts`: per B5.

### Tests

The naming contract wants each test file named for the module it covers, so the new tests go in the test file of the module each one exercises. Every test below that needs a match uses `withFourSideMatch` (one human, three AI). It stores `ai_messages` as `'0'` with `upsertGameConfigValue(gameDbOps, 'ai_messages', '0')`, as the existing tests do.

**New file `talkPromptInput.test.ts`:**

1. `with AI-to-AI messages off, a commander can address only the human`. In `readTalkPromptInput({ seatId, turnNumber: 1, battle: null })`, `addressableSeatIds` equals `[HUMAN_SEAT_ID]` and `input.agreementKinds` is `[]`.
2. `with AI-to-AI messages off, only the human thread is shown and counted`.
   - Insert one unread human-to-AI message and one unread AI-to-AI message for the same AI, as `ordersMessagesBlock.test.ts`'s `sent` helper does.
   - `readSideMessageThreads` holds only the human thread.
   - `countUnreadPromptMessages` is 1.
3. `with AI-to-AI messages off, a stance toward another AI is not shown, and its record is`. Store a stance toward the other AI and toward the human with `upsertSideStance`. In `readTalkSides`, the other AI's `stance` is null and the human's is not.
4. `in a battle between two AI commanders with AI-to-AI messages off, no one can be addressed`. Pass a battle object whose `leadPartyId` and `opposingPartyId` are two AI seats. Build it the way an existing test builds a `TacticalBattleSnapshot`: search `src/main` tests for `opposingPartyId:`. `addressableSeatIds` is empty.

**`talkRoundPersistence.test.ts`:**

- The existing test `a round that finishes after AI messages were turned off stores nothing` runs in a match with a human. Its message goes to the human, so under the new rules that message **is** stored. Rename it `a round that finishes after AI-to-AI messages were turned off stores its message to the human and no agreement`. Its expectations become:
  - one stored message;
  - the stance toward the human;
  - zero agreements for that seat;
  - events `['message_sent', 'stance_declared']`, or the subset the fixture's `spoke(...)` call produces. Read `spoke` to see whether it adds a stance.
- Add `with AI-to-AI messages off, a message and a stance toward another AI are not stored`. Use one result with a message to the human, a message to another AI, and stances toward both. Only the human message and stance are stored, and the returned map holds only the human message.
- Add `with AI-to-AI messages off and the human out of the match, nothing is stored`. Knock the human out with `writeSeatKnockout`.

**`ordersMessagesBlock.test.ts`:**

- The three existing `with AI messages off …` tests use `withThreeAi`, a match with no human, so the mode is `off` and they still pass unchanged. Rename `AI messages` to `AI-to-AI messages` in their names only.
- Add `with AI-to-AI messages off and a human player, the Messages section holds only the human thread`. In `withFourSideMatch`, the text of `buildOrdersMessagesBlock` contains the human message and not the AI-to-AI one, and starts with the Messages heading. Keep the file under 600 lines (it is 486 now).

**New file `battleTalkGate.test.ts`:**

- `in human-only mode, battle talk is on only when the human is fighting`. Use `withFourSideMatch` with `ai_messages` `'0'`. Set a battle between the human and an AI with `setActiveTacticalBattleSnapshotRef` (`src/main/tacticalBattle/activeTacticalBattleRef.ts`): true. Set a battle between two AIs: false. Clear the ref with `setActiveTacticalBattleSnapshotRef(null)` in `finally`.

**`sideAgreementGate.test.ts`:**

- Add `with AI-to-AI messages off and a human player, agreements and promises stay off and the stored list is in the Messages section`. Assert that `sideAgreementsEnabled('strategic')` is false, and that `holdAutomaticFireAgainstWording()` equals `{ messagesSectionShown: true, promisesAllowed: false }`.

**`ordersSideSections.test.ts`** is not edited. Its test `with AI messages off a broadcast shows and there is no Messages heading` uses `withFourSideMatch`, but stores no message, stance, or record, so the human-only Messages section is empty and the test still passes. If it fails, stop and record why. Do not change its expectation.

### Tests to Run

- `node dist/main/openRouter/talk/talkPromptInput.test.js`
- `node dist/main/openRouter/talk/battleTalkGate.test.js`
- `node dist/main/openRouter/talk/talkRoundPersistence.test.js`
- `node dist/main/openRouter/talk/ordersMessagesBlock.test.js`
- `node dist/main/openRouter/talk/ordersSideSections.test.js`
- `node dist/main/openRouter/talk/talkRound.test.js`
- `node dist/main/openRouter/talk/requestTalk.test.js`
- `node dist/main/openRouter/talk/talkPrompt.test.js`
- `node dist/main/openRouter/sideAgreementGate.test.js`
- `node dist/main/openRouter/promptSpec/coachingText.test.js`
- `node dist/main/openRouter/promptSpec/holdAutomaticFireAgainstRuleText.test.js`
- `node dist/main/sideMessages/aiMessagesGate.test.js`

### Verification

All named tests pass. A search of `src/main` (outside tests) for `isTalkStageEnabled()` finds it only in:

- `commanderPoolRounds.ts`;
- `coachingTextStrategic.ts`;
- `coachingTextTactical.ts`, only for `talkStageEnabled`.

A search for `areAiMessagesEnabled()` finds it only in:

- `aiMessagesGate.ts`;
- `sideMessageModeGate.ts`;
- `sideAgreementGate.ts`, for agreements and for `promisesAllowed`;
- `talkPromptInput.ts`, only for `agreementsAllowed`;
- `talkRoundPersistence.ts`, only for the agreements block.

A search of `src` for `aiMessagesOn` finds nothing.

---

## Phase 10 — Prompt Wording for One Partner

**Edits:**

- `src/main/openRouter/talk/talkSystemText.ts`
- `src/main/openRouter/talk/talkPrompt.ts`
- `src/main/openRouter/talk/talkPromptInput.ts`
- `src/main/openRouter/talk/requestTalk.ts`
- `src/main/openRouter/talk/ordersMessagesBlock.ts`
- `src/main/openRouter/promptSpec/sideMessageRuleText.ts`
- `src/main/openRouter/promptSpec/coachingTextStrategic.ts`
- `src/main/openRouter/promptSpec/coachingTextTactical.ts`
- `src/main/openRouter/talk/talkPromptInput.test.ts`
- `src/main/openRouter/talk/ordersMessagesBlock.test.ts`
- `src/main/openRouter/promptSpec/sideMessageRuleText.test.ts`

**Adds:** `src/main/openRouter/talk/talkSystemText.test.ts`

### Steps

1. `talkPrompt.ts`: `TalkPromptInput` gains `readonly messagePartner?: { readonly label: string; readonly code: string } | null;` with a JSDoc `Contract:` per B7.
2. `talkPromptInput.ts`: set `messagePartner` per B7.
3. `talkSystemText.ts`: add the option and the Exact bullet per B7. Only the first bullet of that list changes.
4. `requestTalk.ts`: pass `messagePartner` per B7.
5. `sideMessageRuleText.ts`: add `onePartner` and the Exact line per B7.
6. `coachingTextStrategic.ts` and `coachingTextTactical.ts`: pass `onePartner` per B7.
7. `ordersMessagesBlock.ts`: the intro sentence per B7.

### Tests

**New file `talkSystemText.test.ts`:**

1. `the talk system text names the one partner`. `buildTalkSystemText('Iberia', 'strategic', { agreementKinds: [], messagePartner: { label: 'France', code: 'h' } })` contains the Exact bullet with those values. It does not contain `Send one short message to each other side.`, and contains no `\n\n\n`.
2. `without a partner the talk system text keeps the bullet for every side`. With no `messagePartner`, it contains `Send one short message to each other side.`.

**`sideMessageRuleText.test.ts`:**

3. `the message rule block for one partner`. `sideMessageRuleBlock({ talkStageEnabled: true, onePartner: true })` contains the Exact line and not `between you and each other side`.

**`ordersMessagesBlock.test.ts`:**

4. Extend the Phase 9 test `with AI-to-AI messages off and a human player, the Messages section holds only the human thread`. The text also contains the Exact intro with the human's label and code, and contains no `\n\n\n`. Extending it keeps the file under 600 lines.

**`talkPromptInput.test.ts`:**

5. `the talk prompt input carries the partner only in human-only mode`. AI-to-AI off with a human: `messagePartner` is the human's label and code. AI-to-AI on: it is null.

### Tests to Run

- `node dist/main/openRouter/talk/talkSystemText.test.js`
- `node dist/main/openRouter/talk/talkPromptInput.test.js`
- `node dist/main/openRouter/talk/talkPrompt.test.js`
- `node dist/main/openRouter/talk/requestTalk.test.js`
- `node dist/main/openRouter/talk/ordersMessagesBlock.test.js`
- `node dist/main/openRouter/promptSpec/sideMessageRuleText.test.js`
- `node dist/main/openRouter/promptSpec/coachingText.test.js`

### Verification

All named tests pass. Record the line counts of `talkPrompt.ts`, `talkPromptInput.ts`, and `coachingTextStrategic.ts`. All must be under 600.

---

## Phase 11 — The Chat Panel and the AI-to-AI Messages Label

**Edits:**

- `src/shared/chatPanelState.ts`
- `src/shared/chatPanelState.test.ts`
- `src/renderer/chat/chatPanelVisibility.ts`
- `src/shared/aiMessagesSetting.ts`
- `src/shared/aiMessagesSetting.test.ts`
- `src/main/sideMessages/aiMessagesGate.ts`
- `static/index.html`
- `static/newGameChrome.css`
- `scripts/ui-smoke/ui-smoke-new-game-checks.cjs`

**Adds:** none

### Steps

1. `chatPanelState.ts` and `chatPanelVisibility.ts` per B8. Rewrite the `messagingAvailable` field comment: the panel is hidden only when nobody can message, which means AI-to-AI messages are off and there is no active human.
2. `aiMessagesSetting.ts`:
   - set the Exact tooltip text from B8;
   - update the comments of the key, the defaults, and `agreementSelectsDisabled` to say "AI-to-AI messages";
   - leave every identifier unchanged.
3. `aiMessagesGate.ts`: update the file and function comments to say the stored option is AI-to-AI messages, and that the player's own messages are gated by `sideMessageModeGate.ts`.
4. `static/index.html`: the checkbox label, the checkbox tooltip, and the Game Options button tooltip, all Exact from B8. Change only those three strings.
5. `static/newGameChrome.css`: in the comment that starts `/* Fog of war, Sight cues, AI messages,`, change `AI messages` to `AI-to-AI messages`. The line count must not grow.
6. `scripts/ui-smoke/ui-smoke-new-game-checks.cjs`: change `AI messages ${` to `AI-to-AI messages ${` in the two message strings. If the script compares the visible label text anywhere, update that comparison to `AI-to-AI messages` and record it. The line count must not grow. Do not run it.

### Tests

- `chatPanelState.test.ts`: update `chatPanelShouldShow is true only when …` for the new field. Add `the chat panel shows for a player when AI-to-AI messages are off and hides for an observer`, which goes through `chatMessagingAvailable`.
- `aiMessagesSetting.test.ts`: update any assertion of the tooltip text.

### Tests to Run

- `node dist/shared/chatPanelState.test.js`
- `node dist/shared/aiMessagesSetting.test.js`
- `node dist/shared/sideMessageMode.test.js`
- `node dist/main/rendererAgreementOptionsContracts.test.js`

### Verification

All named tests pass. `npm run check:renderer-types` and `npm run build:renderer` pass.

Run, **Exact**:

```powershell
Get-ChildItem -Recurse src, static -Include *.ts, *.html, *.css | Select-String -Pattern 'AI messages' -SimpleMatch
```

Every hit is either `AI-to-AI messages` or inside a comment about the stored option. Record any other hit, fix it if it is user-visible text, and record the fix.

---

## Phase 12 — Docs, Final Checks, and Hand-Off

**Edits:** the documents named below that the search shows are wrong.
**Adds:** none

### Steps

1. **Map docs.** `doc/terrain-pipeline.md`, the paragraph that starts `The first request for a shaded tile unpacks that partition`. Rewrite it to say:
   - partitions unpack in a worker thread;
   - at launch every global partition is unpacked in the background, and showing a regional map does the same for that region, once per run;
   - a tile request goes ahead of that background work;
   - pack manifests, indexes, and recently served shaded tiles are kept in memory, so a pack changed on disk needs a restart.

   Name the symbols `startBasemapWarmup`, `runPartitionWrite`, and `BASEMAP_TILE_BYTE_CACHE_MAX_BYTES`. Keep the existing sentences about the ready files and `game:basemapPrefetch`, corrected for priority `now`.
2. **Messaging docs.** Search `doc/` (outside `doc/release-notes/` and the historical documents) for `AI messages`, `Side Records`, `canSend`, `staged`, `AGENT_WARS_DISABLE_TALK`, `isTalkStageEnabled`, `aiMessagesOn`, `chatPanelShouldShow`, `deleteStagedSideMessages`, `markSentSideMessagesSeen`, and `SIDE_MESSAGE_AI_MESSAGES_OFF`. Also search for the map symbols `writePartition`, `IN_FLIGHT`, `unpackBasemapPartition`, and `readPartitionIndex`. A document that names a removed or renamed symbol in a Code Entry Points or Source Anchors section gets the new name. The 2026-12-05 search for `AI messages` found these files:
   - `doc/commander-messages.md`, `doc/hybrid-ai.md`, `doc/how-to-play.md`, `doc/region-vs-region.md`, `doc/README.md`, `doc/ui-style-guide.md`;
   - `doc/ux/chat-panel.md`, `doc/ux/control-tooltips.md`, `doc/ux/modes-and-transitions.md`, `doc/ux/new-game-dialog.md`, `doc/ux/notifications-and-feedback.md`;
   - `doc/ai-commander-prompts/README.md`, `assembly-contract.md`, `crosswalk.md`, `information-decision-model.md`, `source-inventory.md`, `strategic-prompt.md`, `tactical-prompt.md`, `variants.md`, and `talk-prompt.md`.

   In each, make the text match B1–B8:
   - the option is named **AI-to-AI messages**;
   - with it unchecked, AI commanders still exchange messages with the player but not with each other, and no agreements exist;
   - Side Records appears only when nobody can message, which is an observer with the option unchecked, or the env flag;
   - the player's drafts survive turning the option off;
   - the human-only prompt wording, quoting the Exact texts in the prompt documents;
   - in `doc/ux/control-tooltips.md`, the three Exact tooltip texts.

   Match each document's voice, headings, and tables. Name the symbols the text comes from.
3. Do not edit `doc/release-notes/`, `README.md`'s version history, or `package.json`'s version.
4. Run the final checks, one at a time:
   - `npm run build:main`, `npm run lint`, `npm run check:circular`, `npm run naming:check`;
   - `npm run check:renderer-types`, `npm run build:renderer`;
   - every **Tests to Run** list from Phases 1–11, once each.
5. Run `npm run rebuild:native:electron` last, so the app starts again.
6. Fill in the Reliability Checklist Answers and the Completion Log. Tell the user the plan is done and give them the Manual Checklist.

### Manual Checklist for the User

Run these after the agent finishes. They need the real app or a packaged build.

1. `npm test`, then `npm run ui:smoke`.
2. **Map, dev build.** Start the app with an empty user-data folder. The world map shows, and panning and zooming do not stutter while the global warm-up runs; the log shows one `basemap warm-up` info line for `global` when it ends. Restart: the warm-up finishes almost at once.
3. **Region.** Start a regional match on a region you have not played. The map shows at once, and a warm-up info line for that region follows.
4. **Packaged build.** Run `npm run dist:win` and start the packaged app with an empty user-data folder. Tiles appear, and the log has no `basemap unpack worker` error. If the worker could not start, tiles still appear but slowly. Then check that `resources/app.asar.unpacked/dist/main/basemap/basemapUnpackWorker.js` exists.
5. **Messages with AI-to-AI messages on.** The chat panel shows. You can message a commander, it can answer, and AI commanders message each other. Agreements work.
6. **Messages with AI-to-AI messages off, as a player.**
   - The chat panel still shows. You can message a commander, and its reply appears in the chat panel and in the commander's message popup.
   - The agreement dropdowns are disabled, with the new tooltip.
   - No AI-to-AI messages appear in the history from that point on.
7. **Toggle mid-match.** With a draft staged, uncheck AI-to-AI messages and Apply: the draft is still there. Check it again: your unanswered message to a commander still causes that commander to answer.
8. **Observer.** In an AI-only match, with AI-to-AI messages off the chat panel is hidden. With it on, the panel shows the history and has no send control.
9. The Game Options checkbox reads **AI-to-AI messages**, and its row still fits on one line or wraps cleanly in its column.

### Verification

Every final check passes, or fails only as it did in Phase 0. The Completion Log is complete.

---

## Reliability Checklist

Answer each in the Completion Log before hand-off.

1. Does every tile request after the first for a pack avoid `readdirSync`, the manifest unzip, and the index JSON parse? Name the test that shows it.
2. Can any code path still run `unzipSync` on a partition zip on the main thread, other than the documented fallback when the worker cannot start?
3. Does every test process that starts the worker exit by itself?
4. Is the worker's import set exactly what A6 allows, as enforced by `basemapUnpackWorker.test.ts`?
5. Does a tile request ever wait behind more than one warm-up job?
6. Is any agreement gate true while `areAiMessagesEnabled()` is false?
7. Does the orders system prompt's hold-fire paragraph name the section `buildOrdersMessagesBlock` actually writes, in all three modes?
8. With AI-to-AI messages off, can any stored message, stance, or agreement involve two AI seats from a talk round after the change?
9. Can an observer stage or send a message?
10. Does any prompt text say which side is human?
11. Does every new test file share its name with the module it covers?
12. Did any file grow past 600 lines, or any file already over 600 grow at all?

---

## Success Definition

- Warm tile requests average under 1 ms each in the Tile Timing Script, down from about 5.4 ms.
- The main thread is blocked for under 100 ms while the largest global partition unpacks, down from about 600 ms.
- At launch the global pack unpacks in the background. A regional map's pack unpacks when that map is first shown in a run.
- A player can always message AI commanders, and receive their replies, unless the match has no active human or the talk env flag is set.
- With AI-to-AI messages off, AI commanders do not message each other, and no agreements are made or shown.
- The option reads **AI-to-AI messages** everywhere the player sees it.
- Every named test passes, and the docs match the code.

---

## Phase 0 Inventory

*(Filled in during Phase 0.)*

## Defect Inventory

*(One entry per failure that stopped the run: phase, check, output, and what was reverted.)*

## Completion Log

*(One entry per phase: the Phase Check results, tests run and their results, line counts of edited files, timing numbers where the phase asks for them, files edited outside the phase's list, and every correction to this plan.)*

### Reliability Checklist Answers

*(Filled in during Phase 12.)*
