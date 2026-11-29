# Agreement Options Execution Plan

**Audience:** A coding agent that runs this plan from start to finish without asking questions.

**Goal:** Let the player choose, per kind of agreement, how many other sides an AI commander may hold that kind with. Game Options gains an **Agreements** section with one dropdown per kind. The engine enforces the choice, and every diplomacy prompt tells the commander exactly what it may record. The most agreements a commander may keep open with one side rises from 3 to 5. The version becomes **3.8.0**.

The capability has six parts:

1. **A stored choice per kind.** Each of the five agreement kinds has one of four allowances: Off, Exclusive, Limited, or Default. The choice is stored with the match and travels with saves.
2. **Controls.** Game Options shows the five dropdowns between Rules and Other, on the new-game screen and in the in-match dialog.
3. **The engine closes agreements that no longer fit.** After an in-match change and after a knockout, the engine ends stored agreements that pass a limit. Under Exclusive and Limited it also keeps only the newest agreement of a kind with each side.
4. **The engine drops new agreements that pass a limit.** A diplomacy reply that asks for too many is trimmed so that as many of its agreements as possible are recorded. What a cap dropped is logged and remembered.
5. **The commander is told.** The diplomacy prompt lists only the kinds that can be used, shows a limits table, and names what was not recorded last time.
6. **No agreements, no agreement text.** When no kind can be used, every prompt drops its agreement wording.

**Shape:**

- Phase 0 records a baseline.
- Phase 1 adds the shared vocabulary and the pure rules (part 1), and raises the per-side limit to 5.
- Phase 2 stores the choice with a new match and reads it back (part 1).
- Phase 3 adds the controls for a new match (part 2).
- Phase 4 makes the choice editable during a match (part 2).
- Phase 5 closes stored agreements that no longer fit (part 3).
- Phase 6 trims diplomacy replies and remembers what was dropped (part 4).
- Phase 7 rewrites the diplomacy prompt for the kinds in use (part 5).
- Phase 8 removes agreement text from world-map prompts when no kind is in use (part 6).
- Phase 9 does the same for battle prompts (part 6).
- Phase 10 updates the docs, the release notes, and the version, runs the final checks, and hands off.

Each phase needs every phase before it. Each phase is verified by its own tests, or by the static checks when it only touches the renderer.

**Tech:** TypeScript (Electron main, renderer, and shared modules), `better-sqlite3`, `node:test`, ESLint with the local `orienting-comments` and `seat-id-literals` rules, `scripts/check-circular-deps.cjs`.

**Shell:** Windows PowerShell. Working directory `F:\Projects\Personal\agent-wars-public`. Run one command at a time. Do not chain with `&&`. Search with `Get-ChildItem -Recurse src -Include *.ts | Select-String -Pattern '<text>' -SimpleMatch`.

---

## How to Use This Plan

- Run the phases in order, back to back. Do not pause between phases for review.
- **Targeted testing only.** Every phase ends with the Phase Check: static checks plus the tests that phase names. Never run `npm test`, `npm run ui:smoke`, or `npm run doc:shots`, and never run test files the phase does not name. The user runs the full test, review, and fix pass afterwards.
- **Stop only when a check fails** and you cannot fix it within the phase's rules. Then:
  1. revert that phase (see Backup and Revert);
  2. record the failure in the Defect Inventory;
  3. stop, and tell the user which phase failed and why.
- Never commit, push, stash, or run `git checkout`, `git restore`, `git reset`, `git mv`, `git rm`, or `git clean`. The user reviews every change.
- Read the whole phase before you edit anything. Each phase lists the files it **Edits** and the files it **Adds**.
  - Do not edit other files, with two exceptions: removing an import that lint reports unused in a listed file, and fixing a test that fails only because of a change the phase names.
  - Record every such file in the Completion Log.
- Find code by the quoted text or the symbol name, not by a line number.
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
$files = @('src/shared/sideAgreements.ts')
$backup = Join-Path $env:TEMP "aw-380-agreement-options\step-$step"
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
- **Tests.** Then run every test file the phase lists under **Tests to run**, and no others. All must pass.
  - Run a test under `src/main` with `node dist/main/<path>.test.js`.
  - Run a test under `src/shared` with `node dist/shared/<path>.test.js`.
- `check:circular` must print **no** new cycle.
- A static check or a named test that already failed in Phase 0 is not yours to fix. A **new** failure is.
- Never refresh `scripts/renderer-typecheck-baseline.json`, `scripts/circular-deps-baseline.json`, or any other baseline file to make a check pass.
- **No test may call a real model.** Do not start the app.
- Record each Phase Check result in the Completion Log.

---

## Evidence From the Code

- **Five kinds, one list.** `SIDE_AGREEMENT_KINDS` in `src/shared/sideAgreements.ts` is `non_aggression`, `ceasefire_in_place`, `no_entry_zone`, `joint_action`, `information_sharing`. `SIDE_AGREEMENT_KIND_LABELS` holds the screen names.
- **An agreement is one commander's private row.** `side_agreements` has `seat_id` (the commander) and `counterpart_seat_id` (the other side). Only AI commanders have rows. The counterpart may be the human seat or another AI seat. Two commanders that agree hold two separate rows.
- **Open means proposed or active.** `sideAgreementStanding` turns a stored status into a standing. A row whose counterpart has left the match is `lapsed`, and one past its end turn is `expired`, without any write. `isOpenSideAgreementStanding` is true only for `proposed` and `active`.
- **Agreements are made in one place.** `persistTalkAgreements` in `src/main/sideAgreements/sideAgreementTalkPersistence.ts` stores the `agreements` list of a strategic diplomacy reply. `persistTalkRound` calls it only when the list is not empty.
- **The diplomacy prompt is two texts.** `buildTalkSystemText` and `buildTalkSituationText` in `src/main/openRouter/talk/talkPrompt.ts`. `readTalkPromptInput` gathers the facts. `requestTalk` sends the call and builds the reply schema with `buildTalkReplyResponseFormat`.
- **One gate decides whether the orders prompts mention agreements.** `sideAgreementsEnabled` and `sideAgreementsShownInBattle` in `src/main/openRouter/sideAgreementGate.ts`. Today both follow only `isTalkStageEnabled()`. Eight call sites read them.
- **Two kinds steer the engine.** `CAMPAIGN_PACT_KINDS` in `src/main/openRouter/campaignPactPartners.ts` is `non_aggression` and `ceasefire_in_place`. Two rule texts name both kinds: `buildCampaignRuleBlock` and `buildOperationRuleBlock`.
- **The options path already exists.** AI-only battles is the model to copy: `src/shared/aiOnlyBattles.ts`, `NewGameIpcPayload.aiOnlyBattles`, `resetGameForNewMatch`, `readAiOnlyBattles`, the `aiOnlyBattles` field of `GameStateSnapshot` set in `src/main/gameDb/fogState.ts`, `MatchOptionsUpdate`, `validateMatchOptionsUpdate`, `writeMatchOptions`, and `src/renderer/gameplay/matchOptionsControls.ts`.
- **The Rules section is a four-column grid.** `.new-game-rules` in `static/newGameChrome.css` lays out label, dropdown, label, dropdown. The popover is 400 px wide.
- **A knockout is applied per seat.** `applyKnockout` in `src/main/gameActions/knockoutConsequences.ts` runs after `recordEndOfTurnOutcome` has marked the seat out, and before the turn number advances.
- **A closed agreement stays in view for a short time.** `buildSideAgreementViews` keeps a closed row until `SIDE_AGREEMENT_RECENTLY_CLOSED_TURNS` (2) turns after the later of `updatedTurn` and `endTurn`.
- **The per-side limit predates this work.** `SIDE_AGREEMENT_MAX_OPEN_PER_SIDE` in `src/shared/sideAgreements.ts` is 3 today. The persistence check and the prompt bullet both read the constant. Two cases in `sideAgreementTalkPersistence.test.ts` assume the value 3. With the compiled constant set to 5, one of them fails and the other passes without reaching the limit.
- **The decision limit has one reader.** Only `sideAgreementDecisionParsing.ts` reads `SIDE_AGREEMENT_MAX_DECISIONS` (12 today), and its test builds its input from the constant.
- **The longer popover fits.** With the new section, the Game Options popover measured 459 px tall (337 px before) in headless Chromium at 784 by 561 and at 800 by 600, around the app's smallest window. No label wrapped, and `Exclusive` fit in every dropdown. It needs no new scroll rule.
- **`talkPrompt.ts` has little room.** It is 497 lines, and Phases 7 to 9 would take it past 600, so Phase 7 first moves the system text into its own file.

---

## Non-Goals

- **No enforcement of what an agreement says.** The game still never checks whether a commander keeps an agreement. This plan limits only which agreements may be recorded.
- **No agreement record for the human player.** The human still keeps none. The human seat counts as one of a commander's other sides.
- **No change to messages or stances.** A commander may still say anything in a message, including an offer the options do not allow as a recorded agreement.
- **No change to informal wording about talking.** Sentences such as "when you and the other commander have agreed to stop fighting" and "a promise to hold fire" describe messages, not recorded agreements. They stay.
- **No change to `holdAutomaticFireAgainst` behavior.** Phase 9 changes two sentences of its explanation and nothing else.
- **No change to the length limit.** `SIDE_AGREEMENT_MAX_TURNS` (10) stays. The per-side limit changes only in value, from 3 to 5, and still counts every kind together.
- **No new table, no new column, no save migration.** The choice is one `game_config` row. A save without the row reads as Default for every kind.
- **No new IPC channel.** The choice rides on `game:newGame`, `game:setMatchOptions`, and the match snapshot.
- **No new consult.** Closing an agreement does not trigger a consult and is not a callback event.
- **No change to the Charts agreement timeline.** It reads the same `agreement_recorded` events.
- **Files not to edit:**

  | File | Lines | Why |
  | --- | --- | --- |
  | `src/main/openRouter/requestOrdersFlow.ts` | 655 | Over 600; it calls the gate, which changes inside |
  | `src/main/openRouter/consultPromptParts.ts` | 602 | Over 600; it calls the gate, which changes inside |
  | `src/main/openRouter/orderResponseParsing.ts` | 687 | Over 600; it calls the gate, which changes inside |
  | `src/main/openRouter/requestOrdersApplyParsed.ts` | 769 | Over 600; it calls the gate, which changes inside |
  | `src/main/gameActions/meleeInterceptReadyFinalize.ts` | 600 | At the limit; the knockout hook goes in `applyKnockout` instead |
  | `src/renderer/chrome/controlTooltipText.ts` | 663 | Over 600; the new tooltips are attributes in `static/index.html`, like the Rules tooltips |
  | `static/newGameChrome.css` | 748 | Over 600; the new rules go in a new stylesheet |
  | `scripts/ui-smoke/ui-smoke-new-game-checks.cjs` | 620 | Over 600; its Game Options check still holds, because Other stays below Weather |
  | `src/main/gameDb/sideAgreementTable.ts` | | The table does not change |

- Do not edit anything under `.spec/completed/`, release notes of versions before 3.8.0, or the historical documents named in `AGENTS.md`.
- Do not "improve" code next to a phase's target. Make only the edits listed.

---

## Conventions

These come from `.cursor/rules/` and `AGENTS.md`.

- **Orienting comments (rule 04).** Every new or changed declaration has a JSDoc block:
  - a one-line summary;
  - `Purpose:` (or `Contract:` for types and fields);
  - `When to use:`, `Expected outcome:`, and `Exceptions:`.

  Update every comment whose behavior this plan changes. Afterwards, no comment may still say that the agreement gates follow only the talk stage, that the diplomacy prompt always lists five kinds, or that a battle shows the shot count only together with agreements. No generic filler.
- **Logging (rule 02).** A new exported function under `src/main` logs with `logDebug` when called, or `logTrace` when it only reads or formats. A caught exception logs with `logError`. A module under `src/shared` never imports the logger. Never log a message's text or an agreement's terms.
- **No plan vocabulary (rule 12)** in code, comments, test names, or `doc/`. Do not write "Phase", "part 3", or "agreement options plan" there.
- **Size limits (rule 09).**
  - Each edited or added source or test file must stay under 600 lines. Record every final line count in the Completion Log.
  - **A file already over 600 lines only shrinks.** One such file is edited: `src/shared/ipc/ordersTypes.ts` (635). Phase 2 replaces a filler comment there with a shorter one so the file does not grow.
  - `src/main/gameDb/fogState.ts` is at 596 lines. Phase 2 adds exactly two lines to it.
  - `src/main/gameDb/resetGame.ts` is at 582 lines. Phases 2 and 6 together add at most ten lines to it.
  - **Tests over 600 lines.** If a test in a file over 600 lines fails because of this plan, do not edit it in place. Delete that one test from the big file, add its corrected version to a new sibling test file with the same test name and the imports it needs, and record the move in the Completion Log.
  - **Documents.** Rule 09 covers source files, not documents. Keep each addition to a long document short, and prefer changing a sentence in place.
- **Arguments (rule 10).** A function takes at most 6 parameters. Every new function in this plan takes one parameter object or at most three parameters.
- **Mutability (rule 13).** New fields are `readonly`. New collections are `readonly` arrays, `ReadonlySet`, or `ReadonlyMap`.
- **Names (rule 14).** New files and exported functions use camelCase. New types use PascalCase. Use the file and symbol names this plan gives.
- **Seat ids.** Production code never writes a seat id as a string literal. A new test file takes seat ids from `AI_SEAT_IDS` and `HUMAN_SEAT_ID` in `src/shared/seatIds.ts`.
- **Reuse (rule 06).**
  - `sideAgreementPartnerCap` is the only place that turns an allowance into a number.
  - `readSideAgreementAvailability` is the only reader that combines the stored choice with the sides still in the match. No other code counts opponents for this feature.
  - `sideAgreementStanding` and `isOpenSideAgreementStanding` stay the only test for an open agreement.
  - `endSideAgreementByGame` is the only code that ends an agreement on the game's behalf.
  - `chooseNewAgreementIndexes` is the only code that picks among the new agreements of a reply.
  - `buildPromptTableLines` in `src/main/promptTableHelpers.ts` builds every prompt table.
  - `playerIdCodeFor` in `src/shared/unitIds.ts` is the only seat-to-code formatter.
- **Tests (rule 03).** Test contracts, not private helpers. Copy the structure of the test next to the one you add. A test that needs a match uses `withSeatedTempGameDb` from `src/main/testSupport/withSeatedTempGameDb.ts`, the way `src/main/sideAgreements/sideAgreementTalkPersistence.test.ts` does.
- **Docs.** Phase 10 updates `doc/`, `README.md`, and the release notes. Do not edit them earlier.

### Words Used in This Plan

| Word | Meaning |
| --- | --- |
| kind | One of the five values of `SIDE_AGREEMENT_KINDS` |
| allowance | The player's choice for one kind: `off`, `exclusive`, `limited`, or `default` |
| the options | The five allowances of one match, one per kind |
| other sides, opponents | The seats still in the match other than the commander itself, human or AI. Neutral is never one |
| opponent count | The number of other sides. It is the same number for every commander still in the match |
| cap | The most other sides a commander may hold one kind with at one time. It comes from the allowance and the opponent count |
| partner | A side the commander holds an open agreement of a kind with |
| available kind | A kind whose cap is above zero |
| effectively off | An allowance other than `off` whose cap is zero right now |
| open | A standing of `proposed` or `active` |
| one-per-side kind | A kind whose allowance is `exclusive` or `limited`. A commander keeps at most one open agreement of it with each side |
| room | `SIDE_AGREEMENT_MAX_OPEN_PER_SIDE` minus the open agreements of all kinds a commander holds with one side, never below zero |

---

## Locked Decisions

1. **Allowances and caps.** With `n` other sides:

   | Allowance | Label | Cap |
   | --- | --- | --- |
   | `off` | Off | 0 |
   | `exclusive` | Exclusive | 1 when `n` is 2 or more, otherwise 0 |
   | `limited` | Limited | `n - 1` when `n` is 2 or more, otherwise 0 |
   | `default` | Default | `n` |

   `default` is today's behavior and the starting choice for every kind.
2. **`joint_action` needs a third side.** Its cap is 0 whenever `n` is below 2, whatever its allowance, because the reply rules already refuse a `joint_action` with no third side to name.
3. **What counts toward a cap.** The distinct partners of the commander's open agreements of that kind. A proposed agreement counts the same as an active one. Several agreements of one kind with the same partner count once. Lapsed, expired, and closed rows never count.
   - **One per side under Exclusive and Limited.** Under these two allowances a commander also keeps at most one open agreement of that kind with each side, and the newest wins. The status does not matter, so a newer proposed agreement replaces an older active one. Under Default a commander may keep several, as today.
4. **Each kind is counted alone.** Holding `non_aggression` with one side does not use up `ceasefire_in_place`.
5. **The cap is the same for every commander.** Every commander still in the match has the same number of other sides, so availability is a fact of the match, not of a seat.
6. **When the engine re-checks stored agreements.** Right after a change to the options is stored during a match, and right after each knockout is applied. Nowhere else.
7. **What the re-check does, in order, for each AI commander still in the match:**
   1. It closes every open `joint_action` agreement whose `against` side has left the match.
   2. For each kind, when the commander has more partners than the cap, it keeps the partners with the newest agreements and closes every open agreement of that kind with the others. For a one-per-side kind it also closes all but the newest agreement with each partner it keeps.
   - "Newest" is the higher `startTurn`, then the higher `agreementId`. A partner is ranked by its newest open agreement of that kind.
   - Age can always be determined this way, so the re-check never picks at random.
   - An agreement whose counterpart has left is already `lapsed` and is not counted, so a knockout often lowers the count enough by itself.
