# Propaganda and the AI Messages Option Execution Plan

**Audience:** A coding agent that runs this plan from start to finish without asking questions.

**Goal:** Make AI commanders more entertaining and give the player more control over commander talk. The version becomes **3.9.0**.

The capability has four parts:

1. **Propaganda.** Every orders reply, on the world map and in a battle, carries a required `propaganda` field: one short broadcast to the commander's own people, in a persona that fits its home nation and stays the same from turn to turn. Each commander sees its own last three broadcasts and the last three of each rival AI commander. The player sees the broadcast in the message popup, between the `Messages:` heading and the message lines, and in the Reports entry. The match recording keeps it, and replay shows it.
2. **The AI messages option.** The Other section of Game Options gains an **AI messages** checkbox between Sight cues and Auto-start AI. It is checked by default and can be changed during a match. Unchecked, the match has no diplomacy step, no agreements, no messages between any sides (human or AI), no chat panel, and no message or agreement wording in any prompt. Propaganda is unaffected: it is always required and always shown.
3. **Agreement kinds used only for their purpose.** The diplomacy prompt tells commanders to use each agreement kind only for what it is, and not to propose, ask for, or bargain for an unavailable kind, either in a message or in an agreement's terms.
4. **Kinds at their limit.** The diplomacy prompt tells a commander which kinds it already holds with as many sides as allowed. It also says the commander may replace a held agreement with a new one, within the configured limits, by ending the old one in the same reply.

**Shape:**

- Phase 0 records a baseline.
- Phase 1 moves two large type declarations into their own files, so later phases have room in files near the 600-line limit. Behavior does not change.
- Phase 2 stores the AI messages choice with a match and lets the in-match dialog change it (part 2, storage).
- Phase 3 makes the main process obey the choice: talk, agreements, human messages, unread-message consults, and prompt wording (part 2, engine).
- Phase 4 adds the checkbox, links it to the agreement dropdowns, and hides the chat panel (part 2, screen).
- Phase 5 adds the propaganda table, its store, its recording event, and its new-match reset (part 1, storage).
- Phase 6 asks for propaganda in the orders reply, parses it, and stores it (part 1, model contract).
- Phase 7 shows commanders their own and their rivals' recent broadcasts (part 1, prompts).
- Phase 8 shows propaganda in the popup, the Reports tab, and replay (part 1, screen).
- Phase 9 tightens the agreement wording (parts 3 and 4).
- Phase 10 updates the docs, the release notes, and the version, runs the final checks, and hands off.

Each phase needs every phase before it. Each phase is verified by its own tests, or by the static checks when it touches only the renderer.

**Tech:** TypeScript (Electron main, renderer, and shared modules), `better-sqlite3`, `node:test` and plain `run()` test files, ESLint with the local `orienting-comments` and `seat-id-literals` rules, `scripts/check-circular-deps.cjs`.

**Shell:** Windows PowerShell. Working directory `F:\Projects\Personal\agent-wars-public`. Run one command at a time. Do not chain with `&&`. Search with `Get-ChildItem -Recurse src -Include *.ts | Select-String -Pattern '<text>' -SimpleMatch`.

---

## How to Use This Plan

- Run the phases in order, back to back. Do not pause between phases for review.
- **Targeted testing only.** Every phase ends with the Phase Check: the static checks plus the tests that phase names. Never run `npm test`, `npm run ui:smoke`, or `npm run doc:shots`, and never run test files the phase does not name. The user runs the full test, review, and fix pass afterwards.
- **Stop only when a check fails** and you cannot fix it within the phase's rules. Then:
  1. revert that phase (see Backup and Revert);
  2. record the failure in the Defect Inventory;
  3. stop, and tell the user which phase failed and why.
- A plan detail that turns out to be wrong (a symbol name, a line number, a file that already holds what a step asks for) is corrected and recorded in the Completion Log. Stop only if a Locked Decision would have to change.
- Never commit, push, stash, or run `git checkout`, `git restore`, `git reset`, `git mv`, `git rm`, or `git clean`. The user reviews every change.
- Read the whole phase before you edit anything. Each phase lists the files it **Edits** and the files it **Adds**.
  - Do not edit other files, with two exceptions: removing an import that lint reports unused in a listed file, and fixing a test that fails only because of a change the phase names. That second exception includes a test fixture that no longer compiles because a type gained a required field.
  - Record every such file in the Completion Log.
- Find code by the quoted text or the symbol name, not by a line number. Line numbers in this plan were taken on 2026-12-04 and may have drifted.
- Keep each file's line endings as they are. The source files use CRLF.
- **Code blocks are sketches** unless marked **Exact**.
  - Write the real code from the file you just read. When a sketch and the file disagree, the file wins; record the difference in the Completion Log.
  - Text marked **Exact** is copied character for character, including punctuation and spacing.
  - In Exact text, `${name}` means the value of that variable or constant, interpolated in a template literal.
  - Exact text is prompt or screen wording. Write it as a TypeScript string in the quoting style the file already uses, and escape an apostrophe or a double quote the way the lines around it do.

### Backup and Revert

Nothing is committed. Before each phase, copy every file the phase **edits** into a backup folder outside the repo. Set `$step` to the phase number and `$files` to that phase's **Edits** list.

```powershell
$step = '1'
$files = @('src/main/gameDb/resetGame.ts')
$backup = Join-Path $env:TEMP "aw-390-propaganda\step-$step"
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

Tests that open a database load `better-sqlite3` under Node, and `npm install` builds it for Electron. Phase 0 runs `npm run rebuild:native:node`. Phase 10 runs `npm run rebuild:native:electron` last, so the app starts again.

- **Native module lock.** If a rebuild fails with `EBUSY` on `better_sqlite3.node`:
  1. close any running Electron app;
  2. rename `node_modules/better-sqlite3/build/Release/better_sqlite3.node` to `better_sqlite3.node.locked`;
  3. run the rebuild again;
  4. delete the `.locked` file.

### Phase Check

Every phase from 1 to 10 ends with the Phase Check, run from the repo root:

```powershell
npm run build:main
npm run lint
npm run check:circular
```

- **New files.** When the phase adds a file under `src`, also run `npm run naming:check`. A name it rejects is fixed by renaming the new file or symbol, never by editing the naming rules. Record a rename in the Completion Log and use the new name in every later phase.
- **Shared or renderer files.** When the phase edits or adds a file under `src/shared`, `src/renderer`, or `static`, also run `npm run check:renderer-types` and then `npm run build:renderer`.
- **Tests.** Then run every test file the phase lists under **Tests to Run**, and no others. All must pass.
  - Run a test under `src/main` with `node dist/main/<path>.test.js`.
  - Run a test under `src/shared` with `node dist/shared/<path>.test.js`.
  - A Playwright test under `src/main` (its name ends in `Behavior.test.ts`) runs the same way.
- `check:circular` must print **no** new cycle.
- A static check or a named test that already failed in Phase 0 is not yours to fix. A **new** failure is.
- Never refresh `scripts/renderer-typecheck-baseline.json`, `scripts/circular-deps-baseline.json`, or any other baseline file to make a check pass.
- **No test may call a real model.** Do not start the app.
- Record each Phase Check result in the Completion Log.

---

## Evidence From the Code

These facts were checked before this plan was written. Later phases rely on them.

### Talk and Agreements

- **One switch turns talk off today.** `isTalkStageEnabled()` in `src/main/openRouter/commanderPoolRounds.ts` returns `!isEnvFlagEnabled('AGENT_WARS_DISABLE_TALK')`. It takes no arguments. Its production callers are:
  - `openCommanderTalkRoundAt` (same file);
  - `buildStrategicContextCoaching` in `promptSpec/coachingTextStrategic.ts`;
  - `buildTacticalContextCoaching` and `exitBattleBullet` in `promptSpec/coachingTextTactical.ts`;
  - `battleOrdersTruceText` in `talk/ordersMessagesBlock.ts`;
  - `sideAgreementsEnabled` and `sideAgreementsShownInBattle` in `sideAgreementGate.ts`.
- **The agreement gates follow that switch.** `sideAgreementsEnabled(mode)` is `mode === 'strategic' && isTalkStageEnabled() && sideAgreementKindsOffered()`. Every engine use of pacts (`readActivePactPartnerSeatIds`, `offeredPactKinds`, agreement decisions in the orders reply) goes through it. Making `isTalkStageEnabled()` follow the new option therefore turns off talk and every agreement use in one place.
- **Main-process gates may read the database.** `readSideAgreementAvailability()` already reads `gameDbOps` from `src/main/gameDb/dbConnection.ts` inside a gate with no arguments. A new gate can do the same.
- **What the flag leaves on today.**
  - The orders `Messages` section (threads, stances, records) and the `Messages from other sides:` rule bullets stay when the flag is set.
  - Human messages have no gate: `stageHumanSideMessage` and `sendStagedHumanSideMessages` in `src/main/sideMessages/humanSideMessages.ts` ignore it.
  - The chat panel ignores it.
  - This plan closes all of these gaps.
- **The orders prompt's Messages section** is built by `buildOrdersMessagesBlock({ seatId, inBattle, includeAgreements })` in `src/main/openRouter/talk/ordersMessagesBlock.ts`. `requestOrdersFlow.ts` calls it once and passes `.text` to `buildConsultPromptParts` as `sideMessagesBlock`, and passes `.shownMessageIds` to the success path so those messages are marked seen.
- **The message rule block** is `sideMessageRuleBlock({ talkStageEnabled, includeAgreements?, battleTruce?, battleAgreements? })` in `promptSpec/sideMessageRuleText.ts`. Its last sentence is `Nothing in your orders reply is sent to another side.`, which a propaganda field makes untrue.
- **Agreement prompt text** lives in `src/main/openRouter/promptSpec/diplomacyRuleText.ts`:
  - `SIDE_AGREEMENT_KIND_DESCRIPTIONS` (private) holds each kind's meaning.
  - `sideAgreementKindsBullet(kinds)` lists the offered kinds, and adds `No other kind of agreement can be recorded in this match.` when fewer than five are offered.
  - `SIDE_AGREEMENT_LIMIT_BULLETS` holds three bullets. Its second bullet already says how to switch sides.
  - `sideAgreementTalkBullets(kinds, includeLimits)` assembles the Agreements block.
- **The limits table** is written by `formatSideAgreementLimits({ rows, otherSides, note })` in `src/main/openRouter/talk/sideAgreementLimitText.ts`. Its rows come from `readSideAgreementLimitRows` in `src/main/sideAgreements/sideAgreementLimitRows.ts`, one row per available kind, including the number of sides the commander may still add.
- **The talk system text** is `buildTalkSystemText` in `src/main/openRouter/talk/talkSystemText.ts`. Its `What you may do in this step:` bullet list is a template literal near the end of the function.

### The Orders Reply

- **One reply envelope serves both theaters.** `ENVELOPE_FIELD_ORDER` and `ALWAYS_PRESENT_FIELDS` in `src/main/openRouter/promptSpec/envelopeContract.ts` decide the fields. `strategy` is always present.
- **The JSON schema** is built by `envelopeFieldSchema` and `buildOrdersEnvelopeResponseFormat` in `promptSpec/envelopeJsonSchema.ts`.
  - The default case of `envelopeFieldSchema` throws, so a new field needs a `case`.
  - `required` starts as `['strategy', 'orders']`.
- **The model is told about the fields** in `buildFinalJsonContractInstruction` in `src/main/openRouter/promptContracts.ts`:
  - the `headerSlots` map;
  - `strictSchemaParagraphs`, whose second entry explains `strategy`. Only `.slice(1)` is used with structured outputs.
- **Parsing.** `parseOrdersResponse` in `orderResponseParsing.ts` reads `strategy` with `typeof obj.strategy === 'string' ? obj.strategy.trim() : ''` and returns it as `strategy`. The parsed type is in `orderResponseTypes.ts`.
- **Storing the strategy.**
  - `requestOrdersApplyParsed.ts` calls `markSuccessfulConsultation(parsed.strategy)`.
  - `requestOrdersFlow.ts` wraps it as `recordSuccessfulConsultation({ seatId, turnNumber, tacticalBattle, strategyText, matchIdAtStart, generationAtStart, seenMessageIds })`.
  - `markSuccessfulConsultation(args)` in `requestOrdersConsultationMarks.ts` stores the note with `upsertTurnStrategyNote`. When `consultStillOnOpenMatch(...)` is true, it marks messages seen and calls `recordCommanderStrategy`.
- **The consult outcome reaches the renderer** through these steps:
  1. `commanderPoolConsult.ts` sets `strategy: prose(value.strategy)`.
  2. `CommanderConsultOutcome` in `commanderPoolSupport.ts` carries it.
  3. `applyConsultOutcome` in `commanderPoolSettle.ts` pushes a `CommanderDispatch` in two places.
  4. `CommanderDispatch` in `src/shared/commanderStatus.ts` reaches the renderer through `game:readCommanderPool`.

### The Popup, Reports, and Replay

- **The popup** is built from these modules:
  - `showCommanderMessageTabs` and `renderCommanderMessageTabs` in `src/renderer/openRouter/commanderMessageTabsUi.ts`;
  - tab state in `src/shared/commanderMessageTabs.ts` (`applyCommanderMessage`, `commanderDispatchHasProse`, `noteCommanderConsultWithoutProse`, `applyCommanderAbsence`);
  - sections from `buildAiStrategyToastSections` in `src/shared/aiStrategyToastContent.ts`;
  - the heading from `appendMapToastSectionHeader` in `src/renderer/openRouter/mapToastBody.ts`, a block `<strong>` ending in `:`.
- **The popup spacing** is set in `static/feedbackChrome.css`:
  - `#ai-strategy-toast .commander-message-line` has `margin-top: 1em`;
  - `.commander-message-line + .commander-message-line` has `margin-top: 0`;
  - `.commander-message-line:last-of-type` has `margin-bottom: 1em`;
  - a comment says those divs are the only divs in the panel.
- **The Reports entry** is `messageReportBody(meta)` in `src/renderer/chrome/consoleReports.ts`. Its `ConsoleReportMeta` has `messages` and `strategyText`. `fileCommanderMessage` in `src/renderer/openRouter/openRouterControls.ts` fills it.
- **Replay** rebuilds dispatches in `readDispatches(step)` in `src/main/replay/replayReading.ts`, from `commander_strategy`, `message_sent`, and `consultation` events.

### Recording and Tables

- **The recording registry.** `MATCH_EVENT_TYPES` and `MATCH_EVENT_FORMAT_VERSIONS` in `src/shared/matchRecording.ts` must change together.
  - `recordCommanderStrategy` and `recordSideMessageSent` in `src/main/recorder/matchRecordingEvents.ts` are the models for a new event.
  - A visibility value may be `'everyone'`, `'engine'`, or `{ seats: [...] }`.
- **Tables.** `src/main/gameDb/sideMessageTables.ts` is the model for an on-open table: DDL in a constant, `ensure…` that runs it, inclusion in `getFullDdl` (`schema.ts`), and a call in `applyAdditiveSchemaMigrations` (`additiveMigrations.ts`).
  - `matchFramePolicy.test.ts` fails unless every table is classified in `MATCH_TABLE_RECORDING_POLICY` (`src/main/recorder/matchFramePolicy.ts`).
  - `resetGameForNewMatch` deletes the side tables inside its transaction.
- **Home names.** `commandedSideName(state)` in `consultPromptPartsHelpers.ts` returns the seat's `homeRegion`. The orders system prompt opens with `You command ${commandedSideName(state)} in a WEGO ...`, so the model already knows its nation by name. The talk prompt uses `homeRegion` as the side label.

### Match Options and Screen

- **Sight cues is the model for a stored match switch.** Every place it touches:
  - `src/shared/sightCueSettings.ts`: the key, the defaults, `…ForRequest`, and `…FromStored`;
  - `readSightCuesEnabled` in `gameConfigKv.ts`;
  - the start payload `sightCues?` in `NewGameIpcPayload`;
  - `ResetGameForNewMatchOptions.sightCues?`;
  - the write in `resetGameForNewMatch`;
  - the snapshot field in `getGameStateSnapshot` (`fogState.ts`) and `gameStateTypes.ts`;
  - `MatchOptionsUpdate.sightCues` in `matchOptionsTypes.ts`;
  - `validateMatchOptionsUpdate` and `writeMatchOptions` in `matchOptionsWrite.ts`;
  - `EDITABLE_CONTROL_IDS`, `fillOptionControlsFromMatch`, and `readMatchOptionsUpdate` in `matchOptionsControls.ts`;
  - `readNewGameSightCues` in `newGameVictoryUi.ts`;
  - `readNewGameSeatsStart` in `newGameSidesUi.ts`;
  - the Start click in `newGame.ts`.
