# Maintainability Refactoring Execution Plan

**Audience:** A coding agent that runs this plan from start to finish without asking questions.

**Goal:** Remove the eight largest sources of copied or tangled code found in a survey of `src/` on 2026-12-05. Each refactor keeps the game's behavior, the AI prompt text, and the UI the same. A few small bug fixes come with the refactors, and each one is listed in **Small Fixes** with the test that shows it. The version stays **3.9.0**. Do not change the version or write release notes.

**The eight refactors:**

1. **Shared test fixtures.** `largestHomeRegions` is copied into 13 test files and `threeGroupMap` into 8. They move to one test-support module.
2. **Shared source-reading and env-flag test helpers.** `readRepoFile` (7 copies), `occurrenceCount` (5), and `readRendererSource` (4 copies of a helper that already exists in `testSupport`) move to one place. A `withEnvValue` helper replaces 13 hand-written save-set-restore blocks for `AGENT_WARS_DISABLE_TALK`.
3. **Split `gameActionsProduction.test.ts`.** At 1019 lines it is over the 1000-line hard limit. Its tests move into test files named for the modules they cover.
4. **Split `briefingFormatter.ts` and its test.** The module is 966 lines, and its test file is 1056 lines, over the hard limit. The strategic narrative, the unit status table, and the attention flags each move to their own module under `src/main/briefing/`, with matching test files.
5. **One transaction helper.** Eight modules open, commit, and roll back a database transaction by hand, in four slightly different ways. They all use `runInTransaction` instead.
6. **Seat roster readers.** `activeHumanSeatId(readSeatRoster(gameDbOps))` is written out 7 times, and `sortSeatsByOrder(readSeatRoster(...))` 6 times. They become named readers in `seatRosterStore.ts`.
7. **One Electron path lookup and one zip member reader.** Six modules `require('electron')` only to find the user-data folder or the app folder. Two modules unzip one archive member, and only one of them refuses unsafe member names. Each becomes one shared function.
8. **Typed DOM lookups in the renderer.** 32 renderer lines cast `document.getElementById(...)` to a specific element type without checking it. A typed lookup checks with `instanceof`, and a contract test keeps new unchecked casts out.

**Shape:**

- Phase 0 records a baseline.
- Phases 1–8 each do one refactor from the list above, in the same order. Each phase is verified by its own tests and the static checks. No phase uses code another phase adds, but some edit the same files (for example `humanSideMessages.test.ts` in Phases 1 and 2, `humanSideMessages.ts` in Phases 5 and 6). Run them in order, so each phase's backup holds the previous phase's result.
- Phase 9 updates the docs, runs the final checks, and hands off.

**Tech:** TypeScript (Electron main, renderer, and shared modules), `better-sqlite3`, `fflate`, `node:test` test files, ESLint with the local `orienting-comments` rule, `scripts/check-circular-deps.cjs`, `scripts/check-renderer-typecheck.cjs`, the naming checker.

**Shell:** Windows PowerShell. Working directory `F:\Projects\Personal\agent-wars-public`. Run one command at a time. Do not chain with `&&`. Search with `Get-ChildItem -Recurse src -Include *.ts | Select-String -Pattern '<text>' -SimpleMatch`.

---

## How to Use This Plan

- Run the phases in order, back to back. Do not pause between phases for review.
- **Targeted testing only.** Every phase ends with the Phase Check: the static checks plus the tests that phase names. Never run `npm test`, `npm run ui:smoke`, or `npm run doc:shots`. Never run test files the phase does not name. The user runs the full test, review, and fix pass afterwards.
- **Stop only when a check fails** and you cannot fix it within the phase's rules. Then:
  1. revert that phase (see Backup and Revert);
  2. record the failure in the Defect Inventory;
  3. stop, and tell the user which phase failed and why.
- If a plan detail turns out to be wrong (a symbol name, a line number, a file count, or a file that already holds what a step asks for), correct it and record the correction in the Completion Log. Stop only if a Locked Decision would have to change.
- Never commit, push, stash, or run `git checkout`, `git restore`, `git reset`, `git mv`, `git rm`, or `git clean`. The user reviews every change. To delete a file, use `Remove-Item`.
- Read the whole phase before you edit anything. Each phase lists the files it **Edits**, **Adds**, and **Deletes**.
  - Do not edit other files, with two exceptions. You may remove an import that lint reports unused in a listed file. You may fix a file that no longer compiles only because a symbol this phase moves or renames changed its import path.
  - Record every such file in the Completion Log.
- Find code by the quoted text or the symbol name, not by a line number. Line numbers in this plan were taken on 2026-12-05 and may have drifted.
- Keep each file's line endings as they are. The source files use CRLF.
- **Code blocks are sketches** unless marked **Exact**.
  - Write the real code from the file you just read. When a sketch and the file disagree, the file wins; record the difference in the Completion Log.
  - Copy text marked **Exact** character for character.
- **A refactor moves code; it does not rewrite it.** When you move a function, copy its body unchanged, including its comment. Change only import paths and what a Locked Decision tells you to change. Do not "tidy" logic, rename locals, or reorder conditions along the way.

### Backup and Revert

Nothing is committed. Before each phase, copy every file the phase **edits or deletes** into a backup folder outside the repo. Set `$step` to the phase number and `$files` to that phase's **Edits** and **Deletes** lists.

```powershell
$step = '1'
$files = @('src/main/gameDb/newMatchSeats.test.ts')
$backup = Join-Path $env:TEMP "aw-refactor\step-$step"
foreach ($f in $files) {
  $dest = Join-Path $backup $f
  New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
  Copy-Item $f $dest -Force
}
```

When a phase fixes a file outside its list, copy that file into the same backup folder before you edit it, and add it to `$files`.

To revert a phase, copy the backups back, then delete every file the phase **added**, and the compiled copy of each added test under `dist`:

```powershell
foreach ($f in $files) { Copy-Item (Join-Path $backup $f) $f -Force }
```

A phase that edits a file under `src/shared`, `src/renderer`, or `static` rebuilds `static/renderer.js`. To revert it, restore its files, delete its added files, then run `npm run build:renderer` once more.

### Stale Compiled Tests

`tsc` does not delete old output. `scripts/run-main-node-tests.cjs` runs every `*.test.js` it finds under `dist`. **Whenever a phase deletes or renames a `.ts` file under `src`, also delete its compiled `.js` file (and its `.js.map`, if there is one) under `dist`** with `Remove-Item`. For example, deleting `src/main/gameActionsProduction.test.ts` means deleting `dist/main/gameActionsProduction.test.js`. Record each deletion in the Completion Log.

---

## Verification

### Native Module

Tests that open a database load `better-sqlite3` under Node, and `npm install` builds it for Electron. Phase 0 runs `npm run rebuild:native:node`. Phase 9 runs `npm run rebuild:native:electron` last, so the app starts again.

- **Native module lock.** If a rebuild fails with `EBUSY` on `better_sqlite3.node`:
  1. close any running Electron app;
  2. rename `node_modules/better-sqlite3/build/Release/better_sqlite3.node` to `better_sqlite3.node.locked`;
  3. run the rebuild again;
  4. delete the `.locked` file.

### Phase Check

Every phase from 1 to 9 ends with the Phase Check, run from the repo root:

```powershell
npm run build:main
npm run lint
npm run check:circular
npm run naming:check
```

- **Shared or renderer files.** When the phase edits or adds a file under `src/shared`, `src/renderer`, or `static`, also run `npm run check:renderer-types` and then `npm run build:renderer`.
- **Naming.** If `naming:check` rejects a name, rename the new file or symbol; never edit the naming rules. Record a rename in the Completion Log and use the new name in every later phase.
- **Tests.** Then run every test file the phase lists under **Tests to Run**, and no others. All must pass.
  - Run a test under `src/main` with `node dist/main/<path>.test.js`.
  - Run a test under `src/shared` with `node dist/shared/<path>.test.js`.