8. **How the engine closes an agreement.** It sets the status to `ended`, sets the reason to `SIDE_AGREEMENT_ENDED_BY_GAME_REASON`, lowers `endTurn` to the current turn when it is later, and writes one `agreement_recorded` match event. It never deletes a row. The lowered `endTurn` makes the row leave the commander's list two turns later. A replacement under decision 9 closes the older agreement the same way.
9. **What a diplomacy reply may record.** Entries that change an existing agreement are applied first, in reply order. Then new entries are checked:
   - a kind whose cap is 0 is dropped;
   - a new agreement with a side that is already a partner for that kind is allowed;
   - new partners are allowed up to `cap - partners held`. A new side never pushes out a held one: to switch, the commander ends the old agreement in the same reply;
   - when the reply names more new partners than that, the engine compares every possible pick and takes one that records the most agreements, counting the per-side limit across all kinds together. Among equally good picks it chooses at random, each equally likely;
   - for a one-per-side kind, a new agreement with a side that is already a partner replaces the older one: the new one is recorded and the engine ends the older one. A replacement needs no room under the per-side limit. An entry that only repeats an open agreement is still applied to it as a change;
   - every entry a cap drops is logged at INFO with the seat, the kind, the counterpart seat, the cap, and the cause, never the terms.

   Applying changes first lets a commander end one agreement and start another of the same kind in one reply. The two passes apply whether or not a cap is in force.
10. **The commander is told what a cap dropped.** The entries of a commander's latest strategic diplomacy reply that a cap dropped are stored per seat and shown in its next strategic diplomacy prompt. Each later reply replaces them, and a reply with nothing dropped clears them. An entry refused for another reason, such as the per-side limit, is not listed.
11. **Prompts list only available kinds.** A kind whose cap is 0 is not named in the kinds bullet, the reply shape, the reply schema, or the limits table. The one exception is the record of an agreement that already existed: a recently closed agreement still shows its own kind for the two turns it stays listed.
12. **No available kind means no agreement text.** The strategic diplomacy prompt drops the Agreements block, the `agreements` reply field, and the Your agreements section. The orders prompts drop everything the two gates control. Battle prompts keep the last-beat shot count and drop the agreement sentences around it. The `holdAutomaticFireAgainst` paragraph says "promise" where it said "agreement".
13. **Pact wording follows the available kinds.** The two rule texts that name `non_aggression` and `ceasefire_in_place` name only the ones that are available, and drop the sentence when neither is.
14. **In-match changes.** The five dropdowns are editable in the in-match Game Options dialog under the same conditions as the Rules dropdowns.
15. **Failure is quiet and safe.** A stored value that cannot be read is Default for every kind. When the options or the roster cannot be read at all, or the roster is empty, every reader offers all five kinds with no cap, no replacement, and no limits table. The per-side limit still applies. A failed re-check is logged and never fails the turn or the options change.
16. **Release.** The version becomes 3.8.0. `doc/release-notes/v3.8.0.md` is new. Nothing is committed.
17. **Per-side limit.** `SIDE_AGREEMENT_MAX_OPEN_PER_SIDE` becomes 5. It applies under every allowance and counts every kind together.
18. **Decision limit.** `SIDE_AGREEMENT_MAX_DECISIONS` becomes 15, so one orders reply can still decide every agreement a commander can hold: 5 with each of 3 other sides.

### Prompt Layout

| Text | Message | Where | Change |
| --- | --- | --- | --- |
| kinds bullet | System (strategic talk) | `Agreements:` block, second bullet | names only available kinds |
| three limits bullets | System (strategic talk) | `Agreements:` block, after the per-side limit bullet | new, present whenever the limits table is |
| reply shape and rules | System (strategic talk) | after `Reply with one JSON object` | `kind` lists only available kinds; the zone and against rules follow them |
| reply schema | request | `response_format` | `kind` enum holds only available kinds |
| `### Agreement limits` | Situation (strategic talk) | inside `## Your agreements`, after the agreement lines | new |
| one-per-side paragraph | Situation (strategic talk) | inside `### Agreement limits`, after the closing paragraph | new, only when a one-per-side kind is listed |
| `### Not recorded in your last diplomacy step` | Situation (strategic talk) | inside `## Your agreements`, last | new, only when a cap dropped something |
| closed-by-game wording | Situation (talk and orders) | the agreement line | `ended by the game on turn N because the match no longer allows it` |
| `Agreements:` block | System (strategic talk) | whole block | replaced by a `Holding automatic fire:` block when no kind is available |
| pact sentences | System (strategic orders) | campaign and operation rules | name only available pact kinds |
| battle bullets | System (battle orders and battle talk) | messages rules, `Agreements and last beat:` block | last-beat variants when no kind is available |
| `## Agreements and last beat` | Situation (battle talk) | heading | `## Last beat` when no kind is available |
| `holdAutomaticFireAgainst` paragraph | System (orders, both theaters) | final JSON contract | "promise" wording when no kind is available |

With every allowance at Default and three or more sides in the match, the only prompt changes are the three limits bullets, the limits table, and the per-side limit, which reads 5.

### Prompt Formatting

Every text this plan adds to a prompt, or changes in one, must be easy to read for a person and for a model.

- **Headings.** Each new heading names what is under it and sits exactly one level below its parent. In the diplomacy situation text the parent sections are level two (`## Your agreements`), so the two new headings are level three. A heading is followed by its content on the next line, with no blank line between, as every section of that text already is.
- **Blank lines.** One blank line before a heading, between paragraphs, and before and after a table. Never two blank lines in a row. No text starts or ends with a blank line.
- **Short paragraphs and bullets.** One topic per paragraph or bullet. With side names of ordinary length, no new line of situation text and no new bullet is longer than 400 characters.
- **Label blocks in system text.** The diplomacy system text groups its bullets under a plain label that ends with a colon, such as `Agreements:`, with one blank line before the label. A new block follows that pattern and is never a markdown heading.
- **A table for the list.** The limits are rows of a table built with `buildPromptTableLines`, in the style of the Sides table, not one long sentence.
- **Names match.** A bullet that points at a section or a table uses the same words as that heading. The two new titles are constants that both the bullet and the heading read.
- **Checked by tests.** Phases 7 to 9 assert the layout: heading order with `headingOutline` and `assertHeadingsNest`, blank lines with `assertNoTripleBlankLines` (all three from `src/main/testSupport/promptOutlineHelpers.ts`), and line length directly.

This is the Your agreements section of the diplomacy situation text after Phase 7, with one agreement, two limit rows, and one dropped entry. Text in braces stands for a value:

```text
## Your agreements
- Agreement 4 with {label} ({code}): non_aggression, turns 3 to 9, active. Your intent: keep. Terms: "{terms}"
  {evidence line}

### Agreement limits
You have 3 other sides in this match: {label} ({code}), {label} ({code}), {label} ({code}).

| Kind | Sides allowed at one time | Sides you hold it with now | More sides you may add |
| --- | --- | --- | --- |
| non_aggression | 1 | {code} | 0 |
| information_sharing | 3 | none | 3 |

These are the only kinds of agreement you can record. With any one side you may hold at most 5 proposed or active agreements of all kinds together.

One agreement per side applies to non_aggression: when you record a newer one with a side, the game ends the older one.

### Not recorded in your last diplomacy step
- Turn 12: non_aggression with {label} ({code}) was not recorded. You may hold non_aggression with at most 1 side at one time.

## Your last plan
```

---

## Phase 0 — Baseline

### Steps

1. Run `npm run rebuild:native:node`.
2. Run, one at a time, and record pass or fail for each: `npm run build:main`, `npm run lint`, `npm run check:circular`, `npm run naming:check`, `npm run check:renderer-types`, `npm run build:renderer`.
3. Run each of these tests and record pass or fail:
   - `node dist/shared/sideAgreements.test.js`
   - `node dist/main/gameDb/matchOptionsWrite.test.js`
   - `node dist/main/ipc/matchOptionsIpcHandler.test.js`
   - `node dist/main/rendererMatchOptionsContracts.test.js`
   - `node dist/main/gameDb/resetGameSeats.test.js`
   - `node dist/main/gameActions/knockoutConsequences.test.js`
   - `node dist/main/sideAgreements/sideAgreementTalkPersistence.test.js`
   - `node dist/main/sideAgreements/sideAgreementLedger.test.js`
   - `node dist/main/openRouter/talk/talkRoundPersistence.test.js`
   - `node dist/main/openRouter/talk/talkPrompt.test.js`
   - `node dist/main/openRouter/talk/sideAgreementPromptLines.test.js`
   - `node dist/main/openRouter/talk/requestTalk.test.js`
   - `node dist/main/openRouter/talk/battleTruceText.test.js`
   - `node dist/main/openRouter/talk/ordersMessagesBlock.test.js`
   - `node dist/main/openRouter/sideAgreementGate.test.js`
   - `node dist/main/openRouter/sideAgreementDecisionParsing.test.js`
   - `node dist/main/openRouter/campaignPactPartners.test.js`
   - `node dist/main/openRouter/promptContractsHoldAutomaticFireAgainst.test.js`
   - `node dist/main/openRouter/promptSpec/diplomacyRuleText.test.js`
   - `node dist/main/openRouter/promptSpec/sideMessageRuleText.test.js`
   - `node dist/main/openRouter/promptSpec/operationRuleText.test.js`
   - `node dist/main/openRouter/promptSpec/holdAutomaticFireAgainstRuleText.test.js`
   - `node dist/main/openRouter/promptSpec/coachingText.test.js`
4. Record the line count of every file a later phase edits in the Phase 0 Inventory. Count with `(Get-Content <file>).Count`.

### Verification

The Phase 0 Inventory is filled in. Nothing under `src`, `static`, or `doc` has changed.

---

## Phase 1 — The Shared Vocabulary and the Pure Rules

**Edits:**
- `src/shared/sideAgreements.ts`
- `src/main/sideAgreements/sideAgreementTalkPersistence.test.ts`

**Adds:**
- `src/shared/sideAgreementOptions.ts`
- `src/shared/sideAgreementOptions.test.ts`
- `src/shared/sideAgreementCapRules.ts`
- `src/shared/sideAgreementCapRules.test.ts`

No module added here imports the logger, reads a database, or touches the DOM.

### Steps

1. In `src/shared/sideAgreements.ts`, add after `SIDE_AGREEMENT_KIND_LABELS`:

   ```ts
   export const SIDE_AGREEMENT_PACT_KINDS: readonly SideAgreementKind[] = ['non_aggression', 'ceasefire_in_place'];
   ```

   Its comment says these are the kinds that mean the two sides are not fighting, and that the engine's own target choices leave such a partner alone.

   In the same file, change `SIDE_AGREEMENT_MAX_OPEN_PER_SIDE` from 3 to 5, and change `SIDE_AGREEMENT_MAX_DECISIONS` from 12 to 15. Change `Expected outcome:` in both comments to match. The `Purpose:` of the decision limit also says that it covers every agreement a commander can hold, the per-side limit with each of three other sides.
2. Create `src/shared/sideAgreementOptions.ts` with these exports. Model the file on `src/shared/aiOnlyBattles.ts`.

   | Export | Value or behavior |
   | --- | --- |
   | `SIDE_AGREEMENT_ALLOWANCES` | `['off', 'exclusive', 'limited', 'default'] as const`, in that order |
   | `SideAgreementAllowance` | a member of that list |
   | `DEFAULT_SIDE_AGREEMENT_ALLOWANCE` | `'default'` |
   | `SideAgreementOptions` | `Readonly<Record<SideAgreementKind, SideAgreementAllowance>>` |
   | `DEFAULT_SIDE_AGREEMENT_OPTIONS` | every kind `'default'`, frozen |
   | `SIDE_AGREEMENT_OPTIONS_CONFIG_KEY` | `'side_agreement_options'` |
   | `SIDE_AGREEMENT_ENDED_BY_GAME_REASON` | **Exact:** `Ended by the game: the match no longer allows this agreement.` |
   | `isSideAgreementAllowance(value: unknown)` | type guard over the list |
   | `isSideAgreementOptions(value: unknown)` | true only for a non-array object that has a listed allowance for each of the five kinds; extra keys are ignored |
   | `sideAgreementOptionsForRequest(value: unknown)` | builds the options from an untrusted object; a kind with a missing or unlisted value becomes `'default'`; a non-object gives `DEFAULT_SIDE_AGREEMENT_OPTIONS` |
   | `sideAgreementOptionsFromStored(raw: unknown)` | `raw` is the stored string; parse it as JSON inside `try`/`catch` and pass the result to `sideAgreementOptionsForRequest`; a missing value or text that does not parse gives `DEFAULT_SIDE_AGREEMENT_OPTIONS` |
   | `sideAgreementOptionsToStored(options)` | `JSON.stringify` of an object with the five kinds in `SIDE_AGREEMENT_KINDS` order |

   Both builders always return a new object with exactly the five kinds as keys, in `SIDE_AGREEMENT_KINDS` order.
3. Create `src/shared/sideAgreementCapRules.ts` with these exports.

   **`SideAgreementCaps`** is `Readonly<Record<SideAgreementKind, number>>`.

   **`sideAgreementPartnerCap(kind, allowance, opponentCount)`** returns the cap of Locked Decisions 1 and 2:

   ```ts
   const others = Math.max(0, Math.floor(opponentCount));
   if (kind === 'joint_action' && others < 2) return 0;
   switch (allowance) {
     case 'off': return 0;
     case 'exclusive': return others >= 2 ? 1 : 0;
     case 'limited': return others >= 2 ? others - 1 : 0;
     default: return others;
   }
   ```

   **`sideAgreementCaps(options, opponentCount)`** returns the cap of every kind.

   **`availableSideAgreementKinds(caps)`** returns the kinds whose cap is above zero, in `SIDE_AGREEMENT_KINDS` order.

   **`SideAgreementLimits`** is `{ readonly caps: SideAgreementCaps; readonly onePerSideKinds: ReadonlySet<SideAgreementKind> }`.

   **`sideAgreementOnePerSideKinds(options)`** returns the set of kinds whose allowance is `exclusive` or `limited`.

   **`sideAgreementIdsOverCap(rows, limits)`** implements Locked Decision 7, step 2. `rows` is a `readonly` array of `{ agreementId, kind, counterpartSeatId, startTurn }` and holds only open agreements of one commander. It returns the ids to close, ascending.

   ```ts
   for each kind:
     group that kind's rows by counterpartSeatId
     rank each partner by its newest row: higher startTurn first, then higher agreementId
     keep the first limits.caps[kind] partners
     every row of every other partner is over the cap
     when limits.onePerSideKinds has the kind, every row but the newest of each kept partner is over too
   ```

   **`chooseNewAgreementIndexes(args)`** implements the new-entry rule of Locked Decision 9. `args` is one object:

   | Field | Type | Meaning |
   | --- | --- | --- |
   | `requests` | `readonly { index: number; kind: SideAgreementKind; counterpartSeatId: string; identity: string; repeatsOpen: boolean }[]` | the new entries of one reply. `index` is the entry's position in the reply. Two entries with the same kind, side, and `identity` would be one stored agreement. `repeatsOpen` is true when the entry repeats an open agreement |
   | `heldPartnersByKind` | `ReadonlyMap<SideAgreementKind, ReadonlySet<string>>` | the partners the commander holds each kind with now; a missing kind is an empty set |
   | `openCountBySeatId` | `ReadonlyMap<string, number>` | the open agreements of all kinds the commander holds with each side now; a missing side is 0 |
   | `limits` | `SideAgreementLimits` | the limits in force |
   | `random` | `() => number` | returns a number from 0 up to, not including, 1 |

   It returns a `ReadonlySet<number>` of the allowed `index` values. It tries every way of filling the free slots and takes one that records the most agreements:

   ```ts
   for each kind with limits.caps[kind] > 0:
     held = heldPartnersByKind.get(kind) ?? empty set
     newPartners = distinct counterparts of this kind's requests that are not in held, in first-seen order
     free = Math.max(0, limits.caps[kind] - held.size)
     choices[kind] = every subset of newPartners whose size is Math.min(free, newPartners.length)

   room(side) = Math.max(0, SIDE_AGREEMENT_MAX_OPEN_PER_SIDE - (openCountBySeatId.get(side) ?? 0))

   units(kind, side), the room that kind's requests with that side would use:
     0 when there is no such request
     for a kind in limits.onePerSideKinds: 0 when side is in held, otherwise 1
     for any other kind: the number of distinct identity values among those requests whose repeatsOpen is false

   outcome = one member of choices[kind] for every kind that has choices
   score(outcome) = sum over sides of Math.min(room(side),
     sum of units(kind, side) over the kinds where side is in held or in outcome[kind])

   best = every outcome with the highest score
   chosen = best[Math.floor(random() * best.length)]
   allow every request whose kind has a cap above 0 and whose counterpart is in held or in chosen[kind]
   ```

   - A match has at most four sides, so a kind has at most three new partners and there are never more than 243 outcomes. Try them all; do not approximate or shuffle.
   - Build the outcomes in a fixed order, kinds in `SIDE_AGREEMENT_KINDS` order and subsets in first-seen order, so a test's `random` picks a repeatable one.
   - Every subset has the largest size allowed, so an excluded new partner always means the kind has no free slot left.

### Tests

`src/shared/sideAgreementOptions.test.ts`:

- `sideAgreementOptionsForRequest(undefined)` equals `DEFAULT_SIDE_AGREEMENT_OPTIONS`.
- An object with `non_aggression: 'exclusive'` and `joint_action: 'sometimes'` gives `exclusive` for the first and `default` for the second and for every missing kind.
- `sideAgreementOptionsFromStored(sideAgreementOptionsToStored(x))` returns `x` for an options value that mixes all four allowances.
- `sideAgreementOptionsFromStored('not json')` and `sideAgreementOptionsFromStored(undefined)` equal the default.
- `isSideAgreementOptions` is false for an object that lacks one kind and true for a complete one.

`src/shared/sideAgreementCapRules.test.ts`:

- The cap table. Assert each row:

  | Kind | Allowance | Others | Cap |
  | --- | --- | --- | --- |
  | `non_aggression` | `off` | 3 | 0 |
  | `non_aggression` | `exclusive` | 3 | 1 |
  | `non_aggression` | `exclusive` | 1 | 0 |
  | `non_aggression` | `limited` | 3 | 2 |
  | `non_aggression` | `limited` | 2 | 1 |
  | `non_aggression` | `limited` | 1 | 0 |
  | `non_aggression` | `default` | 3 | 3 |
  | `non_aggression` | `default` | 1 | 1 |
  | `non_aggression` | `default` | 0 | 0 |
  | `joint_action` | `default` | 1 | 0 |
  | `joint_action` | `default` | 2 | 2 |

- `availableSideAgreementKinds` with default options and one other side returns four kinds without `joint_action`.
- `sideAgreementOnePerSideKinds` for options that mix all four allowances returns exactly the `exclusive` and `limited` kinds.
- `sideAgreementIdsOverCap`, with no one-per-side kind, keeps the newer partner: rows `{1, non_aggression, A, start 3}` and `{2, non_aggression, B, start 5}` with a cap of 1 return `[1]`.
- A tie on `startTurn` keeps the higher id.
- Two rows with one partner count once: three rows, two of them with A, cap 1, A newest, returns only B's row.
- The same three rows with `non_aggression` in `onePerSideKinds` return B's row and A's older row.
- A cap of 0 returns every id of that kind. A kind under its cap, not one-per-side, returns none.
- `chooseNewAgreementIndexes` allows everything when the new partners fit.
- With a cap of 1, no held partner, two new partners, and no open agreements, exactly one request is allowed. With `random: () => 0` and then `random: () => 0.99`, the allowed index differs. Assert the two indexes are different, and do not assert which is which.
- A request to a held partner is allowed even when no slot is free.
- A kind with a cap of 0 allows nothing.
- **The most agreements win.** `openCountBySeatId` gives side A `SIDE_AGREEMENT_MAX_OPEN_PER_SIDE - 1`, and `heldPartnersByKind` is empty. The requests are `information_sharing` with A, `non_aggression` with A, and `non_aggression` with B, none repeating an open agreement. `non_aggression` has a cap of 1 and is one-per-side. Every other kind has a cap of 3 and is not one-per-side. With `random` 0 and with 0.99, the first and third are allowed and the second is not.
- **Kinds share a side's room.** A and B each have an open count of `SIDE_AGREEMENT_MAX_OPEN_PER_SIDE - 1`, and nothing is held. `non_aggression` and `ceasefire_in_place` each have a cap of 1, are one-per-side, and each ask for A and for B. With `random` 0 and with 0.99, one request of each kind is allowed, with different sides.

In `sideAgreementTalkPersistence.test.ts`, two cases assume a per-side limit of 3. The first fails at 5. The second still passes but no longer tests the limit. Build the entries of both from `SIDE_AGREEMENT_MAX_OPEN_PER_SIDE`:

- Rename `a fourth open agreement with one side is dropped, counting those stored earlier` to `an open agreement past the per-side limit is dropped, counting those stored earlier`. Store one fewer than the limit, with distinct terms, then two more in a second call. Assert one stored and one dropped, and a row count equal to the limit.
- In `a repeat is still applied at the open limit, and not when its other side has left`, fill to the limit with distinct terms before the repeat, and assert a row count equal to the limit.

### Tests to Run

- `node dist/shared/sideAgreementOptions.test.js`
- `node dist/shared/sideAgreementCapRules.test.js`
- `node dist/shared/sideAgreements.test.js`
- `node dist/main/sideAgreements/sideAgreementTalkPersistence.test.js`
- `node dist/main/openRouter/talk/talkPrompt.test.js`
- `node dist/main/openRouter/promptSpec/diplomacyRuleText.test.js`
- `node dist/main/openRouter/sideAgreementDecisionParsing.test.js`

### Verification

The Phase Check passes, including `naming:check`, `check:renderer-types`, and `build:renderer`.

---

## Phase 2 — Store the Options With a New Match

**Edits:**
- `src/shared/ipc/ordersTypes.ts`
- `src/shared/ipc/gameStateTypes.ts`
- `src/main/ipc/newGameIpcHandler.ts`
- `src/main/gameDb/resetGame.ts`
- `src/main/gameDb/fogState.ts`

**Adds:**
- `src/main/gameDb/sideAgreementOptionsConfig.ts`
- `src/main/gameDb/sideAgreementOptionsConfig.test.ts`

### Steps

1. Create `src/main/gameDb/sideAgreementOptionsConfig.ts`. Model it on `readAiOnlyBattles` in `src/main/gameDb/gameConfigKv.ts`.
   - `readSideAgreementOptions(ops: GameConfigKvDbOps): SideAgreementOptions`. When `ops.hasDb` exists and returns false, return `DEFAULT_SIDE_AGREEMENT_OPTIONS`. Otherwise read the `SIDE_AGREEMENT_OPTIONS_CONFIG_KEY` row with `selectGameConfigValue` and return `sideAgreementOptionsFromStored` of its value. Logs with `logTrace`.
   - `persistSideAgreementOptions(ops: Pick<GameConfigKvDbOps, 'run'>, options: SideAgreementOptions): void`. Writes `sideAgreementOptionsToStored(options)` with `upsertGameConfigValue`. Logs with `logDebug`, passing the options object.
2. In `src/shared/ipc/ordersTypes.ts`, add an optional field to `NewGameIpcPayload`, after `aiOnlyBeatLimit`:

   ```ts
   sideAgreementOptions?: SideAgreementOptions;
   ```

   Its comment: omitted or malformed stores Default for every kind; the new-game Agreements dropdowns fill it; stored as `side_agreement_options`.

   This file is over 600 lines and must not grow. The comment block directly above `export interface NewGameIpcPayload` is generic filler. Replace that whole block with a specific block of at most five lines that says what the payload is: the choices of the new-game screen, sent once when the player starts a match. Then confirm the file's line count is not above its Phase 0 count. If it is, shorten the new field's comment until it is not.
3. In `src/shared/ipc/gameStateTypes.ts`, add `sideAgreementOptions?: SideAgreementOptions;` to `GameStateSnapshot`, after `aiOnlyBeatLimit`. Its comment: the allowance of each agreement kind in this match; absent on a snapshot built before a match exists, and readers treat that as Default for every kind.
4. In `src/main/gameDb/resetGame.ts`:
   - Add `readonly sideAgreementOptions?: unknown;` to the options type that already has `aiOnlyBattles`, with an orienting comment.
   - Beside `const aiOnlyBattles = aiOnlyBattlesForRequest(options?.aiOnlyBattles);`, add `const sideAgreementOptions = sideAgreementOptionsForRequest(options?.sideAgreementOptions);`.
   - Beside `upsertGameConfigValue({ run }, 'ai_only_battles', aiOnlyBattles);`, add `persistSideAgreementOptions({ run }, sideAgreementOptions);`.
   - Add `sideAgreementOptions` to the object the existing `logDebug('gameDb resetGameForNewMatch', ...)` call logs.
5. In `src/main/ipc/newGameIpcHandler.ts`, pass `sideAgreementOptions: payload?.sideAgreementOptions` to `resetGameForNewMatch`, beside `aiOnlyBattles`. Add `sideAgreementOptions: payload?.sideAgreementOptions ?? null` to the logged object.
6. In `src/main/gameDb/fogState.ts`, beside `aiOnlyBattles: readAiOnlyBattles(ops),` add `sideAgreementOptions: readSideAgreementOptions(ops),` and the one import line it needs. Add nothing else to this file.

### Tests

`src/main/gameDb/sideAgreementOptionsConfig.test.ts`, using `withSeatedTempGameDb` with one human and two AI seats:

- A fresh match reads Default for every kind.
- After `persistSideAgreementOptions` with a mixed value, `readSideAgreementOptions(gameDbOps)` returns that value.
- After `upsertGameConfigValue({ run: gameDbOps.run }, SIDE_AGREEMENT_OPTIONS_CONFIG_KEY, 'not json')`, the reader returns the default.

### Tests to Run

- `node dist/main/gameDb/sideAgreementOptionsConfig.test.js`
- `node dist/main/gameDb/resetGameSeats.test.js`

### Verification

The Phase Check passes, including `naming:check`, `check:renderer-types`, and `build:renderer`. `src/shared/ipc/ordersTypes.ts` is not longer than in Phase 0. `src/main/gameDb/fogState.ts` is under 600 lines.

---

## Phase 3 — The Agreements Section for a New Match

**Edits:**
- `static/index.html`
- `src/renderer/gameplay/newGameOptionsUi.ts`
- `src/renderer/gameplay/matchOptionsControls.ts`

**Adds:**
- `static/newGameAgreements.css`
- `src/main/rendererAgreementOptionsContracts.test.ts`

After this phase a new match stores the player's choice. The in-match dialog shows the stored choice with the five dropdowns disabled. Phase 4 makes them editable.

### Steps

1. In `static/index.html`, add `<link rel="stylesheet" href="newGameAgreements.css" />` on the line after the `newGameChrome.css` link.
2. In `static/index.html`, insert this section between the Rules section and the Other section. **Exact**, apart from indentation, which follows the Rules section:

   ```html
   <section class="new-game-section" aria-labelledby="new-game-section-agreements">
     <h2 id="new-game-section-agreements" class="new-game-section-title">Agreements</h2>
     <div class="new-game-rules new-game-agreements">
       <label for="new-game-agreement-non-aggression-select">Non-aggression</label>
       <select id="new-game-agreement-non-aggression-select" data-control-tooltip="How many other sides an AI commander may hold a non-aggression agreement with at one time. Off: none. Exclusive: one. Limited: all but one. Default: all. Exclusive and Limited keep only one such agreement with each side, and act as Off while only one other side is left."><option value="off">Off</option><option value="exclusive">Exclusive</option><option value="limited">Limited</option><option value="default" selected>Default</option></select>
       <label for="new-game-agreement-ceasefire-in-place-select">Ceasefire in place</label>
       <select id="new-game-agreement-ceasefire-in-place-select" data-control-tooltip="How many other sides an AI commander may hold a ceasefire in place with at one time. Off: none. Exclusive: one. Limited: all but one. Default: all. Exclusive and Limited keep only one such agreement with each side, and act as Off while only one other side is left."><option value="off">Off</option><option value="exclusive">Exclusive</option><option value="limited">Limited</option><option value="default" selected>Default</option></select>
       <label for="new-game-agreement-no-entry-zone-select">No-entry zone</label>
       <select id="new-game-agreement-no-entry-zone-select" data-control-tooltip="How many other sides an AI commander may hold a no-entry zone with at one time. Off: none. Exclusive: one. Limited: all but one. Default: all. Exclusive and Limited keep only one such agreement with each side, and act as Off while only one other side is left."><option value="off">Off</option><option value="exclusive">Exclusive</option><option value="limited">Limited</option><option value="default" selected>Default</option></select>
       <label for="new-game-agreement-joint-action-select">Joint action</label>
       <select id="new-game-agreement-joint-action-select" data-control-tooltip="How many other sides an AI commander may hold a joint action with at one time. Off: none. Exclusive: one. Limited: all but one. Default: all. Exclusive and Limited keep only one such agreement with each side, and act as Off while only one other side is left. A joint action always needs a third side to act against."><option value="off">Off</option><option value="exclusive">Exclusive</option><option value="limited">Limited</option><option value="default" selected>Default</option></select>
       <div class="new-game-agreements-last">
         <label for="new-game-agreement-information-sharing-select">Information sharing</label>
         <select id="new-game-agreement-information-sharing-select" data-control-tooltip="How many other sides an AI commander may share information with at one time. Off: none. Exclusive: one. Limited: all but one. Default: all. Exclusive and Limited keep only one such agreement with each side, and act as Off while only one other side is left."><option value="off">Off</option><option value="exclusive">Exclusive</option><option value="limited">Limited</option><option value="default" selected>Default</option></select>
       </div>
     </div>
   </section>
   ```

   Each dropdown carries its four options in the markup, in the order of `SIDE_AGREEMENT_ALLOWANCES`, with Default selected, the way the Rules dropdowns carry theirs.

   In the same file, the `data-control-tooltip` of the `new-game-options-btn` button lists what Game Options holds. Change it to this. **Exact:** `Nickname, victory rule, turn limit, AI-only battles, beat limit, bonuses, agreements, fog of war, Sight cues, and Auto-start AI.`
3. Create `static/newGameAgreements.css`. The first four pairs reuse the `.new-game-rules` grid, which gives two rows of two. The fifth sits alone on a third row, centered:

   ```css
   /* ---------- Agreements ---------- */
   /* The fifth agreement kind sits alone on the third row, centered under the two columns. */
   .new-game-agreements-last {
     grid-column: 1 / -1;
     display: flex;
     align-items: center;
     justify-content: center;
     gap: 6px;
   }
   .new-game-agreements-last > label {
     white-space: nowrap;
   }
   .new-game-agreements-last > select {
     width: 120px;
     min-width: 0;
   }
   ```

4. In `src/renderer/gameplay/newGameOptionsUi.ts`:
   - Add an exported constant that maps each kind to its dropdown id:

     ```ts
     export const NEW_GAME_AGREEMENT_SELECT_IDS: Readonly<Record<SideAgreementKind, string>> = {
       non_aggression: 'new-game-agreement-non-aggression-select',
       ceasefire_in_place: 'new-game-agreement-ceasefire-in-place-select',
       no_entry_zone: 'new-game-agreement-no-entry-zone-select',
       joint_action: 'new-game-agreement-joint-action-select',
       information_sharing: 'new-game-agreement-information-sharing-select',
     };
     ```

   - Add `readNewGameSideAgreementOptions(): SideAgreementOptions`. It builds an object from the five dropdown values and returns `sideAgreementOptionsForRequest` of it, so a missing dropdown or an unexpected value is Default.
   - Add `setNewGameSideAgreementOptions(options: SideAgreementOptions): void`. It sets each dropdown to its allowance. A missing dropdown is skipped.
   - Add `sideAgreementOptions: SideAgreementOptions` to the `NewGameOptionChoices` type and set it from `readNewGameSideAgreementOptions()` in `readNewGameOptionChoices`. The new-game start already spreads `readNewGameOptionChoices()` into the `newGame` payload, so `src/renderer/gameplay/newGame.ts` needs no edit.
   - In `resetNewGameOptionControls`, call `setNewGameSideAgreementOptions(DEFAULT_SIDE_AGREEMENT_OPTIONS)`. Update that function's comment: the five agreement dropdowns are set to Default.
5. In `src/renderer/gameplay/matchOptionsControls.ts`:
   - In `fillOptionControlsFromMatch`, call `setNewGameSideAgreementOptions(live.sideAgreementOptions ?? DEFAULT_SIDE_AGREEMENT_OPTIONS)`.
   - In `lockOptionControls`, in the editable branch, disable the five agreement dropdowns: loop over `Object.values(NEW_GAME_AGREEMENT_SELECT_IDS)` and set `disabled = true` on each dropdown found. Phase 4 changes this.
   - `readMatchOptionsUpdate` destructures four fields out of `readNewGameOptionChoices()`. Leave it as it is.

### Tests

The renderer has no unit tests, so the markup and the wiring are checked by reading the files, the way `src/main/rendererMatchOptionsContracts.test.ts` does. Create `src/main/rendererAgreementOptionsContracts.test.ts` with `readRendererSource` and `getFunctionSource` from `src/main/testSupport/rendererSourceAssertions.ts`, and a `readRepoFile` helper copied from that test:

- **Order of sections.** In `static/index.html`, `id="new-game-section-rules"` comes before `id="new-game-section-agreements"`, which comes before `id="new-game-section-other"`.
- **Five dropdowns, four choices each.** For each value of `SIDE_AGREEMENT_KINDS`, the markup has a `<select>` whose id is `new-game-agreement-` plus the kind with `_` replaced by `-`, plus `-select`. The text from that `<select` to its `</select>` contains `value="off"`, `value="exclusive"`, `value="limited"`, and `value="default" selected`, in that order, and has a `data-control-tooltip`.
- **The fifth is on its own row.** The `information_sharing` dropdown is inside the element with class `new-game-agreements-last`, and the other four are not.
- **The button names the section.** The `new-game-options-btn` tooltip contains `bonuses, agreements, fog of war`.
- **The stylesheet is linked.** The markup links `newGameAgreements.css`, and `static/newGameAgreements.css` contains `.new-game-agreements-last` and `grid-column: 1 / -1`.
- **A new match sends the choice.** `readNewGameOptionChoices` in `newGameOptionsUi.ts` contains `readNewGameSideAgreementOptions()`, and `resetNewGameOptionControls` contains `setNewGameSideAgreementOptions(`.
- **The dialog shows the stored choice.** `fillOptionControlsFromMatch` in `matchOptionsControls.ts` contains `setNewGameSideAgreementOptions(`.

### Tests to Run

- `node dist/main/rendererAgreementOptionsContracts.test.js`
- `node dist/main/rendererMatchOptionsContracts.test.js`

### Verification

The Phase Check passes, including `naming:check`, `check:renderer-types`, and `build:renderer`. Each of the five dropdowns has four options with the values `off`, `exclusive`, `limited`, and `default`. In `static/index.html`, the `Agreements` section sits after the section whose title id is `new-game-section-rules` and before the one whose title id is `new-game-section-other`.

---

## Phase 4 — Change the Options During a Match

**Edits:**
- `src/shared/ipc/matchOptionsTypes.ts`
- `src/main/gameDb/matchOptionsWrite.ts`
- `src/main/gameDb/matchOptionsWrite.test.ts`
- `src/main/ipc/matchOptionsIpcHandler.test.ts`
- `src/renderer/gameplay/matchOptionsControls.ts`
- `src/main/rendererAgreementOptionsContracts.test.ts`

This phase stores the change. Phase 5 makes the engine act on it.

### Steps