- **"Fog off disables Sight cues" is the model for "AI messages off disables the agreement dropdowns".** It is `src/renderer/gameplay/newGameSightCuesUi.ts` with the pure rule in `src/shared/sightCuesFogRule.ts`.
- **The agreement dropdowns are enabled in one place during a match.** In `lockOptionControls(editable, currentTurn)`, a loop over `NEW_GAME_AGREEMENT_SELECT_IDS` sets `disabled = false`. `src/main/rendererAgreementOptionsContracts.test.ts` asserts that this loop never sets `disabled = true`, so the new disabling must live in a separate function called after the loop.
- **The Other section** in `static/index.html` is `<div class="new-game-checks">`, a three-column grid (`.new-game-checks` in `static/newGameChrome.css`) holding Fog of war, Sight cues, and Auto-start AI. `scripts/ui-smoke/ui-smoke-new-game-checks.cjs` checks that the three share one row.
- **The chat panel** shows when `chatPanelShouldShow({ matchLoaded, playbackRunning, mapToastShowing, autoAdvance, replayActive })` in `src/shared/chatPanelState.ts` is true. `syncChatPanelVisibility()` in `src/renderer/chat/chatPanelVisibility.ts` feeds it from `S.gameState` (`src/renderer/core/state.ts`), and `applyGameStateSnapshot` calls it after every snapshot.

### Files Near the Size Limit

| File | Lines | Plan |
| --- | --- | --- |
| `src/main/gameDb/resetGame.ts` | 598 | Phase 1 moves `ResetGameForNewMatchOptions` out |
| `src/shared/ipc/ordersTypes.ts` | 635 | Phase 1 moves the three `NewGame…` types out |
| `src/main/gameDb/fogState.ts` | 598 | Phase 2 adds exactly one line |
| `src/main/openRouter/orderResponseParsing.ts` | 687 | In-place edits only; the line count must not grow |
| `src/main/openRouter/requestOrdersApplyParsed.ts` | 769 | In-place edits only; the line count must not grow |
| `src/main/openRouter/requestOrdersFlow.ts` | 655 | In-place edits only; the line count must not grow |
| `src/main/openRouter/consultPromptParts.ts` | 602 | Not edited |
| `src/main/gameDb/sideMessageStore.ts` | 579 | Not edited; draft cleanup goes in a new file |
| `src/renderer/chrome/controlTooltipText.ts` | 663 | Not edited; the new tooltip is an attribute in `static/index.html` |
| `static/newGameChrome.css` | 748 | One value changes in place |
| `scripts/ui-smoke/ui-smoke-new-game-checks.cjs` | 620 | In-place edit only; the line count must not grow |

---

## Questions Settled With the User

These answers are final. They are the source of the Locked Decisions.

| Question | Answer |
| --- | --- |
| Which call produces propaganda? | The orders reply, on the world map and in battle beats. There is no extra model call. A turn on which the consult policy skips a commander has no broadcast from it. |
| Who sees a broadcast? | The player (popup, Reports, recording, replay) and every other AI commander. |
| How much do commanders see? | The last three broadcasts of each rival AI commander, and their own last three. Fog does not hide them. A new broadcast never causes a consult by itself. |
| Can AI messages change mid-match? | Yes, like Sight cues and the agreement choices. |
| Do the prompts forbid unavailable kinds in messages too? | Yes, in messages and in agreement terms. Commanders decline when asked. |
| Popup heading when AI messages are off | `Messages:` stays, with the broadcast under it and no message lines. |
| Popup line style | `📣 ` (the megaphone and one space), then the broadcast in italics. No flag or name, because the tab already names the commander. |
| Prompt readability | Every prompt this plan changes stays readable for humans and agents: reasonable paragraph breaks, correct heading text, and heading levels that nest. |

---

## Non-Goals

- **No new model call.** Propaganda rides on the orders consult.
- **No propaganda from the human player.** Only AI commanders write it.
- **No consult caused by a broadcast.** `countUnreadPromptMessages` does not count broadcasts.
- **No fog filtering of broadcasts.** A broadcast is meant to be heard.
- **No change to how agreements are enforced, counted, or capped.** Phase 9 changes wording and adds one situation paragraph. It changes no rule.
- **No ban on informal talk in battles.** Battle diplomacy text is not changed by Phase 9.
- **No per-side limit wording.** The new at-limit lines cover the per-kind caps only, not `SIDE_AGREEMENT_MAX_OPEN_PER_SIDE`.
- **No change to the legacy `ReadyResult.aiStrategy` path.** The popup reads pool dispatches, and only those carry propaganda.
- **No new IPC channel.** The option rides on `game:newGame`, `game:setMatchOptions`, and the snapshot. Propaganda rides on `game:readCommanderPool`.
- **Files not to edit:** `src/main/openRouter/consultPromptParts.ts`, `src/main/gameDb/sideMessageStore.ts`, `src/renderer/chrome/controlTooltipText.ts`, anything under `.spec/completed/`, release notes before 3.9.0, and the historical documents named in `AGENTS.md`.
- Do not "improve" code next to a phase's target. Make only the edits listed.

---

## Conventions

These come from `.cursor/rules/` and `AGENTS.md`.

- **Orienting comments (rule 04).** Every new or changed declaration has a JSDoc block:
  - a one-line summary;
  - `Purpose:` (or `Contract:` for types and fields);
  - `When to use:`, `Expected outcome:`, and `Exceptions:`.

  Update every comment whose behavior this plan changes. No generic filler. A file-level block heads every new file, in the style of `src/main/openRouter/sideAgreementGate.ts`.
- **Logging (rule 02).** A new exported function under `src/main` logs with `logDebug` when it writes or decides, or `logTrace` when it only reads or formats. A caught exception logs with `logError`. A module under `src/shared` or `src/renderer` never imports the main-process logger. **Never log propaganda text or message text.** Log lengths, ids, seat ids, and flags.
- **No plan vocabulary (rule 12)** in code, comments, test names, or `doc/`. Do not write "Phase", "part 2", "Locked Decision", or "propaganda plan" there.
- **Size limits (rule 09).**
  - Each added source or test file stays under 600 lines.
  - An edited file under 600 lines stays under 600. Record every final line count in the Completion Log.
  - **A file already over 600 lines is edited in place only, and its line count must not grow.** When a new property is needed in such a file, put it on the line of an existing neighbor, or change an existing line to call a helper in a new file.
  - **Tests over 600 lines.** If a test in a file over 600 lines fails because of this plan, delete that one test from the big file, add its corrected version to a new sibling test file with the same test name, and record the move.
- **Arguments (rule 10).** Every new function takes one parameter object or at most three parameters.
- **Mutability (rule 13).** New fields are `readonly`. New collections are `readonly` arrays, `ReadonlySet`, or `ReadonlyMap`.
- **Names (rule 14).** New files and functions use camelCase. New types use PascalCase. Use the names this plan gives.
- **Seat ids.** Production code never writes a seat id as a string literal. Tests take seat ids from `AI_SEAT_IDS` and `HUMAN_SEAT_ID` in `src/shared/seatIds.ts`.
- **Reuse (rule 06).**
  - `areAiMessagesEnabled()` (Phase 3) is the only main-process reader of the option for behavior. `isTalkStageEnabled()` returns it.
  - `cleanSideMessageText` in `src/shared/sideMessages.ts` is the only text cleaner. `cleanPropagandaText` calls it.
  - `playerIdCodeFor` in `src/shared/unitIds.ts` is the only seat-to-code formatter.
  - `battleOpponentSeatId` is the only way to find a battle opponent.
  - `setSideCodeText` in `src/renderer/chrome/sideCodeTextHelpers.ts` writes every popup and Reports text that may contain a side code.
- **Tests (rule 03).** Test contracts, not private helpers. Copy the structure of the test file next to the one you add. A test that needs a match uses `withSeatedTempGameDb` (`src/main/testSupport/withSeatedTempGameDb.ts`) or `withFourSideMatch` (`src/main/testSupport/withFourSideMatch.ts`). Write each new test before the code it covers, and run it once to see it fail.
- **Env-flag tests.** A test that sets `AGENT_WARS_DISABLE_TALK` restores it in `finally`, as the existing ones do.
- **Docs.** Phase 10 updates `doc/`, `README.md`, and the release notes. Do not edit them earlier.

### Prompt Formatting

The user asked that every prompt stay readable for humans and agents. Every prompt text this plan adds or changes follows these rules:

- **Headings nest.** A section's heading is one level below its parent, and no level is skipped. The orders situation text uses `topLevelHeading` (`src/main/openRouter/promptSpec/sectionHeadings.ts`) for its sections. Read what that function returns, and use the same level the `Messages` section uses. The talk situation text uses `##` for its sections and `###` below them.
- **Heading text names its content.** Use the titles this plan gives. Put every new orders-section title in `sectionHeadings.ts` beside `SECTION_TITLE_MESSAGES`. Wherever `SECTION_TITLE_MESSAGES` appears in a list of titles (search for it), add the new titles beside it.
- **Blank lines.** One blank line before every heading and between paragraphs. Never two blank lines in a row, and no blank line at the start or end of a block.
- **Short paragraphs.** One idea per paragraph. A list of three or more items is a bullet list, not a sentence.
- **Tests.** Every new section has a test that runs `headingOutline` and `assertHeadingsNest` from `src/main/testSupport/promptOutlineHelpers.ts` over a full prompt that contains it. The same test asserts the prompt has no `\n\n\n`.
- **No word drift.** A rival is always called "commander" or "side" as the surrounding text does. A broadcast is called "propaganda" in the reply contract and "broadcast" in prose.

### Words Used in This Plan

| Word | Meaning |
| --- | --- |
| AI messages on | `areAiMessagesEnabled()` is true: the env flag is not set and the stored option is on, or missing |
| AI messages off | The opposite of AI messages on |
| broadcast | One stored propaganda text, from one AI commander on one consult |
| rival | Another AI seat still in the match. In a battle, only the battle opponent, and only when it is an AI seat |
| step | Where a consult happened: the world map on turn `t`, or battle `b`, beat `n`, during turn `t` |

---

## Locked Decisions

1. **The option.**
   - The `game_config` key is `ai_messages`, stored as `'1'` or `'0'`.
   - A new match with no choice stores on. A stored row that is missing or unreadable reads as **on**, so an older save keeps the behavior it had.
   - The env flag `AGENT_WARS_DISABLE_TALK` still works and wins: when it is set, AI messages are off whatever the option says.
2. **AI messages off means all of this, and nothing else changes:**
   - no talk round opens;
   - every agreement gate is false, so no agreement is shown, decided, or used by the engine;
   - stored agreements, messages, and stances are kept untouched, so they come back when the option is turned on again;
   - the orders prompt has no `Messages from other sides:` rule block and no Messages section (see decision 3);
   - `countUnreadPromptMessages` returns 0, so no consult is caused by a message;
   - a human cannot stage a message: `stageHumanSideMessage` refuses with the Exact text `AI messages are turned off for this match.`;
   - `sendStagedHumanSideMessages` sends nothing;
   - the side-message snapshot reports `canSend: false`;
   - the chat panel is hidden;
   - turning the option off during a match deletes every `staged` row of `side_messages` in the same transaction as the option write;
   - the five agreement dropdowns are disabled in Game Options. They keep their values, and their stored choices are unchanged;
   - a diplomacy round that was already running when the player turned the option off stores nothing. `persistTalkRound` checks `areAiMessagesEnabled()` when it persists and returns an empty map when it is false. The commander pool plans during the player's planning phase, and the Settings dialog can be applied then.

   Propaganda is unaffected by the option.
3. **The orders prompt with AI messages off.** `buildOrdersMessagesBlock` reads no threads and marks none seen. In place of the Messages section, it writes a section titled `Side Records` (constant `SECTION_TITLE_SIDE_RECORDS`) when either of these exists:
   - each other side's combat record, one line `- {label} ({code}): {record}`, followed by the existing sentence `Each record is counted by the game from the loss lines in Recent Turn Notes. It is not a claim by any side.`;
   - the hold-automatic-fire text.

   The records come straight from `readSideCombatRecords(seatId, currentTurnNumber)` (`src/main/briefing/sideCombatRecordText.ts`), not from `readTalkSides`. The sides read through `readTalkSides` carry stances, and their record text can include the stance-conflict sentence of `formatStanceConflict`. Labels and codes come from the seat roster and `playerIdCodeFor`, in seat order.

   It writes no stance, no stance-conflict sentence, no intro sentence, and no caution sentence. When neither exists, the text is null. `holdAutomaticFireAgainst` stays in the reply contract, because it is an orders feature.
4. **The message rule block with AI messages off** is the empty string. With AI messages on, the closing sentence changes as decision 11 says. Callers join it so that no empty line is left behind.
5. **Propaganda in the reply.**
   - `propaganda` is a string field, always present in the envelope, directly after `strategy`, in both theaters, and listed in the schema's `required`.
   - Parsing is lenient: a missing or non-string value is the empty string. A blank broadcast stores nothing, and the consult still succeeds.
   - `cleanPropagandaText` calls `cleanSideMessageText` with `PROPAGANDA_MAX_CHARS` (280).
6. **Storage.** New table `commander_propaganda`:

   **Exact** DDL:

   ```sql
   CREATE TABLE IF NOT EXISTS commander_propaganda (
     propaganda_id INTEGER PRIMARY KEY AUTOINCREMENT,
     seat_id TEXT NOT NULL,
     scope TEXT NOT NULL CHECK (scope IN ('strategic', 'tactical')),
     turn_number INTEGER NOT NULL,
     battle_id TEXT NOT NULL DEFAULT '',
     beat_number INTEGER NOT NULL DEFAULT 0,
     body TEXT NOT NULL,
     UNIQUE (seat_id, scope, turn_number, battle_id, beat_number)
   )
   ```

   - The table is written only when the consult still belongs to the open match (`consultStillOnOpenMatch`), next to `recordCommanderStrategy`.
   - A second broadcast for the same step replaces the body (`ON CONFLICT ... DO UPDATE SET body = excluded.body`).
   - `turn_number` is the strategic turn number in both scopes. On the world map `battle_id` is `''` and `beat_number` is 0. In a battle they are the battle id and the beat number, taken from `args.tacticalBattle.battleId` and `args.tacticalBattle.tacticalTurnNumber`, the same values `markSuccessfulConsultation` passes to the tactical `upsertTurnStrategyNote`. `turn_number` is `args.turnNumber` in both scopes.
   - `resetGameForNewMatch` deletes all rows. The frame policy excludes the table, because each broadcast is a recording event.
7. **Recording.** New event type `commander_propaganda`, format version 1, visibility `'everyone'`, `displayText` the broadcast, payload `{ seatId, propaganda }`. A blank broadcast writes nothing.
8. **The orders system text.** One paragraph follows the `strategy` paragraph in `strictSchemaParagraphs`. It is built by `buildPropagandaFieldParagraph(periodNoun)`.

   **Exact**:

   `The "propaganda" field is one short broadcast, at most ${PROPAGANDA_MAX_CHARS} characters, to the people of your own nation this ${periodNoun}. Speak as their leader, in one persona that fits your nation's history, culture, and way of speaking, and keep that persona from ${periodNoun} to ${periodNoun}. The Broadcasts section shows your recent broadcasts. Rally your people and show them the war as you want them to see it. Every other AI commander can read it, so never reveal your plans or where your units are.`

   The header slot is `"propaganda": "<broadcast>"`. The paragraph contains no number other than the limit, and neither the word "agreement" nor the word "message".
9. **The Broadcasts section.** Both the orders prompt and the talk prompt show it.
   - **Orders prompt:** directly before the Messages section, or before the Side Records section, at the same heading level.
   - **Talk prompt:** directly before `## Messages`.
   - **Title:** `Broadcasts` (constant `SECTION_TITLE_BROADCASTS`).
   - **Layout, Exact** (orders level shown as `#`; the talk prompt uses `##` and `###`):

     ```text
     # Broadcasts
     Each commander writes propaganda for its own people. A broadcast is a claim, not a fact reported by the game, and it is not addressed to you.

     ## Yours
     - Turn 4: "Our mountains have never bowed to an invader."
     - Turn 5, battle beat 2: "..."

     ## Rival Name (a2)
     - Turn 5: "..."
     ```

   - **Content:**
     - The commander's own last `PROPAGANDA_PROMPT_LINES` (3) broadcasts come first, under the heading `Yours`.
     - Then one subsection per rival in seat order, with that rival's last 3, labeled `{homeRegion} ({code})` from `playerIdCodeFor`.
     - Lines are oldest first. A double quote inside a broadcast prints as a single quote.
     - A world-map line reads `Turn {t}`. A battle line reads `Turn {t}, battle beat {n}`.
     - A rival with no broadcast has no subsection.
     - When the commander has none but a rival has some, `Yours` holds `- None yet.`.
     - When no one has any, the whole section is omitted.
10. **The popup.**
    - The Messages section appears when the dispatch has messages or a broadcast. Under its `Messages:` heading, the broadcast line comes first, then the message lines, then Strategy.
    - The broadcast line is a `div.commander-propaganda-line`: the text `📣 ` followed by an `<em>` holding the broadcast, written with `setSideCodeText`.
    - It has `margin-top: 1em; margin-bottom: 1em`. Its bottom margin collapses with the first message line's top margin, so every gap is `1em`, the same as today's gap under the heading.
    - A broadcast alone enables the tab and selects it, exactly as a strategy does.
11. **The orders rule block's closing sentence with AI messages on.**

    **Exact**:

    `You answer messages in the diplomacy step, not in your orders. Apart from your propaganda, which every AI commander can read, nothing in your orders reply is sent to another side.`