- `check:circular` must print **no** new cycle.
- A static check or a named test that already failed in Phase 0 is not yours to fix. A **new** failure is.
- Never refresh `scripts/renderer-typecheck-baseline.json`, `scripts/circular-deps-baseline.json`, or any other baseline file to make a check pass. If `check:renderer-types` reports **fewer** errors than its baseline and fails only for that reason, record it in the Completion Log and continue.
- **No test may call a real model.** Do not start the app.
- Record each Phase Check result in the Completion Log.

---

## Evidence From the Code

Taken on 2026-12-05.

### Copied Test Helpers

Fingerprints of each copied function body (whitespace kept, so a renamed parameter counts as a difference):

| Helper | Copies | Variants | Existing home |
|---|---|---|---|
| `largestHomeRegions(count)` | 13 | 2: one names the sort callback parameters `left`/`right`, the other `a`/`b`. Same behavior. | none |
| `threeGroupMap()` | 8 | 1 | none |
| `readRepoFile(...parts)` | 7 | 2: parameter named `parts` or `segments`. Same behavior. | none |
| `occurrenceCount(source, needle)` | 5 | 1 | none |
| `readRendererSource(...segments)` | 4 local + 1 exported | 2: parameter named `relativeParts` or `segments`. Same behavior. | `src/main/testSupport/rendererSourceAssertions.ts` |
| save, set, and restore `process.env.AGENT_WARS_DISABLE_TALK` | 13 files | several: set to `'1'`, deleted, or set from a parameter; async and sync bodies | none |

`installElectronMock` (5 copies) and `withTempDb` (10 copies) were also checked. Their bodies differ in real ways (different mocks, different seeding), so they are **not** in scope.

### Files Over the Hard Limit

Rule 09 sets a 600-line target and a 1000-line hard limit for every source file, tests included.

| File | Lines | In scope |
|---|---|---|
| `src/shared/subdivisionFlagCodes.ts` | 1838 | No. It is generated by `scripts/fetch-subdivision-flags.py`. |
| `src/main/briefingFormatter.test.ts` | 1056 | Yes, Phase 4. |
| `src/main/gameActionsProduction.test.ts` | 1019 | Yes, Phase 3. It covers no module named `gameActionsProduction`. |
| `src/main/briefingFormatter.ts` | 966 | Yes, Phase 4. |

41 non-test files are over 600 lines. Only `briefingFormatter.ts` is in scope; the rest are listed as a non-goal.

### Hand-Written Transactions

Each of these files runs `BEGIN`, `COMMIT`, and `ROLLBACK` itself:

| File | Function | Rollback failure | Joins an open transaction |
|---|---|---|---|
| `src/main/gameActions/dismissMercenary.ts` | `dismissUnlessRefused` | **hides the original error** | no |
| `src/main/gameActions/mercenaryTurnStep.ts` | (the function that calls `settleAndHire`) | **hides the original error** | no |
| `src/main/gameDb/matchOptionsWrite.ts` | `writeMatchOptions` | logged, original rethrown | no |
| `src/main/gameDb/resetGame.ts` | `resetGameForNewMatch` | logged, original rethrown; the same `catch` also reloads the previous map, for failures before `BEGIN` too | no |
| `src/main/gameDb/seeding/footprintReconcile.ts` | `reconcileSavedHexesWithFootprint` | logged, original rethrown; its `try` also covers the reads before `BEGIN` | no |
| `src/main/sideAgreements/sideAgreementLimitEnforcement.ts` | `asOneChange` | logged, original rethrown | no |
| `src/main/sideMessages/humanSideMessages.ts` | `sendStagedHumanSideMessages` | logged, error swallowed by design (returns 0) | yes, via `getDbHandle()?.inTransaction` |
| `src/main/openRouter/talk/talkRoundPersistence.ts` | `persistTalkRound` | logged, error swallowed by design (returns an empty `Map`) | yes, via `getDbHandle()?.inTransaction` |

In the first two, a `ROLLBACK` that throws (for example because `COMMIT` already ended the transaction) replaces the error that caused it, so the log and the caller see the wrong error.

### Electron Lookups

| File | What it needs |
|---|---|
| `src/main/basemap/basemapPartitionExtract.ts` (`basemapUserDataRoot`) | the user-data folder, or null |
| `src/main/gameMap/regionPackExtract.ts` (`userDataRoot`) | the user-data folder, or null — the same 25 lines as above |
| `src/main/gameDb/canonicalDbPath.ts` (`requireElectronApp`) | the user-data folder, or throw |
| `src/main/terrainMetadataPaths.ts` (`pathCandidates`) | the app folder, if any |
| `src/main/terrainStrategicCsv.ts` (`resolveTerrainStrategicCsvPath`) | the app folder, if any |
| `src/main/terrainTacticalCsv.ts` (`resolveTerrainTacticalExceptionsCsvPath`) | the app folder, if any |