1. In `src/shared/ipc/matchOptionsTypes.ts`, add a required field to `MatchOptionsUpdate`, after `weatherBonusLevel`:

   ```ts
   readonly sideAgreementOptions: SideAgreementOptions;
   ```

   Its comment: one allowance for each of the five kinds; the five Agreements dropdowns; stored as the `side_agreement_options` row.
2. In `src/main/gameDb/matchOptionsWrite.ts`:
   - In `validateMatchOptionsUpdate`, after the bonus check, refuse a bad value and never replace it with a default:

     ```ts
     const { sideAgreementOptions } = record;
     if (!isSideAgreementOptions(sideAgreementOptions)) return { ok: false, reason: 'An agreement choice is not one of the offered choices.' };
     ```

     Add `sideAgreementOptions: sideAgreementOptionsForRequest(sideAgreementOptions)` to the returned `update`, so extra keys are dropped.
   - In `writeMatchOptions`, read the value before the transaction with `readSideAgreementOptions(gameDbOps)` for the log, and call `persistSideAgreementOptions({ run }, update.sideAgreementOptions)` inside the transaction, after `persistOriginBonusSettings`. Add the before and after values to the existing `logInfo('matchOptions write', ...)` call.
3. In `src/renderer/gameplay/matchOptionsControls.ts`:
   - Remove the loop Phase 3 added to `lockOptionControls`.
   - Add the five dropdown ids to the controls the editable branch enables. `EDITABLE_CONTROL_IDS` is a literal list, so enable them with a second loop over `Object.values(NEW_GAME_AGREEMENT_SELECT_IDS)` right after the loop over `EDITABLE_CONTROL_IDS`.
   - In `readMatchOptionsUpdate`, add `sideAgreementOptions` to the fields destructured from `readNewGameOptionChoices()` and to the returned object.
4. Fix the two test files. Every `MatchOptionsUpdate` literal and every valid request in them now needs `sideAgreementOptions`. Add `sideAgreementOptions: DEFAULT_SIDE_AGREEMENT_OPTIONS` to the shared valid request those files build, not to each test.

### Tests

Add to `src/main/gameDb/matchOptionsWrite.test.ts`:

- A request whose `sideAgreementOptions` has `non_aggression: 'sometimes'` is refused with the reason above.
- A request with no `sideAgreementOptions` is refused with the same reason.
- A valid request with `joint_action: 'off'` is accepted, and after `writeMatchOptions` the reader `readSideAgreementOptions(gameDbOps)` returns `off` for `joint_action` and `default` for the others.

Add to `src/main/rendererAgreementOptionsContracts.test.ts`:

- **The dialog sends the choice.** `readMatchOptionsUpdate` in `matchOptionsControls.ts` contains `sideAgreementOptions`.
- **The dropdowns are editable with the rest.** In `lockOptionControls`, `NEW_GAME_AGREEMENT_SELECT_IDS` appears after `if (!editable)`, and the function does not set `disabled = true` inside a loop over `NEW_GAME_AGREEMENT_SELECT_IDS`.

### Tests to Run

- `node dist/main/gameDb/matchOptionsWrite.test.js`
- `node dist/main/ipc/matchOptionsIpcHandler.test.js`
- `node dist/main/rendererAgreementOptionsContracts.test.js`
- `node dist/main/rendererMatchOptionsContracts.test.js`

### Verification

The Phase Check passes, including `check:renderer-types` and `build:renderer`.

---

## Phase 5 — Close Stored Agreements That No Longer Fit

**Edits:**
- `src/main/ipc/matchOptionsIpcHandler.ts`
- `src/main/gameActions/knockoutConsequences.ts`

**Adds:**
- `src/main/sideAgreements/sideAgreementAvailability.ts`
- `src/main/sideAgreements/sideAgreementAvailability.test.ts`
- `src/main/sideAgreements/sideAgreementGameClose.ts`
- `src/main/sideAgreements/sideAgreementLimitEnforcement.ts`
- `src/main/sideAgreements/sideAgreementLimitEnforcement.test.ts`

### Steps

1. Create `src/main/sideAgreements/sideAgreementAvailability.ts`.

   ```ts
   export interface SideAgreementAvailability {
     readonly options: SideAgreementOptions;
     readonly activeSeatIds: ReadonlySet<string>;
     readonly opponentCount: number;
     readonly caps: SideAgreementCaps;
     readonly onePerSideKinds: ReadonlySet<SideAgreementKind>;
     readonly kinds: readonly SideAgreementKind[];
   }

   export function readSideAgreementAvailability(): SideAgreementAvailability | null
   ```

   - Return `null` when `hasDbHandle()` is false.
   - Otherwise, inside `try`/`catch`: read the roster with `readSeatRoster(gameDbOps)`, and return `null` when it is empty. Keep the seats for which `isSeatId(seat.seatId)` and `isSeatActive(seat)` are both true, and set `opponentCount` to that count minus one, never below zero. Read the options with `readSideAgreementOptions(gameDbOps)`. Fill `caps` with `sideAgreementCaps`, `onePerSideKinds` with `sideAgreementOnePerSideKinds`, and `kinds` with `availableSideAgreementKinds`.
   - A caught error is logged with `logError` and returns `null`.
   - Log the opponent count and the kinds with `logTrace`.
   - Each field has an orienting comment. The comment on the function says that `null` means "apply no cap and no replacement, and treat every kind as available".
   - The object also satisfies `SideAgreementLimits`, so a caller can pass it where limits are wanted.
2. Create `src/main/sideAgreements/sideAgreementGameClose.ts` with one export, the only way the game ends an agreement (Locked Decision 8):

   ```ts
   export function endSideAgreementByGame(args: { readonly row: SideAgreementRow; readonly turnNumber: number }): boolean
   ```

   - It calls `updateSideAgreement` with the row's own `terms`, `zoneH3`, and `intent`, with `status: 'ended'`, `reason: SIDE_AGREEMENT_ENDED_BY_GAME_REASON`, `endTurn: Math.min(row.endTurn, turnNumber)`, and `turnNumber`.
   - When the result is not null and `changed` is true, it calls `recordSideAgreementRecorded({ step: strategicStep(turnNumber), row: result.row, previousStatus: result.previousStatus })` and returns true. Otherwise it returns false.
   - It logs the seat, the agreement id, and the turn with `logDebug`. A SQLite error propagates to the caller.
   - `strategicStep` is in `src/shared/matchRecording.ts`.
3. Create `src/main/sideAgreements/sideAgreementLimitEnforcement.ts` with one export:

   ```ts
   export function enforceSideAgreementLimits(args: { readonly cause: 'options_changed' | 'knockout' }): { readonly closedCount: number }
   ```

   It implements Locked Decisions 7 and 8. It never throws: wrap the body in `try`/`catch`, log a caught error with `logError`, and return `{ closedCount: 0 }`.

   ```ts
   const availability = readSideAgreementAvailability();
   if (availability === null) return { closedCount: 0 };
   const turnNumber = readTurnNumberOrFirst(gameDbOps.getOne);
   for (const seatId of AI_SEAT_IDS) {
     if (!availability.activeSeatIds.has(seatId)) continue;
     // Step 1: joint actions against a side that has left.
     for (const row of openRows(seatId)) {
       if (row.kind === 'joint_action' && row.againstSeatId !== null && !availability.activeSeatIds.has(row.againstSeatId)) close(row);
     }
     // Step 2: partners over the cap, and extra rows of a one-per-side kind. Read the open rows again, because step 1 may have closed some.
     const overCap = sideAgreementIdsOverCap(openRows(seatId), availability);
     for (const id of overCap) close(row with that id);
   }
   ```

   - `openRows(seatId)` is `listSideAgreementsForSeat(gameDbOps, seatId)` filtered with `isOpenSideAgreementStanding(sideAgreementStanding({ status, endTurn, currentTurn: turnNumber, counterpartActive: availability.activeSeatIds.has(row.counterpartSeatId) }))`.
   - `close(row)` calls `endSideAgreementByGame({ row, turnNumber })` and counts one when it returns true.
   - Log one `logInfo` line at the end with the cause, the turn, the caps, and the ids closed per seat. Log nothing about terms.
   - `readTurnNumberOrFirst` is in `src/main/gameDb/turnStateReads.ts`.
4. In `src/main/ipc/matchOptionsIpcHandler.ts`, change only the `write` member of `LIVE_MATCH_OPTIONS_DEPS`:

   ```ts
   write: (update) => {
     writeMatchOptions(update);
     enforceSideAgreementLimits({ cause: 'options_changed' });
   },
   ```

   Update the comment on `LIVE_MATCH_OPTIONS_DEPS` or on the `write` member of `MatchOptionsDeps`: storing the options is followed by closing the agreements that no longer fit.
5. In `src/main/gameActions/knockoutConsequences.ts`, in `applyKnockout`, call `enforceSideAgreementLimits({ cause: 'knockout' });` on the line after `dbRun('COMMIT');`. Update the function's comment: after the seat's rows are cleared, agreements that the smaller match no longer allows are closed.
   - Do not put the call inside the transaction, and do not put it in `deleteSeatPrivateRows`.
   - If `check:circular` reports a new cycle through this import, do not edit a baseline. Stop and follow the stop rule.

### Tests

`src/main/sideAgreements/sideAgreementAvailability.test.ts`, with one human and three AI seats:

- With default options, `opponentCount` is 3, every cap is 3, and `onePerSideKinds` is empty.
- After `persistSideAgreementOptions` with `non_aggression: 'exclusive'` and `no_entry_zone: 'off'`, the caps are 1 and 0, `onePerSideKinds` holds only `non_aggression`, and `kinds` has no `no_entry_zone`.
- After `gameDbOps.run('DELETE FROM seats')`, the reader returns `null`.

`src/main/sideAgreements/sideAgreementLimitEnforcement.test.ts`, with one human and three AI seats. Insert rows with `insertSideAgreement`. `OWN` is `AI_SEAT_IDS[0]`:

- **Default closes nothing.** `OWN` holds active `non_aggression` with two sides. `enforceSideAgreementLimits` returns `closedCount` 0.
- **Exclusive keeps the newest.** `OWN` holds `non_aggression` with `AI_SEAT_IDS[1]` from turn 1 and with `AI_SEAT_IDS[2]` from turn 3. Set `non_aggression` to `exclusive`. After the call, the turn-1 row has status `ended`, reason `SIDE_AGREEMENT_ENDED_BY_GAME_REASON`, and the turn-3 row is still `active`.
- **Off closes all of a kind and leaves the others.** `OWN` holds `non_aggression` with one side and `information_sharing` with another. Set `non_aggression` to `off`. Only the `non_aggression` row is `ended`.
- **A proposed agreement counts.** `OWN` holds a `proposed` `non_aggression` from turn 1 and an `active` one from turn 2 with another side, under `exclusive`. The `proposed` row is closed.
- **The human counts as a side.** `OWN` holds `non_aggression` with `HUMAN_SEAT_ID` from turn 2 and with `AI_SEAT_IDS[1]` from turn 1, under `exclusive`. The row with the AI seat is closed.
- **An event is written.** After a close, the newest `match_records` row decodes to an `agreement_recorded` event whose payload has the closed id and status `ended`. Copy the way `sideAgreementTalkPersistence.test.ts` reads and decodes match records.
- **A second call closes nothing.**
- **Exclusive keeps one per side.** `OWN` holds two active `non_aggression` rows with `AI_SEAT_IDS[1]`, from turn 1 and turn 3, with different terms. Under default options `closedCount` is 0. Under `exclusive` the turn-1 row is `ended` and the turn-3 row is `active`.
- **A knocked-out partner lowers the count by itself.** Set `non_aggression` to `limited`, which allows two sides while there are three others. `OWN` holds it with `AI_SEAT_IDS[1]` from turn 1 and `AI_SEAT_IDS[2]` from turn 2. Mark `AI_SEAT_IDS[1]` out with `writeSeatKnockout` from `src/main/gameDb/seatRosterStore.ts`, copying the argument shape from `recordEndOfTurnOutcome`. Two others are left, so the cap is 1. The call returns `closedCount` 0, the row with `AI_SEAT_IDS[2]` is still `active`, and the row with `AI_SEAT_IDS[1]` still has the stored status `active`, because a lapsed agreement is not rewritten.
- **A knockout of another side lowers the cap.** The same two agreements, but mark `HUMAN_SEAT_ID` out instead. The cap is 1 and both partners are still in the match, so the turn-1 row is `ended` and the turn-2 row is `active`.
- **A joint action against a side that has left is closed.** `OWN` holds an active `joint_action` with `AI_SEAT_IDS[1]` whose `againstSeatId` is `AI_SEAT_IDS[2]`. Mark `AI_SEAT_IDS[2]` out. The row is `ended` with the game's reason.
- **The existing knockout tests still pass.** `knockoutConsequences.test.ts` calls `applyKnockout` on a match with no agreements, so the new call there closes nothing.

Use `gameDbOps.run('UPDATE turn_state SET turn_number = ? WHERE id = 1', [5])` to set the turn when a case needs later start turns.

### Tests to Run

- `node dist/main/sideAgreements/sideAgreementAvailability.test.js`
- `node dist/main/sideAgreements/sideAgreementLimitEnforcement.test.js`
- `node dist/main/ipc/matchOptionsIpcHandler.test.js`
- `node dist/main/gameActions/knockoutConsequences.test.js`

### Verification

The Phase Check passes, including `naming:check`.

---

## Phase 6 — Trim Diplomacy Replies and Remember What Was Dropped

**Edits:**
- `src/main/sideAgreements/sideAgreementTalkPersistence.ts`
- `src/main/sideAgreements/sideAgreementTalkPersistence.test.ts`
- `src/main/openRouter/talk/talkRoundPersistence.ts`
- `src/main/gameActions/knockoutConsequences.ts`
- `src/main/gameDb/resetGame.ts`

**Adds:**
- `src/main/gameDb/sideAgreementLimitNotes.ts`
- `src/main/gameDb/sideAgreementLimitNotes.test.ts`

### Steps

1. Create `src/main/gameDb/sideAgreementLimitNotes.ts`. One `game_config` row per seat holds the entries dropped from that seat's latest strategic diplomacy reply.

   ```ts
   export const SIDE_AGREEMENT_LIMIT_NOTE_KEY_PREFIX = 'side_agreement_limit_note_';

   export interface SideAgreementNotRecorded {
     readonly cause: 'over_limit' | 'kind_unavailable';
     readonly kind: SideAgreementKind;
     readonly counterpartSeatId: string;
     readonly cap: number;
   }

   export interface SideAgreementLimitNote {
     readonly turnNumber: number;
     readonly entries: readonly SideAgreementNotRecorded[];
   }
   ```

   - `readSideAgreementLimitNote(seatId: string, ops = gameDbOps): SideAgreementLimitNote | null`. Reads the row `${SIDE_AGREEMENT_LIMIT_NOTE_KEY_PREFIX}${seatId}` and parses it inside `try`/`catch`. It returns `null` for a missing row, for text that does not parse, and for a value that is not an object with an integer `turnNumber` and an `entries` array. It drops any entry whose `cause`, `kind`, `counterpartSeatId`, or `cap` has the wrong type, and returns `null` when no entry is left. Logs with `logTrace`. A caught error logs with `logError`.
   - `writeSideAgreementLimitNote(ops, seatId: string, note: SideAgreementLimitNote | null): void`. A `null` note or one with no entries deletes the row with `deleteGameConfigRow`. Otherwise it stores `JSON.stringify(note)` with `upsertGameConfigValue`. Logs with `logDebug`: the seat, the turn, and the entry count.
2. In `src/main/sideAgreements/sideAgreementTalkPersistence.ts`, change `persistTalkAgreements`:
   - Add two optional fields to `PersistTalkAgreementsArgs`:
     - `limits?: SideAgreementLimits | null`. Omitted or `null` means no cap and no replacement. The two passes below apply either way.
     - `random?: () => number`. Omitted means `Math.random`.
   - Add `readonly notRecorded: readonly SideAgreementNotRecorded[]` to the return type. Every return path fills it. The early return for a battle step returns an empty list.
   - **Two passes instead of one loop.** Today one loop handles every entry in reply order.
     - **First pass:** every entry whose `agreementId` is above 0, in reply order, exactly as the last two lines of today's loop body do.
     - **Between the passes,** when `limits` is given: read the commander's open rows again. Build `heldPartnersByKind`, a map from each kind to the set of `counterpartSeatId` values of its open rows, and `openCountBySeatId`, the number of open rows of all kinds per counterpart.
     - Build `requests` from the entries whose `agreementId` is 0 and that today's code would not drop before it reaches the per-side limit: the zone check passes, `sideOut` is false, `statusAllowed` is true, and the end turn resolves. Leaving the other entries out matters: an entry that is dropped anyway must not take a slot in the pick.
     - For each request, `index` is the entry's position in `agreements`, `identity` is `JSON.stringify([entry.againstSeatId, entry.terms.toLowerCase(), zoneH3])`, and `repeatsOpen` is whether `findOpenDuplicate(entry, zoneH3)` finds a row. Call `chooseNewAgreementIndexes({ requests, heldPartnersByKind, openCountBySeatId, limits, random })`.
     - **Second pass:** every entry whose `agreementId` is 0, in reply order. When `limits` is given, the entry is one of the `requests`, and its index is not in the allowed set, do not store it: add one to `droppedCount`, push `{ cause: limits.caps[entry.kind] <= 0 ? 'kind_unavailable' : 'over_limit', kind: entry.kind, counterpartSeatId: entry.withSeatId, cap: limits.caps[entry.kind] }` to `notRecorded`, log one `logInfo('sideAgreementTalkPersistence agreement not recorded', { seatId, turnNumber, kind, counterpartSeatId, cap, cause })`, and continue. Otherwise run today's code for a new entry, with the one change below.
     - **Replacement.** When `limits.onePerSideKinds` has the entry's kind, the older rows are the commander's open rows of that kind with that side. The per-side limit check does not count them. After the new row is inserted and recorded, call `endSideAgreementByGame({ row, turnNumber: currentTurn })` for each older row. An entry that repeats an open agreement is still applied to it as a change and ends nothing.
   - The zone check at the top of today's loop applies to both passes. Move it into a small private function that both passes call, so it is written once.
   - An entry that today is dropped for another reason, such as a side that has left or the per-side limit, is still only counted in `droppedCount`. It is not added to `notRecorded`.
   - Update the function's comment to describe the two passes, the cap, and the replacement.