12. **The Reports entry.** A `p.console-report-propaganda` comes after the sender line and before the message lines. It holds `📣 ` and an `<em>` holding the broadcast.
13. **Replay.** `readDispatches(step)` sets `propaganda` from the step's newest `commander_propaganda` event per seat. A seat with only a broadcast still gets a dispatch.
14. **The checkbox.**
    - **Id:** `new-game-ai-messages-checkbox`.
    - **Label, Exact:** `AI messages`.
    - **Placement:** between Sight cues and Auto-start AI. The Other grid becomes **four columns** in one row: Fog of war, Sight cues, AI messages, Auto-start AI. The user chose this layout and accepted that a label may wrap onto two lines in its column.
    - **Tooltip, Exact:** `Leave this checked to let AI commanders send messages to each other and to you, and make agreements. Uncheck it and they only write propaganda for their own people. You can change this during a match.`
    - **Agreement-dropdown tooltip while AI messages is unchecked, Exact:** `Agreements need AI messages. Check AI messages to use them.`
    - **Game Options button tooltip, Exact:** `Nickname, victory rule, turn limit, AI-only battles, beat limit, bonuses, agreements, fog of war, Sight cues, AI messages, and Auto-start AI.`
15. **Agreement wording (Phase 9).**
    - **A new bullet** follows the kinds bullet in `sideAgreementTalkBullets`, so the block has ten bullets, or thirteen with the limits.

      **Exact**:

      `Use each kind only for what its description says. Never write the terms of a different kind of deal into an agreement, such as a promise to stop fighting in an agreement that is only about sharing information. When no kind you can use fits a deal, there is nothing to record for it.`
    - **The second limits bullet** becomes:

      **Exact**:

      `The game does not record a new agreement that would pass a limit in that table, and your next diplomacy step lists what was not recorded for that reason. When a kind is at its limit, do not seek it with another side unless you mean to replace one you hold. To replace one, set the status of your agreement of that kind with a current side to ended and record the new one in the same reply.`
    - **When the match offers fewer than five kinds**, the talk system text's `What you may do in this step:` list ends with one more bullet, built by `unavailableDealsBullet(kinds)`.

      **Exact**:

      `This match does not allow these deals between sides: ${list}. Do not propose, ask for, or bargain for any of them, in your messages or anywhere else. When another side asks for one, decline it.`

      `${list}` joins the plain names of the unavailable kinds in `SIDE_AGREEMENT_KINDS` order. One name stands alone. Two are joined with ` and `. Three or more are joined with `, ` and a final `, and `. The plain names are Exact:

      | Kind | Plain name |
      | --- | --- |
      | `non_aggression` | `pacts not to strike each other or enter each other's hexes` |
      | `ceasefire_in_place` | `ceasefires that hold the current lines` |
      | `no_entry_zone` | `zones that a side promises not to enter` |
      | `joint_action` | `joint attacks on a third side` |
      | `information_sharing` | `sharing what each side sees` |

      The bullet contains neither "agree" nor "agreement", so the existing all-off tests still hold. It appears on the world map only.

      The offered kinds are the `kinds` value `buildTalkSystemText` already computes (`options.agreementKinds ?? SIDE_AGREEMENT_KINDS`). When the availability cannot be read, `agreementKinds` is undefined, every kind counts as offered, and no bullet appears. An empty list means no kind is offered, so the bullet lists all five.
    - **The at-limit lines.** When a limits row has 0 more sides it may add, `formatSideAgreementLimits` adds a paragraph directly after the table, before the per-side paragraph.

      **Exact**, one line per such kind, in table order:

      ```text
      At their limit now:
      - ${kind}: you hold it with as many sides as allowed. To make it with another side, end one you hold in the same reply.
      ```

      There is no new heading. A kind whose cap is 0 is not in the table, so it gets no line.

---

## Phase 0 — Baseline

### Steps

1. Run `npm run rebuild:native:node`.
2. Run, one at a time, and record pass or fail for each: `npm run build:main`, `npm run lint`, `npm run check:circular`, `npm run naming:check`, `npm run check:renderer-types`, `npm run build:renderer`.
3. Run each of these tests and record pass or fail. If a path does not exist, find the test of that name with `Get-ChildItem -Recurse src -Filter <name>.test.ts`, use its real path here and in every later phase, and record the correction.
   - `node dist/shared/sightCueSettings.test.js`
   - `node dist/shared/chatPanelState.test.js`
   - `node dist/shared/commanderMessageTabs.test.js`
   - `node dist/shared/aiStrategyToastContent.test.js`
   - `node dist/shared/matchRecording.test.js`
   - `node dist/main/gameDb/matchOptionsWrite.test.js`
   - `node dist/main/ipc/matchOptionsIpcHandler.test.js`
   - `node dist/main/rendererMatchOptionsContracts.test.js`
   - `node dist/main/rendererAgreementOptionsContracts.test.js`
   - `node dist/main/rendererAgreementOptionsBehavior.test.js`
   - `node dist/main/gameDb/resetGameSeats.test.js`
   - `node dist/main/recorder/matchFramePolicy.test.js`
   - `node dist/main/recorder/matchRecordingEvents.test.js`
   - `node dist/main/replay/replayReading.test.js`
   - `node dist/main/sideMessages/humanSideMessages.test.js`
   - `node dist/main/openRouter/commanderPool.test.js`
   - `node dist/main/openRouter/commanderPoolTalk.test.js`
   - `node dist/main/openRouter/sideAgreementGate.test.js`
   - `node dist/main/openRouter/campaignPactPartners.test.js`
   - `node dist/main/openRouter/orderResponseParsing.test.js`
   - `node dist/main/openRouter/openRouterMatrix.test.js`
   - `node dist/main/openRouter/consultPromptParts.test.js`
   - `node dist/main/openRouter/systemPromptStability.test.js`
   - `node dist/main/openRouter/talk/talkPrompt.test.js`
   - `node dist/main/openRouter/talk/requestTalk.test.js`
   - `node dist/main/openRouter/talk/ordersMessagesBlock.test.js`
   - `node dist/main/openRouter/talk/talkRoundPersistence.test.js`
   - `node dist/main/openRouter/talk/sideAgreementLimitText.test.js`
   - `node dist/main/openRouter/tacticalPromptSectionParity.test.js`
   - `node dist/main/openRouter/promptSpec/envelopeContract.test.js`
   - `node dist/main/openRouter/promptSpec/envelopeJsonSchema.test.js`
   - `node dist/main/openRouter/promptSpec/sideMessageRuleText.test.js`
   - `node dist/main/openRouter/promptSpec/diplomacyRuleText.test.js`
   - `node dist/main/openRouter/promptSpec/coachingText.test.js`
   - `node dist/main/openRouter/promptSpec/doctrineText.test.js`
   - `node dist/main/operations/operationTurnFlow.test.js`
4. Record in the Phase 0 Inventory the line count of every file a later phase edits. Count with `(Get-Content <file>).Count`.
5. Confirm that `countUnreadPromptMessages` is still defined in `src/main/openRouter/talk/talkPromptInput.ts`, for Phase 3. If it has moved, record its new file.

### Verification

The Phase 0 Inventory is filled in. Nothing under `src`, `static`, or `doc` has changed.

---

## Phase 1 — Make Room in Two Large Files

Two pure moves. No behavior, name, or comment text changes.

**Edits:**
- `src/main/gameDb/resetGame.ts`
- `src/shared/ipc/ordersTypes.ts`

**Adds:**
- `src/main/gameDb/resetGameOptions.ts`
- `src/shared/ipc/newGameTypes.ts`

### Steps

1. **Move the reset options.** Cut `export interface ResetGameForNewMatchOptions { ... }`, with its JSDoc block, from `resetGame.ts` into the new `resetGameOptions.ts`.
   - Give the new file a file-level block: what the options are and that `resetGameForNewMatch` reads them.
   - Move the type imports the interface needs, such as `BonusLevel`, `GameSize`, `AiOnlyBattleMode`, `AiOnlyBeatLimit`, `VictoryRule`, and `NewGameSeatInput`. Keep in `resetGame.ts` any import it still uses.
   - In `resetGame.ts`, import the type for its own use, and re-export it, **Exact**: `export type { ResetGameForNewMatchOptions } from './resetGameOptions';`. Every existing importer keeps working.
2. **Move the new-game payload types.** Cut `NewGameCommanderInput`, `NewGameSeatInput`, and `NewGameIpcPayload`, each with its JSDoc block, from `ordersTypes.ts` into the new `newGameTypes.ts`.
   - Give the new file a file-level block.
   - Move the imports only they use (for example `SeatKind`, `DoctrineChoice`, `ProviderSortChoice`, `SideAgreementOptions`, `AiOnlyBattleMode`, `VictoryRule`, `GameSize`, `BonusLevel`). Keep any import `ordersTypes.ts` still needs.
   - In `ordersTypes.ts`, re-export them, **Exact**: `export type { NewGameCommanderInput, NewGameSeatInput, NewGameIpcPayload } from './newGameTypes';`.
3. Do not change any importer. The re-exports keep them working. If `check:circular` reports a new cycle, import the moved types in the new files from their original modules exactly as the old file did.

### Tests to Run

- `node dist/main/gameDb/resetGameSeats.test.js`
- `node dist/main/gameDb/matchOptionsWrite.test.js`

### Verification

The Phase Check passes, with `naming:check`, `check:renderer-types`, and `build:renderer`. `resetGame.ts` and `ordersTypes.ts` are each well under 600 lines. Record both counts.

---

## Phase 2 — Store the AI Messages Choice

**Edits:**
- `src/main/gameDb/gameConfigKv.ts`
- `src/main/gameDb/resetGameOptions.ts`
- `src/main/gameDb/resetGame.ts`
- `src/shared/ipc/newGameTypes.ts`
- `src/main/ipc/newGameIpcHandler.ts`
- `src/main/gameDb/fogState.ts`
- `src/shared/ipc/gameStateTypes.ts`
- `src/shared/ipc/matchOptionsTypes.ts`
- `src/main/gameDb/matchOptionsWrite.ts`
- `src/main/gameDb/matchOptionsWrite.test.ts`
- `src/main/ipc/matchOptionsIpcHandler.test.ts` (fixture only)

**Adds:**
- `src/shared/aiMessagesSetting.ts`
- `src/shared/aiMessagesSetting.test.ts`
- `src/main/gameDb/sideMessageDrafts.ts`

### Steps

1. **`src/shared/aiMessagesSetting.ts`**, modeled on `src/shared/sightCueSettings.ts`:
   - `AI_MESSAGES_CONFIG_KEY = 'ai_messages'`;
   - `DEFAULT_AI_MESSAGES = true`;
   - `STORED_AI_MESSAGES_WHEN_MISSING = true`;
   - `aiMessagesForRequest(value: unknown): boolean` returns the value when it is a boolean, otherwise the default;
   - `aiMessagesFromStored(value: unknown): boolean` reads `'1'` as true and `'0'` as false, and anything else as the when-missing value.

   It does not import the logger.
2. **`readAiMessagesEnabled(ops: GameConfigKvDbOps): boolean`** in `gameConfigKv.ts`, a copy of the shape of `readSightCuesEnabled`. With no database, it returns `STORED_AI_MESSAGES_WHEN_MISSING`.
3. **The new-match payload and reset options.**
   - Add `readonly aiMessages?: boolean;` to `NewGameIpcPayload` and to `ResetGameForNewMatchOptions`, each with a comment like the `sightCues` one. The Contract says that omitted or non-boolean stores on, and that it is stored as `ai_messages`.
   - In `newGameIpcHandler.ts`, log `aiMessages` next to `sightCues`, and pass `aiMessages: payload?.aiMessages` next to `sightCues`.
4. **`resetGameForNewMatch`.**
   - Compute `const aiMessages = aiMessagesForRequest(options?.aiMessages);` next to `sightCues`, and add it to the existing `logDebug` object.
   - Inside the transaction, next to the `SIGHT_CUES_CONFIG_KEY` upsert, write `upsertGameConfigValue({ run }, AI_MESSAGES_CONFIG_KEY, aiMessages ? '1' : '0');`.
5. **Snapshot.**
   - In `gameStateTypes.ts`, add `aiMessages?: boolean` after `sightCues`. Its Contract says it is absent on an empty snapshot, and that readers treat a missing value as on.
   - In `fogState.ts`, add exactly one line after `sightCues: readSightCuesEnabled(ops),`: `aiMessages: readAiMessagesEnabled(ops),`. Add `readAiMessagesEnabled` to the existing import from `./gameConfigKv`, on the same line, so the file grows by one line at most. If that import is a multi-line list, add the name to the end of an existing line in that list.
6. **`MatchOptionsUpdate`.** Add `readonly aiMessages: boolean;` after `sightCues`, with a comment: stored as `game_config.ai_messages`, `'1'` or `'0'`; turning it off deletes staged message drafts.
7. **`src/main/gameDb/sideMessageDrafts.ts`.** Export `deleteStagedSideMessages(ops: { run: ... }): void`, which runs `DELETE FROM side_messages WHERE status = 'staged'`.
   - Use the `run` type that `matchOptionsWrite.ts` already passes to `upsertGameConfigValue`.
   - It logs `logDebug` and does not catch. The caller's transaction handles failure.
8. **`matchOptionsWrite.ts`.**
   - `validateMatchOptionsUpdate`: destructure `aiMessages`. Refuse a non-boolean with the Exact reason `The AI messages choice must be on or off.`. Include it in the cleaned update.
   - `writeMatchOptions`:
     - Read `const aiMessagesBefore = readAiMessagesEnabled(gameDbOps);` beside `sightCuesBefore`.
     - Inside the transaction, upsert `AI_MESSAGES_CONFIG_KEY`. When `aiMessagesBefore && !update.aiMessages`, call `deleteStagedSideMessages({ run })`.
     - Add `aiMessages` to the before and after objects of the existing `logInfo('matchOptions write', ...)`.
9. **Fixtures.** Add `aiMessages: true` to `BASE_UPDATE` in `matchOptionsWrite.test.ts`, to the fixture in `matchOptionsIpcHandler.test.ts`, and to any other fixture the compiler names.

### Tests

- **`aiMessagesSetting.test.ts`:**
  - `aiMessagesForRequest(false)` is false; `true` is true; `undefined` and `'no'` are true.
  - `aiMessagesFromStored('0')` is false; `'1'` is true; `null` and `'x'` are true.
- **In `matchOptionsWrite.test.ts`, add:**
  - "turning AI messages off stores 0 and deletes staged drafts": stage a human draft (use `stageHumanSideMessage`, or insert a `staged` row the way `humanSideMessages.test.ts` does), write `aiMessages: false`, then read `readAiMessagesEnabled` as false and find no staged row.
  - "turning AI messages on keeps sent messages": a `sent` row survives an off-then-on write.
  - "a non-boolean AI messages choice is refused", with the Exact reason.
- **A new-match case:** in `resetGameSeats.test.ts`, or the test of `resetGameForNewMatch` that already checks `sight_cues`, `aiMessages: false` stores `'0'`, and an omitted value stores `'1'`.

### Tests to Run

- `node dist/shared/aiMessagesSetting.test.js`
- `node dist/main/gameDb/matchOptionsWrite.test.js`
- `node dist/main/ipc/matchOptionsIpcHandler.test.js`
- `node dist/main/gameDb/resetGameSeats.test.js`

### Verification

The Phase Check passes, with `naming:check`, `check:renderer-types`, and `build:renderer`. `fogState.ts` is at most 600 lines.

---

## Phase 3 — The Engine Obeys AI Messages

**Edits:**
- `src/main/openRouter/commanderPoolRounds.ts`
- `src/main/sideMessages/humanSideMessages.ts`
- `src/main/ipc/sideMessageIpcHandler.ts`
- `src/main/openRouter/talk/talkPromptInput.ts` (`countUnreadPromptMessages`)
- `src/main/openRouter/talk/talkRoundPersistence.ts`
- `src/main/openRouter/talk/talkRoundPersistence.test.ts`
- `src/main/openRouter/talk/ordersMessagesBlock.ts`
- `src/main/openRouter/promptSpec/sectionHeadings.ts`
- `src/main/openRouter/promptSpec/sideMessageRuleText.ts`
- `src/main/openRouter/promptSpec/coachingTextStrategic.ts`
- `src/main/openRouter/promptSpec/coachingTextTactical.ts`
- `src/main/openRouter/promptSpec/sideMessageRuleText.test.ts`
- `src/main/openRouter/promptSpec/coachingText.test.ts`
- `src/main/openRouter/talk/ordersMessagesBlock.test.ts`
- `src/main/sideMessages/humanSideMessages.test.ts`

**Adds:**
- `src/main/sideMessages/aiMessagesGate.ts`
- `src/main/sideMessages/aiMessagesGate.test.ts`

### Steps

1. **`aiMessagesGate.ts`.** Export `areAiMessagesEnabled(): boolean`:
   - It returns false when `isEnvFlagEnabled('AGENT_WARS_DISABLE_TALK')` is true.
   - Otherwise it returns `readAiMessagesEnabled(gameDbOps)` when `hasDbHandle()` is true, and `STORED_AI_MESSAGES_WHEN_MISSING` otherwise.
   - It catches a read error, logs `logError`, and returns `STORED_AI_MESSAGES_WHEN_MISSING`.
   - It logs `logTrace` with `{ enabled, envDisabled }`.