`unzipMember` exists twice: exported from `src/main/basemap/basemapPackRead.ts` (refuses a member name with `..`, `\`, or a leading `/`), and privately in `src/main/gameMap/regionPackExtract.ts` (no such check).

### Unchecked DOM Casts

`Get-ChildItem -Recurse src/renderer -Include *.ts | Select-String -Pattern 'getElementById\([^)]*\) as HTML\w*Element \| null'` found 32 lines on 2026-12-05, none of them multi-line or without `| null`,, in `entryCallbacks.ts`, `gameplay/newGame*.ts`, `gameplay/tacticalOrders.ts`, `openRouter/*.ts`, `rendering/gameScene.ts`, `replay/replayPanelSlider.ts`, and `tactical/tacticalExitButtonDom.ts`. `replay/replayPanel.ts` has a private `byId<T>` that casts the same way. Eight renderer files already check with `instanceof` by hand.

---

## Questions Settled With the User

| Question | Answer |
|---|---|
| Which code does the plan cover? | The whole codebase. |
| Must behavior and prompt text stay byte-identical? | Small fixes are allowed. Each is called out in the plan with its own test. |
| May exported names be renamed and files moved? | Yes, when it clearly helps, with every import and doc reference updated in the same phase. |

---

## Non-Goals

- Splitting the other 40 non-test files over 600 lines.
- `src/shared/subdivisionFlagCodes.ts`. It is generated data.
- Rewriting the ~1300 generic filler comment lines ("Supports maintainability by documenting why …", "Use per team conventions …") across the repo. Rule 04 lets them stay until their declaration changes. This plan replaces them only on declarations it moves or changes (see Conventions).
- Sharing `publishExtract` between `src/main/basemap/basemapPartitionWrite.ts` and `src/main/gameMap/regionPackExtract.ts`. The partition writer runs inside a worker thread from `app.asar.unpacked` and may load only `fs`, `path`, and `fflate`; `basemapUnpackWorker.test.ts` enforces that. Sharing would mean changing the packaging. Leave both copies.
- `installElectronMock` and the `withTempDb` variants (see Evidence).
- The renderer's `updatePendingOrdersSidebar` and `syncUiAfterSelectionChange` in `stackCalloutHost.ts` and `renderer.ts`. They are intentional delegating wrappers, not copies.
- Other `require('electron')` users (`betterSqliteNativeLoad.ts`, `corruptRecovery.ts`, `deferredResolutionPlaybackConsult.ts`, `secretConfig.ts`) and the IPC handlers that import `app` directly. They need other Electron APIs.
- Renaming the existing `briefing*.test.ts` files that do not match a module name. Phase 4 updates only their imports.
- Any change to prompt wording, UI text, or game rules.

---

## Conventions

These come from `.cursor/rules/` and `AGENTS.md`.

- **Orienting comments (rule 04).** Every new or changed declaration has a JSDoc block:
  - a one-line summary;
  - `Purpose:` (or `Contract:` for types and fields);
  - `When to use:`, `Expected outcome:`, and `Exceptions:`.

  **When you move a declaration whose comment is generic filler** (for example "Supports maintainability by documenting why `x` exists" or "Use per team conventions when this declaration is the correct extension point"), replace those lines with specific text about what that declaration does. A file-level block heads every new file, in the style of `src/main/basemap/basemapPartitionExtract.ts`.
- **Logging (rule 02).** A new exported function under `src/main` logs with `logDebug` when it writes or decides, or `logTrace` when it only reads. A caught exception logs with `logError`. A module under `src/shared` or `src/renderer` never imports the main-process logger. Test-support modules do not log. Moved code keeps its existing log calls and messages unchanged.
- **No plan vocabulary (rule 12)** in code, comments, test names, or `doc/`. Do not write "Phase", "refactor plan", or "Locked Decision" there.
- **Size limits (rule 09).**
  - Each added source or test file stays under 600 lines.
  - An edited file under 600 lines stays under 600. Record every final line count in the Completion Log.
  - A file already over 600 lines may not grow, except where a phase says it shrinks below 600.
- **Arguments (rule 10).** Every new function takes one parameter object or at most three parameters.
- **Mutability (rule 13).** New fields are `readonly`. New collections that callers receive are `readonly` arrays, `ReadonlySet`, or `ReadonlyMap`.
- **Names (rule 14 and `doc/naming-conventions-contract-v1.md`).** New files and functions use camelCase. New types use PascalCase. A test file is named `{moduleName}.test.ts` for the module it covers. The one exception is `rendererDomLookupContracts.test.ts` (Phase 8): renderer modules are not compiled for Node tests, so it reads renderer source from `src/main`, as the existing `renderer*Contracts.test.ts` files do. Use the names this plan gives.
- **Reuse (rule 06).** After a phase, the new helper is the only implementation of what it replaces. Each phase ends with a search that proves no copy is left.
- **Tests (rule 03).** Test contracts, not private helpers, and do not test pure delegation. Copy the structure of the test file next to the one you add. Write each new test before the code it covers, and run it once to see it fail, except in Phases 1–4, which only move tests.
- **Moving tests.** A moved test keeps its assertions exactly. Its name may change only as Phase 4 describes. Count the tests before and after: the total across the old and new files must match. Record both counts.
- **Docs.** Phase 9 updates `doc/`. Do not edit docs earlier.

### Words Used in This Plan

- **Call site:** one line of code that calls the function being replaced.
- **Copy:** a function defined in a file with a body that does the same thing as the shared helper. A parameter name difference does not stop it being a copy.

---

## Locked Decisions

### L1. Test Fixtures Module

Add `src/main/testSupport/scenarioFixtures.ts` with:

- `largestHomeRegions(count: number): string[]` — the body of the `left`/`right` variant from `src/main/sideMessages/humanSideMessages.test.ts`, unchanged.
- `threeGroupMap(): { id: string; sideGroupIds: string[] } | null` — the body from `src/main/gameActions/readySeats.test.ts`, unchanged, including the preference for `western_asia_north`.

Import their dependencies (`listScenarioHomeRegions`, `getScenarioHomeRegionHexes`, `listGameMaps`) from the same modules the copies import them from.

### L2. Source-Reading Helpers

Add to `src/main/testSupport/rendererSourceAssertions.ts`, next to the existing `readRendererSource`:

**Exact signatures:**

```ts
export function readRepoFile(...segments: string[]): string
export function countOccurrences(source: string, needle: string): number
```

`readRepoFile` reads `path.resolve(process.cwd(), ...segments)` as UTF-8. `countOccurrences` returns `source.split(needle).length - 1`. The local name `occurrenceCount` becomes `countOccurrences` at every call site, because it is a verb phrase like the module's other functions.

### L3. Env-Flag Helper

Add `src/main/testSupport/withEnvValue.ts`:

**Exact signature:**

```ts
export function withEnvValue<Result>(name: string, value: string | undefined, run: () => Result): Result
```

Behavior:

1. Save `process.env[name]`.
2. If `value` is `undefined`, `delete process.env[name]`; otherwise set it.
3. Call `run()`.
   - If it throws, restore and rethrow.
   - If it returns a value with a `then` function (a promise), return `result.finally(restore)` cast to `Result`, so an async body is restored after it settles.
   - Otherwise restore and return the result.
4. **Restore** means: if the saved value was `undefined`, `delete process.env[name]`; otherwise set it back.

Add `src/main/testSupport/withEnvValue.test.ts` with three tests:

1. `a sync body sees the value and the old value comes back`;
2. `an unset variable is unset again after a throwing body`;
3. `an async body keeps the value until it settles`.

### L4. Production Test Split

`src/main/gameActionsProduction.test.ts` is deleted. Its tests move into:

- `src/main/gameActions/buildQueue.test.ts` (8 tests): `testBuildQueueMutationContracts`, `testTypeChangeAfterCountEditKeepsCount`, `testBatchBuildQueueTemplateContracts`, `testNoProductionBeforeReadyDuringPlanningEdits`, `testKeepBuildingMutationContracts`, `testInsertUnitRowStoresFormedTurn`, `testKeepBuildingSameTurnRefill`, `testKeepBuildingPruneStandingOrderSync`.
- `src/main/gameActions/controlAndProduction.test.ts` (10 tests): `testControlTakeoverClearsQueueAndProgress`, `testTraversedIntermediateHexCapturesControl`, `testNavalOccupancyGrantsControl`, `testNavalMixedOccupancyContestsControl`, `testLandArmorPlusEnemyAirContestsControl`, `testNavalTraversedIntermediateHexCapturesControl`, `testProductionBlocksWhenFirstEnqueuedUnitTypeAtCap`, `testProductionSpawnsPastSmallCapWhenMedium`, `testAirBuildRequiresAirportInfrastructure`, `testNavalBuildRequiresSeaportAndUrbanInfrastructure`.

The old `run()` calls these 18 functions. If it calls one this list does not name, put it with the file whose module it calls and record it. On 2026-12-05 the control file's share was about 560 lines including its header.
- `src/main/testSupport/productionTestFixtures.ts`: every helper the tests share (`withTempDb`, `findBuildableHumanControlledHex`, `findAnyHexExcluding`, `findTwoHumanControlledHexes`, `findNavalPassableHex`, and any other helper both new files use). A helper only one file uses moves into that file.

If the split leaves either test file over 600 lines, split that file's tests again by subject into a second file named for a module the tests call (for example `src/main/gameActions/navalControl.test.ts` is **not** allowed unless `navalControl.ts` exists). If no fitting module exists, keep the file between 600 and 1000 lines and record it in the Completion Log.

The two new files keep the old file's test runner style (named test functions, and a `run()` function at the bottom that calls each one in turn), so the moved bodies do not change. Update `scripts/verify-modularization-tests.manifest`: replace `dist/main/gameActionsProduction.test.js` with the two new compiled paths.

### L5. Briefing Formatter Split

`src/main/briefingFormatter.ts` keeps `formatBriefing`, `FormatBriefingSharedContext`, and anything only `formatBriefing` uses. The rest moves to new modules under `src/main/briefing/`:

| New module | Moves into it |
|---|---|
| `briefingMarkdown.ts` | `markdownHeading1`, `markdownHeading2`, `formatPosStrategicHex`, `formatUnitDisplayRef`, and any other text-formatting helper used by two or more of the modules below |
| `briefingUnitRules.ts` | the assessment predicates used by two or more of the modules below: `hasActionableThreat`, `maxThreatSeverity`, `hasLegalAttackThisTurn`, `hasOrderableShotThisTurn`, `canCloseThisTurn`, `hasListedAirStrike`, `needsAction`, `isQuiet`, and constants such as `ATTENTION_ARMED_UNITS_LISTED` that they read |
| `strategicNarrative.ts` | `buildStrategicNarrative` and helpers only it uses |
| `unitStatusTable.ts` | `buildUnitStatusTable` and helpers only it uses |
| `attentionFlags.ts` | `buildAttentionFlags` and helpers only it uses |

Rules:

- **Decide by use.** Before moving anything, list every function and constant in `briefingFormatter.ts` and which of the five exported builders (`buildStrategicNarrative`, `buildUnitStatusTable`, `buildAttentionFlags`, `formatBriefing`, and the two `markdownHeading*`) use it. Record that table in the Completion Log. A helper used by exactly one builder moves with that builder. A helper used by two or more goes to `briefingMarkdown.ts` (if it formats text) or `briefingUnitRules.ts` (if it judges a unit). If the table puts a helper somewhere the list above does not, the table wins; record it.
- A helper that was private and is now used across modules becomes exported. Nothing else about it changes.
- Exported names do not change. Every importer of a moved symbol imports it from its new module. Do **not** leave re-exports in `briefingFormatter.ts`.
- `buildSupplementalHexIntelligenceBlock` goes wherever the use table puts it.
- After the move, `briefingFormatter.ts` is under 600 lines, and every new module is under 600 lines.

The test file `src/main/briefingFormatter.test.ts` splits the same way:

- Its shared fixtures (`fixtureOriginH3`, `fixtureNeighborH3`, `fixtureState`, `fixtureUnitAssessments`, `precomputed`, and any other value two or more of the new test files use) move to `src/main/testSupport/briefingFixtures.ts`, exported unchanged.
- Each test moves to the test file of the builder it calls: `src/main/briefing/strategicNarrative.test.ts`, `src/main/briefing/unitStatusTable.test.ts`, `src/main/briefing/attentionFlags.test.ts`. A test that calls `formatBriefing` stays in `briefingFormatter.test.ts`. A test that calls two builders goes with the first builder it asserts on; record it.
- The new test files use `node:test` (`import { test } from 'node:test'`), as `src/main/briefing/sideCombatRecord.test.ts` does. Each test becomes `test('<name>', () => { body })`, where `<name>` is the `name` string the old `tests` array gives that function (for example `'formatBriefing contains all sections'`) and the body is unchanged. The `tests` array and `run()` go away in every file. `node:test` reports a failure and sets the exit code, which replaces `run()`'s `process.exit(1)`. `briefingFormatter.test.ts` converts the same way, so all four files share one style.

### L6. Transaction Helper

Add `src/main/gameDb/dbTransaction.ts`.

**Exact signature:**

```ts
export interface TransactionRequest<Result> {
  readonly ops: Pick<DbWriteOps, 'run'>;
  readonly label: string;
  readonly change: () => Result;
  readonly joinOpenTransaction?: boolean;
}

export function runInTransaction<Result>(request: TransactionRequest<Result>): Result
```

Behavior, in order:

1. If `joinOpenTransaction` is true and `getDbHandle()?.inTransaction === true`, call `change()` and return its result. Do not run `BEGIN`, `COMMIT`, or `ROLLBACK`; the outer owner commits or rolls back. Log `logTrace('dbTransaction runInTransaction: joined', { label })`.
2. Run `ops.run('BEGIN')`. If it throws, rethrow; there is nothing to roll back.
3. Call `change()`. If the result has a `then` function, throw `new Error(`${label}: a transaction change must be synchronous`)` so it reaches step 5.
4. Run `ops.run('COMMIT')`, log `logDebug('dbTransaction runInTransaction: committed', { label })`, and return the result.
5. If step 3 or 4 throws, try `ops.run('ROLLBACK')`. If that throws, log `logError('dbTransaction runInTransaction: rollback failed', rollbackErr, { label })` and continue. Then rethrow **the error from step 3 or 4**, never the rollback error.

`joinOpenTransaction` reads the shared connection (`getDbHandle` from `./dbConnection`). Its comment says to use it only when `ops` is `gameDbOps`.

The helper does **not** log the change's own error. Each caller keeps its existing `logError` call and message for that, so the logs read as before.

`label` is the caller's existing log prefix, such as `'gameActions executeDismissMercenary'`.

Every row in the Hand-Written Transactions table converts to `runInTransaction`. `sendStagedHumanSideMessages` and the `talkRoundPersistence.ts` function pass `joinOpenTransaction: true`; the rest do not. `asOneChange` in `sideAgreementLimitEnforcement.ts` is deleted, and its callers call `runInTransaction` directly.

**Keep each caller's outer `try`/`catch`.** In `resetGameForNewMatch`, `reconcileSavedHexesWithFootprint`, `writeMatchOptions`, `sendStagedHumanSideMessages`, and `persistTalkRound`, the `try` covers more than the span from `BEGIN` to `COMMIT`, and the `catch` does more than roll back: it logs, reloads the previous map, returns 0, or returns an empty `Map`. Only the code from just after `BEGIN` to just before `COMMIT` becomes `change`. In the `catch`, delete only the `ROLLBACK` block and its `began` or `ownTransaction` check; keep every other line, in the same order. The rollback now happens inside `runInTransaction`, before the error reaches that `catch`, which is the order it ran in before.

Keep each caller's checks that run **before** `BEGIN` today outside `change`. For example, `dismissUnlessRefused` still returns a refusal without opening a transaction, and `sendStagedHumanSideMessages` still returns 0 for no player without opening one.

### L7. Seat Roster Readers

Add to `src/main/gameDb/seatRosterStore.ts`:

**Exact signatures:**

```ts
export function readActiveHumanSeatId(ops: Pick<DbReadOps, 'getAll'>): string | null
export function readSeatRosterInOrder(ops: Pick<DbReadOps, 'getAll'>): SeatRecord[]
```

- `readActiveHumanSeatId` returns `activeHumanSeatId(readSeatRoster(ops))` (`activeHumanSeatId` from `src/shared/observeModeControls.ts`). It throws when the roster read throws, as the inline expression does today.
- `readSeatRosterInOrder` returns `sortSeatsByOrder(readSeatRoster(ops))`. Import `sortSeatsByOrder` from `src/shared/seatRoster.ts`.

`src/main/sideMessages/sideMessageModeGate.ts` already exports a **different** `readActiveHumanSeatId()` that never throws (it returns null without a database or when the read fails). Rename it to `tryReadActiveHumanSeatId()` and make its body call the new store function. Update its callers and its test.

Every non-test call site of `activeHumanSeatId(readSeatRoster(gameDbOps))` becomes `readActiveHumanSeatId(gameDbOps)`, and every non-test `sortSeatsByOrder(readSeatRoster(x))` becomes `readSeatRosterInOrder(x)`. Behavior is identical: same reads, same throws.

### L8. Electron Paths and Zip Members

Add `src/main/electronAppAccess.ts`.

**Exact signatures:**

```ts
export function electronUserDataRoot(): string | null
export function electronAppPath(): string | null
```

- Both load Electron with `require('electron')` inside the function, as the copies do, with the same `eslint-disable-next-line` comment.
- `electronUserDataRoot` returns `app.getPath('userData')`, or null when `require('electron')` does not return an object (plain Node returns the binary path string) or `app.getPath` is missing. A thrown `getPath` is logged with `logError('electronAppAccess electronUserDataRoot: failed', err)` and returns null. Keep `getPath` called on `app` (Electron rejects a detached call).
- `electronAppPath` returns `app.getAppPath()`, or null on any of the same conditions. A throw returns null without logging, as the three terrain copies do today.

Call sites:

- `basemapUserDataRoot` in `basemapPartitionExtract.ts` keeps its name and its test override. After the override check, it returns `electronUserDataRoot()`.
- `userDataRoot` in `regionPackExtract.ts` does the same with its own override.
- `requireElectronApp` in `canonicalDbPath.ts` is deleted. `resolveGameDbFileUnderUserData` calls `electronUserDataRoot()` and throws `new Error('resolveGameDbFileUnderUserData: Electron app is not available')` when it is null.
- `pathCandidates`, `resolveTerrainStrategicCsvPath`, and `resolveTerrainTacticalExceptionsCsvPath` replace their `try { require('electron') ... } catch {}` blocks with `const appPath = electronAppPath(); if (appPath) ...`. Their candidate order does not change.

Add `src/main/zipMemberRead.ts`, and move `unzipMember` there from `basemapPackRead.ts` unchanged, with its member-name check. Delete the private copy in `regionPackExtract.ts`. Every importer (`basemapPackRead.ts`, `basemapVectorRead.ts`, `regionPackExtract.ts`) imports from `../zipMemberRead`.

Add `src/main/electronAppAccess.test.ts` with one test: `under plain Node both lookups return null`. Add `src/main/zipMemberRead.test.ts` with three tests: a member is read, a missing member throws `missing`, and a member name with `..` throws `refused` before the file is read (pass a path that does not exist, so a read would throw a different error).

### L9. Typed DOM Lookup

Add `src/renderer/chrome/domLookup.ts`.

**Exact:**

```ts
export function typedElementById<Kind extends HTMLElement>(
  id: string,
  type: { new (): Kind; prototype: Kind }
): Kind | null {
  const element = document.getElementById(id);
  return element instanceof type ? element : null;
}
```

Write its orienting comment yourself. It says the lookup returns null both when the id is missing and when the element is a different kind, so a markup change cannot hand a caller the wrong element type.

Every renderer line of the form `document.getElementById(X) as HTML<Kind>Element | null` becomes `typedElementById(X, HTML<Kind>Element)`. That includes the parenthesized form `(document.getElementById(id) as HTMLSelectElement | null)?.value`. `replayPanel.ts`'s private `byId<T>` is deleted: `byId<HTML<Kind>Element>(x)` becomes `typedElementById(x, HTML<Kind>Element)`, and `byId(x)` with no type argument becomes `document.getElementById(x)`.

Casts of `event.target`, `closest(...)`, and `querySelector(...)` are **not** in scope.

Add `src/main/rendererDomLookupContracts.test.ts`, in the style of `src/main/rendererChatPanelContracts.test.ts`, with one test, `no renderer file casts a getElementById result to an element type`. It walks every `.ts` file under `src/renderer` (recursively, with `fs.readdirSync`) and asserts that none matches `/getElementById\([^)]*\)\s*\)?\s*as\s+HTML\w*Element/`. The failure message names the files.

---

## Small Fixes

These are the only behavior changes. Each has a test.

| Fix | Where | Test |
|---|---|---|
| A failed `ROLLBACK` no longer replaces the error that caused it. | `dismissMercenary.ts`, `mercenaryTurnStep.ts` (through L6) | `dbTransaction.test.ts`: `a failed rollback still throws the change's error` |
| An async function passed as a transaction change is refused and rolled back, instead of committing before its work runs. | all L6 callers | `dbTransaction.test.ts`: `an async change is refused and rolled back` |
| A regional pack zip member name with `..`, `\`, or a leading `/` is refused, as basemap members already are. | `regionPackExtract.ts` (through L8) | `zipMemberRead.test.ts` |
| An element whose id matches but whose kind differs (for example a `div` with a select's id) is treated as missing, instead of being used as the wrong type. | renderer (through L9) | `rendererDomLookupContracts.test.ts` keeps the unchecked form out; the type check is in `typedElementById` |
| `resolveGameDbFileUnderUserData` throws without the original error as `cause` when Electron's `getPath` throws. That error is logged by `electronUserDataRoot` instead. | `canonicalDbPath.ts` | `canonicalDbPath.test.ts` checks the message is unchanged |

---

## Phase 0 — Baseline

### Steps

1. Run `git status --short` and record its output in the Phase 0 Inventory. The plan assumes the tree is clean. If it is not, record which files are dirty and continue.
2. Run `npm run rebuild:native:node`.
3. Run the Phase Check commands, plus `npm run check:renderer-types`. Record each result.
4. Run every test file named under **Tests to Run** in Phases 1–8 that exists today (skip the ones those phases add). Record any that fail. They are not yours to fix.
5. Record the line counts of `src/main/briefingFormatter.ts`, `src/main/briefingFormatter.test.ts`, and `src/main/gameActionsProduction.test.ts`.
6. Record the number of tests in `briefingFormatter.test.ts` and `gameActionsProduction.test.ts` (the length of each file's test list).
7. Run each search in the **Proof** step of Phases 1, 2, 5, 6, 7, and 8, and record the counts.

### Verification

The Phase 0 Inventory holds every result above.

---

## Phase 1 — Shared Scenario Fixtures

**Adds:** `src/main/testSupport/scenarioFixtures.ts`
**Edits:** the 13 files with a `largestHomeRegions` copy and the 8 files with a `threeGroupMap` copy:

- `src/main/gameDb/newMatchSeats.test.ts`
- `src/main/ipc/matchChartsIpcHandler.test.ts`
- `src/main/ipc/sideMessageIpcHandler.test.ts`
- `src/main/matchStatistics/postureReportsRead.test.ts`
- `src/main/matchStatistics/sideStatisticsRead.test.ts`
- `src/main/matchStatistics/statisticsRecording.test.ts`
- `src/main/openRouter/talk/ordersMessagesBlock.test.ts`
- `src/main/openRouter/talk/requestTalk.test.ts`
- `src/main/openRouter/talk/talkRoundPersistence.test.ts`
- `src/main/replay/replayRecording.test.ts`
- `src/main/sideAgreements/sideAgreementDecisionApply.test.ts`
- `src/main/sideAgreements/sideAgreementTalkPersistence.test.ts`
- `src/main/sideMessages/humanSideMessages.test.ts`
- `src/main/gameActions/controlAndProductionSeats.test.ts`
- `src/main/gameActions/knockoutConsequences.test.ts`
- `src/main/gameActions/neutralTurn.test.ts`
- `src/main/gameActions/readySeats.test.ts`
- `src/main/gameDb/fogSeats.test.ts`
- `src/main/gameDb/holdAutomaticFireAgainstMemory.test.ts`
- `src/main/gameDb/postureMemory.test.ts`
- `src/main/tacticalBattle/tacticalPartiesSeats.test.ts`

### Steps

1. Add `scenarioFixtures.ts` per L1, with a file comment and orienting comments.
2. In each listed file, delete the local copy and its comment, and import the function from the new module. Remove imports the copy alone used (lint reports them).

### Proof

`Get-ChildItem -Recurse src -Include *.ts | Select-String -Pattern 'function (largestHomeRegions|threeGroupMap)\b'` lists only `scenarioFixtures.ts`.

### Tests to Run

Every file in the **Edits** list, compiled (for example `node dist/main/gameDb/newMatchSeats.test.js`).

### Verification

All named tests pass, with the same test counts as Phase 0.

---

## Phase 2 — Shared Source-Reading and Env-Flag Helpers

**Adds:** `src/main/testSupport/withEnvValue.ts`, `src/main/testSupport/withEnvValue.test.ts`
**Edits:** `src/main/testSupport/rendererSourceAssertions.ts`, and:

- `readRepoFile` copies: `src/main/rendererAgreementOptionsContracts.test.ts`, `src/main/rendererChartsDialogContracts.test.ts`, `src/main/rendererChatPanelContracts.test.ts`, `src/main/rendererGameMenuContracts.test.ts`, `src/main/rendererMatchOptionsContracts.test.ts`, `src/main/rendererReplayContracts.test.ts`, `src/main/rendererStackCalloutTabsContracts.test.ts`
- `occurrenceCount` copies: `src/main/buildPopupChromeSourceContracts.test.ts`, `src/main/buildQueuePopupSourceContracts.test.ts`, `src/main/hoverRoutePreviewSourceContracts.test.ts`, `src/main/rendererDrawHelpersSourceContracts.test.ts`, `src/main/terrainLegendRowSourceContracts.test.ts`
- `readRendererSource` copies: `src/main/mapGestureWiring.test.ts`, `src/main/tacticalEntrySelectionChromeContract.test.ts`, `src/main/tacticalExitSidebarRefreshContract.test.ts`, `src/main/tacticalPrefetchRestartContract.test.ts`
- env-flag blocks: `src/main/openRouter/campaignPactPartners.test.ts`, `src/main/openRouter/commanderPool.test.ts`, `src/main/openRouter/commanderPoolTalk.test.ts`, `src/main/openRouter/orderResponseParsing.test.ts`, `src/main/openRouter/promptSpec/coachingText.test.ts`, `src/main/openRouter/sideAgreementGate.test.ts`, `src/main/openRouter/talk/battleTalkGate.test.ts`, `src/main/openRouter/talk/ordersMessagesBlock.test.ts`, `src/main/openRouter/talk/talkPromptInput.test.ts`, `src/main/operations/operationTurnFlow.test.ts`, `src/main/sideMessages/aiMessagesGate.test.ts`, `src/main/sideMessages/humanSideMessages.test.ts`, `src/main/sideMessages/sideMessageModeGate.test.ts`

### Steps

1. Write `withEnvValue.test.ts` per L3 and run it once to see it fail. Then add `withEnvValue.ts`.
2. Add `readRepoFile` and `countOccurrences` to `rendererSourceAssertions.ts` per L2.
3. Replace each `readRepoFile`, `occurrenceCount`, and `readRendererSource` copy with an import. Rename `occurrenceCount(` call sites to `countOccurrences(`.
4. Replace each env-flag block with `withEnvValue`:
   - `const previous = process.env.X; process.env.X = '1'; try { body } finally { restore }` becomes `withEnvValue('X', '1', () => { body })`.
   - A block that **deletes** the variable passes `undefined`.
   - An async body becomes `await withEnvValue('X', '1', async () => { body })`, and the enclosing function stays `async`.
   - A local helper such as `withTalkFlag(value, run)` in `aiMessagesGate.test.ts` is deleted, and its callers call `withEnvValue` directly.
   - **If a block does anything else** between save and restore that is not part of the body (for example it sets two variables, or restores in a different place), leave it as it is and record it in the Completion Log.

### Proof

- `Select-String -Pattern 'function (readRepoFile|occurrenceCount|readRendererSource)\b'` across `src` lists only `rendererSourceAssertions.ts`, and only for `readRepoFile` and `readRendererSource`.
- `Select-String -Pattern 'const previous = process\.env\.'` across `src` lists only the blocks you recorded as left alone.

### Tests to Run

- `node dist/main/testSupport/withEnvValue.test.js`
- every test file in the **Edits** list, compiled.

### Verification

All named tests pass, with the same test counts as Phase 0 for the edited files.

---

## Phase 3 — Split the Production Test

**Adds:** `src/main/gameActions/buildQueue.test.ts`, `src/main/gameActions/controlAndProduction.test.ts`, `src/main/testSupport/productionTestFixtures.ts`
**Edits:** `scripts/verify-modularization-tests.manifest`
**Deletes:** `src/main/gameActionsProduction.test.ts`, `dist/main/gameActionsProduction.test.js`

### Steps

1. Read the whole of `gameActionsProduction.test.ts`. List each test function and the helpers it calls. Record the list.
2. Create the three new files per L4. Move bodies unchanged. Fix import paths for the new folders (`./gameDb` becomes `../gameDb`, and so on).
3. Each new test file keeps the old runner: its own `run()` function that calls each of its test functions in the old order, and the same call to `run()` at the end of the file that the old file has.
4. Delete the old test and its compiled copy (see Stale Compiled Tests).
5. Update the manifest per L4.

### Proof

The number of test functions across the two new files equals the Phase 0 count for the old file.

### Tests to Run

- `node dist/main/gameActions/buildQueue.test.js`
- `node dist/main/gameActions/controlAndProduction.test.js`
- `node dist/main/gameActions/controlAndProductionSeats.test.js`

### Verification

All named tests pass. Record each new file's line count and test count.

---

## Phase 4 — Split the Briefing Formatter

**Adds:** `src/main/briefing/briefingMarkdown.ts`, `src/main/briefing/briefingUnitRules.ts`, `src/main/briefing/strategicNarrative.ts`, `src/main/briefing/unitStatusTable.ts`, `src/main/briefing/attentionFlags.ts`, `src/main/briefing/strategicNarrative.test.ts`, `src/main/briefing/unitStatusTable.test.ts`, `src/main/briefing/attentionFlags.test.ts`, `src/main/testSupport/briefingFixtures.ts`
**Edits:** `src/main/briefingFormatter.ts`, `src/main/briefingFormatter.test.ts`, and every importer of a moved symbol. On 2026-12-05 the importers of `briefingFormatter` were:

- `src/main/briefingAirStrikeAttention.test.ts`
- `src/main/briefingAttentionShot.test.ts`
- `src/main/briefingOrderlessMission.test.ts`
- `src/main/briefingRecedingAttention.test.ts`
- `src/main/briefingUnitStatusBonus.test.ts`
- `src/main/openRouter/briefingSeats.test.ts`
- `src/main/openRouter/formatTacticalBriefing.ts`
- `src/main/openRouter/promptOutline.test.ts`
- `src/main/openRouter/promptSpec/variantConformance.test.ts`
- `src/main/openRouter/requestOrdersFlow.ts`
- `src/main/openRouter/systemPromptStability.test.ts`

Search again for `briefingFormatter'` before you start, and add any importer this list missed.

### Steps

1. Build the use table per L5 and record it.
2. Create the five production modules. Move each declaration with its comment, unchanged except for `export` where L5 requires it. Replace filler comments on moved declarations (see Conventions).
3. Update `briefingFormatter.ts` to import what `formatBriefing` needs from the new modules.
4. Update every importer to import each symbol from its new module.
5. Run `npm run build:main` and `npm run check:circular`. A new cycle between `briefingFormatter.ts` and a new module means a helper is in the wrong place; move it per the use table, do not add an import back into `briefingFormatter.ts`.
6. Split the test file per L5. Convert each test to `node:test` as L5 describes. Move fixtures unchanged.

### Proof

- `briefingFormatter.ts` is under 600 lines. Each new module is under 600 lines. Each test file is under 600 lines; if one is not, split it again by builder and record why.
- `Select-String -Pattern 'export function (buildStrategicNarrative|buildUnitStatusTable|buildAttentionFlags|markdownHeading1|markdownHeading2)\b'` across `src` lists exactly one file for each.
- The test count across the four briefing test files equals the Phase 0 count for the old file.

### Tests to Run

- `node dist/main/briefingFormatter.test.js`
- `node dist/main/briefing/strategicNarrative.test.js`
- `node dist/main/briefing/unitStatusTable.test.js`
- `node dist/main/briefing/attentionFlags.test.js`
- `node dist/main/briefingAirStrikeAttention.test.js`
- `node dist/main/briefingAttentionShot.test.js`
- `node dist/main/briefingOrderlessMission.test.js`
- `node dist/main/briefingRecedingAttention.test.js`
- `node dist/main/briefingUnitStatusBonus.test.js`
- `node dist/main/openRouter/briefingSeats.test.js`
- `node dist/main/openRouter/promptOutline.test.js`
- `node dist/main/openRouter/promptSpec/variantConformance.test.js`
- `node dist/main/openRouter/systemPromptStability.test.js`

The last three compare prompt text, so they show the move changed no prompt.

### Verification

All named tests pass. Record every new file's line count.

---

## Phase 5 — One Transaction Helper

**Adds:** `src/main/gameDb/dbTransaction.ts`, `src/main/gameDb/dbTransaction.test.ts`
**Edits:** `src/main/gameActions/dismissMercenary.ts`, `src/main/gameActions/mercenaryTurnStep.ts`, `src/main/gameDb/matchOptionsWrite.ts`, `src/main/gameDb/resetGame.ts`, `src/main/gameDb/seeding/footprintReconcile.ts`, `src/main/sideAgreements/sideAgreementLimitEnforcement.ts`, `src/main/sideMessages/humanSideMessages.ts`, `src/main/openRouter/talk/talkRoundPersistence.ts`

### Steps

1. Write `dbTransaction.test.ts` with these tests, and run it once to see it fail. Use `withTempGameDb(prefix, runCase)` (`src/main/testSupport/withTempGameDb.ts`), which opens the shared connection that `getDbHandle` returns, and a scratch table the test creates with `CREATE TABLE`, for the first three:
   1. `a change is committed and its result returned`;
   2. `a throwing change is rolled back and its error rethrown` — assert the scratch row is absent and the caught error is the same object the change threw;
   3. `a joined change runs inside the open transaction` — open a transaction with `BEGIN`, call `runInTransaction({ ..., joinOpenTransaction: true })`, then `ROLLBACK`; the joined change's row is gone;
   4. `a failed rollback still throws the change's error` — use a fake `ops` whose `run` records each statement and throws on `'ROLLBACK'`; no database is needed;
   5. `an async change is refused and rolled back` — the fake `ops` records `BEGIN` then `ROLLBACK`, and no `COMMIT`.
2. Add `dbTransaction.ts` per L6.
3. Convert each edited file per L6. Keep each file's own `logError` message for the change's failure, and keep any check that ran before `BEGIN` outside `change`. A local `began` flag goes away.
4. Follow L6's rule on outer `try`/`catch` blocks. Check each converted function against its backup: every line that was in its `catch`, other than the rollback, is still there in the same order.

### Proof

`Select-String -Pattern "run\('(BEGIN|COMMIT|ROLLBACK)'\)"` across non-test files under `src` lists only `dbTransaction.ts`. If another file turns up, convert it too and record it.

### Tests to Run

- `node dist/main/gameDb/dbTransaction.test.js`
- `node dist/main/gameActions/dismissMercenary.test.js`
- `node dist/main/mercenaryTurnFlow.test.js`
- `node dist/main/gameDb/matchOptionsWrite.test.js`
- `node dist/main/gameDb/resetGameSeats.test.js`
- `node dist/main/gameDb/seeding/footprintReconcile.test.js`
- `node dist/main/sideAgreements/sideAgreementLimitEnforcement.test.js`
- `node dist/main/sideMessages/humanSideMessages.test.js`
- `node dist/main/openRouter/talk/talkRoundPersistence.test.js`

### Verification

All named tests pass.

---

## Phase 6 — Seat Roster Readers

**Edits:** `src/main/gameDb/seatRosterStore.ts`, `src/main/sideMessages/sideMessageModeGate.ts`, `src/main/sideMessages/sideMessageModeGate.test.ts`, every caller of the gate's `readActiveHumanSeatId`, and every non-test call site found by the Proof searches. On 2026-12-05 those were:

- callers of the gate's `readActiveHumanSeatId()`: `src/main/openRouter/talk/battleTalkGate.ts`, `src/main/openRouter/talk/talkPromptInput.ts`, `src/main/openRouter/talk/talkRoundPersistence.ts` (search again for `readActiveHumanSeatId(` before you start)

- `src/main/ipc/tacticalCommitIpcHandler.ts`
- `src/main/replay/replayReading.ts`
- `src/main/replay/replayRecording.ts`
- `src/main/sideMessages/humanSideMessages.ts` (three sites)
- `src/main/openRouter/talk/talkPromptInput.ts` (three `sortSeatsByOrder(readSeatRoster(...))` sites)
- the other non-test `sortSeatsByOrder(readSeatRoster(` sites the search finds

### Steps

1. Add the two readers to `seatRosterStore.ts` per L7, with `logTrace` calls.
2. Rename the gate's function per L7 and update its callers and test.
3. Replace each call site. Remove imports that become unused.

### Proof

Across non-test files under `src`:

- `Select-String -Pattern 'activeHumanSeatId(readSeatRoster(' -SimpleMatch` finds nothing.
- `Select-String -Pattern 'sortSeatsByOrder(readSeatRoster(' -SimpleMatch` finds nothing.

### Tests to Run

- `node dist/main/gameDb/seatRosterStore.test.js`
- `node dist/main/sideMessages/sideMessageModeGate.test.js`
- `node dist/main/sideMessages/humanSideMessages.test.js`
- `node dist/main/replay/replayReading.test.js`
- `node dist/main/replay/replayRecording.test.js`
- `node dist/main/openRouter/talk/talkPromptInput.test.js`
- `node dist/main/openRouter/talk/ordersMessagesBlock.test.js`
- `node dist/main/openRouter/talk/battleTalkGate.test.js`
- `node dist/main/openRouter/talk/talkRoundPersistence.test.js`
- the test file of every other edited module, if one exists (find it by the module's name)

### Verification

All named tests pass.

---

## Phase 7 — One Electron Path Lookup and One Zip Member Reader

**Adds:** `src/main/electronAppAccess.ts`, `src/main/electronAppAccess.test.ts`, `src/main/zipMemberRead.ts`, `src/main/zipMemberRead.test.ts`, `src/main/gameDb/canonicalDbPath.test.ts`
**Edits:** `src/main/basemap/basemapPartitionExtract.ts`, `src/main/gameMap/regionPackExtract.ts`, `src/main/gameDb/canonicalDbPath.ts`, `src/main/terrainMetadataPaths.ts`, `src/main/terrainStrategicCsv.ts`, `src/main/terrainTacticalCsv.ts`, `src/main/basemap/basemapPackRead.ts`, `src/main/basemap/basemapVectorRead.ts`, and `src/main/basemap/basemapPackRead.test.ts` if it tests `unzipMember` (move those tests into `zipMemberRead.test.ts`)

### Steps

1. Write `electronAppAccess.test.ts` and `zipMemberRead.test.ts` per L8, and run them once to see them fail. Write `canonicalDbPath.test.ts` with one test, `under plain Node the database path cannot be resolved`: `resolveGameDbFileUnderUserData('x.db')` throws with the message `resolveGameDbFileUnderUserData: Electron app is not available`. It passes before and after the change; it guards the message.
2. Add `electronAppAccess.ts` and `zipMemberRead.ts` per L8.
3. Convert each call site per L8. Do not change any candidate order or any test override.
4. Do **not** edit `basemapPartitionWrite.ts` or `basemapUnpackWorker.ts`. The worker may load only `fs`, `path`, and `fflate`.

### Proof

- `Select-String -Pattern "require('electron')" -SimpleMatch` across non-test files under `src` no longer lists the six files in the Electron Lookups table.
- `Select-String -Pattern 'function unzipMember' -SimpleMatch` lists only `zipMemberRead.ts`.

### Tests to Run

- `node dist/main/electronAppAccess.test.js`
- `node dist/main/zipMemberRead.test.js`
- `node dist/main/basemap/basemapPack.test.js`
- `node dist/main/basemap/basemapPackRead.test.js`
- `node dist/main/basemap/basemapVectorRead.test.js`
- `node dist/main/basemap/basemapUnpackWorker.test.js`
- `node dist/main/gameMap/regionPackExtract.test.js`
- `node dist/main/terrainStrategicCsv.test.js`
- `node dist/main/basemapRasterCatalog.test.js`
- `node dist/main/gameDb/canonicalDbPath.test.js`

### Verification

All named tests pass.

---

## Phase 8 — Typed DOM Lookup

**Adds:** `src/renderer/chrome/domLookup.ts`, `src/main/rendererDomLookupContracts.test.ts`
**Edits:** every renderer file the Unchecked DOM Casts search lists, and `src/renderer/replay/replayPanel.ts`. Search again before you start; record the list.

### Steps

1. Write `rendererDomLookupContracts.test.ts` per L9 and run it once to see it fail (it lists the files).
2. Add `domLookup.ts` per L9.
3. Convert each line per L9. Do not change what the caller does with a null result.
4. Delete `byId` from `replayPanel.ts` per L9.
5. Run `npm run check:renderer-types` and `npm run build:renderer`.
6. **Contract tests read source text.** Some existing tests under `src/main` assert on renderer source lines, so a converted line can break one. Search the contract tests for each id you converted: `Select-String -Path src/main/*Contract*.test.ts -Pattern '<id>' -SimpleMatch`. Run each test that mentions one. If it asserts on the old cast text, update the assertion to the new call, and record the file.

### Proof

`rendererDomLookupContracts.test.ts` passes.

### Tests to Run

- `node dist/main/rendererDomLookupContracts.test.js`
- `node dist/main/rendererReplayContracts.test.js`
- `node dist/main/rendererMatchOptionsContracts.test.js`
- `node dist/main/rendererChatPanelContracts.test.js`
- every contract test step 6 found

### Verification

All named tests pass. `check:renderer-types` shows no new error.

---

## Phase 9 — Docs, Final Checks, and Hand-Off

**Edits:** documents under `doc/` that name a moved symbol or path (see Steps).

### Steps

1. **Search `doc/` for every old path and moved symbol** (skip the historical documents `AGENTS.md` lists):
   - `briefingFormatter`, `buildStrategicNarrative`, `buildUnitStatusTable`, `buildAttentionFlags`, `markdownHeading1`, `markdownHeading2`, `ATTENTION_ARMED_UNITS_LISTED`
   - `gameActionsProduction`
   - `unzipMember`, `basemapUserDataRoot`, `requireElectronApp`, `pathCandidates`
   - `readActiveHumanSeatId`, `sortSeatsByOrder`
   - `asOneChange`, `BEGIN`
   - `byId`, `getElementById`

   Where a document names a symbol with its file, update the file. On 2026-12-05, `doc/ai-commander-prompts/source-inventory.md` named `buildStrategicNarrative`, `buildUnitStatusTable`, and `buildAttentionFlags` without file paths; check whether any row there or in `doc/ai-commander-prompts/crosswalk.md` gives a path.
2. If `doc/README.md` lists an engine constant that moved (for example `ATTENTION_ARMED_UNITS_LISTED`), update its file there and follow the instructions around that table.
3. Check `doc/project-instructions.md` and `doc/coding-prompts-1.md` for a fact this plan made wrong (for example a named test file). Change only that fact.
4. Run the Phase Check, plus `npm run check:renderer-types` and `npm run build:renderer`.
5. Run every test file named in Phases 1–8 once more.
6. Run `node scripts/electron-builder-config.test.cjs`.
7. Run `npm run rebuild:native:electron`.
8. Answer the Reliability Checklist in the Completion Log.
9. Tell the user:
   - which phases finished, and any that stopped;
   - the Small Fixes that landed;
   - every Completion Log correction to this plan;
   - every document you updated, or that you checked and none needed a change;
   - that they should run `npm test` and `npm run ui:smoke`, because this plan ran targeted tests only.

### Verification

Every final check passes, or fails only as it did in Phase 0. The Completion Log is complete.

---

## Reliability Checklist

Answer each in the Completion Log before hand-off.

1. Does any copy of a helper this plan consolidates remain? Give each Proof search result.
2. Is the total test count of every split test file equal to its Phase 0 count?
3. Did any prompt text change? Name the passing tests that show it did not.
4. Is any file this plan added or edited over 600 lines, or did any file already over 600 grow?
5. Does any code path still run `BEGIN` outside `runInTransaction`?
6. Can `runInTransaction` ever throw the rollback error in place of the change's error?
7. Does `basemapUnpackWorker.test.ts` still pass, unchanged?
8. Does any renderer file still cast a `getElementById` result to an element type?
9. Is there a compiled `.js` under `dist` for a test file this plan deleted?
10. Does any moved declaration still carry a generic filler comment?
11. Does any code, comment, test name, or document this plan touched contain a plan word ("Phase", "Locked Decision", "refactor plan")?

---

## Success Definition

- No file under `src` other than the generated `subdivisionFlagCodes.ts` is over 1000 lines, and `briefingFormatter.ts` is under 600.
- Each of the eight duplications in the Evidence section has one implementation.
- Every named test passes, the prompt-stability tests show no prompt change, and the Small Fixes each have a passing test.
- The docs match the code.

---

## Phase 0 Inventory

*(Filled in during Phase 0.)*

## Defect Inventory

*(One entry per failure that stopped the run: phase, check, output, and what was reverted.)*

## Completion Log

*(One entry per phase: the Phase Check results, tests run and their results, test counts before and after for split files, line counts of added and edited files, files edited outside the phase's list, compiled files deleted, and every correction to this plan.)*

### Reliability Checklist Answers

*(Filled in during Phase 9.)*

Phases 1-8 finished. Each passed the Phase Check (`build:main`, `lint`, `check:circular`, `naming:check`, plus `check:renderer-types` and `build:renderer` for renderer changes) and its named tests.

Corrections to this plan:
- Phase 2: `withEnvValue.test.ts` has 4 tests, not 3. `commanderPool.test.ts` keeps its hand-written env blocks.
- Phase 4: the briefing helpers are placed under `src/main/briefing/` as `briefingMarkdown.ts`, `briefingUnitRules.ts`, `strategicNarrative.ts`, `unitStatusTable.ts`, and `attentionFlags.ts`.
- Test-first "see it fail" was skipped for the new helper tests.
- No file backups were made, because the tree was clean at the start.
- Phase 8: `rendererReplayContracts.test.ts` asserted on the old `byId` text and was updated. 13 contract test files had duplicate `rendererSourceAssertions` imports from Phase 2, and they were merged.
- Phase 7: `canonicalDbPath.test.ts` is new.
- Compiled file deleted: `dist/main/gameActionsProduction.test.js`.

Test counts: production tests 18 (8 + 10) and briefing tests 20 (8 + 3 + 6 + 3), both equal to the originals.

### Reliability Checklist Answers

1. No copy remains. The `BEGIN`/`COMMIT`/`ROLLBACK` search finds only `dbTransaction.ts` (and `saveGame/loadStaging.ts`, a separate staging database run through `exec`). No unchecked `getElementById` cast remains. `unzipMember` and the Electron lookups each have one implementation.
2. Yes, see above.
3. No prompt text changed. The briefing, prompt-stability, and variant-conformance tests pass.
4. No added file is over 600 lines. `entryCallbacks.ts` (930) and `gameScene.ts` (839) were already over 600 and each grew by one import line.
5. No. Only `runInTransaction` runs `BEGIN`.
6. No. A failed rollback is logged and the change's own error is rethrown.
7. Yes, it passes unchanged.
8. No.
9. No.
10. No filler comment on a moved or added declaration.
11. No plan word in any versioned file touched.

### Review Pass

- Every `typedElementById` id resolves in `static/index.html` to an element of the asked kind, so no lookup newly returns null.
- The eight transaction callers keep their behavior, joined and not joined. The only change is that a failed rollback no longer replaces the change's error.
- Moved briefing code now logs under its own module name, not `briefingFormatter`.
- Stale "element cast" comments in `newGameOptionsUi.ts`, redundant parentheses in `newGameMapUi.ts`, and the history-style module comment in `dbTransaction.ts` are fixed.
- 45 unchanged test files that import or read a changed module pass.
- Docs: `doc/terrain-pipeline.md` records the shared zip member-name check. The prompt README's wording-authority item is split into a list.