3. In `src/main/openRouter/talk/talkRoundPersistence.ts`, in `persistTalkRound`:
   - Read the limits once, before the loop over seats: `const limits = readSideAgreementAvailability();`.
   - Replace the block that calls `persistTalkAgreements` with:

     ```ts
     if (step.scope === 'strategic') {
       const outcome = result.reply.agreements.length > 0
         ? persistTalkAgreements({ seatId, step, agreements: result.reply.agreements, activeSeatIds: active, limits })
         : null;
       writeSideAgreementLimitNote(gameDbOps, seatId, { turnNumber: step.turnNumber, entries: outcome?.notRecorded ?? [] });
     }
     ```

   This runs only for a seat that spoke, so a failed or silent diplomacy call leaves the earlier note in place.
4. In `src/main/gameActions/knockoutConsequences.ts`, in `deleteSeatPrivateRows`, add `deleteGameConfigRow({ run: dbRun }, `${SIDE_AGREEMENT_LIMIT_NOTE_KEY_PREFIX}${seatId}`);` beside the `fog_new_contacts_` line.
5. In `src/main/gameDb/resetGame.ts`, beside the line `run("DELETE FROM game_config WHERE key LIKE 'fog_new_contacts_%'");`, add a line that deletes every row whose key starts with `SIDE_AGREEMENT_LIMIT_NOTE_KEY_PREFIX`. Build the `LIKE` pattern from the constant and pass it as a parameter. Confirm the file is still under 600 lines.

### Tests

`src/main/gameDb/sideAgreementLimitNotes.test.ts`, with a seated match:

- A note written for a seat is read back equal.
- Writing a note with no entries, or `null`, makes the reader return `null`.
- A stored value of `'not json'` reads as `null`.

Add to `src/main/sideAgreements/sideAgreementTalkPersistence.test.ts`. This file's match has one human and two AI seats, so a commander has two other sides. Every test already in the file must still pass, because none passes `limits`. "Exclusive limits" below means `non_aggression: 'exclusive'` and every other kind Default.

- **Over the cap, one is picked.** Exclusive limits. A reply with two new `non_aggression` entries, one with `HUMAN_SEAT_ID` and one with the other AI seat, and `random: () => 0`. Exactly one row is stored, `notRecorded` has one entry with cause `over_limit` and cap 1, and the stored row's counterpart is not the one in `notRecorded`.
- **A newer one replaces the older.** `OWN` holds an active `non_aggression` with the other AI seat. Exclusive limits. A new `non_aggression` with that seat and different terms is stored, and the old row is `ended` with `SIDE_AGREEMENT_ENDED_BY_GAME_REASON`.
- **A new side is refused while the slot is taken.** The same start. A new `non_aggression` with `HUMAN_SEAT_ID` is not stored, `notRecorded` has cause `over_limit`, and the old row is still `active`.
- **Default keeps both.** The same start with Default limits. A new `non_aggression` with the same seat and different terms leaves two `active` rows.
- **A replacement fits at the per-side limit.** `OWN` holds `SIDE_AGREEMENT_MAX_OPEN_PER_SIDE` open rows with the other AI seat, one of them `non_aggression`. Exclusive limits. A new `non_aggression` with that seat is stored, the old one is `ended`, and the open rows with that seat still equal the limit.
- **The most agreements are recorded.** `OWN` holds one fewer than the limit with the other AI seat, as `information_sharing` rows with distinct terms. Exclusive limits. The reply has a new `information_sharing` with that seat, a new `non_aggression` with that seat, and a new `non_aggression` with `HUMAN_SEAT_ID`. Run it with `random: () => 0` and again on a fresh match with `random: () => 0.99`. Both times the first and third are stored, and `notRecorded` holds only the second.
- **An unavailable kind is dropped.** `joint_action: 'off'`. A new `joint_action` entry is not stored, and `notRecorded` has cause `kind_unavailable`.
- **Ending one frees a slot in the same reply.** `OWN` holds an open `non_aggression` with the other AI seat. Exclusive limits. The reply lists first a new `non_aggression` with `HUMAN_SEAT_ID`, then the existing agreement's id with status `ended`. Both are applied: the old row is `ended` and the new row exists.
- **An entry that is dropped anyway does not take the slot.** Exclusive limits. The reply has two new `non_aggression` entries: one with `HUMAN_SEAT_ID` whose status is `ended`, which is not a status a new agreement may start with, and one valid entry with the other AI seat. Run it with `random: () => 0` and again on a fresh match with `random: () => 0.99`. Both times the valid entry is stored and `notRecorded` is empty.
- **No limits, no cap and no replacement.** The same two-entry reply as the first case with `limits` omitted stores both rows and returns an empty `notRecorded`.

Build limits in the test from an options value: `{ caps: sideAgreementCaps(options, 2), onePerSideKinds: sideAgreementOnePerSideKinds(options) }`.

### Tests to Run

- `node dist/main/gameDb/sideAgreementLimitNotes.test.js`
- `node dist/main/sideAgreements/sideAgreementTalkPersistence.test.js`
- `node dist/main/openRouter/talk/talkRoundPersistence.test.js`
- `node dist/main/gameActions/knockoutConsequences.test.js`
- `node dist/main/gameDb/resetGameSeats.test.js`

### Verification

The Phase Check passes, including `naming:check`. `src/main/gameDb/resetGame.ts` is under 600 lines.

---

## Phase 7 — The Diplomacy Prompt for the Kinds in Use

**Edits:**
- `src/main/openRouter/promptSpec/diplomacyRuleText.ts`
- `src/main/openRouter/promptSpec/diplomacyRuleText.test.ts`
- `src/main/openRouter/talk/talkReplySchema.ts`
- `src/main/openRouter/talk/talkPrompt.ts`
- `src/main/openRouter/talk/talkPrompt.test.ts`
- `src/main/openRouter/talk/talkPromptInput.ts`
- `src/main/openRouter/talk/requestTalk.ts`
- `src/main/openRouter/talk/sideAgreementPromptLines.ts`
- `src/main/openRouter/talk/sideAgreementPromptLines.test.ts`
- `src/main/openRouter/talk/battleTruceText.test.ts`
- `src/main/sideAgreements/sideAgreementLedger.ts`

**Adds:**
- `src/main/openRouter/talk/talkSystemText.ts`
- `src/main/openRouter/talk/sideAgreementLimitText.ts`
- `src/main/openRouter/talk/sideAgreementLimitText.test.ts`
- `src/main/sideAgreements/sideAgreementLimitRows.ts`
- `src/main/sideAgreements/sideAgreementLimitRows.test.ts`

This phase handles one or more available kinds. Phase 8 handles none. Every new parameter here has a default that keeps the text as it is before this phase, so a caller that passes nothing gets the same prompt.

Read the Prompt Formatting rules before you write any text in this phase.

### Steps

**Before step 1, move the system text.** Create `src/main/openRouter/talk/talkSystemText.ts` and move `buildTalkSystemText`, with its comment, out of `talkPrompt.ts` into it.

- Give the new file an orienting comment in the style of the one in `talkPrompt.ts`, and correct that one, which now describes only the situation text and the shared pieces.
- Take along the imports that only this function uses. The new file imports nothing from `talkPrompt.ts`.
- Change nothing in the function except the module name in its log message, which becomes `talkSystemText`.
- Do not re-export it from `talkPrompt.ts`. Change the import in `requestTalk.ts` and in `talkPrompt.test.ts`. The test file keeps testing both texts.
- Build, then run `node dist/main/openRouter/talk/talkPrompt.test.js`. Every case passes unchanged.

1. **Kind descriptions.** In `src/main/openRouter/promptSpec/diplomacyRuleText.ts`, add a private constant that maps each kind to its description. **Exact:**

   | Kind | Text |
   | --- | --- |
   | `non_aggression` | `non_aggression (neither side strikes the other or moves into the other's hexes)` |
   | `ceasefire_in_place` | `ceasefire_in_place (neither side strikes the other, and both hold their current lines)` |
   | `no_entry_zone` | `no_entry_zone (neither side moves into the hexes listed in zone)` |
   | `joint_action` | `joint_action (both sides act against the side named in against)` |
   | `information_sharing` | `information_sharing (both sides tell each other what they see)` |

2. **Heading titles.** In the same file, export two titles, so the bullets and the section that they describe cannot drift apart. **Exact:**
   - `SIDE_AGREEMENT_LIMITS_TITLE` is `Agreement limits`
   - `SIDE_AGREEMENT_NOT_RECORDED_TITLE` is `Not recorded in your last diplomacy step`
3. **Bullets.** Change the signature to `sideAgreementTalkBullets(kinds: readonly SideAgreementKind[] = SIDE_AGREEMENT_KINDS, includeLimits = false)`.
   - **The kinds bullet** (second bullet) is built from the descriptions of `kinds`, in the order given:
     - one kind: `The only kind is ${description}.`
     - two kinds: `The kinds are: ${first} and ${second}.`
     - three or more: `The kinds are: ${all but the last, joined with ", "}, and ${last}.`
     - when `kinds` has fewer than five members, append one space and this sentence. **Exact:** `No other kind of agreement can be recorded in this match.`
     - With all five kinds the bullet must be character for character what it is today. The existing tests check that.
   - **Three limits bullets** are new. They are added only when `includeLimits` is true, directly after the bullet that starts `You may hold at most`, in this order. Each is one topic, so that no bullet is a wall of text. **Exact:**
     1. `The ${SIDE_AGREEMENT_LIMITS_TITLE} table in the Your agreements section lists each kind you can use, how many sides you may hold it with at one time, the sides you hold it with now, and how many more sides you may add. A proposed agreement counts the same as an active one.`
     2. `The game does not record a new agreement that would pass a limit in that table, and your next diplomacy step lists what was not recorded for that reason. To hold a kind with a different side when you may add no more, set the status of your agreement of that kind with a current side to ended in the same reply.`
     3. `The limits can change during a match. When a limit drops, the game ends your agreements that no longer fit, starting with the ones that began earliest, and shows each as ended by the game.`
   - Every other bullet keeps its text and its order. The bullet that starts `To change an agreement` stays last.
   - Update the function's comment: nine bullets, or twelve with the limits bullets, and the kinds bullet follows `kinds`.
4. **Reply shape.** Change `sideAgreementReplyShape` to take `kinds: readonly SideAgreementKind[] = SIDE_AGREEMENT_KINDS` and use `kinds.join('|')` where it uses `SIDE_AGREEMENT_KINDS.join('|')`.
5. **Reply rules.** Add `sideAgreementReplyRules(kinds: readonly SideAgreementKind[] = SIDE_AGREEMENT_KINDS): string`. It joins these sentences with one space. **Exact:**
   - when `kinds` includes `no_entry_zone`: `Use the side codes from the Sides table and hex codes from your orders briefing.` Otherwise: `Use the side codes from the Sides table.`
   - always: `Any list may be empty.`
   - when `kinds` includes `no_entry_zone`: `Leave zone empty unless kind is no_entry_zone.` Otherwise: `Leave zone empty.`
   - when `kinds` includes `joint_action`: `Set against to none unless kind is joint_action.` Otherwise: `Set against to none.`

   Keep the exported constant `SIDE_AGREEMENT_REPLY_RULES` and define it as `sideAgreementReplyRules()`. Its text must not change. This function only joins strings, so it logs with `logTrace`.
6. **Reply schema.** In `src/main/openRouter/talk/talkReplySchema.ts`, add `readonly agreementKinds?: readonly SideAgreementKind[]` to the options of `buildTalkReplyResponseFormat`. The `kind` enum is `[...(options.agreementKinds ?? SIDE_AGREEMENT_KINDS)]`.
7. **Ended by the game.** In `src/main/sideAgreements/sideAgreementLedger.ts`, add `readonly closedByGame: boolean` to `SideAgreementView`. `buildSideAgreementViews` sets it to `standing === 'ended' && row.reason === SIDE_AGREEMENT_ENDED_BY_GAME_REASON`.

   In `src/main/openRouter/talk/sideAgreementPromptLines.ts`, in `standingText`, the `ended` case returns this when `view.closedByGame` is true and `view.closedTurn` is not null. **Exact:** `ended by the game on turn ${view.closedTurn} because the match no longer allows it`. Otherwise it returns what it returns today.

   `closedByGame` is a required field. Every test file that builds a `SideAgreementView` literal then fails to compile. Fix each by adding `closedByGame: false` to the shared builder in that file. Expect this in `sideAgreementPromptLines.test.ts` and `battleTruceText.test.ts`. Record each file in the Completion Log.
8. **Limit rows.** Create `src/main/sideAgreements/sideAgreementLimitRows.ts`.

   ```ts
   export interface SideAgreementLimitRow {
     readonly kind: SideAgreementKind;
     readonly cap: number;
     readonly partnerSeatIds: readonly string[];
     readonly freeCount: number;
     readonly onePerSide: boolean;
   }

   export function readSideAgreementLimitRows(seatId: AiSeatId, turnNumber: number): readonly SideAgreementLimitRow[] | null
   ```

   - Returns `null` when `readSideAgreementAvailability()` is `null`. A caught error logs with `logError` and returns `null`.
   - Otherwise one row per kind in `availability.kinds`, in that order. `partnerSeatIds` is the distinct `counterpartSeatId` values of the commander's open rows of that kind, sorted by seat order (`sortSeatsByOrder` over the roster, as `buildSideAgreementViews` does). `freeCount` is `Math.max(0, cap - partnerSeatIds.length)`. `onePerSide` is `availability.onePerSideKinds.has(kind)`.
   - "Open" uses the same standing test as `enforceSideAgreementLimits`, with `turnNumber` as the current turn.
9. **Limit text.** Create `src/main/openRouter/talk/sideAgreementLimitText.ts`. It only formats, so it logs with `logTrace`.

   ```ts
   export function formatSideAgreementLimits(args: {
     readonly rows: readonly SideAgreementLimitRow[];
     readonly otherSides: readonly { readonly seatId: string; readonly label: string; readonly code: string }[];
     readonly note: SideAgreementLimitNote | null;
   }): string
   ```

   `otherSides` holds the sides still in the match other than the commander, in table order. The result follows the layout in Prompt Formatting exactly. It does not start or end with a newline. Its parts, in order:

   1. The heading line `### ${SIDE_AGREEMENT_LIMITS_TITLE}`, then on the next line the sides sentence. With `n` as `otherSides.length` and `list` as each side written `${label} (${code})` and joined with `, `. **Exact**, when `n` is 1: `You have 1 other side in this match: ${list}.` Otherwise: `You have ${n} other sides in this match: ${list}.`
   2. A blank line, then the table, from `buildPromptTableLines`, with these headers. **Exact:** `Kind`, `Sides allowed at one time`, `Sides you hold it with now`, `More sides you may add`. One row per limit row: the kind, the cap, the partner codes joined with `, ` or the word `none` when there is no partner, and the free count. A partner seat that is not in `otherSides` is left out of the cell.
   3. A blank line, then the closing paragraph. **Exact:** `These are the only kinds of agreement you can record. With any one side you may hold at most ${SIDE_AGREEMENT_MAX_OPEN_PER_SIDE} proposed or active agreements of all kinds together.`
   4. Only when at least one row has `onePerSide`: a blank line, then one paragraph. `list` is the kinds of those rows, in row order, joined with `, `. **Exact:** `One agreement per side applies to ${list}: when you record a newer one with a side, the game ends the older one.`
   5. Only when `note` is not null and has at least one entry whose counterpart is in `otherSides`: a blank line, the heading line `### ${SIDE_AGREEMENT_NOT_RECORDED_TITLE}`, then one bullet per such entry on the following lines, with no blank line between bullets. **Exact:**
      - cause `over_limit`, cap 1: `- Turn ${note.turnNumber}: ${kind} with ${label} (${code}) was not recorded. You may hold ${kind} with at most 1 side at one time.`
      - cause `over_limit`, any other cap: `- Turn ${note.turnNumber}: ${kind} with ${label} (${code}) was not recorded. You may hold ${kind} with at most ${cap} sides at one time.`
      - cause `kind_unavailable`: `- Turn ${note.turnNumber}: an agreement with ${label} (${code}) was not recorded, because its kind cannot be used in this match.`

      The `kind_unavailable` line never names the kind.

   Both headings are level three because the caller prints this text inside the level-two `## Your agreements` section. The level is fixed here and there is no second caller.
10. **Prompt input.** In `src/main/openRouter/talk/talkPrompt.ts`, add two optional fields to `TalkPromptInput`, each with an orienting comment:
    - `readonly agreementKinds?: readonly SideAgreementKind[]`. Omitted means all five.
    - `readonly agreementLimitsText?: string | null`. The text from `formatSideAgreementLimits`, or `null` when the limits could not be read.

    In `buildTalkSituationText`, the Your agreements block becomes: the heading and the agreement lines as today, then, when `input.agreementLimitsText` is a non-empty string, one blank line and that text. Without that text the block is exactly what it is today.
11. **System text.** In `src/main/openRouter/talk/talkSystemText.ts`, `buildTalkSystemText` gains two options:
    - `readonly agreementKinds?: readonly SideAgreementKind[]`. For the strategic scope it passes that list, or all five when it is omitted, to `sideAgreementTalkBullets`, `sideAgreementReplyShape`, and `sideAgreementReplyRules`. Phase 8 handles an empty list; in this phase treat an empty list as all five.
    - `readonly agreementLimits?: boolean`. Omitted means false. It is the `includeLimits` argument of `sideAgreementTalkBullets`. The bullets describe the limits table, so they appear only when the situation text carries that table.