2. **`isTalkStageEnabled()`** in `commanderPoolRounds.ts` returns `areAiMessagesEnabled()`. Rewrite its comment: talk runs only while AI messages are on, and the env flag turns AI messages off for the process. Do not change any of its callers. The agreement gates follow it already.
3. **Human messages** (`humanSideMessages.ts`):
   - Add the constant `SIDE_MESSAGE_AI_MESSAGES_OFF` with the Exact text `AI messages are turned off for this match.`, in the style of the other refusal constants.
   - `stageHumanSideMessage` checks `areAiMessagesEnabled()` first, and returns `{ success: false, reason: SIDE_MESSAGE_AI_MESSAGES_OFF }` when it is false.
   - `sendStagedHumanSideMessages` returns a count of 0 without sending when it is false. It deletes nothing, because the option write already deleted the drafts.
4. **The thread snapshot.** In `buildSideMessageThreadSnapshot` (`sideMessageIpcHandler.ts`), `canSend` is also false while `areAiMessagesEnabled()` is false.
5. **Unread messages.** `countUnreadPromptMessages` returns 0 while `areAiMessagesEnabled()` is false, so no consult is requested for an unread message. Log the short-circuit with `logTrace`.
6. **A diplomacy round already running.** In `persistTalkRound` (`talkRoundPersistence.ts`), extend the existing early return: also return `new Map()` when `areAiMessagesEnabled()` is false, and log it with `logDebug` (`{ aiMessagesEnabled: false }`). Nothing from that round is written: no message, stance, or agreement.
7. **`sectionHeadings.ts`.** Add `SECTION_TITLE_SIDE_RECORDS = 'Side Records' as const`, with a comment, beside `SECTION_TITLE_MESSAGES`. Register it wherever `SECTION_TITLE_MESSAGES` appears in a list of titles.
8. **`buildOrdersMessagesBlock`.**
   - At its start, when `areAiMessagesEnabled()` is false, return the result of a private helper `buildSideRecordsBlock(args)` in the same file. The on path stays exactly as it is now.
   - `buildSideRecordsBlock` follows Locked Decision 3:
     - it reads no threads and no stances, so `shownMessageIds` is `[]`;
     - it reads the records with `readSideCombatRecords(args.seatId, readTurnNumberOrFirst(gameDbOps.getOne))`, and labels them from `sortSeatsByOrder(readSeatRoster(gameDbOps))` with `playerIdCodeFor`, skipping the commander's own seat;
     - it reads the hold-automatic-fire text the same way the on path does. That function takes the `sides` from `readTalkSides`, so passing them is allowed; only their stance and record fields must not be printed;
     - it writes the `Side Records` section, or returns `{ text: null, shownMessageIds: [] }` when there is no record and no hold-fire text.
   - The file must stay under 600 lines.
   - Update the function's comment.
9. **`sideMessageRuleBlock`.**
   - When `talkStageEnabled` is false, return `''`.
   - When it is true, the closing sentence is Locked Decision 11's Exact text. Today's talk-on closing is replaced. The talk-off closing no longer exists.
   - Update the comment.
10. **The coaching builders.**
    - In `buildStrategicContextCoaching`, build the message as a list of non-empty parts joined with `\n`, so an empty rule block leaves no blank line. With a non-empty rule block the result must be character for character what it is today.
    - In `buildTacticalContextCoaching`, do the same wherever it places `sideMessageRuleBlock(...)`.
    - Make no other change to those strings.

### Tests

- **`aiMessagesGate.test.ts`, with a seated temp database:**
  - on by default;
  - off after `upsertGameConfigValue(..., 'ai_messages', '0')`;
  - off with the env flag set even when the row is `'1'`;
  - on with no database open.
- **`humanSideMessages.test.ts`:** with `ai_messages` stored as `'0'`, staging returns the Exact refusal, and `sendStagedHumanSideMessages` returns 0.
- **`ordersMessagesBlock.test.ts`:**
  - With AI messages off, a seat with a thread, a friendly stance, and a recent loss to that side gets text that:
    - starts with the `Side Records` heading;
    - holds the record line;
    - holds no thread line, no `stance` (in any case), and no `claim`, so the stance-conflict sentence is absent too;
    - has `shownMessageIds` equal to `[]`, and the unread message is still unread afterwards.
  - With nothing to show, the text is null.
  - Update the existing env-flag cases to this new contract.
- **`talkRoundPersistence.test.ts`:** with `ai_messages` stored as `'0'`, persisting a round whose seat spoke writes no `side_messages` row and returns an empty map.
- **`sideMessageRuleText.test.ts`:**
  - Replace "talk off leaves out only the diplomacy sentence" with "with talk off the rule block is empty".
  - Add a case that the talk-on block ends with the Exact closing of Locked Decision 11.
- **`coachingText.test.ts`:**
  - With the env flag set, the strategic and tactical coaching contain no `Messages from other sides:` and no `\n\n\n`.
  - Update the two existing env-flag cases to that contract.
- Run `commanderPoolTalk.test.js`, `commanderPool.test.js`, `sideAgreementGate.test.js`, `campaignPactPartners.test.js`, `operationTurnFlow.test.js`, `openRouterMatrix.test.js`, `consultPromptParts.test.js`, and `doctrineText.test.js` unchanged. They must pass. If one fails only because the env-flag rule block is now empty, update that assertion and record it.

### Tests to Run

- `node dist/main/sideMessages/aiMessagesGate.test.js`
- `node dist/main/sideMessages/humanSideMessages.test.js`
- `node dist/main/openRouter/talk/ordersMessagesBlock.test.js`
- `node dist/main/openRouter/talk/talkRoundPersistence.test.js`
- `node dist/main/openRouter/promptSpec/sideMessageRuleText.test.js`
- `node dist/main/openRouter/promptSpec/coachingText.test.js`
- `node dist/main/openRouter/commanderPoolTalk.test.js`
- `node dist/main/openRouter/commanderPool.test.js`
- `node dist/main/openRouter/sideAgreementGate.test.js`
- `node dist/main/openRouter/campaignPactPartners.test.js`
- `node dist/main/operations/operationTurnFlow.test.js`
- `node dist/main/openRouter/openRouterMatrix.test.js`
- `node dist/main/openRouter/consultPromptParts.test.js`
- `node dist/main/openRouter/promptSpec/doctrineText.test.js`

### Verification

The Phase Check passes, with `naming:check`. `commanderPoolRounds.ts` imports `areAiMessagesEnabled`, and `aiMessagesGate.ts` is the only production file that reads `AGENT_WARS_DISABLE_TALK`.

---

## Phase 4 — The Checkbox, the Dropdowns, and the Chat Panel

**Edits:**
- `static/index.html`
- `static/newGameChrome.css`
- `src/renderer/gameplay/newGameOptionsUi.ts`
- `src/renderer/gameplay/newGameSidesUi.ts`
- `src/renderer/gameplay/newGame.ts`
- `src/renderer/gameplay/matchOptionsControls.ts`
- `src/shared/chatPanelState.ts`
- `src/shared/chatPanelState.test.ts`
- `src/renderer/chat/chatPanelVisibility.ts`
- `src/shared/aiMessagesSetting.ts`
- `src/shared/aiMessagesSetting.test.ts`
- `scripts/ui-smoke/ui-smoke-new-game-checks.cjs`

**Adds:**
- `src/renderer/gameplay/newGameAiMessagesUi.ts`

### Steps

1. **Markup.**
   - In `static/index.html`, insert the AI messages label between the Sight cues label and the Auto-start AI label, in the same form, `checked`, with the Exact label and tooltip of Locked Decision 14.
   - Change the Game Options button tooltip to its Exact text.
2. **Layout.** In `.new-game-checks` (`static/newGameChrome.css`), change `repeat(3, minmax(0, 1fr))` to `repeat(4, minmax(0, 1fr))`. Change nothing else in that file. The rule `.new-game-checks .new-game-check` already uses `display: flex` with `align-items: flex-start`, so a label that wraps stays beside its box, top-aligned.
3. **The pure rule** in `aiMessagesSetting.ts`:
   - Add `AGREEMENTS_NEED_AI_MESSAGES_TOOLTIP`, with Locked Decision 14's Exact dropdown tooltip.
   - Add `agreementSelectsDisabled(args: { readonly editable: boolean; readonly aiMessages: boolean }): boolean`, which returns `!args.editable || !args.aiMessages`.
4. **`newGameAiMessagesUi.ts`:**
   - `AI_MESSAGES_CHECKBOX_ID = 'new-game-ai-messages-checkbox'`.
   - `readNewGameAiMessages(): boolean` returns the box's `checked`, or `DEFAULT_AI_MESSAGES` when the box is missing.
   - `syncAgreementSelectsWithAiMessages(args: { readonly editable: boolean }): void` works like this:
     - For each id in `NEW_GAME_AGREEMENT_SELECT_IDS`, set `disabled = agreementSelectsDisabled({ editable, aiMessages: readNewGameAiMessages() })`.
     - The first time it sees a select, store its current `data-control-tooltip` in `data-agreement-tooltip`.
     - While AI messages is unchecked, set the tooltip to `AGREEMENTS_NEED_AI_MESSAGES_TOOLTIP`. Otherwise restore the stored tooltip.
     - It never changes a select's value.
   - `registerAiMessagesAgreementLink(): void` adds a `change` listener on the checkbox that calls `syncAgreementSelectsWithAiMessages({ editable: true })`.
5. **New game.**
   - In `resetNewGameOptionControls` (`newGameOptionsUi.ts`), check the AI messages box when it exists, then call `syncAgreementSelectsWithAiMessages({ editable: true })` after the agreement dropdowns are reset.
   - In `registerNewGameButton` (`newGame.ts`), call `registerAiMessagesAgreementLink()` next to `registerFogSightCuesLink()`.
   - Add `aiMessages: readNewGameAiMessages()` to the start payload, beside `sightCues` in `readNewGameSeatsStart` and its type (`newGameSidesUi.ts`), and pass it in `newGame.ts` the way `sightCues` is passed.
6. **The in-match dialog** (`matchOptionsControls.ts`):
   - Add `'new-game-ai-messages-checkbox'` to `EDITABLE_CONTROL_IDS`.
   - In `fillOptionControlsFromMatch`, set the box with `live.aiMessages !== false`, next to Sight cues.
   - In `lockOptionControls`, on both the read-only path and the editable path, call `syncAgreementSelectsWithAiMessages({ editable })` after the agreement loop or the disable-all step, before `lockSightCuesWhenFogOff()`. The agreement loop itself stays unchanged.
   - In `readMatchOptionsUpdate`, add `aiMessages: readNewGameAiMessages()`.
7. **The chat panel.**
   - Add `readonly aiMessages: boolean` to the `chatPanelShouldShow` argument, with a Contract comment. The panel shows only when it is also true.
   - In `syncChatPanelVisibility`, pass `aiMessages: S.gameState?.aiMessages !== false`.
8. **The smoke check.** In `ui-smoke-new-game-checks.cjs`, change the Other check so that it expects one row of four:
   - Fog of war, Sight cues, AI messages, and Auto-start AI start at the same `y`, in that order from left to right.
   - All four labels have the same width.

   Add `'#new-game-ai-messages-checkbox'` and `'label[for="new-game-ai-messages-checkbox"]'` to `needs`. **The file's line count must not grow.** Extend the existing conditions and messages in place (for example `near(aiMessages.y, fog.y)` inside the existing `if`, and a fourth name in each failure message) instead of adding new `if` blocks. Declare `aiMessages` on the same line as `autoStart` if a new line would be needed. Do not run the smoke test.

### Tests

- **`aiMessagesSetting.test.ts`:** `agreementSelectsDisabled` is false only when both `editable` and `aiMessages` are true.
- **`chatPanelState.test.ts`:** the panel is hidden with `aiMessages: false` when every other input would show it, and shown with `true`. Add `aiMessages: true` to the existing fixtures.
- **Run unchanged:**
  - `rendererMatchOptionsContracts.test.js`;
  - `rendererAgreementOptionsContracts.test.js`;
  - `rendererAgreementOptionsBehavior.test.js`. If its fixture has no AI messages box, `readNewGameAiMessages()` returns the default (on), so the dropdowns stay enabled while editable and the test holds. If the fixture is built from `static/index.html`, the box is checked by default with the same result.

  If the contract test's regex reads the new call as a disabling write, move the call outside the matched span and record it. Do not change the regex.

### Tests to Run

- `node dist/shared/aiMessagesSetting.test.js`
- `node dist/shared/chatPanelState.test.js`
- `node dist/main/rendererMatchOptionsContracts.test.js`
- `node dist/main/rendererAgreementOptionsContracts.test.js`
- `node dist/main/rendererAgreementOptionsBehavior.test.js`

### Verification

The Phase Check passes, with `naming:check`, `check:renderer-types`, and `build:renderer`. `ui-smoke-new-game-checks.cjs` has no more lines than in Phase 0.

---

## Phase 5 — Store and Record Broadcasts

**Edits:**
- `src/main/gameDb/schema.ts`
- `src/main/gameDb/additiveMigrations.ts`
- `src/main/gameDb/resetGame.ts`
- `src/main/recorder/matchFramePolicy.ts`
- `src/shared/matchRecording.ts`
- `src/main/recorder/matchRecordingEvents.ts`
- `src/main/recorder/matchRecordingEvents.test.ts`

**Adds:**
- `src/shared/commanderPropaganda.ts`
- `src/shared/commanderPropaganda.test.ts`
- `src/main/gameDb/commanderPropagandaTable.ts`
- `src/main/gameDb/commanderPropagandaStore.ts`
- `src/main/gameDb/commanderPropagandaStore.test.ts`

### Steps

1. **`src/shared/commanderPropaganda.ts`:**
   - `PROPAGANDA_MAX_CHARS = 280`;
   - `PROPAGANDA_PROMPT_LINES = 3`;
   - `PROPAGANDA_ICON = '\u{1F4E3}'` (the megaphone). Write it with this escape, not as a literal emoji, so no editor or shell can corrupt the source file's encoding;
   - `cleanPropagandaText(raw: unknown): string` returns `''` for a non-string, otherwise `cleanSideMessageText(raw, PROPAGANDA_MAX_CHARS)`. Check the parameter order of `cleanSideMessageText` in `src/shared/sideMessages.ts`.
2. **`commanderPropagandaTable.ts`**, modeled on `sideMessageTables.ts`: `COMMANDER_PROPAGANDA_TABLE_DDL` with the Exact DDL of Locked Decision 6, and `ensureCommanderPropagandaTable(exec)`.
   - Include the DDL in `getFullDdl` in `schema.ts` the way the side message DDL is included.
   - Call `ensureCommanderPropagandaTable` in `applyAdditiveSchemaMigrations`.
   - Do not add it to `GAME_DB_REQUIRED_TABLES`, and do not change `EXPECTED_USER_VERSION`.
3. **`commanderPropagandaStore.ts`:**
   - Export the row type `CommanderPropagandaRow`, with `seatId`, `scope`, `turnNumber`, `battleId`, `beatNumber`, and `body`, each field commented.
   - `upsertCommanderPropaganda(ops, row)` uses the `ON CONFLICT` of Locked Decision 6 and logs `logDebug` with `{ seatId, scope, turnNumber, beatNumber, length }`.
   - `listRecentCommanderPropaganda(ops, args: { readonly seatId: string; readonly limit: number })` returns that seat's newest `limit` rows, oldest first. It selects ordered by `propaganda_id DESC` with `LIMIT`, then reverses.
   - Use the same `ops` types that `sideMessageStore.ts` uses.
4. **Reset.** In `resetGameForNewMatch`, add `run('DELETE FROM commander_propaganda');` beside `DELETE FROM side_agreements`.
5. **Frame policy.** Classify `commander_propaganda` as excluded in `MATCH_TABLE_RECORDING_POLICY`. The reason, Exact: `each broadcast is a commander_propaganda event`.
6. **Recording.**
   - Add `'commander_propaganda'` to `MATCH_EVENT_TYPES`, with version 1 in `MATCH_EVENT_FORMAT_VERSIONS`.
   - Change "seventeen" to "eighteen" wherever a comment in `matchRecording.ts` counts the types.
   - Add `recordCommanderPropaganda(args: { readonly step: StepKey; readonly seatId: string; readonly propaganda: string })` to `matchRecordingEvents.ts`, modeled on `recordCommanderStrategy`. It uses visibility `'everyone'` and writes nothing when the text is blank. Its log carries the length, not the text.

### Tests

- **`commanderPropaganda.test.ts`:**
  - a non-string cleans to `''`;
  - a 300-character string cleans to 280 code points;
  - control and zero-width characters are removed.
- **`commanderPropagandaStore.test.ts`, with a seated temp database:**
  - Two upserts for the same step keep one row with the newer body.
  - Five rows for one seat list the newest three, oldest first.
  - Rows of another seat are not listed.
- **`matchRecordingEvents.test.ts`:** `recordCommanderPropaganda` writes one event with visibility `everyone`, and a blank text writes none.
- **Run unchanged:** `matchFramePolicy.test.js` and `matchRecording.test.js`.

### Tests to Run