12. **Reading the facts.** In `src/main/openRouter/talk/talkPromptInput.ts`, in `readTalkPromptInput`, for a strategic call only:
    - `const availability = readSideAgreementAvailability();`
    - `agreementKinds: availability?.kinds` (so `undefined` when it could not be read);
    - `agreementLimitsText`: `null` when `readSideAgreementLimitRows` returns `null`. Otherwise `formatSideAgreementLimits` with those rows, with `readSideAgreementLimitNote(args.seatId)`, and with `otherSides` built from `addressableSeatIds`. In a strategic call that list is exactly the other sides still in the match. For each seat id in it: `code` is `playerIdCodeFor(seatId)`, and `label` is the `label` of the entry of `sides` with that code, or the code when there is none.

    For a battle call both stay unset.
13. **The call.** In `src/main/openRouter/talk/requestTalk.ts`, pass `agreementKinds: prepared.input.agreementKinds` to `buildTalkSystemText` and to `buildTalkReplyResponseFormat`, and pass `agreementLimits: Boolean(prepared.input.agreementLimitsText)` to `buildTalkSystemText`.

### Tests

`src/main/openRouter/promptSpec/diplomacyRuleText.test.ts`, added cases:

- `sideAgreementTalkBullets()` has nine bullets, its second bullet names all five kinds and does not contain `No other kind`, and no bullet contains `SIDE_AGREEMENT_LIMITS_TITLE`.
- `sideAgreementTalkBullets(SIDE_AGREEMENT_KINDS, true)` has twelve bullets. The three new ones follow the bullet that starts `You may hold at most`, the first of them contains `SIDE_AGREEMENT_LIMITS_TITLE`, and the last bullet still starts `To change an agreement`.
- No bullet of that twelve-bullet list is longer than 600 characters, and none of the three new bullets is longer than 400.
- `sideAgreementTalkBullets(['non_aggression'])` has a second bullet that starts `The only kind is non_aggression` and ends with `No other kind of agreement can be recorded in this match.`, and no bullet contains `joint_action`, `ceasefire_in_place`, `no_entry_zone`, or `information_sharing`.
- `sideAgreementReplyShape(['non_aggression', 'joint_action'])` contains `<non_aggression|joint_action>`.
- `sideAgreementReplyRules(['non_aggression'])` equals `Use the side codes from the Sides table. Any list may be empty. Leave zone empty. Set against to none.`
- `sideAgreementReplyRules()` equals `SIDE_AGREEMENT_REPLY_RULES`.

`src/main/openRouter/talk/sideAgreementLimitText.test.ts`. Use side names of ordinary length, such as the ones `talkPrompt.test.ts` uses:

- **Content.** Two rows and three other sides give the heading, the sentence `You have 3 other sides in this match:`, a table whose data rows are `| non_aggression | 1 | a2 | 0 |` and `| joint_action | 3 | none | 3 |` (use the codes your test passes in), and the closing paragraph.
- One other side gives `You have 1 other side in this match:`.
- A note with one `over_limit` entry and one `kind_unavailable` entry gives both bullets, and the second bullet does not contain the entry's kind.
- A `null` note gives no `### Not recorded` heading.
- With `onePerSide` false on every row, the text does not contain `One agreement per side`. With it true on the `non_aggression` row only, the text contains `One agreement per side applies to non_aggression:`, the line before that paragraph is empty, and it comes before any `### Not recorded` heading.
- **Layout, with a note.** Split the text on `\n` and assert:
  - the first line is `### Agreement limits` and the second starts `You have`;
  - the line before the table header is empty, and the line after the last table row is empty;
  - the line before `### Not recorded in your last diplomacy step` is empty, and the line after it starts `- Turn`;
  - the text does not start or end with a newline;
  - `assertNoTripleBlankLines(text)` passes;
  - no line is longer than 400 characters.

`src/main/sideAgreements/sideAgreementLimitRows.test.ts`, with one human and three AI seats:

- Default options and no agreements give five rows, each with a cap of 3, no partners, a free count of 3, and `onePerSide` false.
- With `non_aggression: 'exclusive'` and one open `non_aggression`, that row has a cap of 1, one partner, a free count of 0, and `onePerSide` true.
- With `no_entry_zone: 'off'` there is no `no_entry_zone` row.

`src/main/openRouter/talk/talkPrompt.test.ts`, added cases:

- `buildTalkSystemText(label, 'strategic')` equals `buildTalkSystemText(label, 'strategic', { agreementKinds: [...SIDE_AGREEMENT_KINDS], agreementLimits: false })`.
- `buildTalkSystemText(label, 'strategic', { agreementKinds: ['non_aggression', 'information_sharing'] })` contains `<non_aggression|information_sharing>` and does not contain `joint_action`.
- `buildTalkSystemText(label, 'strategic', { agreementLimits: true })` contains the three limits bullets, each on its own line starting `- `, and still contains a blank line before `Agreements:` and before `Reply with one JSON object`. `assertNoTripleBlankLines` passes on it.
- **Situation layout.** Build the limits text with `formatSideAgreementLimits`, including a note, and pass it as `agreementLimitsText` with `agreements: []`. Then:
  - the text contains `## Your agreements\n- None.\n\n### Agreement limits\nYou have`;
  - `headingOutline(text)` holds `## Your agreements`, `### Agreement limits`, `### Not recorded in your last diplomacy step`, and `## Your last plan`, in that order;
  - `assertHeadingsNest(headingOutline(text))` and `assertNoTripleBlankLines(text)` pass;
  - the line before `## Your last plan` is empty.
- With `agreementLimitsText: null` the situation text equals the text built without the field.

`src/main/openRouter/talk/sideAgreementPromptLines.test.ts`, added case:

- A view with standing `ended`, `closedTurn: 9`, and `closedByGame: true` prints `ended by the game on turn 9 because the match no longer allows it`.

### Tests to Run

- `node dist/main/openRouter/promptSpec/diplomacyRuleText.test.js`
- `node dist/main/openRouter/talk/sideAgreementLimitText.test.js`
- `node dist/main/sideAgreements/sideAgreementLimitRows.test.js`
- `node dist/main/openRouter/talk/talkPrompt.test.js`
- `node dist/main/openRouter/talk/sideAgreementPromptLines.test.js`
- `node dist/main/openRouter/talk/requestTalk.test.js`
- `node dist/main/openRouter/talk/battleTruceText.test.js`
- `node dist/main/openRouter/talk/ordersMessagesBlock.test.js`
- `node dist/main/sideAgreements/sideAgreementLedger.test.js`

A test in `requestTalk.test.ts` may fail because the system text now carries the limits bullets and the situation text carries the limits table. Those are changes this phase names: fix the expectation. Its match has more than one other side, so every kind is still offered.

### Verification

The Phase Check passes, including `naming:check`. `src/main/openRouter/talk/talkPrompt.ts` and `src/main/openRouter/talk/talkSystemText.ts` are each under 600 lines.

---

## Phase 8 — World-Map Prompts With No Kind in Use

**Edits:**
- `src/main/openRouter/sideAgreementGate.ts`
- `src/main/openRouter/sideAgreementGate.test.ts`
- `src/main/openRouter/campaignPactPartners.ts`
- `src/main/openRouter/promptSpec/campaignRuleText.ts`
- `src/main/openRouter/promptSpec/operationRuleText.ts`
- `src/main/openRouter/promptSpec/operationRuleText.test.ts`
- `src/main/openRouter/promptSpec/coachingTextStrategic.ts`
- `src/main/openRouter/talk/talkSystemText.ts`
- `src/main/openRouter/talk/talkPrompt.test.ts`
- `src/main/openRouter/talk/talkPromptInput.ts`
- `src/main/openRouter/talk/requestTalk.ts`

**Adds:**
- `src/main/openRouter/promptSpec/campaignRuleText.test.ts`

### Steps

1. **The gate.** In `src/main/openRouter/sideAgreementGate.ts`:
   - Add `sideAgreementKindsOffered(): boolean`. It reads `readSideAgreementAvailability()` and returns true when the result is `null` or has at least one kind. It ignores the talk stage. Logs with `logTrace`.
   - Add `offeredPactKinds(): readonly SideAgreementKind[]`. It returns an empty list when `sideAgreementsEnabled('strategic')` is false. Otherwise it returns `SIDE_AGREEMENT_PACT_KINDS` when the availability is `null`, and the members of `SIDE_AGREEMENT_PACT_KINDS` that are in `availability.kinds` when it is not. Logs with `logTrace`.
   - `sideAgreementsEnabled(mode)` becomes `mode === 'strategic' && isTalkStageEnabled() && sideAgreementKindsOffered()`.
   - `sideAgreementsShownInBattle()` becomes `isTalkStageEnabled() && sideAgreementKindsOffered()`.
   - Rewrite the file comment and both function comments: the gates follow the talk stage and whether the match offers any kind.

   Every caller of the two gates now drops its agreement content when no kind is offered. That covers the orders message rules, the `agreementDecisions` field in the contract, the schema, and the parser, the Your agreements lines and pact contact lines in the orders Messages section, and the pact steering of `readActivePactPartnerSeatIds`. Do not edit those callers.
2. **One list of pact kinds.** In `src/main/openRouter/campaignPactPartners.ts`, define `CAMPAIGN_PACT_KINDS` as `SIDE_AGREEMENT_PACT_KINDS`. Keep the export and its comment.
3. **Pact wording.** In `src/main/openRouter/promptSpec/campaignRuleText.ts`, add a third parameter to `buildCampaignRuleBlock`: `pactKinds: readonly SideAgreementKind[] = SIDE_AGREEMENT_PACT_KINDS`.
   - The pact sentences are added only when `agreementsEnabled` is true and `pactKinds` is not empty.
   - In those sentences, the words `non_aggression or ceasefire_in_place` become `${pactKinds.join(' or ')}`. Nothing else in them changes.

   Do the same in `src/main/openRouter/promptSpec/operationRuleText.ts`: `buildOperationRuleBlock` gains a fourth parameter with the same name, type, and default.

   In `src/main/openRouter/promptSpec/coachingTextStrategic.ts`, read `const pactKinds = offeredPactKinds();` once, where the two blocks are built, and pass it as the new last argument to both.
4. **Strategic diplomacy with no kind.** In `src/main/openRouter/talk/talkSystemText.ts`, in `buildTalkSystemText`, when the scope is strategic and `options.agreementKinds` is an empty list:
   - the block between the stance bullet and `Reply with one JSON object` is the following. **Exact:** `\nHolding automatic fire:\n${holdAutomaticFireAgainstBullet}\n`. It has the shape of the `Agreements:` block it replaces: a blank line, a label that ends with a colon, the bullet, and a blank line before the reply instruction;
   - the limits bullets are left out, whatever `agreementLimits` says;
   - `sameMessages` is `the same messages`;
   - the reply shape is `{${baseShape}}`;
   - the reply rules are the sentence the battle scope uses: `Use the side codes from the Sides table. Either list may be empty.`

   An omitted `agreementKinds` still means all five.
5. **No section and no field.** In `src/main/openRouter/talk/talkPromptInput.ts`, in `readTalkPromptInput`, for a strategic call whose availability is not `null` and has no kinds: set `agreements` to `null` and `agreementLimitsText` to `null`, and do not call `readSideAgreementViews` or `readSideAgreementLimitRows`.
6. **No schema field and no parsing.** In `src/main/openRouter/talk/requestTalk.ts`, compute once:

   ```ts
   const agreementsOffered = args.battle === null && prepared.input.agreementKinds?.length !== 0;
   ```

   Use it for `includeAgreements` in `buildTalkReplyResponseFormat` and for `allowAgreements` in `parseTalkReply`, where both read `args.battle === null` today.

### Tests

`src/main/openRouter/sideAgreementGate.test.ts`, added cases with a seated match of one human and two AI seats, the talk stage on:

- With default options, `sideAgreementsEnabled('strategic')` and `sideAgreementsShownInBattle()` are true and `offeredPactKinds()` has both pact kinds.
- After every kind is stored as `off`, both gates are false, `sideAgreementKindsOffered()` is false, and `offeredPactKinds()` is empty.
- With only `non_aggression` stored as `off`, both gates are true and `offeredPactKinds()` is `['ceasefire_in_place']`.

Turn the talk stage on the way the existing cases in that file do.

`src/main/openRouter/promptSpec/campaignRuleText.test.ts` and `operationRuleText.test.ts`:

- With agreements enabled and the default pact kinds, the block contains `non_aggression or ceasefire_in_place agreement`.
- With `['ceasefire_in_place']`, it contains `active ceasefire_in_place agreement` and does not contain `non_aggression`.
- With an empty list, it does not contain the word `agreement`.

`src/main/openRouter/talk/talkPrompt.test.ts`, added case:

- `buildTalkSystemText(label, 'strategic', { agreementKinds: [] })` contains `Holding automatic fire:` and `the same messages.`, and does not contain `agreement`, `Agreement`, or `"agreements"`. Compare case-insensitively for the word.
- In that text, the line before `Holding automatic fire:` is empty, the line after it starts `- `, the line before `Reply with one JSON object and nothing else:` is empty, and `assertNoTripleBlankLines` passes.

### Tests to Run

- `node dist/main/openRouter/sideAgreementGate.test.js`
- `node dist/main/openRouter/campaignPactPartners.test.js`
- `node dist/main/openRouter/promptSpec/campaignRuleText.test.js`
- `node dist/main/openRouter/promptSpec/operationRuleText.test.js`
- `node dist/main/openRouter/promptSpec/coachingText.test.js`
- `node dist/main/openRouter/talk/talkPrompt.test.js`
- `node dist/main/openRouter/talk/requestTalk.test.js`
- `node dist/main/openRouter/talk/ordersMessagesBlock.test.js`

### Verification

The Phase Check passes, including `naming:check`. `check:circular` prints no new cycle. If it reports one through `sideAgreementGate.ts`, stop and follow the stop rule.

---

## Phase 9 — Battle Prompts With No Kind in Use

**Edits:**
- `src/main/openRouter/promptSpec/diplomacyRuleText.ts`
- `src/main/openRouter/promptSpec/diplomacyRuleText.test.ts`
- `src/main/openRouter/promptSpec/sideMessageRuleText.ts`
- `src/main/openRouter/promptSpec/sideMessageRuleText.test.ts`
- `src/main/openRouter/promptSpec/coachingTextTactical.ts`
- `src/main/openRouter/promptSpec/holdAutomaticFireAgainstRuleText.ts`
- `src/main/openRouter/promptSpec/holdAutomaticFireAgainstRuleText.test.ts`
- `src/main/openRouter/promptContracts.ts`
- `src/main/openRouter/talk/talkPrompt.ts`
- `src/main/openRouter/talk/talkSystemText.ts`
- `src/main/openRouter/talk/talkPrompt.test.ts`
- `src/main/openRouter/talk/talkPromptInput.ts`
- `src/main/openRouter/talk/ordersMessagesBlock.ts`
- `src/main/openRouter/talk/requestTalk.ts`

A battle between two commanders shows two things today under one gate: the commander's agreements with its opponent, and the game's count of last beat's attack shots. With no kind offered, the count stays and the agreement text goes.

### Steps

1. **Last-beat bullets.** In `src/main/openRouter/promptSpec/diplomacyRuleText.ts`, the count sentences appear inside `BATTLE_TRUCE_ORDERS_BULLETS[1]` and `BATTLE_TRUCE_TALK_BULLETS[1]`. Write each shared run of sentences once.
   - Add a private constant holding the text of `BATTLE_TRUCE_ORDERS_BULLETS[1]` from `Attack shots are the ranged shots` to the end of that bullet. Rebuild that bullet as `'The Messages section also gives the game\'s count of the attack shots each side fired last beat and whether there was melee. '` plus the constant.
   - Add a private constant holding the text of `BATTLE_TRUCE_TALK_BULLETS[1]` from `Attack shots are the ranged shots` to the end of that bullet. Rebuild that bullet as `'The same section gives the game\'s count of the attack shots each side fired last beat and whether there was melee. '` plus the constant.
   - Both existing arrays must keep their text character for character. The existing tests check that.
   - Add `BATTLE_LAST_BEAT_ORDERS_BULLETS`, two bullets:
     1. **Exact** opening sentence, then the orders constant: `In a battle between two commanders, the Messages section gives the game's count of the attack shots each side fired last beat and whether there was melee. `
     2. `BATTLE_TRUCE_ORDERS_BULLETS[2]`, reused by reference.
   - Add `BATTLE_LAST_BEAT_TALK_BULLETS`, one bullet. **Exact** opening sentence, then the talk constant: `The Last beat section gives the game's count of the attack shots each side fired last beat and whether there was melee. `
2. **Orders message rules.** In `src/main/openRouter/promptSpec/sideMessageRuleText.ts`, add `readonly battleAgreements?: boolean` to the argument of `sideMessageRuleBlock`. When `battleTruce` is true, the block uses `BATTLE_TRUCE_ORDERS_BULLETS` unless `battleAgreements` is exactly `false`, in which case it uses `BATTLE_LAST_BEAT_ORDERS_BULLETS`.

   In `src/main/openRouter/promptSpec/coachingTextTactical.ts`, where `battleTruce` is set today from `gates.includeExitBattle === true && sideAgreementsShownInBattle()`, set:

   ```ts
   battleTruce: gates.includeExitBattle === true && isTalkStageEnabled(),
   battleAgreements: sideAgreementsShownInBattle(),
   ```

3. **Orders Messages section.** In `src/main/openRouter/talk/ordersMessagesBlock.ts`, in `battleOrdersTruceText`, change the first line from `if (!sideAgreementsShownInBattle()) return null;` to `if (!isTalkStageEnabled()) return null;`. Import `isTalkStageEnabled` from `../commanderPoolRounds` and drop the gate import if lint reports it unused.
4. **The truce text.** In `src/main/openRouter/talk/talkPromptInput.ts`, in `readBattleTruceText`, pass `agreementViews: sideAgreementsShownInBattle() ? <the filtered views it passes today> : null`. `buildBattleTruceText` already leaves the agreement part out for `null`. Do not edit `battleTruceText.ts`.
5. **Battle diplomacy.**
   - In `src/main/openRouter/talk/talkPrompt.ts`, add `readonly agreementsShown?: boolean` to the `battle` object of `TalkPromptInput`. Omitted means true.
   - In `src/main/openRouter/talk/talkSystemText.ts`, add `readonly battleAgreements?: boolean` to the options of `buildTalkSystemText`. Omitted means true. For the tactical scope with `battleAgreements` exactly `false`, the block is the following. **Exact:** `\nLast beat:\n${lastBeatBullets}\n${holdAutomaticFireAgainstBullet}\n`, where `lastBeatBullets` is `BATTLE_LAST_BEAT_TALK_BULLETS` formatted the way `battleTruceBullets` is.
   - In `buildTalkSituationText`, in `talkPrompt.ts`, the truce heading is `## Last beat` when `input.battle.agreementsShown` is exactly `false`, and `## Agreements and last beat` otherwise.

   In `readTalkPromptInput`, set `agreementsShown: sideAgreementsShownInBattle()` on the `battle` object. In `requestTalk.ts`, pass `battleAgreements: prepared.input.battle?.agreementsShown` to `buildTalkSystemText`.
6. **The hold-automatic-fire paragraph.** In `src/main/openRouter/promptSpec/holdAutomaticFireAgainstRuleText.ts`, add a second parameter to `buildHoldAutomaticFireAgainstParagraph`: `agreementsOffered = true`. When it is false, two sentences change. **Exact:**
   - `List a side only to keep an agreement or a promise to hold fire toward it.` becomes `List a side only to keep a promise to hold fire toward it.`
   - `Take a side off the list when that agreement ends or the side attacks you.` becomes `Take a side off the list when that promise ends or the side attacks you.`

   Build the paragraph from the two sentence variants. Do not use a string replace on the finished paragraph. With `true` the paragraph must be character for character what it is today.

   In `src/main/openRouter/promptContracts.ts`, the one call becomes `buildHoldAutomaticFireAgainstParagraph(periodNoun, sideAgreementKindsOffered())`.

### Tests

`src/main/openRouter/promptSpec/diplomacyRuleText.test.ts`, added cases:

- No bullet of `BATTLE_LAST_BEAT_ORDERS_BULLETS` or `BATTLE_LAST_BEAT_TALK_BULLETS` contains `agreement`, compared case-insensitively.
- `BATTLE_LAST_BEAT_ORDERS_BULLETS[0]` contains `"holdAutomaticFireAgainst"` and `Return fire and anti-air are not attack shots`.

`src/main/openRouter/promptSpec/sideMessageRuleText.test.ts`, added case:

- `sideMessageRuleBlock({ talkStageEnabled: true, battleTruce: true, battleAgreements: false })` contains `count of the attack shots` and does not contain `agreement`, compared case-insensitively. The same call without `battleAgreements` contains `Messages section lists your own agreements`.

`src/main/openRouter/promptSpec/holdAutomaticFireAgainstRuleText.test.ts`, added case:

- `buildHoldAutomaticFireAgainstParagraph('turn', false)` contains `keep a promise to hold fire` and `when that promise ends`, and does not contain `agreement`. `buildHoldAutomaticFireAgainstParagraph('turn')` equals `buildHoldAutomaticFireAgainstParagraph('turn', true)` and contains `an agreement or a promise`.

`src/main/openRouter/talk/talkPrompt.test.ts`, added cases:

- `buildTalkSystemText(label, 'tactical', { battleAgreements: false })` contains `Last beat:` and does not contain `agreement`, compared case-insensitively.
- `buildTalkSituationText` for a battle with `truceText: 'X'` and `agreementsShown: false` contains `## Last beat\nX` and not `## Agreements and last beat`. `assertHeadingsNest(headingOutline(text))` and `assertNoTripleBlankLines(text)` pass, and the line before `## Last beat` is empty.
- In the tactical system text with `battleAgreements: false`, the line before `Last beat:` is empty and `assertNoTripleBlankLines` passes.

### Tests to Run

- `node dist/main/openRouter/promptSpec/diplomacyRuleText.test.js`
- `node dist/main/openRouter/promptSpec/sideMessageRuleText.test.js`
- `node dist/main/openRouter/promptSpec/holdAutomaticFireAgainstRuleText.test.js`
- `node dist/main/openRouter/promptContractsHoldAutomaticFireAgainst.test.js`
- `node dist/main/openRouter/promptSpec/coachingText.test.js`
- `node dist/main/openRouter/talk/talkPrompt.test.js`
- `node dist/main/openRouter/talk/battleTruceText.test.js`
- `node dist/main/openRouter/talk/ordersMessagesBlock.test.js`
- `node dist/main/openRouter/talk/requestTalk.test.js`

### Verification

The Phase Check passes.

---

## Phase 10 — Docs, Release Notes, Version, Final Checks, and Hand-Off

**Edits:**
- `doc/ux/new-game-dialog.md`
- `doc/ux/control-tooltips.md`
- `doc/ux/modes-and-transitions.md`
- `doc/ui-style-guide.md`
- `doc/combat-rules-v3.md`
- `doc/region-vs-region.md`
- `doc/how-to-play.md`
- `doc/commander-messages.md`
- `doc/save-files.md`
- `doc/match-recording.md`
- `doc/hybrid-ai.md`
- `doc/ux-specification.md`
- `doc/ai-commander-prompts/README.md`
- `doc/ai-commander-prompts/talk-prompt.md`
- `doc/ai-commander-prompts/strategic-prompt.md`
- `doc/ai-commander-prompts/tactical-prompt.md`
- `doc/ai-commander-prompts/assembly-contract.md`
- `doc/ai-commander-prompts/crosswalk.md`
- `doc/ai-commander-prompts/information-decision-model.md`
- `doc/ai-commander-prompts/variants.md`
- `doc/ai-commander-prompts/source-inventory.md`
- `doc/ai-commander-prompts/example-strategic-prompt.md`
- `doc/ai-commander-prompts/example-tactical-prompt.md`
- `doc/README.md`
- `README.md`
- `package.json`
- `package-lock.json`
- `.github/ISSUE_TEMPLATE/bug_report.yml`

**Adds:**
- `doc/release-notes/v3.8.0.md`

Match the voice and layout of each document. Name the symbol behind every rule. Use no plan vocabulary. Keep each addition to a long document short, and prefer changing a sentence in place. Leave older release notes as they are. Before you edit a document, read the section you are changing. If a document in this list has nothing that this plan made wrong and no natural place for the new behavior, leave it unchanged and say so in the Completion Log.

Every document you edit keeps reasonable paragraph breaks and correct headings (rule 16): one `#` title, heading levels that nest in order without skipping one, and a heading that names what is under it. Add a new subsection one level below the section it belongs to. Do not add a long paragraph where a short list or table reads better.

### Steps

1. `doc/ux/new-game-dialog.md`:
   - Add a paragraph for **Agreements, inside Game Options**, between the Rules paragraph and the Other paragraph. It says: the section sits under Rules; the first row is Non-aggression, then Ceasefire in place; the second row is No-entry zone, then Joint action; Information sharing is alone and centered on the third row; each dropdown lists Off, Exclusive, Limited, and Default (`SIDE_AGREEMENT_ALLOWANCES`); every dropdown is set to Default whenever the overlay is shown (`resetNewGameOptionControls`); Start stores the five choices as `side_agreement_options`; a match with no row reads as Default for every kind.
   - Every sentence that lists the sections of Game Options as Victory, Rules, and Other gains Agreements between Rules and Other.
   - In the in-match section, add the five agreement dropdowns to **What can change**, and add a sentence to **When a change takes effect**: a change to an agreement choice closes, at once, the stored agreements it no longer allows (`enforceSideAgreementLimits`).
   - Correct anything under `## Invariants` that the new section makes wrong, and add `static/newGameAgreements.css` and the renderer module this plan added to `## Code Entry Points`.
2. `doc/ux/control-tooltips.md`: add the five tooltips after the bonus tooltips, with the exact text from `static/index.html`, and update the Game Options button tooltip. Follow that document's Source Anchors convention for a tooltip that lives in the markup.
   - **The other documents that describe Game Options.** In `doc/ux/modes-and-transitions.md` and in the `New game (live)` entry of `doc/ui-style-guide.md`, add Agreements between Rules and Other, with its five choices and, in the style guide, its layout. In `doc/region-vs-region.md`, after the Rules list, add one sentence on the Agreements section that links to `ux/new-game-dialog.md`.
   - In `doc/combat-rules-v3.md` §12.10, say that in a match that offers no agreement kind the briefing keeps the attack-shot count and shows no agreement.
3. `doc/how-to-play.md`:
   - In the Game Options table, add an **Agreements** row after the bonuses row, saying what the four choices mean.
   - In `### Changing Settings Mid-Match`, add the five choices to what can change, and say that a change to them takes effect at once, closing the deals it no longer allows.
   - In the section on deals, change the per-side number from 3 to 5, and add one bullet: a match can limit or turn off each kind, and under Exclusive and Limited a newer deal of a kind with a side replaces the older one.
4. `doc/commander-messages.md`: in its `Agreements` section, change the per-side number from 3 to 5 and the decision limit from 12 to 15, and add a subsection on limits that covers:
   - the four allowances and the cap table of Locked Decision 1, naming `sideAgreementPartnerCap`;
   - the `joint_action` rule;
   - what counts toward a cap;
   - when stored agreements are re-checked and how one is closed, naming `enforceSideAgreementLimits`, `sideAgreementIdsOverCap`, and `SIDE_AGREEMENT_ENDED_BY_GAME_REASON`;
   - one agreement per side under Exclusive and Limited, naming `sideAgreementOnePerSideKinds`, and how the newer one replaces the older, naming `endSideAgreementByGame`;
   - how a reply is trimmed, naming `chooseNewAgreementIndexes`: the pick records the most agreements, and is random only among equally good picks;
   - the not-recorded note, naming `readSideAgreementLimitNote`;
   - that with no available kind the prompts carry no agreement text, naming `sideAgreementKindsOffered`.

   Correct any sentence there that says a commander may always record all five kinds.
5. `doc/save-files.md`: add the `side_agreement_options` row and the `side_agreement_limit_note_<seat>` rows where the `game_config` rows are listed.
6. `doc/match-recording.md`: where `agreement_recorded` is described, add that the game also writes it when it ends an agreement, with status `ended` and the fixed reason.
7. `doc/ai-commander-prompts/talk-prompt.md`: update the description of the `Agreements:` block (nine bullets, or twelve with the three limits bullets that appear whenever the limits table does; the kinds bullet follows the available kinds), the per-side number, the reply shape and rules, the `### Agreement limits` block with its one-per-side paragraph, the `### Not recorded in your last diplomacy step` block, the closed-by-game wording, the no-kind variant of the strategic text, and the `Last beat` variant of the battle text. Name `talkSystemText.ts` as the home of `buildTalkSystemText`, here and wherever another document names its file.
8. `doc/ai-commander-prompts/strategic-prompt.md` and `tactical-prompt.md`: where they describe the agreement gates, the pact sentences, the battle truce bullets, or the `holdAutomaticFireAgainst` paragraph, state the new condition and name `sideAgreementKindsOffered` and `offeredPactKinds`.
9. `doc/ai-commander-prompts/variants.md` and `source-inventory.md`: add the new variants and the new source symbols where the existing agreement entries are listed.
   - **The other prompt documents.** Search `doc/ai-commander-prompts/README.md`, `assembly-contract.md`, `crosswalk.md`, `information-decision-model.md`, `example-strategic-prompt.md`, `example-tactical-prompt.md`, `doc/hybrid-ai.md`, and `doc/ux-specification.md` for `agreement`, `Agreements and last beat`, `sideAgreementsEnabled`, `sideAgreementsShownInBattle`, and `non_aggression or ceasefire_in_place`. Correct each sentence that this plan made wrong, in place. The two example prompts show a match with every kind in use, so they change only if they show the diplomacy step, where the limits bullets and the limits table are added.
10. `doc/README.md`: update the shipping version to 3.8.0. If the engine constants table lists agreement constants, add `SIDE_AGREEMENT_ALLOWANCES` beside them. Search `doc/`, apart from release notes and the historical documents, for any other place that states the per-side number as 3.
11. `README.md`: update each `3.7.2` that names the current version to `3.8.0`, and add one line for 3.8.0 above the 3.7.2 line in the version list, in the same style: Game Options gains an Agreements section that sets, per kind of agreement, how many other sides an AI commander may hold it with.
12. `package.json` and `package-lock.json`: change the project's own version from `3.7.2` to `3.8.0`. In `package-lock.json` that is the top-level `version` and the `version` of the root package entry `""`. Do not touch the `bluebird` entry, which also reads `3.7.2`.
13. `.github/ISSUE_TEMPLATE/bug_report.yml`: change the version placeholder `3.7.2` to `3.8.0`.
14. Create `doc/release-notes/v3.8.0.md` in the layout of `doc/release-notes/v3.7.2.md`. Cover: the Agreements section and its four choices; one agreement per side under Exclusive and Limited; the per-side limit rising to 5 and the decision limit to 15, in the new text and wherever the older layout states them; that the choices can be changed during a match; that the game ends agreements a change or a knockout no longer allows; that a reply asking for too much has as many agreements recorded as possible; that commanders see a limits table and are told what was not recorded; and that with every kind off the prompts no longer mention agreements.
15. Run the Phase Check, with `check:renderer-types` and `build:renderer`.
16. Run every test listed under **Tests to run** in Phases 1 to 9 once more. All must pass.
17. Search `src`, `doc`, and `static` for plan vocabulary: `Phase `, `Locked Decision`, `agreement options plan`. Remove any hit this plan added.
18. Fill in the Reliability Checklist.
19. Run `npm run rebuild:native:electron` last.

### Manual Checklist for the User

The agent does not run these. They are for the review pass.

- New-game screen, Game Options: Agreements sits between Rules and Other, two rows of two and Information sharing centered below. Every dropdown reads Default.
- In those dropdowns, no label wraps and the closed dropdown shows its choice. The popover is 400 px wide and the two longest labels share a row with their dropdowns, so check `Exclusive` in the Ceasefire in place dropdown. If it is cut off, shorten that label rather than widening the popover.
- In `debug.log`, read one diplomacy system prompt and one diplomacy user message as plain text. Each heading has a blank line before it, the limits table stands apart from the sentences around it, and nothing runs together.
- `npm run ui:smoke` has no check for the new section, because its new-game check file is over 600 lines. Its `new-game-options-popover` check must still pass.
- Start a four-side observed match with Non-aggression set to Exclusive. In the first diplomacy prompt of `debug.log`, the limits table shows `non_aggression` with 1 side allowed.
- During that match, set Ceasefire in place to Off in Settings. Any ceasefire in the Charts agreement timeline ends on that turn, and the next diplomacy prompt no longer names `ceasefire_in_place` as a kind.
- Set every kind to Off. The next diplomacy and orders prompts contain no "agreement".
- A two-side match never offers `joint_action`.
- With Non-aggression still Exclusive, find a commander that records a second non-aggression with the same side: the first ends on that turn in the Charts agreement timeline.
- The limits paragraph in a diplomacy prompt reads `at most 5`.
- `npm test` and `npm run ui:smoke` pass.

### Verification

The Phase Check passes. Every test of Phases 1 to 9 passes. The Reliability Checklist is complete.

---

## Reliability Checklist

Answer each line with yes or no and one sentence of evidence.

1. `sideAgreementPartnerCap` is the only code that turns an allowance into a number.
   - **Yes.** A search for allowance comparisons finds them only in `sideAgreementCapRules.ts`: the cap switch, and the one-per-side set, which yields kinds and no number.
2. No code outside `readSideAgreementAvailability` counts the sides of a match for this feature.
   - **Yes.** A search of main, shared, and renderer finds the other-side count for this feature only in `sideAgreementAvailability.ts`.
3. With `limits` omitted, `persistTalkAgreements` applies no cap and replaces nothing, and its earlier tests pass, with only the two per-side limit cases rebuilt on the constant.
   - **Yes.** The case `without limits there is no cap and no replacement` passes; besides the two rebuilt per-side cases, earlier assertions changed only to fit the new `notRecorded` result field.
4. `enforceSideAgreementLimits` and `readSideAgreementAvailability` cannot throw.
   - **Yes.** Each function wraps its database reads and writes in a `try` that logs and returns null or a zero count.
5. No agreement row is ever deleted by the new code.
   - **Yes.** The only `DELETE FROM side_agreements` is the new-match reset in `resetGame.ts`, which 3.7.2 already had.
6. Every engine close writes one `agreement_recorded` event.
   - **Yes.** `endSideAgreementByGame` records one event for each changed row and none otherwise, and the enforcement tests read the events.
7. `sideAgreementTalkBullets()`, `SIDE_AGREEMENT_REPLY_RULES`, `BATTLE_TRUCE_ORDERS_BULLETS`, `BATTLE_TRUCE_TALK_BULLETS`, `buildHoldAutomaticFireAgainstParagraph('turn')`, and `buildTalkSystemText(label, 'strategic')` are character for character what they were in 3.7.2, apart from the per-side number, which reads 5.
   - **Yes.** A script that compared the 3.7.2 sources with the built code found every listed text identical, after reading 5 for the per-side number.
8. With no kind offered, the strategic diplomacy system text, the battle diplomacy system text, the battle message rules, and the hold-automatic-fire paragraph contain no "agreement".
   - **Yes.** The all-off cases in `talkPrompt.test.ts`, `requestTalk.test.ts`, `ordersMessagesBlock.test.ts`, `sideMessageRuleText.test.ts`, and `holdAutomaticFireAgainstRuleText.test.ts` pass, as do the last-beat bullet cases.