- `node dist/shared/commanderPropaganda.test.js`
- `node dist/shared/matchRecording.test.js`
- `node dist/main/gameDb/commanderPropagandaStore.test.js`
- `node dist/main/recorder/matchRecordingEvents.test.js`
- `node dist/main/recorder/matchFramePolicy.test.js`
- `node dist/main/gameDb/resetGameSeats.test.js`

### Verification

The Phase Check passes, with `naming:check`, `check:renderer-types`, and `build:renderer`.

---

## Phase 6 — Ask for Propaganda and Store It

**Edits:**
- `src/main/openRouter/promptSpec/envelopeContract.ts`
- `src/main/openRouter/promptSpec/envelopeJsonSchema.ts`
- `src/main/openRouter/promptContracts.ts`
- `src/main/openRouter/orderResponseTypes.ts`
- `src/main/openRouter/orderResponseParsing.ts` (in place, no growth)
- `src/main/openRouter/requestOrdersApplyParsed.ts` (in place, no growth)
- `src/main/openRouter/requestOrdersFlow.ts` (in place, no growth)
- `src/main/openRouter/requestOrdersConsultationMarks.ts`
- `src/main/openRouter/promptSpec/envelopeContract.test.ts`
- `src/main/openRouter/promptSpec/envelopeJsonSchema.test.ts`

**Adds:**
- `src/main/openRouter/promptSpec/propagandaRuleText.ts`
- `src/main/openRouter/promptSpec/propagandaRuleText.test.ts`
- `src/main/openRouter/propagandaReplyField.ts`
- `src/main/openRouter/orderResponsePropaganda.test.ts`

### Steps

1. **The envelope.**
   - Insert `'propaganda'` directly after `'strategy'` in `ENVELOPE_FIELD_ORDER`.
   - Add it to `ALWAYS_PRESENT_FIELDS`.
   - In `buildRepairSchemaText`, give it the example value `'...'`, like `strategy`.
   - Update the comments that list the always-present fields.
2. **The schema.**
   - Add `case 'propaganda': return { ...STRING_SCHEMA };` to `envelopeFieldSchema`.
   - Make `required` start as `['strategy', 'propaganda', 'orders']`.
3. **`propagandaRuleText.ts`.** Export `buildPropagandaFieldParagraph(periodNoun: 'turn' | 'beat'): string`, which returns Locked Decision 8's Exact text.
4. **`promptContracts.ts`.**
   - Add the header slot `propaganda: '"propaganda": "<broadcast>"'`.
   - Insert `buildPropagandaFieldParagraph(periodNoun)` as the third entry of `strictSchemaParagraphs`, right after the `strategy` sentence. The structured-output path keeps it, because it drops only the first entry.
   - Check that the paragraphs are joined with a blank line, or in the same way as their neighbors, so the new paragraph stands alone.
5. **`propagandaReplyField.ts`.** Export `readPropagandaField(obj: Record<string, unknown>): string`:
   - When `obj.propaganda` is present but not a string, log `logDebug` with `{ type }`.
   - Return `cleanPropagandaText(obj.propaganda)`.
6. **Parsing.**
   - Add `propaganda?: string;` to the parsed orders type in `orderResponseTypes.ts`, commented: the broadcast, cleaned, empty when missing.
   - In `parseOrdersResponse`, put `propaganda: readPropagandaField(obj)` in the returned object on the same line as `strategy`, and add the import to an existing import line where one from a neighboring module allows. **`orderResponseParsing.ts` must not grow.** If a new import line is unavoidable, merge two existing imports from the same module, or shorten a multi-line import, to keep the count. Record how.
7. **Storage on success.**
   - `markSuccessfulConsultation(args)` in `requestOrdersConsultationMarks.ts` gains `readonly propagandaText?: string | null`.
   - Inside the existing `consultStillOnOpenMatch(...)` branch, after `recordCommanderStrategy`, when the cleaned text is not empty:
     - call `upsertCommanderPropaganda` with the step of Locked Decision 6 (world map: scope `strategic`, `battleId` `''`, beat 0; battle: scope `tactical`, `battleId` `args.tacticalBattle.battleId`, beat `args.tacticalBattle.tacticalTurnNumber`; `turnNumber` is `args.turnNumber` in both);
     - then call `recordCommanderPropaganda({ step: stepForConsult(turnNumber, tacticalBattle), seatId, propaganda })`.
   - Wrap the upsert in `try`/`catch` with `logError`, so a storage failure never fails the consult.
8. **Pass it through, in place.**
   - In the deps type of `requestOrdersApplyParsed.ts`, change `markSuccessfulConsultation: (strategyText?: string | null) => void` to `(strategyText?: string | null, propagandaText?: string | null) => void`, and the call to `markSuccessfulConsultation(parsed.strategy, parsed.propaganda)`.
   - On the result object, add `propaganda: parsed.propaganda` on the same line as `strategy: parsed.strategy`. Add the field to the result type wherever it is declared. If that type is in a file under 600 lines, give it a comment there.
   - In `requestOrdersFlow.ts`, change the wrapper to take `(strategyText, propagandaText)` (the second parameter optional, typed `string | null`) and pass `propagandaText` in the object on an existing line.
   - Leave the tool-budget call `markSuccessfulConsultation(null)` in `requestOrdersFlow.ts` unchanged. A consult that ran out of tool rounds has no parsed reply, so it stores no broadcast.
   - Neither file may grow.

### Tests

- **`envelopeContract.test.ts`:**
  - Update the expectations that list always-present fields, for example `['strategy', 'propaganda', 'orders', 'callbacks', 'holdAutomaticFireAgainst']`.
  - Add `propaganda` to the "every gate combination" assertion.
- **`envelopeJsonSchema.test.ts`:** in both a strategic and a tactical schema, `propaganda` is a string property, and `required` includes it.
- **`propagandaRuleText.test.ts`:**
  - The turn paragraph equals the Exact text with `turn` and 280.
  - The beat paragraph says `this beat`.
  - Neither contains `agreement` or `message`.
- **`orderResponsePropaganda.test.ts`** (a new file, because `orderResponseParsing.test.ts` is long). Use the `parseFixture` pattern of `orderResponseParsing.test.ts`:
  - A reply with `"propaganda":"  We stand firm.  "` parses to `We stand firm.`.
  - A reply with no `propaganda` parses with `''` and keeps its orders.
  - A reply with `"propaganda":42` parses with `''`.
- **A storage case:** add a case to the existing test of `markSuccessfulConsultation`, or to a new `requestOrdersConsultationMarks.test.ts` with a seated temp database. A strategic consult with propaganda writes one row and one `commander_propaganda` event. A stale consult (`consultStillOnOpenMatch` false) writes neither.
- **Run unchanged:** `systemPromptStability.test.js`, `consultPromptParts.test.js`, `orderResponseParsing.test.js`, and `openRouterMatrix.test.js`. They must pass.

### Tests to Run

- `node dist/main/openRouter/promptSpec/envelopeContract.test.js`
- `node dist/main/openRouter/promptSpec/envelopeJsonSchema.test.js`
- `node dist/main/openRouter/promptSpec/propagandaRuleText.test.js`
- `node dist/main/openRouter/orderResponsePropaganda.test.js`
- `node dist/main/openRouter/orderResponseParsing.test.js`
- the storage test file named above
- `node dist/main/openRouter/systemPromptStability.test.js`
- `node dist/main/openRouter/consultPromptParts.test.js`
- `node dist/main/openRouter/openRouterMatrix.test.js`

### Verification

The Phase Check passes, with `naming:check`. `orderResponseParsing.ts`, `requestOrdersApplyParsed.ts`, and `requestOrdersFlow.ts` each have no more lines than in Phase 0.

---

## Phase 7 — Show Broadcasts to Commanders

**Edits:**
- `src/main/openRouter/promptSpec/sectionHeadings.ts`
- `src/main/openRouter/requestOrdersFlow.ts` (in place, no growth)
- `src/main/openRouter/talk/talkPrompt.ts`
- `src/main/openRouter/talk/talkPromptInput.ts`
- `src/main/openRouter/talk/talkPrompt.test.ts`

**Adds:**
- `src/main/openRouter/talk/propagandaSection.ts`
- `src/main/openRouter/talk/propagandaSection.test.ts`
- `src/main/openRouter/talk/ordersSideSections.ts`
- `src/main/openRouter/talk/ordersSideSections.test.ts`

### Steps

1. **`sectionHeadings.ts`.** Add `SECTION_TITLE_BROADCASTS = 'Broadcasts' as const`, registered like `SECTION_TITLE_SIDE_RECORDS`.
2. **`propagandaSection.ts`:**
   - **A pure formatter:** `formatPropagandaSection(args)`.
     - Its arguments: `{ readonly headingLevel: number; readonly own: readonly PropagandaPromptLine[]; readonly rivals: readonly { readonly label: string; readonly code: string; readonly lines: readonly PropagandaPromptLine[] }[] }`.
     - `PropagandaPromptLine` is `{ turnNumber, beatNumber, scope, body }`.
     - It returns the text of Locked Decision 9, or null when there is no line at all.
     - The section heading is `'#'.repeat(headingLevel)`, and each subsection is one level deeper.
   - **A reader:** `readPropagandaSectionText(args: { readonly seatId: AiSeatId; readonly inBattle: boolean; readonly headingLevel: number }): string | null`.
     - It reads the roster with `readSeatRoster(gameDbOps)` and sorts it by seat order.
     - The rivals are the AI seats still active (`isSeatActive`) other than `seatId`. In a battle, the rival is only `battleOpponentSeatId(seatId, getActiveTacticalBattleSnapshotRef())`, when that is not null and is an AI seat. A battle against a human or Neutral shows only `Yours`.
     - It reads each seat with `listRecentCommanderPropaganda(gameDbOps, { seatId, limit: PROPAGANDA_PROMPT_LINES })`.
     - It catches a read error, logs `logError`, and returns null.
     - It logs `logTrace` with counts only.
3. **`ordersSideSections.ts`.** Export `buildOrdersSideSections(args)`. It takes the same arguments as `buildOrdersMessagesBlock` and returns the same `OrdersMessagesBlock` shape:
   - the text is the Broadcasts section at the orders heading level, then the Messages or Side Records text, joined by one blank line, skipping null parts, or null when both are null;
   - `shownMessageIds` are those of the messages block.

   Find the orders heading level from `topLevelHeading` (see Prompt Formatting) and pass it in.
4. **`requestOrdersFlow.ts`.** Change the one call `buildOrdersMessagesBlock(...)` to `buildOrdersSideSections(...)`, and its import in place. **No line growth.**
5. **The talk prompt.**
   - Add `readonly broadcasts: string | null` to `TalkPromptInput`, with a comment.
   - `readTalkPromptInput` fills it with `readPropagandaSectionText({ seatId, inBattle: battle !== null, headingLevel: 2 })`.
   - `buildTalkSituationText` pushes it, when not null, directly before the `## Messages` block.
   - Update the existing test fixtures that build a `TalkPromptInput` with `broadcasts: null`.

### Tests

- **`propagandaSection.test.ts`** (pure formatter):
  - At level 1, own and one rival give the Exact layout: headings `# Broadcasts`, `## Yours`, and `## Name (a2)`; a battle line `Turn 5, battle beat 2`; a double quote printed as a single quote.
  - No own lines but a rival line gives `- None yet.` under `Yours`.
  - No lines at all gives null.
  - At level 2, the headings are `##` and `###`.
- **`propagandaSection.test.ts`** (reader, with `withFourSideMatch`):
  - Store four broadcasts for one rival and one for the commander. The text shows the rival's newest three and the commander's one.
  - A human seat never appears.
  - A knocked-out AI seat does not appear.
- **`ordersSideSections.test.ts`:**
  - With a broadcast and a message thread, Broadcasts comes before Messages, the text has no `\n\n\n`, and `headingOutline` plus `assertHeadingsNest` pass.
  - With AI messages off and a broadcast, the text holds Broadcasts and no Messages heading.
- **`talkPrompt.test.ts`:** a situation text with `broadcasts` set places `## Broadcasts` directly before `## Messages`, and `assertHeadingsNest` passes over it.

### Tests to Run

- `node dist/main/openRouter/talk/propagandaSection.test.js`
- `node dist/main/openRouter/talk/ordersSideSections.test.js`
- `node dist/main/openRouter/talk/talkPrompt.test.js`
- `node dist/main/openRouter/talk/requestTalk.test.js`
- `node dist/main/openRouter/talk/ordersMessagesBlock.test.js`
- `node dist/main/openRouter/consultPromptParts.test.js`
- `node dist/main/openRouter/tacticalPromptSectionParity.test.js`
- `node dist/main/openRouter/systemPromptStability.test.js`

### Verification

The Phase Check passes, with `naming:check`. `requestOrdersFlow.ts` has no more lines than in Phase 0.

---

## Phase 8 — Show Broadcasts to the Player

**Edits:**
- `src/main/openRouter/commanderPoolSupport.ts`
- `src/main/openRouter/commanderPoolConsult.ts`
- `src/main/openRouter/commanderPoolSettle.ts`
- `src/shared/commanderStatus.ts`
- `src/shared/commanderMessageTabs.ts`
- `src/shared/commanderMessageTabs.test.ts`
- `src/shared/aiStrategyToastContent.ts`
- `src/shared/aiStrategyToastContent.test.ts`
- `src/renderer/openRouter/commanderMessageTabsUi.ts`
- `src/renderer/openRouter/openRouterControls.ts`
- `src/renderer/chrome/consoleReports.ts`
- `static/feedbackChrome.css`
- `static/consoleChrome.css`
- `src/main/replay/replayReading.ts`
- `src/main/replay/replayReading.test.ts`

**Adds:**
- `src/main/openRouter/commanderPoolPropaganda.test.ts`

### Steps

1. **The dispatch.**
   - Add `readonly propaganda?: string | null` to `CommanderDispatch` (`commanderStatus.ts`), with a Contract comment: the broadcast of that consult; missing or null means none.
   - Add `readonly propaganda: string | null` to `CommanderConsultOutcome` (`commanderPoolSupport.ts`).
   - In `commanderPoolConsult.ts`, set `propaganda: prose(value.propaganda)` next to `strategy`.
   - In both `dispatches.push(...)` calls of `applyConsultOutcome`, add `propaganda: outcome.propaganda`.
   - In `emptyConsultOutcome`, add `propaganda: null` next to `strategy: null`.
   - In the unfinished-consult branch of `applyConsultOutcome`, compute `const propaganda = outcome.propaganda?.trim() ? outcome.propaganda.trim() : null;` beside `strategy`. Change the push condition from `strategy || messages.length > 0` to `strategy || propaganda || messages.length > 0`, and push `propaganda`.
   - In the finished branch, push `propaganda: outcome.propaganda`.
2. **Tab state** (`commanderMessageTabs.ts`):
   - `CommanderMessageTab` gains `readonly propaganda: string | null`. It is `null` in `initialCommanderMessageTabs`, `noteCommanderConsultWithoutProse`, and `applyCommanderAbsence`.
   - `applyCommanderMessage` takes and stores `propaganda`.
   - `commanderDispatchHasProse` is true when the trimmed broadcast is not empty.
3. **Sections** (`aiStrategyToastContent.ts`):
   - `AiStrategyToastFields` gains `propaganda?: string | null`.
   - `AiStrategyToastSection` gains `readonly lead?: string`, with a Contract comment: a line shown under the heading, before the bullets.
   - `buildAiStrategyToastSections` pushes the Messages section when there are messages or a trimmed broadcast. The broadcast is its `lead`, and `bullets` is the message list, possibly empty.
   - `hasAiStrategyToastContent` counts the broadcast.
4. **The DOM** (`commanderMessageTabsUi.ts`):
   - Pass `propaganda: dispatch.propaganda ?? null` to `applyCommanderMessage`, and `propaganda: selected.propaganda` to `buildAiStrategyToastSections`.
   - When a section has a `lead`, append directly after its heading a `div.commander-propaganda-line`:
     - it holds the text node `${PROPAGANDA_ICON} ` and an `em`;
     - the `em` is written with `setSideCodeText` in the way message lines are, with no prefix.
   - Then append the bullet lines as today. A section with a `lead` and no bullets appends no `commander-message-body` span.
5. **Popup CSS** (`static/feedbackChrome.css`).
   - Add the rule, **Exact**:

     ```css
     #ai-strategy-toast .commander-propaganda-line {
       margin-top: 1em;
       margin-bottom: 1em;
     }
     ```

   - Update the comment above the message-line rules. The propaganda line and the message lines are the only divs in the panel. The propaganda line comes first, and its bottom margin collapses with the first message line's top margin.
6. **Reports.**
   - `ConsoleReportMeta` gains `propagandaText?: string`.
   - `messageReportBody` appends, after the sender line and before the messages, a `p.console-report-propaganda` holding `${PROPAGANDA_ICON} ` and an `em` written with `setSideCodeText`.
   - `fileCommanderMessage` in `openRouterControls.ts` passes `propagandaText: dispatch.propaganda ?? undefined`.
   - Add to `static/consoleChrome.css`, beside `.console-report-strategy`, **Exact**:

     ```css
     .console-report-propaganda {
       margin: 4px 0 0;
     }
     ```