9. No source or test file this plan added is over 600 lines, no edited one crossed 600, and `src/shared/ipc/ordersTypes.ts` is not longer than in Phase 0.
   - **Yes.** No added file is over 600 lines, `resetGame.ts` ends at 595 and `fogState.ts` at 598, and `ordersTypes.ts` stays at 635.
10. No baseline file was changed.
   - **Yes.** `git status` shows no change under `scripts`.
11. No new comment, test name, or document uses plan vocabulary.
   - **Yes.** The only search hit in added lines is the milestone sentence of `doc/README.md`, whose phase wording predates this work.
12. No log line added by this plan carries an agreement's terms or a message's text.
   - **Yes.** The added log lines carry ids, kinds, counts, flags, and lengths.
13. Every new heading in a prompt is one level below its parent, has a blank line before it, and is checked by a test that uses `headingOutline` and `assertHeadingsNest`.
   - **Yes.** `talkPrompt.test.ts` runs `headingOutline` and `assertHeadingsNest` over the limits table, the dropped list, and the `Last beat` heading.
14. No new prompt text has two blank lines in a row, and no new situation line or bullet is longer than 400 characters with side names of ordinary length.
   - **No, for two bullets.** The `Last beat` count bullets are 725 and 581 characters because they carry the 3.7.2 count text unchanged, as planned; other new lines are within 400, and no prompt has two blank lines in a row.
15. The limits bullets appear in the system text exactly when the limits table appears in the situation text.
   - **Yes.** The system text takes its limits bullets from whether the limits text is present, and that text is built only where `Your agreements` is printed.
16. `chooseNewAgreementIndexes` takes a pick that records the most agreements, and the two cases that prove it pass.
   - **Yes.** `the pick that records the most agreements wins` and `kinds that share the room of two nearly full sides are split between them` pass.
17. `endSideAgreementByGame` is the only code that ends an agreement on the game's behalf.
   - **Yes.** It is the only writer of `SIDE_AGREEMENT_ENDED_BY_GAME_REASON`, called by the re-check and by the one-per-side replacement.

---

## Success Definition

- A new match stores the five choices, and a save keeps them.
- The in-match dialog shows and changes them.
- An AI commander can never hold a kind with more sides than its cap, counting proposed and active agreements, after any reply, any options change, and any knockout. Under Exclusive and Limited it also never holds two of a kind with one side.
- A reply that asks for more than the limits allow has as many of its agreements recorded as possible.
- A commander can hold up to 5 open agreements with one side, and one orders reply can keep or break all of them, up to 15.
- A commander's diplomacy prompt names only the kinds it can use, states each cap, the sides it holds each kind with, and how many more it may add, and lists what was not recorded last time.
- With every kind unavailable, no prompt mentions agreements.
- With every choice at Default, play is as in 3.7.2 apart from the per-side limit of 5, the decision limit of 15, a reply's changes being applied before its new agreements, the three limits bullets, the limits table, the not-recorded note, and `joint_action` not being offered while only one other side is left.
- Every changed prompt reads cleanly as plain text: headings at the right level, a blank line before each, short bullets, and a table for the limits.

---

## Phase 0 Inventory

| Check or file | Result or line count |
| --- | --- |
| `npm run rebuild:native:node` | pass |
| `npm run build:main` | pass |
| `npm run lint` | pass |
| `npm run check:circular` | pass |
| `npm run naming:check` | pass |
| `npm run check:renderer-types` | pass |
| `npm run build:renderer` | pass |
| The 23 Phase 0 test files | all pass (160 tests) |
| `src/shared/sideAgreements.ts` | 388 |
| `src/main/sideAgreements/sideAgreementTalkPersistence.test.ts` | 261 |
| `src/shared/ipc/ordersTypes.ts` | 635 |
| `src/shared/ipc/gameStateTypes.ts` | 541 |
| `src/main/ipc/newGameIpcHandler.ts` | 132 |
| `src/main/gameDb/resetGame.ts` | 582 |
| `src/main/gameDb/fogState.ts` | 596 |
| `static/index.html` | 509 |
| `src/renderer/gameplay/newGameOptionsUi.ts` | 163 |
| `src/renderer/gameplay/matchOptionsControls.ts` | 378 |
| `src/shared/ipc/matchOptionsTypes.ts` | 114 |
| `src/main/gameDb/matchOptionsWrite.ts` | 162 |
| `src/main/gameDb/matchOptionsWrite.test.ts` | 254 |
| `src/main/ipc/matchOptionsIpcHandler.test.ts` | 97 |
| `src/main/rendererAgreementOptionsContracts.test.ts` | added by an earlier phase |
| `src/main/ipc/matchOptionsIpcHandler.ts` | 194 |
| `src/main/gameActions/knockoutConsequences.ts` | 131 |
| `src/main/sideAgreements/sideAgreementTalkPersistence.ts` | 230 |
| `src/main/openRouter/talk/talkRoundPersistence.ts` | 113 |
| `src/main/openRouter/promptSpec/diplomacyRuleText.ts` | 144 |
| `src/main/openRouter/promptSpec/diplomacyRuleText.test.ts` | 62 |
| `src/main/openRouter/talk/talkReplySchema.ts` | 89 |
| `src/main/openRouter/talk/talkPrompt.ts` | 497 |
| `src/main/openRouter/talk/talkPrompt.test.ts` | 260 |
| `src/main/openRouter/talk/talkPromptInput.ts` | 388 |
| `src/main/openRouter/talk/requestTalk.ts` | 252 |
| `src/main/openRouter/talk/sideAgreementPromptLines.ts` | 105 |
| `src/main/openRouter/talk/sideAgreementPromptLines.test.ts` | 98 |
| `src/main/openRouter/talk/battleTruceText.test.ts` | 119 |
| `src/main/sideAgreements/sideAgreementLedger.ts` | 371 |
| `src/main/openRouter/sideAgreementGate.ts` | 39 |
| `src/main/openRouter/sideAgreementGate.test.ts` | 40 |
| `src/main/openRouter/campaignPactPartners.ts` | 128 |
| `src/main/openRouter/promptSpec/campaignRuleText.ts` | 57 |
| `src/main/openRouter/promptSpec/operationRuleText.ts` | 68 |
| `src/main/openRouter/promptSpec/operationRuleText.test.ts` | 45 |
| `src/main/openRouter/promptSpec/coachingTextStrategic.ts` | 449 |
| `src/main/openRouter/talk/talkSystemText.ts` | added by an earlier phase |
| `src/main/openRouter/promptSpec/sideMessageRuleText.ts` | 63 |
| `src/main/openRouter/promptSpec/sideMessageRuleText.test.ts` | 50 |
| `src/main/openRouter/promptSpec/coachingTextTactical.ts` | 196 |
| `src/main/openRouter/promptSpec/holdAutomaticFireAgainstRuleText.ts` | 35 |
| `src/main/openRouter/promptSpec/holdAutomaticFireAgainstRuleText.test.ts` | 42 |
| `src/main/openRouter/promptContracts.ts` | 463 |
| `src/main/openRouter/talk/ordersMessagesBlock.ts` | 190 |
| `doc/ux/new-game-dialog.md` | 172 |
| `doc/ux/control-tooltips.md` | 262 |
| `doc/ux/modes-and-transitions.md` | 201 |
| `doc/ui-style-guide.md` | 246 |
| `doc/combat-rules-v3.md` | 776 |
| `doc/region-vs-region.md` | 66 |
| `doc/how-to-play.md` | 684 |
| `doc/commander-messages.md` | 87 |
| `doc/save-files.md` | 81 |
| `doc/match-recording.md` | 98 |
| `doc/hybrid-ai.md` | 222 |
| `doc/ux-specification.md` | 197 |
| `doc/ai-commander-prompts/README.md` | 83 |
| `doc/ai-commander-prompts/talk-prompt.md` | 44 |
| `doc/ai-commander-prompts/strategic-prompt.md` | 503 |
| `doc/ai-commander-prompts/tactical-prompt.md` | 274 |
| `doc/ai-commander-prompts/assembly-contract.md` | 243 |
| `doc/ai-commander-prompts/crosswalk.md` | 287 |
| `doc/ai-commander-prompts/information-decision-model.md` | 258 |
| `doc/ai-commander-prompts/variants.md` | 333 |
| `doc/ai-commander-prompts/source-inventory.md` | 308 |
| `doc/ai-commander-prompts/example-strategic-prompt.md` | 669 |
| `doc/ai-commander-prompts/example-tactical-prompt.md` | 206 |
| `doc/README.md` | 155 |
| `README.md` | 349 |
| `package.json` | 114 |
| `package-lock.json` | 7459 |
| `.github/ISSUE_TEMPLATE/bug_report.yml` | 135 |

---

## Defect Inventory

| Phase | Check or test | What failed | State |
| --- | --- | --- | --- |
| | | | |

---

## Completion Log

### Run-Wide Decisions

Record here any rename, any sketch that disagreed with the file, and any file edited outside a phase's list.

- The user chose, before the run: a plan detail that turns out wrong is corrected and recorded here, and the run stops only if a Locked Decision would have to change. This replaces the stop rule for such details.
- The user chose: the tests each phase names, the static checks, and a headless screenshot of the new section. One reviewer reads the whole change after Phase 10.
- Tests are written before the code they cover and run once to see them fail.
- Phase 0: passed. `build:renderer` rewrites `static/renderer.js` with LF line endings; its line endings are set back to CRLF at the end of the run.
- Phase 1: passed (60 tests). `sideAgreementCapRules.ts` exports `SideAgreementCapRow`, `SideAgreementNewRequest`, and `ChooseNewAgreementArgs` for its argument shapes. One extra case checks that a repeat and a copy use no room.
- Phase 2: passed (4 tests). Ruling: the comment lint rule needs at least five interior lines, so the new field could not fit by replacing only the block above `NewGameIpcPayload`. The generic filler above `fogOfWarEnabled` and `gameSize` was also replaced with shorter, specific text. `ordersTypes.ts` stays at 635 lines. `resetGame.ts` is at 593 lines (11 added, one more than the convention allows; still under 600).
- Phase 3: passed (18 tests).
- Phase 4: passed (36 tests). The first case of `matchOptionsWrite.test.ts` builds its own full request, so it also needed `sideAgreementOptions` besides the shared valid request.
- Phase 5: passed (21 tests). Ruling: added `src/main/testSupport/withFourSideMatch.ts`, which the plan does not list, so the two new test files share one four-side match. Cost if wrong: one extra test-support file to fold back into the tests.
- Phase 6: passed (33 tests). Ruling: `persistTalkAgreements` now also returns `notRecorded`, so the strict `deepEqual` assertions already in `sideAgreementTalkPersistence.test.ts` had to change (the `persist` helper returns the two counts; three direct calls expect `notRecorded: []`), although the plan says the existing tests still pass. Cost if wrong: none to behavior. The existing open-row filter was folded into one `openRows` helper that the old per-side count and duplicate search now share.
- Phase 6: added one case to `talkRoundPersistence.test.ts` (4 tests pass) for the note the round writes, which the plan's tests did not cover. It was written after the wiring.
- Phase 7: passed (84 tests). `closedByGame: false` was added to the shared view builder in `sideAgreementPromptLines.test.ts` and `battleTruceText.test.ts`. Beyond the plan's tests, added one case to `sideAgreementLedger.test.ts` (written after the code) and one case to `sideAgreementLimitText.test.ts` for the plural wording and an entry about a side that left.
- Phase 8: passed (85 tests). The gate cases use the four-side match helper, not a match of one human and two AI seats, which changes nothing they check. Added one case to `requestTalk.test.ts` (written after the code) that a match with every kind off sends no agreement text or field and keeps no agreement from the reply.
- Phase 9: passed (103 tests). Also edited the comments of `readBattleTruceText`, `battleOrdersTruceText`, and the tactical coaching block, and fixed a broken sentence in the `buildTalkSystemText` comment left by Phase 8. Added one case to `ordersMessagesBlock.test.ts` (written after the code) that both battle prompts keep the shot counts and show no agreement text when every kind is off.
- Phase 10: complete. Documents updated: `doc/ux/new-game-dialog.md`, `doc/ux/control-tooltips.md`, `doc/ux/modes-and-transitions.md`, `doc/region-vs-region.md`, `doc/ui-style-guide.md`, `doc/combat-rules-v3.md`, `doc/how-to-play.md`, `doc/save-files.md`, `doc/match-recording.md`, `doc/commander-messages.md`, `doc/hybrid-ai.md`, `doc/README.md`, root `README.md`, the new `doc/release-notes/v3.8.0.md`, and in `doc/ai-commander-prompts/` the talk, strategic, and tactical prompt documents, `variants.md`, `source-inventory.md`, `information-decision-model.md`, and `assembly-contract.md`. Version files and the bug report placeholder read 3.8.0.
- Phase 10: searched and left unchanged: prompt `README.md`, `crosswalk.md`, the two example prompts (orders prompts with every kind in use), and `doc/ux-specification.md`.
- Review: one fresh reviewer found no Critical issue. Fixed: missing tests that the knockout and the options change call the re-check (`knockoutConsequences.test.ts`, `matchOptionsIpcHandler.test.ts`; both failed with the call removed, then passed); the last-beat bullets promised a section that a first beat with no kind does not print (`diplomacyRuleText.test.ts`, red then green); stale sentences in `assembly-contract.md`, `new-game-dialog.md`, the 3.2.0 history in the new release notes, and one renderer comment; four constants given full orienting comments.
- Ruling: the two `Last beat` count bullets now begin "from the second beat", which differs from the opening this plan marked exact. A first beat has no count, and with no kind offered no section at all. Cost if wrong: two sentences to revert.
- Ruling: the comment and documentation items the review graded minor were fixed anyway, because the project rules require accurate comments and documents. Cost if wrong: none to behavior.
- Ruling: set aside by the review and left as built: a save from before 3.8.0 re-checks nothing until the next knockout or change; with no kind in use a commander is not told its agreements ended; a replaced agreement reads as ended because the match no longer allows it; an old not-recorded note can show an old cap until the next reply; the dropdowns reset on a new-game screen refresh; Apply ends agreements without asking; a reply that ends and restates one agreement opens a fresh copy; a knocked-out seat's own rows stay stored; two new entries of a one-per-side kind with one side store both and end the older. Each follows a locked decision or earlier behavior. Cost if wrong: a follow-up change to the named behavior.
- Final: minor (deferred): in a tie between two sides that are both at the per-side limit, the not-recorded note can blame the kind's cap.
- Final: minor (deferred): the re-check is not one transaction and is not retried after a database error; its knockout call also sits inside the `try` that rolls back, though it cannot throw.
- Final: minor (deferred): no end-to-end diplomacy case for a partly restricted match, no round-storage case for unreadable limits, and the dropdowns are checked by source assertions only.
- Final check: build:main, lint, check:circular, naming:check, check:renderer-types, build:renderer, and notices:check passed; 33 test files, 260 tests, 0 failed. `npm test`, `ui:smoke`, and `doc:shots` were not run.
- Final: headless capture of the static Game Options popover shows the Agreements section between Rules and Other, with "Exclusive" fitting its dropdown. The app was not started.

### Follow-Up Pass

The user asked for a second check of the finished work: the author's own pass with no other reviewer, and targeted testing only. The user chose to fix the three deferred minors and to change three behaviors the run had left as built. Where an entry here differs from a Locked Decision, a ruling, or a deferred minor above, the entry here stands.

- Changed by the user, Locked Decision 6: the re-check also runs when a match still being played is opened, at launch or by a load. A finished match is left as recorded.
- Changed by the user, Locked Decision 8: an agreement replaced by a newer one has its own reason, from `SIDE_AGREEMENT_GAME_CLOSE_REASONS`, and its line reads "because a newer agreement with this side replaced it". A deal ended by a limit or a knockout keeps the earlier wording.
- Changed by the user, Locked Decision 10: every commander's not-recorded note is removed after a change to an agreement choice and after each knockout.
- Fixed: the note names only entries that a limit of their kind explains; the re-check runs in one transaction; tests were added for a partly restricted diplomacy call, for unreadable limits while a reply is stored, and for the dropdowns in a headless browser. The first two tests cover behavior that already existed, so each was proven by breaking the compiled code, seeing it fail, and rebuilding.
- Ruling: an older agreement that a re-check ends because a newer one with the same kept side exists reads as replaced. Cost if wrong: after a settings change the commander is told "replaced" for such a row.
- Ruling: an entry refused only for want of room under the per-side limit is left out of the note. Cost if wrong: the commander is not told, as before 3.8.0.
- Ruling: `sideAgreementIdsOverCap` became `sideAgreementCloseCauses`, which returns each id with its cause. Cost if wrong: a rename to undo.
- Ruling: a load re-checks right after the match memory is reset, so also when a new playthrough id cannot be stored. A launch re-checks after the open battle is restored. Cost if wrong: one call to move.
- Ruling: a knockout removes every commander's note inside its transaction and re-checks after the commit. Cost if wrong: none to stored match data beyond the notes.
- Ruling: the browser test is skipped on a machine with neither Playwright's Chromium nor Chrome; the tests that read the files remain. Cost if wrong: such a machine checks no dropdown behavior.
- Not covered by a test: the launch re-check call in `main.ts`.

### Release Pass

- Live check: a four-side Western Europe match with every model commander ran 10 world-map turns. Non-aggression Exclusive and Ceasefire Limited showed caps of 1 and 2 in the diplomacy prompt with the one-per-side line. A change to Default on turn 7 was stored, cleared the notes, and re-checked with every cap at 3, ending nothing. Later prompts showed caps of 3 and no one-per-side line. The only errors logged were naval orders the game refused. No replacement, trimmed reply, or ending re-check occurred, because no commander asked for more than the limits allowed.
- Review: the author's own pass of the whole change. Fixed: the root README still named the 3.7.2 executables and an old test count; one option comment in `resetGame.ts` used the compact layout.
- Final check: `npm test` passed (3108 tests, 0 failed); `npm run ui:smoke` passed (881 checks, 0 failed, 0 page errors).