7. **Replay** (`readDispatches` in `replayReading.ts`):
   - Read the step's `commander_propaganda` events and take the newest per seat as `propaganda`.
   - A seat with a broadcast and no strategy or message still gets a dispatch. Change the early return from `strategy === undefined && sent.length === 0` to also require no broadcast, and update the function's comment ("A seat with neither a strategy nor a message has none").
   - Read the payload defensively, as the strategy is read: `payload.propaganda` counts only when it is a non-empty string.

### Tests

- **`commanderMessageTabs.test.ts`:**
  - A dispatch with only a broadcast enables and selects its tab, and stores the broadcast.
  - An absence clears it.
- **`aiStrategyToastContent.test.ts`:**
  - Broadcast plus messages gives one Messages section with `lead` and two bullets, then Strategy.
  - Broadcast alone gives a Messages section with `lead` and no bullets.
  - No broadcast gives today's sections unchanged.
- **`replayReading.test.ts`:** a step with a `commander_propaganda` event rebuilds a dispatch carrying it, including for a seat with no strategy event.
- **`commanderPoolPropaganda.test.ts`** (a new file beside `commanderPool.test.ts`, which is over 600 lines). Copy that file's setup for one seat and a fake consult runner:
  - A finished consult whose outcome has a broadcast pushes a dispatch carrying it.
  - An unfinished consult (`finished: false`) with only a broadcast still pushes a dispatch, and records no absence.

### Tests to Run

- `node dist/shared/commanderMessageTabs.test.js`
- `node dist/shared/aiStrategyToastContent.test.js`
- `node dist/main/replay/replayReading.test.js`
- `node dist/main/openRouter/commanderPoolPropaganda.test.js`
- `node dist/main/openRouter/commanderPool.test.js`

### Verification

The Phase Check passes, with `check:renderer-types` and `build:renderer`.

---

## Phase 9 — Agreement Kinds Used for Their Purpose

**Edits:**
- `src/main/openRouter/promptSpec/diplomacyRuleText.ts`
- `src/main/openRouter/promptSpec/diplomacyRuleText.test.ts`
- `src/main/openRouter/talk/talkSystemText.ts`
- `src/main/openRouter/talk/sideAgreementLimitText.ts`
- `src/main/openRouter/talk/sideAgreementLimitText.test.ts`
- `src/main/openRouter/talk/talkPrompt.test.ts`

**Adds:** none.

### Steps

1. **`diplomacyRuleText.ts`:**
   - Add the private `SIDE_AGREEMENT_KIND_USE_BULLET` with Locked Decision 15's first Exact text, and insert it in `sideAgreementTalkBullets` directly after the kinds bullet.
   - Replace the second entry of `SIDE_AGREEMENT_LIMIT_BULLETS` with Locked Decision 15's Exact text.
   - Add the private `SIDE_AGREEMENT_KIND_PLAIN_NAMES` table, Exact.
   - Export `unavailableDealsBullet(kinds: readonly SideAgreementKind[]): string | null`. It returns null when all five are offered. Otherwise it returns the Exact sentence, listing the kinds missing from `kinds`, in `SIDE_AGREEMENT_KINDS` order.
   - Update the comments that count bullets: ten, or thirteen with the limits.
2. **`talkSystemText.ts`.** On the world map (`scope === 'strategic'`), when `unavailableDealsBullet(kinds)` is not null (`kinds` is the existing `options.agreementKinds ?? SIDE_AGREEMENT_KINDS`; never pass `?? []`, which would list every kind as unavailable when the availability cannot be read), append it as the last line of `What you may do in this step:`, prefixed `- `. A battle prompt is unchanged.
   - Check how `agreementKinds` is passed when no kind is offered. When it is empty or missing in that case, the bullet lists all five.
   - Keep the template's line structure, so no blank line appears inside the list.
3. **`sideAgreementLimitText.ts`.** In `formatSideAgreementLimits`, after the table and before the per-side paragraph, add the at-limit paragraph of Locked Decision 15 when any row may add 0 more sides. Read the row field that feeds the "More sides you may add" column; do not recompute it. Separate it from its neighbors with one blank line.

### Tests

- **`diplomacyRuleText.test.ts`:**
  - Update the bullet-count cases to ten and thirteen.
  - The new bullet follows the kinds bullet.
  - The second limits bullet equals its Exact text.
  - `unavailableDealsBullet`:
    - all five offered gives null;
    - only `information_sharing` offered gives the four other plain names, in order, joined with `, ` and ending `, and joint attacks on a third side`;
    - none offered lists all five;
    - two missing are joined with ` and ` and no comma;
    - one missing stands alone;
    - no result contains `agree`.
- **`sideAgreementLimitText.test.ts`:**
  - A row with 0 more sides adds `At their limit now:` and its Exact line, after the table and before `These are the only kinds`.
  - Rows that all have room add nothing.
- **`talkPrompt.test.ts`:**
  - A strategic system text with only `information_sharing` offered ends its `What you may do` list with the unavailable-deals bullet.
  - With all five offered it does not.
  - A battle system text never has it.
  - The existing all-off cases still find no `agreement`.

### Tests to Run

- `node dist/main/openRouter/promptSpec/diplomacyRuleText.test.js`
- `node dist/main/openRouter/talk/sideAgreementLimitText.test.js`
- `node dist/main/openRouter/talk/talkPrompt.test.js`
- `node dist/main/openRouter/talk/requestTalk.test.js`

### Verification

The Phase Check passes.

---

## Phase 10 — Docs, Release Notes, Version, Final Checks, and Hand-Off

**Edits:**
- `doc/commander-messages.md`
- `doc/match-recording.md`
- `doc/save-files.md`
- `doc/how-to-play.md`
- `doc/region-vs-region.md`
- `doc/hybrid-ai.md`
- `doc/ui-style-guide.md`
- `doc/README.md`
- `doc/ux/new-game-dialog.md`
- `doc/ux/control-tooltips.md`
- `doc/ux/chat-panel.md`
- `doc/ux/notifications-and-feedback.md`
- `doc/ux/reports-tab.md`
- `doc/ux/modes-and-transitions.md`
- `doc/ux/replay-panel.md`
- `doc/ai-commander-prompts/README.md`
- `doc/ai-commander-prompts/talk-prompt.md`
- `doc/ai-commander-prompts/strategic-prompt.md`
- `doc/ai-commander-prompts/tactical-prompt.md`
- `doc/ai-commander-prompts/assembly-contract.md`
- `doc/ai-commander-prompts/consultation-flow.md`
- `doc/ai-commander-prompts/crosswalk.md`
- `doc/ai-commander-prompts/information-decision-model.md`
- `doc/ai-commander-prompts/variants.md`
- `doc/ai-commander-prompts/source-inventory.md`
- `doc/ai-commander-prompts/example-strategic-prompt.md`
- `doc/ai-commander-prompts/example-strategic-response.md`
- `doc/ai-commander-prompts/example-tactical-prompt.md`
- `README.md`
- `package.json`
- `package-lock.json`
- `.github/ISSUE_TEMPLATE/bug_report.yml`

**Adds:**
- `doc/release-notes/v3.9.0.md`

Match the voice and layout of each document. Name the symbol behind every rule. Use no plan vocabulary. Prefer changing a sentence in place over adding a paragraph. Before you edit a document, read the section you are changing. If a document in this list has nothing this plan made wrong and no natural place for the new behavior, leave it unchanged and say so in the Completion Log.

Every document you edit keeps reasonable paragraph breaks and correct headings (rule 16): one `#` title, levels that nest without skipping, and headings that name their content.

### Steps

1. **`doc/commander-messages.md`:**
   - Add a `## Propaganda` section after `## The human player's messages`. It covers:
     - the required field and its limit (`PROPAGANDA_MAX_CHARS`, `cleanPropagandaText`);
     - the persona instruction (`buildPropagandaFieldParagraph`);
     - the table and when it is written (`commander_propaganda`, `upsertCommanderPropaganda`, `markSuccessfulConsultation`);
     - who sees broadcasts (`readPropagandaSectionText`, `PROPAGANDA_PROMPT_LINES`, no fog, battle opponent only);
     - that a broadcast causes no consult;
     - the recording event.
   - Rename `## Turning talk off` to `## Turning AI messages off`, and rewrite it from Locked Decisions 1 to 4, naming `areAiMessagesEnabled`, `ai_messages`, `SIDE_MESSAGE_AI_MESSAGES_OFF`, `deleteStagedSideMessages`, and `SECTION_TITLE_SIDE_RECORDS`. Correct the sentences elsewhere on the page that say the message rules stay when talk is off.
   - Update the Agreements text for the new bullet, the replaced limits bullet, the unavailable-deals bullet, and the at-limit paragraph.
2. **`doc/match-recording.md`:** add the `commander_propaganda` row to the record-type table, the type count, and the frame policy exclusion.
3. **`doc/save-files.md`:** add the `ai_messages` row beside `sight_cues`, and the `commander_propaganda` table.
4. **UX documents:**
   - **`new-game-dialog.md`:**
     - the AI messages checkbox, its place, and the Other section's single row of four;
     - the agreement dropdowns disabled while it is unchecked;
     - its default, and that it is editable during a match;
     - `newGameAiMessagesUi.ts` in Code Entry Points.
   - **`control-tooltips.md`:** the two new tooltips and the changed Game Options tooltip, following its Source Anchors convention.
   - **`chat-panel.md`:** under Availability and States, the panel is hidden while AI messages are off (`chatPanelShouldShow`).
   - **`notifications-and-feedback.md`:** the AI strategy toast's broadcast line, with its placement, style, spacing, and tab enabling (Locked Decision 10).
   - **`reports-tab.md`:** the broadcast line (Locked Decision 12).
   - **`replay-panel.md`:** that replayed popups carry broadcasts, if it describes the popup content.
   - **`modes-and-transitions.md` and the `New game (live)` entry of `ui-style-guide.md`:** AI messages in the Other section.
5. **`doc/how-to-play.md`:** an AI messages row in the Game Options table, a sentence in Changing Settings Mid-Match, and a short paragraph on propaganda.
6. **`doc/region-vs-region.md` and `doc/hybrid-ai.md`:** correct any sentence about the Other section or the talk flag.
7. **Prompt documents** (`doc/ai-commander-prompts/`):
   - In `talk-prompt.md`, describe the new bullet, the replaced limits bullet, the unavailable-deals bullet, the at-limit paragraph, and the `## Broadcasts` situation section.
   - In `strategic-prompt.md` and `tactical-prompt.md`, describe:
     - the `propaganda` field and its paragraph;
     - the Broadcasts section;
     - the Side Records section;
     - the empty rule block with AI messages off;
     - the new closing sentence.

     Replace the `AGENT_WARS_DISABLE_TALK` sentence in `tactical-prompt.md`.
   - In `assembly-contract.md`, add `propaganda` to the field table after `strategy`, as required.
   - In `consultation-flow.md`, `crosswalk.md`, `information-decision-model.md`, `variants.md`, `source-inventory.md`, and `README.md`, add the new variants and symbols where their neighbors are listed.
   - In the example documents:
     - add a `propaganda` value to `example-strategic-response.md`;
     - add the propaganda paragraph, the new closing sentence, and a short `Broadcasts` section to the two example prompts, where those prompts show the reply contract and the situation sections.
8. **`doc/README.md`:** set the shipping version to 3.9.0, and add `PROPAGANDA_MAX_CHARS` and `PROPAGANDA_PROMPT_LINES` to the engine constants table if it lists the side-message constants. Follow the update instructions around that table.
9. **`README.md`:**
   - Update each `3.8.2` that names the current version to `3.9.0`.
   - Add one line for 3.9.0 above the 3.8.2 line, in the same style: commanders broadcast propaganda to their own people each turn, and a new AI messages option turns commander messages and agreements off.
10. **Version.**
    - `package.json` and `package-lock.json`: change the project's own version from `3.8.2` to `3.9.0`. In `package-lock.json` that is the top-level `version` and the root package entry `""`. Touch no dependency entry that happens to read `3.8.2`.
    - `.github/ISSUE_TEMPLATE/bug_report.yml`: change the placeholder to `3.9.0`.
11. **`doc/release-notes/v3.9.0.md`**, in the layout of `doc/release-notes/v3.8.2.md`. Cover:
    - propaganda: what it is, who sees it, and where the player sees it;
    - the AI messages option and everything it turns off;
    - the clearer agreement guidance;
    - that `AGENT_WARS_DISABLE_TALK` now also removes the message rules and the Messages section.
12. Run the Phase Check, with `naming:check`, `check:renderer-types`, and `build:renderer`.
13. Run every test listed under **Tests to Run** in Phases 1 to 9 once more. All must pass.
14. Search `src`, `doc`, `static`, and `scripts` for plan vocabulary: `Phase `, `Locked Decision`, `propaganda plan`. Remove any hit this plan added.
15. Search `src` for log calls that pass a broadcast or a message body, such as `body`, `propaganda`, or `text` values inside a `log*` object. Every one must log a length or a flag instead.
16. **Stale facts in other documents.** Search all of `doc/` (apart from release notes, `.spec`, and the historical documents) for each of these, and correct every sentence this plan made wrong, in place:
    - `AGENT_WARS_DISABLE_TALK` and `talk off`;
    - `Nothing in your orders reply is sent to another side`;
    - `Sight cues, and Auto-start AI` and any description of the Other section's three checkboxes;
    - lists of the orders reply's fields that name `strategy` (add `propaganda`);
    - `seventeen` (recording event types);
    - `nine bullets` and `twelve` (the Agreements block's bullet count).
17. **Headless screenshot.** Capture the static Game Options popover headlessly with Playwright, launched the way `src/main/rendererAgreementOptionsBehavior.test.ts` launches its browser. Do not start the app. Save the image outside the repo, under `(Join-Path $env:TEMP 'aw-390-propaganda')`. Confirm that the four Other checkboxes share one row, in order, and record what you see (including any label that wraps) in the Completion Log.
18. **One fresh reviewer.** Start one reviewer subagent with no context from this run. Give it the full `git diff` (and the new files), this plan's Questions Settled With the User, Locked Decisions, and Conventions sections, and `AGENTS.md`. Ask it for Critical, Important, and Minor findings against correctness, the Locked Decisions, regressions, and the project rules.
    - Fix every Critical and Important finding. For each fix, write or update a test, see it fail without the fix where possible, then pass.
    - Fix a Minor finding when it is a comment or document that is wrong, because the rules require accurate comments and documents. Defer other Minor findings.
    - Record each finding, fix, deferral, and ruling (with its cost if wrong) in the Completion Log.
    - Then run steps 12 and 13 once more.
19. Fill in the Reliability Checklist.
20. If `build:renderer` rewrote `static/renderer.js` with LF line endings, set them back to CRLF.
21. Run `npm run rebuild:native:electron` last.

### Manual Checklist for the User

The agent does not run these. They are for the review pass.

- New-game screen, Game Options, Other: Fog of war, Sight cues, AI messages, and Auto-start AI in one row, in that order. AI messages is checked. Check whether any label wraps and whether that reads well.
- Uncheck AI messages: the five agreement dropdowns turn grey, keep their values, and show the "Agreements need AI messages" tooltip. Check it again and they come back.
- Start an observed four-side match with AI messages on. The message popup shows `Messages:`, then a `📣` italic broadcast, a `1em` gap, the message lines, then Strategy. Each gap matches the gap under the heading.
- In `debug.log` (with `AGENT_WARS_LOG_FULL_PROMPTS`), read one orders prompt as plain text:
  - `Broadcasts` sits before `Messages`;
  - the headings nest;
  - each heading has a blank line before it;
  - the propaganda paragraph stands alone in the reply contract.
- By turn 3, each commander's broadcasts sound like one person from its home nation.
- In Settings, uncheck AI messages and Apply:
  - the chat panel disappears, and any draft is gone;
  - the next orders prompt has no `Messages from other sides:` and no `Messages` section, but still has `Broadcasts`;
  - no diplomacy prompt is written;
  - the popup still shows the broadcast under `Messages:`.
- Re-check AI messages: the chat panel and diplomacy come back, with earlier messages and agreements intact.
- Set every agreement kind to Off except Information sharing. In the next diplomacy prompt:
  - the `What you may do` list ends with the "This match does not allow ... between sides" bullet;
  - the Agreements block has the "Use each kind only for what its description says" bullet.
- Set Non-aggression to Exclusive, and find a commander holding one. Its next diplomacy prompt lists `non_aggression` under `At their limit now:`.
- The Reports tab shows the `📣` broadcast line between the sender and the messages.
- Replay a finished match: the replayed popups show the broadcasts.
- `npm test` and `npm run ui:smoke` pass. The new-game Other-section smoke check now expects one row of four.

### Verification

The Phase Check passes. Every test of Phases 1 to 9 passes. The Reliability Checklist is complete.

---

## Reliability Checklist

Answer each line with yes or no and one sentence of evidence.

1. `areAiMessagesEnabled()` is the only main-process reader of the option for behavior, and `isTalkStageEnabled()` returns it.
2. With AI messages off, no code path opens a talk round, stages or sends a human message, counts an unread message, or shows an agreement.
3. Turning AI messages off deletes only `staged` rows of `side_messages`, and nothing else.
4. With AI messages off, the orders prompt contains no `Messages from other sides:`, no message thread, and no stance, and still contains `Broadcasts` when a broadcast exists.
5. `propaganda` is always present in the envelope and the schema, in both theaters, directly after `strategy`.
6. A reply without `propaganda` still succeeds and applies its orders.
7. A broadcast is stored and recorded only when the consult still belongs to the open match, and a storage failure cannot fail the consult.
8. No log line added by this plan carries a broadcast or a message text.
9. Every new prompt heading nests, has a blank line before it, and is covered by a test that runs `headingOutline` and `assertHeadingsNest`.
10. No new prompt text has two blank lines in a row.
11. The unavailable-deals bullet never contains "agree", and the all-off talk tests still pass.
12. `orderResponseParsing.ts`, `requestOrdersApplyParsed.ts`, `requestOrdersFlow.ts`, and `ui-smoke-new-game-checks.cjs` are no longer than in Phase 0. No added file is over 600 lines, and no edited file crossed 600.
13. No baseline file was changed.
14. No new comment, test name, or document uses plan vocabulary.
15. A diplomacy round that finishes after AI messages were turned off stores nothing.
16. With AI messages off, the orders prompt contains no stance-conflict sentence.
17. The unavailable-deals bullet is absent when the agreement availability cannot be read.

---

## Success Definition

- A new match stores the AI messages choice, a save keeps it, an older save reads as on, and the in-match dialog changes it.
- With AI messages off:
  - no side can message another;
  - no diplomacy call is made;
  - no agreement is shown, decided, or used;
  - the chat panel is hidden;
  - no prompt carries message or agreement wording.

  With it back on, everything stored before returns.
- Every successful orders consult, on the map and in battle, can store one broadcast. The player sees it in the popup and Reports, and replay shows it.
- Each commander sees its own last three broadcasts and each rival's last three, and keeps a persona that fits its home nation.
- The diplomacy prompt tells commanders to use each kind only for its purpose, not to seek or bargain for kinds the match does not allow, and which kinds are at their limit and how to replace one.
- Every changed prompt reads cleanly as plain text: correct heading text and levels, a blank line before each heading, and short paragraphs.

---

## Phase 0 Inventory

| Check or file | Result or line count |
| --- | --- |
| rebuild:native:node | pass (prebuilt binary after one initial load error) |
| build:main, lint, check:circular, naming:check, check:renderer-types, build:renderer | all pass |
| All 38 baseline tests listed in Phase 0 | all pass (every path exists) |
| countUnreadPromptMessages | still in src/main/openRouter/talk/talkPromptInput.ts |
| Lines before edits: resetGame.ts 598, ordersTypes.ts 635, fogState.ts 598, gameStateTypes.ts 551, matchRecording.ts 563, orderResponseParsing.ts 687, requestOrdersApplyParsed.ts 769, requestOrdersFlow.ts 655, promptContracts.ts 464, envelopeContract.ts 459, envelopeJsonSchema.ts 503, envelopeJsonSchema.test.ts 583, sectionHeadings.ts 615, talkPrompt.ts 452, talkPromptInput.ts 426, coachingTextStrategic.ts 450, ordersMessagesBlock.ts 190, openRouterControls.ts 538, newGameSidesUi.ts 505, newGame.ts 488, matchOptionsControls.ts 385, consoleReports.ts 388, commanderMessageTabs.ts 427, replayReading.ts 334, matchRecordingEvents.ts 256, gameConfigKv.ts 381, ui-smoke-new-game-checks.cjs 620, newGameChrome.css 748, index.html 527 | recorded |
| Other edited files, lines before edits | schema.ts 270, additiveMigrations.ts 36, matchOptionsWrite.ts 180, matchOptionsWrite.test.ts 302, newGameIpcHandler.ts 134, sideMessageIpcHandler.ts 169, commanderPoolRounds.ts 127, commanderPoolConsult.ts 138, commanderPoolSettle.ts 294, commanderPoolSupport.ts 341, orderResponseTypes.ts 213, requestOrdersConsultationMarks.ts 139, talkRoundPersistence.ts 119, humanSideMessages.ts 165, sideMessageRuleText.ts 65, diplomacyRuleText.ts 282, sideAgreementLimitText.ts 112, talkSystemText.ts 127, commanderStatus.ts 259, aiStrategyToastContent.ts 118, chatPanelVisibility.ts 39, matchOptionsTypes.ts 124, feedbackChrome.css 166, consoleChrome.css 384 | recorded |

---

## Defect Inventory

| Phase | Check or test | What failed | State |
| --- | --- | --- | --- |
| | | | None. No failure in Phase 0 or Phase 1. | |

---

## Completion Log

### Run-Wide Decisions

Record here any rename, any sketch that disagreed with the file, any file edited outside a phase's list, and every final line count.

- The user chose, on 2026-12-04, the same run policy as the 3.8.0 agreement-options run:
  - a plan detail that turns out wrong is corrected and recorded here, and the run stops only if a Locked Decision would have to change;
  - tests are written before the code they cover and run once to see them fail;
  - only the tests each phase names are run, plus the static checks and a headless screenshot of Game Options (Phase 10, step 17);
  - one fresh reviewer reads the whole change after Phase 10 (step 18).

- Phase 0: no pre-existing failure. The plan's Files Near the Size Limit table omits src/main/openRouter/promptSpec/sectionHeadings.ts (615 lines, over 600). Phase 3 and later phases edit it in place only, and its line count must not grow.
- Phase 1: moved ResetGameForNewMatchOptions to the new src/main/gameDb/resetGameOptions.ts (re-exported and imported in esetGame.ts), and NewGameCommanderInput, NewGameSeatInput, NewGameIpcPayload to the new src/shared/ipc/newGameTypes.ts (re-exported from ordersTypes.ts). Also removed the imports that lint then reported unused in the two edited files.
- Phase 1 Phase Check: build:main, lint, check:circular (no cycle), naming:check, check:renderer-types, build:renderer all pass. Tests resetGameSeats and matchOptionsWrite pass. No plan correction and no file edited outside the list.
- Phase 1 final line counts: resetGame.ts 437, ordersTypes.ts 364, resetGameOptions.ts 178, newGameTypes.ts 281.
- Correction (Phase 1 hand-off): `src/main/openRouter/promptSpec/sectionHeadings.ts` is 615 lines, so it is edit-in-place only with no growth. `SECTION_TITLE_SIDE_RECORDS` and `SECTION_TITLE_BROADCASTS` are therefore defined in the new file `src/main/openRouter/promptSpec/sideSectionHeadings.ts` (not in `sectionHeadings.ts`). `SECTION_TITLE_MESSAGES` appears in no title list, so there is nothing else to register. `sectionHeadings.ts` is not edited.
- Phase 2: AI messages choice stored. Added src/shared/aiMessagesSetting.ts (+ test), src/main/gameDb/sideMessageDrafts.ts; edited the listed files. New-match case added to src/main/gameDb/resetGameSeats.test.ts (the plan allowed it; it was not in the Edits list). The matchOptionsWrite.test.ts inline update in the first case also gained aiMessages: true.
- Phase 2 correction: MatchOptionsUpdate.aiMessages is required, so src/renderer/gameplay/matchOptionsControls.ts (outside the list) failed check:renderer-types. It now sends aiMessages: true in readMatchOptionsUpdate as a stand-in; the screen phase replaces it with the real checkbox read. Backup in the step-2 folder.
- Phase 2 Phase Check: build:main, lint, check:circular (no cycle), naming:check, check:renderer-types, build:renderer all pass. Tests aiMessagesSetting (2), matchOptionsWrite (16), matchOptionsIpcHandler (5), resetGameSeats (2) pass. Final lines: fogState.ts 599, resetGame.ts 441, gameStateTypes.ts 560, matchOptionsWrite.ts 188, gameConfigKv.ts 399, aiMessagesSetting.ts 64, sideMessageDrafts.ts 24.
- Phase 3: engine obeys AI messages. Added src/main/sideMessages/aiMessagesGate.ts (+ test) and src/main/openRouter/promptSpec/sideSectionHeadings.ts (holds SECTION_TITLE_SIDE_RECORDS; sectionHeadings.ts not edited, per the Phase 1 hand-off). Edits were limited to the list minus sectionHeadings.ts. isTalkStageEnabled() now returns areAiMessagesEnabled(); the isEnvFlagEnabled import in commanderPoolRounds.ts was replaced. buildOrdersMessagesBlock gained a private buildSideRecordsBlock; the on path is unchanged. The strategic and tactical coaching builders join non-empty parts with a newline, so output with a non-empty rule block is unchanged.
- Phase 3 Phase Check: build:main, lint, check:circular (no cycle), naming:check pass. check:renderer-types and build:renderer not needed (no shared or renderer file edited in this phase). Tests pass: aiMessagesGate (4), humanSideMessages (4), ordersMessagesBlock (18), talkRoundPersistence (6), sideMessageRuleText (4), coachingText (22), and unchanged commanderPoolTalk (3), commanderPool (11), sideAgreementGate (5), campaignPactPartners (4), operationTurnFlow (6), openRouterMatrix (exit 0), consultPromptParts (8), doctrineText (4). No existing assertion needed an update beyond the two named rule-block cases. The existing env-flag cases in ordersMessagesBlock.test.ts already match the new contract and were left as they are.
- Phase 3 final lines: ordersMessagesBlock.ts 233, talkPromptInput.ts 431, coachingTextStrategic.ts 454, humanSideMessages.ts 184, talkRoundPersistence.ts 124, sideMessageIpcHandler.ts 170, commanderPoolRounds.ts 127, sideMessageRuleText.ts 65, coachingTextTactical.ts 196, aiMessagesGate.ts 40, sideSectionHeadings.ts 18; tests: ordersMessagesBlock.test.ts 486, coachingText.test.ts 482, talkRoundPersistence.test.ts 228, humanSideMessages.test.ts 143, aiMessagesGate.test.ts 69. All under 600.
- Run note: new tests were written first; for new modules the failing run was the compile error for the missing symbols. Files keep CRLF; a bash sed -i call dropped the carriage returns in four files, which were then restored to CRLF.

- Phase 4: checkbox, dropdown link, and chat panel. Added src/renderer/gameplay/newGameAiMessagesUi.ts and, to avoid a cycle (newGameOptionsUi and newGameAiMessagesUi each needed the other), the leaf module src/renderer/gameplay/newGameAgreementSelectIds.ts, which now holds NEW_GAME_AGREEMENT_SELECT_IDS; newGameOptionsUi.ts imports and re-exports it, so every importer and the behavior test keep working. The stand-in `aiMessages: true` in readMatchOptionsUpdate is now readNewGameAiMessages(). The agreement-select sync runs after the agreement loop on both paths; the contract regex was not affected. The smoke check was extended in place (620 lines, same as Phase 0; the `aiMessages` label is declared on the `autoStart` line). The comment above .new-game-checks in newGameChrome.css also now says four columns.
- Phase 4 Phase Check: build:main, lint, check:circular (no cycle), naming:check, check:renderer-types, build:renderer all pass. Tests pass: aiMessagesSetting, chatPanelState, rendererMatchOptionsContracts, rendererAgreementOptionsContracts, rendererAgreementOptionsBehavior. Final lines: newGameAiMessagesUi.ts 80, newGameAgreementSelectIds.ts 26, newGameOptionsUi.ts 204, newGameSidesUi.ts 508, newGame.ts 491, matchOptionsControls.ts 391, chatPanelState.ts 104, index.html 528, newGameChrome.css 748 (unchanged length).
- Phase 5: broadcasts stored and recorded. Added commanderPropaganda.ts (+test), commanderPropagandaTable.ts, commanderPropagandaStore.ts (+test). The table DDL is in getFullDdl (a `;` was added after the side-agreement DDL so the new statement follows it) and ensureCommanderPropagandaTable runs in applyAdditiveSchemaMigrations. Frame policy classifies it excluded; resetGameForNewMatch clears it; commander_propaganda event added (format 1, everyone); "seventeen" became "eighteen" in two comments in matchRecording.ts. The matchRecordingEvents test uses the existing 'opponent' literal style of that file.
- Phase 5 Phase Check: build:main, lint, check:circular (no cycle), naming:check, check:renderer-types, build:renderer all pass. Tests pass: commanderPropaganda, matchRecording, commanderPropagandaStore, matchRecordingEvents, matchFramePolicy, resetGameSeats. Final lines: schema.ts 273, resetGame.ts 442, matchRecording.ts 565, matchRecordingEvents.ts 284, matchRecordingEvents.test.ts 190, commanderPropagandaStore.ts 147, commanderPropagandaTable.ts 42, commanderPropaganda.ts 53.
- Phase 6: propaganda asked for and stored. Added promptSpec/propagandaRuleText.ts (+test), propagandaReplyField.ts, orderResponsePropaganda.test.ts. The envelope, schema (required now strategy, propaganda, orders), promptContracts header slot and third strict paragraph, parser, apply-parsed pass-through, flow wrapper, and markSuccessfulConsultation (new propagandaText; a private storeBroadcast stores the row then records the event, only when the consult is still on the open match, upsert in try/catch with logError) are done. The storage cases went into the existing requestOrdersConsultationMarks.test.ts (strategic row plus event; blank and stale consult store nothing).
- Phase 6 corrections: (a) getFinalJsonOrdersExampleBlock in promptContracts.ts also needed a propaganda example value, because envelopeJsonSchema.test checks the taught example against the schema; added a neutral sentence. (b) The consult result type lives in requestOrdersFlowTypes.ts (429 lines, now 438), not in a file the plan named; propaganda?: string was added there with a comment (file outside the Edits list). (c) orderResponseParsing.ts: the new import line was paid for by collapsing the three-line logDebug of the non-string strategy case into one line; the file is 686 lines. (d) New tests were written first, but the failing-first run was skipped for Phase 6 because the compile error for the missing symbols was not run separately; the schema-example failure was seen after implementation.
- Phase 6 Phase Check: build:main, lint, check:circular (no cycle), naming:check pass. check:renderer-types and build:renderer not needed (no shared or renderer file edited). Tests pass: envelopeContract, envelopeJsonSchema, propagandaRuleText, orderResponsePropaganda, orderResponseParsing, requestOrdersConsultationMarks, systemPromptStability, consultPromptParts, openRouterMatrix.
- Phase 7: broadcasts shown to commanders. Added talk/propagandaSection.ts (+test), talk/ordersSideSections.ts (+test), and talk/battleOpponentSeat.ts. SECTION_TITLE_BROADCASTS went into promptSpec/sideSectionHeadings.ts (as the hand-off said); sectionHeadings.ts was not edited. requestOrdersFlow.ts calls buildOrdersSideSections in place (655 lines, unchanged). TalkPromptInput gained required broadcasts: string | null, filled in readTalkPromptInput and printed directly before ## Messages. talkPrompt.test.ts fixture gained broadcasts: null plus two cases.
- Phase 7 correction: propagandaSection.ts needs battleOpponentSeatId and talkPromptInput.ts needs readPropagandaSectionText, which made a cycle. battleOpponentSeatId moved unchanged to the new leaf module talk/battleOpponentSeat.ts. talkPromptInput.ts imports it and re-exports it, so ordersMessagesBlock.ts and every other importer are untouched. The orders heading level is read from topLevelHeading(SECTION_TITLE_BROADCASTS) (one hash).
- Phase 7 Phase Check: build:main, lint, check:circular (no cycle), naming:check pass. Tests pass: propagandaSection (8), ordersSideSections (3), talkPrompt, requestTalk, ordersMessagesBlock, consultPromptParts, tacticalPromptSectionParity, systemPromptStability.
- Phases 6 and 7 final lines (Get-Content count; Phase 0 in brackets): orderResponseParsing.ts 686 [687], requestOrdersApplyParsed.ts 769 [769], requestOrdersFlow.ts 655 [655]; requestOrdersFlowTypes.ts 438, requestOrdersConsultationMarks.ts 183, promptContracts.ts 468, envelopeContract.ts 461, envelopeJsonSchema.ts 504, envelopeJsonSchema.test.ts 587, talkPrompt.ts 462, talkPromptInput.ts 430, propagandaSection.ts 197, ordersSideSections.ts 40, battleOpponentSeat.ts 26, propagandaSection.test.ts 124, talkPrompt.test.ts 354. All under 600 except the three in-place files, none grew.
- Phase 8: broadcasts shown to the player. Added commanderPoolPropaganda.test.ts (copy of the commanderPool.test.ts setup with a two-seat match, one seat with no model). CommanderDispatch.propaganda, CommanderConsultOutcome.propaganda (null in emptyConsultOutcome), the consult mapping, both dispatch pushes, tab state (CommanderMessageTab.propaganda, applyCommanderMessage, commanderDispatchHasProse), toast sections (propaganda field and `lead`), the popup line (div.commander-propaganda-line, PROPAGANDA_ICON from src/shared/commanderPropaganda.ts), the Reports line (p.console-report-propaganda), both CSS rules, and replay readDispatches are done. A section with a lead and no bullets draws no commander-message-body span.
- Phase 8 note: the dispatch's propaganda is `string | null | undefined` in the unfinished branch (`propaganda` const) and passes `outcome.propaganda` in the finished branch, as the plan said. The failing-first run was the compile error for the missing `propaganda` symbols; no separate behavioral failing run was kept.
- Phase 8 Phase Check: build:main, lint, check:circular (no cycle), check:renderer-types (ok, no new entries), build:renderer all pass. Tests pass: commanderMessageTabs (10), aiStrategyToastContent (4), replayReading (11), commanderPoolPropaganda (2), commanderPool.
- Phase 8 final lines: commanderPoolSupport.ts 351, commanderPoolSettle.ts 297, commanderMessageTabs.ts 442, commanderMessageTabsUi.ts 267, consoleReports.ts 408, replayReading.ts 340, replayReading.test.ts 335, aiStrategyToastContent.ts 137, commanderPoolPropaganda.test.ts 193. All under 600. No file edited outside the list.
- Phase 9: agreement wording. diplomacyRuleText.ts gained SIDE_AGREEMENT_KIND_USE_BULLET (after the kinds bullet; ten bullets, thirteen with limits), the new second limits bullet, SIDE_AGREEMENT_KIND_PLAIN_NAMES, and exported unavailableDealsBullet. talkSystemText.ts appends it to the end of the What you may do list on the world map only (kinds is `options.agreementKinds ?? SIDE_AGREEMENT_KINDS`; with `agreementKinds: []` the bullet lists all five, checked in talkPrompt.test.ts). formatSideAgreementLimits adds an At their limit now paragraph (private atLimitParagraph) after the table and before the per-side paragraph, from each row's freeCount.
- Phase 9 Phase Check: build:main, lint, check:circular (no cycle) pass. check:renderer-types and build:renderer not needed (no shared or renderer file edited). Tests pass: diplomacyRuleText (15), sideAgreementLimitText (8), talkPrompt (26), requestTalk (13). Failing-first run was the compile error for the missing unavailableDealsBullet. Final lines: diplomacyRuleText.ts 329, sideAgreementLimitText.ts 129, talkSystemText.ts 130, diplomacyRuleText.test.ts 166, sideAgreementLimitText.test.ts 123, talkPrompt.test.ts 372. No file edited outside the list. A transient EBUSY on dist output during one build:main was cleared by running the build again.


- Phase 10 (docs part, steps 1 to 11, 14, and 16): every document in the Edits list was changed, and doc/release-notes/v3.9.0.md was added. None was left unchanged.
  - Code wins over the plan, so the docs describe what the code does: SECTION_TITLE_SIDE_RECORDS and SECTION_TITLE_BROADCASTS live in promptSpec/sideSectionHeadings.ts; battleOpponentSeatId lives in talk/battleOpponentSeat.ts; NEW_GAME_AGREEMENT_SELECT_IDS lives in the leaf newGameAgreementSelectIds.ts; the at-limit paragraph reads each row's freeCount; the Side Records section comes from buildSideRecordsBlock; the orders Broadcasts heading level comes from topLevelHeading and the talk prompt passes level 2.
  - doc/commander-messages.md: new Propaganda section, Turning talk off became Turning AI messages off, and the Agreements text covers the use bullet, the replaced limits bullet, unavailableDealsBullet, and the at-limit paragraph. doc/match-recording.md: eighteen event types, the commander_propaganda row, five excluded tables, visibility. doc/save-files.md: ai_messages row and the commander_propaganda table.
  - UX documents: new-game-dialog, control-tooltips, chat-panel, notifications-and-feedback, reports-tab, replay-panel, modes-and-transitions, and the New game (live) entry of ui-style-guide. how-to-play, region-vs-region, hybrid-ai, doc/README.md (version 3.9.0, release line, symbols), and all thirteen prompt documents under doc/ai-commander-prompts were updated. variants.md gained a section for AI messages off. The two example prompts and the example response carry hand-added propaganda text, with a note that the captures predate the field (the example prompt's Broadcasts section shows a later turn, because turn 1 has no broadcast).
  - README.md (version lines and a 3.9.0 entry), package.json and package-lock.json (the project's own two version fields only), the bug report placeholder, and the new release notes are done. package.json keeps its LF endings, as it had at HEAD. Every other edited file keeps CRLF.
  - Step 14: no plan vocabulary in any added line. The only hit is the old Phase 0 and Phase 1 sentence in doc/README.md, which was already there.
  - Step 16: the stale-fact search is done. No sentence in doc/ still says the message rules stay when talk is off, that nothing in the orders reply is sent, or that the Other section has three columns. The remaining "talk stage" wording names isTalkStageEnabled and is still true.
  - Unresolved code and document disagreements: none. A caution, not a defect: doc/ux/chat-panel.md says the panel hides on GameStateSnapshot.aiMessages with a missing value counted as on, which matches chatPanelVisibility.ts (aiMessages !== false).

- Phase 10 (final checks part, steps 12, 13, 15, and 17):
  - Step 12 Phase Check: build:main, lint, check:circular (no circular dependencies), naming:check, check:renderer-types (exit 0, no new entries), and build:renderer all pass. No fix was needed and no baseline was touched.
  - Step 13: every test listed under Tests to Run in Phases 1 to 9 was run once more, de-duplicated (45 files, using requestOrdersConsultationMarks.test.js and commanderPoolPropaganda.test.js). All pass, with no failure and no skip. The node:test files report 310 passing cases in total, and rendererAgreementOptionsBehavior ran its 4 cases in the headless browser. The non-node:test files (openRouterMatrix, orderResponseParsing, envelopeJsonSchema, systemPromptStability, aiStrategyToastContent) print their usual OK lines and no error. The slow database tests (ordersMessagesBlock, talkRoundPersistence, commanderPool) ran with output to files under the temp folder aw-390-propaganda\tests.
  - Step 15: searched src for log calls that take a broadcast, propaganda, or message value. Every new call logs a length, a count, a flag, or an id: commanderPropagandaStore (length), requestOrdersConsultationMarks storeBroadcast (length), matchRecordingEvents recordCommanderPropaganda (length), propagandaReplyField (typeof), ordersSideSections (hasBroadcasts, hasMessagesText), propagandaSection (counts), sideMessageStore (bodyLength). No fix was needed. The older opt-in full prompt and response logging in requestOrdersFlowSupport (AGENT_WARS_LOG_FULL_PROMPTS) writes the whole model text, which now includes the propaganda field; that is the existing flag-gated behavior and was left as it is.
  - Step 17: captured with headless Playwright (chromium launched the way rendererAgreementOptionsBehavior.test.ts does, the page's scripts removed, the popover unhidden, a base href so the stylesheets load). No app was started. Images: aw-390-propaganda\game-options.png and aw-390-propaganda\other-row.png under the temp folder. The Other section shows four checkboxes on one row, in order Fog of war, Sight cues, AI messages, Auto-start AI, all checked. Wrapping: "AI messages" wraps to two lines ("AI" over "messages") and "Auto-start AI" wraps to two lines ("Auto-start" over "AI"); "Fog of war" and "Sight cues" stay on one line. Each cell is about 89 px wide in this 400 px popover. The row stays aligned, with the checkbox at the top of each cell; whether the wrapping reads well is left to the user's manual check.
  - Fixes in this part: none. No file was edited other than this log.

### Reliability Checklist Answers

1. Yes. Only `aiMessagesGate.ts` reads `AGENT_WARS_DISABLE_TALK` outside `isTalkStageEnabled()`'s file, and `isTalkStageEnabled()` returns `areAiMessagesEnabled()`. The other `readAiMessagesEnabled` callers are the snapshot and the options write (before/after log and draft cleanup), not behavior gates.
2. Yes. Talk rounds, agreement gates, human staging and sending, `canSend`, and `countUnreadPromptMessages` all go through the gate; each has a test in Phase 3.
3. Yes. `sideMessageDrafts.ts` runs only `DELETE FROM side_messages WHERE status = 'staged'`, and only on an on-to-off change.
4. Yes. `ordersMessagesBlock.test.ts` covers the off path (Side Records only, no thread, no stance); `ordersSideSections.test.ts` covers Broadcasts with the option off.
5. Yes. `'propaganda'` follows `'strategy'` in `ENVELOPE_FIELD_ORDER`, is in `ALWAYS_PRESENT_FIELDS`, and is in the schema `required` list.
6. Yes. `orderResponsePropaganda.test.ts` parses a reply with no `propaganda` to `''` and keeps its orders.
7. Yes. The write sits in the `consultStillOnOpenMatch` branch of `markSuccessfulConsultation`, inside `try`/`catch` with `logError`; `requestOrdersConsultationMarks.test.ts` covers the stale case.
8. Yes. Searched every added log call: they pass lengths, counts, flags, types, or ids.
9. Yes. `propagandaSection.test.ts`, `ordersSideSections.test.ts`, and `talkPrompt.test.ts` run `assertHeadingsNest`.
10. Yes. The same tests assert no `\n\n\n`.
11. Yes. `unavailableDealsBullet` is tested for no `agree`; the all-off talk tests pass.
12. Yes. `orderResponseParsing.ts` 686 (was 687), `requestOrdersApplyParsed.ts` 769 (769), `requestOrdersFlow.ts` 655 (655), `ui-smoke-new-game-checks.cjs` 620 (620). Every changed file over 600 lines was already over it.
13. Yes. `git status` shows no baseline file.
14. Yes. A search of added lines in `src`, `static`, and `scripts` found no plan vocabulary.
15. Yes. `talkRoundPersistence.test.ts` covers it.
16. Yes. `ordersMessagesBlock.test.ts` asserts no `claim` and no `stance` text with the option off.
17. Yes. `talkPrompt.test.ts` and `diplomacyRuleText.test.ts` cover an undefined kinds list.

Known behavior, not a defect: turning AI messages back on lets unread messages from before the off period prompt a consult once, because stored messages are kept untouched.

### Post-Run Decision and Review (2026-12-04)

- **User decision, 2026-12-04:** turning AI messages back on marks every unread sent message seen, so messages from before the off period cause no catch-up consults. This refines Locked Decision 2 ("stored data kept untouched"): message text and threads are kept; only `seen_by_recipient` changes, on the off-to-on write.
  - Code: `markSentSideMessagesSeen` in `src/main/gameDb/sideMessageDrafts.ts`, called from `writeMatchOptions` when `!aiMessagesBefore && update.aiMessages`, in the same transaction.
  - Tests (in `matchOptionsWrite.test.ts`): "turning AI messages back on keeps sent messages and marks the unread ones seen" (seen to fail first, then pass), and "a write that leaves AI messages on keeps unread messages unread". The file passes 17 of 17.
  - Docs: `doc/commander-messages.md` (Turning AI messages off) and `doc/release-notes/v3.9.0.md`. The `MatchOptionsUpdate.aiMessages` contract comment is updated.
- **Review of the finished change.** Checked: the dropdown tooltip memo against capture/restore of the in-match dialog; margin collapsing in the popup panel (a block inside the flex toast, so the 1em gaps hold); newline collapsing before a broadcast enters another commander's prompt; the stale-consult guard; replay of recordings without broadcast events; propaganda-only dispatch filing.
- **Stale comments fixed:** `messageLines` in `src/renderer/openRouter/commanderPoolClient.ts` and `ReplayStep.dispatches` in `src/shared/replayTypes.ts` now count a broadcast.

### Live-Run Defect: Event-Driven Consults Dropped the Broadcast (2026-12-04)

- **Found while tailing a live match:** in battles the message dialog showed Strategy but no broadcast line. Broadcasts were stored and shown to other commanders, but the dialog and Reports lost them.
- **Cause:** the plan's evidence named only the pool's own consult path (`commanderPoolConsult.ts`). Event-driven consults (post-resolution on the world map and post-beat in battles) go through `afterResolution` / `afterTacticalBeatResolution` and `runEventDrivenAfterResolutionConsultation` / `runEventDrivenAfterTacticalBeatConsultation` (`readyIpcResolutionMapping.ts`), which copied `strategy` onto the pool outcome but not `propaganda`.
- **Fix:** `propaganda?: string` on `RequestAiOrdersResult` (`src/shared/ipc/openRouterTypes.ts`) and on both `afterResolution` result types. Both returns and the three `emptyConsultOutcome` calls in `readyIpcResolutionMapping.ts` pass it. Both files are over 600 lines; edits are in place, and the line counts are unchanged (757 and 657).
- **Test:** new `src/main/openRouter/afterResolutionPropaganda.test.ts` (3 cases: the post-resolution result, the world-map pool dispatch, the battle pool dispatch). All three failed on the missing broadcast before the fix, then passed. Neighbors pass: `afterResolutionTacticalBeat`, `afterResolutionTalk`, `readyIpcResolutionMapping`, `deferredResolutionPlaybackConsult`, `commanderPoolPropaganda`. Tests ran under `ELECTRON_RUN_AS_NODE` because the app was running with the Electron native build.
- Static checks pass: `build:main`, `lint`, `check:circular`, `naming:check`, `check:renderer-types`, `build:renderer`.

### User-Requested Follow-Ups (2026-12-04)

- **Persona repetition.** `buildPropagandaFieldParagraph` now also asks for a voice of its own (not a generic call to the citizens) and for something new each period, and it forbids repeating or lightly rewording a recent broadcast or opening two in a row the same way. This changes Locked Decision 8's Exact text at the user's request. `propagandaRuleText.test.ts` was updated first and seen to fail. Docs: `commander-messages.md`, `how-to-play.md`, `strategic-prompt.md`, and both example prompts.
- **Talk prompt spacing.** `## Messages` in `buildTalkSituationText` is now followed by a blank line. `talkPrompt.test.ts` asserts `## Messages\n\n### With `, and was seen to fail first.
- **Checkbox alignment.** `.new-game-checks .new-game-check` uses `align-items: center`, so each box sits at the vertical middle of a wrapped label. `newGameChrome.css` stays at 748 lines. Docs: `doc/ux/new-game-dialog.md` and `doc/ui-style-guide.md`.
- Tests pass under `ELECTRON_RUN_AS_NODE`: `propagandaRuleText`, `talkPrompt`, `requestTalk`, and `ordersMessagesBlock`. `lint` and `build:renderer` pass.

### Live-Run Defect: Text Defend Post Crashed a Consult (2026-12-04)

- **Seen.** In the live run, one post-resolution consult threw `TypeError: destination.join is not a function` in `executePlanRouteWithSession`. The cause predates this release: `assignOrder` in `standingOrdersCore.ts` stored `defendHex` without checking it, and `generateOrdersForStandingOrders` sent it to the route planner. A two-character text post passed the old `length >= 2` checks.
- **Fix.** `isLatLngPair` in `src/shared/latLngPair.ts` accepts only an array of two finite numbers. `assignOrder` refuses a defend post that fails it or does not resolve to a map hex, as it already did for a march destination. Generation uses the same check for stored march destinations and defend posts, and a bad stored post holds the unit in place.
- **Tests.** `standingOrdersDefendHex.test.ts` reproduced the exact crash before the fix and now passes, along with `standingOrders.test.ts` and `standingOrdersDefendPost.test.ts`. Lint, `naming:check`, and `check:circular` pass. The 3.9.0 release notes list the fix.

### Release Review (2026-12-04)

A branch-wide review before release found these, all fixed:

- **Chat panel after Game Options.** Apply re-applied the snapshot but only repainted the cached chat thread, so turning AI messages on left the panel unable to send, and a dropped draft could still show as staged. `showStoredMatchOptions` in `matchOptionsDialog.ts` now re-reads the thread with `refreshChatThread`.
- **Hold-fire wording.** The orders contract still tied the automatic-fire list to agreements and promises with AI messages off, and named the Messages section. The talk and orders text also invited a promise to hold fire while the unavailable-deals bullet forbade ceasefires. The user decided: no hold-fire promises unless AI messages are on and the match offers `non_aggression` or `ceasefire_in_place` (`holdFirePromisesAllowed`, `holdAutomaticFireAgainstWording`, `holdAutomaticFireAgainstTalkBullet`). With AI messages off the paragraph names the Side Records section.
- **Prompt text.** The reply example now uses a placeholder broadcast instead of a fixed generic line. The strict-schema sentence lists `propaganda`. The Broadcasts intro speaks of a rival's broadcast, and the propaganda rule says the section shows recent broadcasts when present.
- **Broadcasts in battle.** `readPropagandaSectionText` takes the battle snapshot instead of re-reading the active battle; a test covers the opponent-only case. `battleOpponentSeatId` is imported from `battleOpponentSeat.ts` directly.
- **Rule 09.** The phases had packed lines to keep five over-limit files from growing, which the rule forbids. The lines are unpacked and cohesive blocks moved to sibling modules (`afterResolutionTypes.ts`, `postResolutionConsultTypes.ts`, `requestOrdersApplyParsedTypes.ts`, `requestOrdersConsultSetup.ts`, `orderResponseJsonText.ts`). Each file is now shorter than on `main`; `requestOrdersFlow.ts` is still over 600 (616, down from 655) because the rest is one long function.
- **Recording and tests.** The `commander_propaganda` frame-policy reason matches its sibling. A store test covers reset and re-creation of the table.
- **Terrain.** Opening a save now only raises a passage hex to coastal and never lowers one to water. Every reader of a stored defend post uses `isLatLngPair`, and a null `defendHex` is accepted as omitted. `read_manifest` reads `naval_passages`.
