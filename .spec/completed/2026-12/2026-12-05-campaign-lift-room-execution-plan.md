# Campaign Lift Room Execution Plan

**Audience:** A coding agent that runs this plan from start to finish without asking questions.

**Goal:** Stop sea raids from using up the lift share that campaign lifts need. While a seat's campaign has stranded ground units, a new sea raid may use only half of the posture's lift share. Campaign lifts keep the whole share.

- **Stranded units** are the seat's ground units that a campaign lift could carry: not aboard a ship, not in an operation, not protected, and unable to walk to the campaign waypoint within `CAMPAIGN_REACH_LIMIT_STEPS`. They are the same units `campaignLiftForSeat` lets board today.
- **The reserve applies** while the seat has a stored campaign objective that a lift may serve and at least `OPERATION_MIN_GROUND_UNITS` (2) stranded units.
- **While it applies,** a new sea raid gets at most `LIFT_RAID_SHARE_WHILE_STRANDED` (0.5) of the lift share, less the ground units already in operations that are not campaign lifts. The usual whole-share cap still applies too, so a raid gets the smaller of the two.
- **It covers every new sea raid**, whether the engine or the commander launches it, because both use `operationCandidatesForSeat`.

No version change. The user releases this later with other changes.

**Shape:**

- Phase 0 records a baseline.
- Phase 1 adds the pure share rules to `liftRules.ts`.
- Phase 2 adds the stranded-unit rules in a new file and moves `campaignLiftForSeat` onto them, with no change in behavior.
- Phase 3 applies the raid limit in the sea search and wires it into `operationCandidatesForSeat`, with log counts.
- Phase 4 updates the prompt rule text and the docs.
- Phase 5 runs the final checks and hands off.

**Tech:** TypeScript (Electron main process), `node:test` test files, ESLint with the local `orienting-comments` rule, `scripts/check-circular-deps.cjs`, the naming checker.

**Shell:** Windows PowerShell. Working directory `F:\Projects\Personal\agent-wars-public`. Run one command at a time. Do not chain with `&&`. Search with `Get-ChildItem -Recurse src -Include *.ts | Select-String -Pattern '<text>' -SimpleMatch`.

---

## How to Use This Plan

- Run the phases in order, back to back. Do not pause between phases for review.
- **Targeted testing only.** Every phase ends with the Phase Check: the static checks plus the tests that phase names. Never run `npm test`, `npm run ui:smoke`, or `npm run doc:shots`. Never run test files the phase does not name. The user runs the full test, review, and fix pass afterwards.
- **Stop only when a check fails** and you cannot fix it within the phase's rules. Then:
  1. revert that phase (see Backup and Revert);
  2. record the failure in the Defect Inventory;
  3. stop, and tell the user which phase failed and why.
- If a plan detail turns out to be wrong (a symbol name, a line number, a test name, or a file that already holds what a step asks for), correct it and record the correction in the Completion Log. Stop only if a Locked Decision would have to change.
- Never commit, push, stash, or run `git checkout`, `git restore`, `git reset`, `git mv`, `git rm`, or `git clean`. The user reviews every change. To delete a file, use `Remove-Item`.
- Read the whole phase before you edit anything. Each phase lists the files it **Edits** and **Adds**.
  - Do not edit other files, with one exception: you may remove an import that lint reports unused in a listed file.
  - Record every such edit in the Completion Log.
- Find code by the quoted text or the symbol name, not by a line number. Line numbers in this plan were taken on 2026-12-05 and may have drifted.
- Keep each file's line endings as they are. The source files use CRLF.
- **Code blocks are sketches** unless marked **Exact**.
  - Write the real code from the file you just read. When a sketch and the file disagree, the file wins; record the difference in the Completion Log.
  - Copy text marked **Exact** character for character.
- **Moved code keeps its behavior.** When this plan moves lines into a helper, copy them unchanged apart from the names of the inputs. The existing tests must pass without edits.

### House Rules for New Code

- **Comments (rule 04).** Every new or changed declaration, including new parameters and fields, gets an orienting comment in the house form: summary, Purpose (or Contract for an interface member), When to use, Expected outcome, Exceptions. Write specific text. Update the comment of every function whose behavior this plan changes. Copy the style of the neighbouring comments in the same file.
- **Logging (rule 02).** A new exported function that only computes from its inputs logs with `logTrace`, as `liftGroundCap` does. A new exported function that reads the database or does a search logs with `logDebug`, with counts and ids. A caught exception logs with `logError`.
- **Mutability (rule 13).** Use `const`, `readonly` parameter fields, `readonly` arrays, and `ReadonlySet` for sets a caller must not change.
- **Arguments (rule 10).** A new function with more than two inputs takes one `args` object, as `liftGroundCap` does.
- **File size (rule 09).** No edited file may pass 600 lines. `campaignLiftLaunch.test.ts` is at 589, so this plan adds no test to it. New tests for the stranded-unit rules go in a new test file.
- **No plan labels (rule 12).** Never copy a phase number, a decision label such as "L2", or any other label from this plan into code, comments, test names, or docs. Describe what the code does.
- **Reuse (rule 06).** Use the helpers this plan names. Do not copy a function body; move it.

### Backup and Revert

Nothing is committed. Before each phase, copy every file the phase **edits** into a backup folder outside the repo. Set `$step` to the phase number and `$files` to that phase's **Edits** list.

```powershell
$step = '1'
$files = @('src/main/operations/liftRules.ts', 'src/main/operations/liftRules.test.ts')
$backup = Join-Path $env:TEMP "aw-campaign-lift-room\step-$step"
foreach ($f in $files) {
  $dest = Join-Path $backup $f
  New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
  Copy-Item $f $dest -Force
}
```

When a phase fixes a file outside its list, copy that file into the same backup folder before you edit it, and add it to `$files`.

To revert a phase, copy the backups back, then delete any file the phase **added** and the compiled copy of each added file under `dist` (`.js`, and `.js.map` if there is one).

```powershell
foreach ($f in $files) { Copy-Item (Join-Path $backup $f) $f -Force }
```

---

## Verification

### Native Module

Tests that open a database load `better-sqlite3` under Node, and `npm install` builds it for Electron. Phase 0 runs `npm run rebuild:native:node`. Phase 5 runs `npm run rebuild:native:electron` last, so the app starts again.

- **Native module lock.** If a rebuild fails with `EBUSY` on `better_sqlite3.node`:
  1. close any running Electron app;
  2. rename `node_modules/better-sqlite3/build/Release/better_sqlite3.node` to `better_sqlite3.node.locked`;
  3. run the rebuild again;
  4. delete the `.locked` file.

### Phase Check

Every phase from 1 to 5 ends with the Phase Check, run from the repo root:

```powershell
npm run build:main
npm run lint
npm run check:circular
npm run naming:check
```

- **Naming.** If `naming:check` rejects a name, rename the new symbol or file; never edit the naming rules. Record a rename in the Completion Log and use the new name in every later phase.
- **Tests.** Then run every test file the phase lists under **Tests to Run**, and no others, with `node dist/main/<path>.test.js`. All must pass.
- `check:circular` must print **no** new cycle. The new file `campaignStrandedUnits.ts` must not import `operationCandidates.ts`, `campaignLiftLaunch.ts`, or `seaOperationCandidates.ts`, because `operationCandidates.ts` imports it.
- A static check or a named test that already failed in Phase 0 is not yours to fix. A **new** failure is.
- Never refresh `scripts/circular-deps-baseline.json` or any other baseline file to make a check pass.
- **No test may call a real model.** Do not start the app.
- Record each Phase Check result in the Completion Log.

---

## Evidence

### The Lift Share Runs Out

A logged rerun of the 3.10.0 match from its turn-123 autosave (`.test/campaign-rerun/`) ran turns 131 to 143 with the 3.10.1 campaign rules. Northern America's campaign checked for a campaign lift every turn:

- On 12 of the 13 turns its lift capacity was 0. The lift check logged `buildSeaLiftForce: no force {"reason":"lift cap"}`.
- Two sea raids held 26 ground units, the whole posture lift share.
- On the one turn it had capacity (2 units), the engine chose a sea target at once.

### Why the Share Runs Out

`buildSeaLiftForce` in `src/main/operations/seaOperationCandidates.ts` builds both raids and campaign lifts. Its cap is `liftGroundCap` in `src/main/operations/liftRules.ts`:

```text
floor(groundUnitCount × share) − committedCount
```

`committedCount` counts every ground unit aboard a ship or named in any stored operation. Raids launch first each tick (`advanceOperationsForSeat` in `operationTurnFlow.ts` runs the raid loop, then `campaignLiftForSeat`), so raids fill the share and the campaign lift finds nothing left.

### Sides That Walk Keep Their Raids

In the same rerun, Eastern Asia's lift check said `too few units that cannot walk` on almost every turn: fewer than 2 of its free ground units were stranded. Under this plan the reserve does not apply to such a side, and its raids keep the whole share.

---

## Questions Settled With the User

- **Approach:** a reserve only while the campaign has stranded units. Rejected: always splitting the share, a separate campaign pool on top of the share, and only reordering the tick.
- **Raid share while the reserve applies:** half of the lift share.
- **Scope:** every new sea raid, the engine's and the commander's, so the menu offers only raids the rule allows.
- **Release:** no version change and no release notes.

## Non-Goals

- Raids already stored keep their units. Nothing cancels or shrinks a running raid.
- Air operations are unchanged. They do not use the lift share today.
- Land operations are unchanged.
- The campaign lift's own rules (required force, reinforcer window, landings, slot, cooldown) are unchanged.
- The campaign route search in `campaignSeaFlow.ts` keeps measuring lift capacity from the whole share.
- The posture lift shares (`liftGroundShare` in `POSTURE_SETTINGS`) and `LIFT_MAX_GROUND_SHARE` / `LIFT_MAX_GROUND_SHARE_NO_CAMPAIGN` keep their values.
- No new UI. No change to saves or stored rows.

## Accepted Consequences

- **Small or island sides raid less early in a match.** While the reserve applies, a raid needs a raid half of at least 2 units, so the lift share must be at least 4. At the 0.25 share that takes 16 ground units, and at the 0.5 share 8. Below that, such a side launches no new sea raid while 2 or more of its free units are stranded, and the room goes to campaign lifts instead. The user chose this trade.
- **A commander's pick can be refused.** A sea row the commander saw in Operation Options may be smaller, or gone, when its reply is applied, if the reserve started applying in between. The existing refusal note covers this. No new code is needed.
- **One more land search per sea search.** `campaignLiftReserveApplies` runs one land search of depth `CAMPAIGN_REACH_LIMIT_STEPS` from the waypoint each time the sea search runs, the same search the lift check already runs once per tick.

---

## Locked Decisions

### L1. The Share Rules

In `src/main/operations/liftRules.ts`:

- **`LIFT_RAID_SHARE_WHILE_STRANDED = 0.5`.** The part of the lift share a new sea raid may use while the reserve applies.
- **`liftShareFor(args: { hasCampaignPlan: boolean; campaignShare?: number }): number`.** The share `liftGroundCap` uses today, moved out of its body unchanged:
  - with a campaign plan: `campaignShare ?? LIFT_MAX_GROUND_SHARE`;
  - without one: `Math.max(LIFT_MAX_GROUND_SHARE_NO_CAMPAIGN, campaignShare ?? LIFT_MAX_GROUND_SHARE_NO_CAMPAIGN)`.
- **`liftGroundCap`** calls `liftShareFor` and keeps its signature, result, and log.
- **`liftRaidRoom(args: { groundUnitCount; raidCommittedCount; hasCampaignPlan; campaignShare? }): number`.**

  ```text
  max(0, floor(floor(groundUnitCount × share) × LIFT_RAID_SHARE_WHILE_STRANDED) − raidCommittedCount)
  ```

  `share` is `liftShareFor`. Log with `logTrace`, like `liftGroundCap`.

Worked examples, which the Phase 1 tests use:

| Ground units | Share | Raid-committed | `liftRaidRoom` |
|---|---|---|---|
| 90 | 0.25 (campaign, no posture share) | 0 | 11 |
| 90 | 0.25 | 11 | 0 |
| 90 | 0.25 | 26 | 0 |
| 8 | 0.5 (campaign, maritime) | 0 | 2 |
| 8 | 0.25 (campaign, no posture share) | 0 | 1 |

### L2. Stranded Units and When the Reserve Applies

New file `src/main/operations/campaignStrandedUnits.ts`, with three exported functions:

- **`campaignLiftObjectiveBlock(args: { state; seatId; objective: CampaignObjective }): string | null`.** The checks in `campaignLiftForSeat` that hold all lifts back for a stored objective, in today's order and with today's reason text:
  1. `'engine target held by a pact partner'` when `objective.source === 'engine'` and `cityHeldByPactPartner(state, seatId, objective.targetH3)`;
  2. `'cancelled lift cooldown'` when `objective.liftCancelledTurn !== undefined` and `state.turnNumber - objective.liftCancelledTurn < CAMPAIGN_LIFT_CANCEL_COOLDOWN_TURNS`;
  3. otherwise `null`.

  Log with `logDebug` (`{ seatId, blocked }`), because the pact check reads the database.
- **`campaignStrandedUnitIds(args: { state; seatId; landMass; objective; active; protectedUnitIds }): Set<string>`.** The `eligible` set `campaignLiftForSeat` builds today, moved here unchanged: the seat's units with `isLandUnitType(unit.unitType)`, not embarked, not in `active` (unit or carrier ids), not in `protectedUnitIds`, and not within `CAMPAIGN_REACH_LIMIT_STEPS` land steps of `campaignWaypoint(objective)`. Log with `logDebug` (`{ seatId, strandedCount }`), because it runs a land search.
- **`campaignLiftReserveApplies(args: { state; seatId; landMass; active; protectedUnitIds }): boolean`.** Reads the stored objective with `readCampaignObjectives({ getOne: dbGetOne }).get(seatId)`. Returns:
  - `false` when there is no objective;
  - `false` when `campaignLiftObjectiveBlock` returns a reason;
  - otherwise `campaignStrandedUnitIds(...).size >= OPERATION_MIN_GROUND_UNITS`.

  Log with `logDebug` (`{ seatId, reserve, blocked, strandedCount }`).

The reserve does **not** check the campaign lift slot, the known-city check, landings, or ships. A full lift slot or a missing ship is a passing state, and the room must stay free for the next lift.

### L3. Where the Raid Limit Applies

- **`SeaLiftGroundShare`** in `seaOperationCandidates.ts` gains an optional field `reserveForCampaignLift?: boolean`.
- **`buildSeaLiftForce`**, after it computes `groundUnits` and `committedCount`:
  1. `raidCommittedCount` = the seat's ground units named in `unitIds` of `args.active` operations for which `isCampaignLift(operation)` is false. Import `isCampaignLift` from `../../shared/operationPurpose`.
  2. `wholeCap` = `liftGroundCap(...)` exactly as today.
  3. `raidRoom` = `liftRaidRoom(...)` when `args.groundShare.reserveForCampaignLift === true`, else `null`.
  4. `cap` = `wholeCap` when `raidRoom` is `null`, else `Math.min(wholeCap, raidRoom)`.
  5. When `wholeCap < OPERATION_MIN_GROUND_UNITS`, return `noForce(seatId, 'lift cap', counts)`, as today.
  6. Else when `cap < OPERATION_MIN_GROUND_UNITS`, return `noForce(seatId, 'raid share', counts)`.
  7. Pass `cap` to `forceAtPort`, as today.
- **`noForce`** gains an optional third input, `details?: Readonly<Record<string, number | null>>`, spread into its `logDebug` line after `seatId` and `reason`. `counts` is `{ groundUnitCount, committedCount, raidCommittedCount, wholeCap, raidRoom }`. Other `noForce` calls stay unchanged.
- **`listSeaOperationCandidates`** gains an optional field `reserveForCampaignLift?: boolean` and passes `reserveForCampaignLift: args.reserveForCampaignLift === true` in the `groundShare` it gives `buildSeaLiftForce`.
- **`operationCandidatesForSeat`** in `operationCandidates.ts`: after `protectedUnitIds` is built, compute

  ```ts
  const reserveForCampaignLift =
    searchSea && campaignLiftReserveApplies({ state: seen, seatId: args.seatId, landMass, active: args.active, protectedUnitIds });
  ```

  and pass it to `listSeaOperationCandidates`. Only the sea search uses it.
- **Unchanged callers.** `campaignLiftForSeat` and `campaignSeaFlow.ts` call `buildSeaLiftForce` without the new field, so campaign lifts and the campaign route search keep the whole share.

### L4. `campaignLiftForSeat` Uses the Shared Rules

In `src/main/operations/campaignLiftLaunch.ts`:

- Keep `if (objective === undefined) return skip(seatId, 'no objective');`.
- Replace the pact and cooldown `if` blocks with:

  ```ts
  const blocked = campaignLiftObjectiveBlock({ state, seatId, objective });
  if (blocked !== null) return skip(seatId, blocked);
  ```

- Replace the `fromWaypoint`, `busy`, and `eligible` computation with `const eligible = campaignStrandedUnitIds({ state, seatId, landMass, objective, active, protectedUnitIds: protectedIds });`.
- Keep `hexSet` and `own` in `campaignLiftForSeat`, because the code after the force check still uses them (`nearTargetSteps`, `friendlyNearby`).
- The skip order and every skip reason stay the same. The existing tests in `campaignLiftLaunch.test.ts` must pass without edits.

### L5. Exact Prompt Text

In `buildCampaignRuleBlock` (`src/main/openRouter/promptSpec/campaignRuleText.ts`), the paragraph that starts `A city that fewer than half your ground units can reach` ends with `... turns.`. Append to that paragraph, only when `operationsEnabled` is true, **Exact**:

```ts
` While at least ${OPERATION_MIN_GROUND_UNITS} of your ground units that could sail cannot walk to the campaign, a new sea operation may use only half of that share, counting your ground units already in other operations, so the rest stays free for campaign lifts.`
```

Note the leading space. Import `OPERATION_MIN_GROUND_UNITS` from `../../operations/operationRules` if the file does not already. The word "half" stands for `LIFT_RAID_SHARE_WHILE_STRANDED`; the Phase 4 test guards it.

### L6. Docs

No version change and no release notes. Phase 4 updates `doc/hybrid-ai.md`, `doc/README.md`, `doc/ai-commander-prompts/strategic-prompt.md`, and `doc/ai-commander-prompts/example-strategic-prompt.md`, with the text given there.

---

## Phase 0 — Baseline

### Steps

1. Run `npm run rebuild:native:node`.
2. Run the Phase Check static commands. Record the result.
3. Build once (`npm run build:main`), then run each of these and record pass or fail:
   - `node dist/main/operations/liftRules.test.js`
   - `node dist/main/operations/seaOperationCandidates.test.js`
   - `node dist/main/operations/operationCandidates.test.js`
   - `node dist/main/operations/campaignLiftLaunch.test.js`
   - `node dist/main/openRouter/campaignSeaFlow.test.js`
   - `node dist/main/openRouter/promptSpec/campaignRuleText.test.js`
4. Record the line counts of `liftRules.ts`, `seaOperationCandidates.ts`, `operationCandidates.ts`, `campaignLiftLaunch.ts`, `seaOperationCandidates.test.ts`, and `operationCandidates.test.ts` in the Phase 0 Inventory.

### Verification

Everything is recorded. A failure here is a baseline failure, not yours to fix.

---

## Phase 1 — The Share Rules

**Edits:** `src/main/operations/liftRules.ts`, `src/main/operations/liftRules.test.ts`

**Adds:** none.

### Steps

1. **Add `LIFT_RAID_SHARE_WHILE_STRANDED`** after `LIFT_MAX_GROUND_SHARE_NO_CAMPAIGN`, with an orienting comment in the style of its neighbours. Purpose: while a campaign has stranded ground units, a new sea raid uses at most this part of the lift share, so campaign lifts keep room.
2. **Add `liftShareFor`** above `liftGroundCap` (L1). It returns the same share `liftGroundCap` computes today. Log with `logTrace` (`{ hasCampaignPlan, share }`).
3. **Change `liftGroundCap`** to call `liftShareFor({ hasCampaignPlan: args.hasCampaignPlan, campaignShare: args.campaignShare })`. Keep the rest of its body, its log, and its comment. Its result must not change.
4. **Add `liftRaidRoom`** after `liftGroundCap` (L1). Its comment says:
   - **Purpose:** keeps part of the lift share free for campaign lifts while the campaign has stranded units.
   - **When to use:** `buildSeaLiftForce`, for a raid search, while `campaignLiftReserveApplies` is true.
   - **Expected outcome:** the formula from L1, never below zero. `raidCommittedCount` counts ground units in stored operations that are not campaign lifts.
   - **Exceptions:** none.

### Tests to Write

In `liftRules.test.ts`, import the three new symbols and add:

1. **`the lift share keeps today's values`.** `liftShareFor` gives:
   - 0.25 for `{ hasCampaignPlan: true }`;
   - 0.5 for `{ hasCampaignPlan: false }`;
   - 0.5 for `{ hasCampaignPlan: true, campaignShare: 0.5 }`;
   - 0.5 for `{ hasCampaignPlan: false, campaignShare: 0.25 }`.
2. **`a raid gets half the lift share while the campaign has stranded units`.** `LIFT_RAID_SHARE_WHILE_STRANDED` equals 0.5. `liftRaidRoom` gives each row of the L1 table:
   - `{ groundUnitCount: 90, raidCommittedCount: 0, hasCampaignPlan: true }` → 11;
   - the same with `raidCommittedCount: 11` → 0;
   - the same with `raidCommittedCount: 26` → 0;
   - `{ groundUnitCount: 8, raidCommittedCount: 0, hasCampaignPlan: true, campaignShare: 0.5 }` → 2;
   - `{ groundUnitCount: 8, raidCommittedCount: 0, hasCampaignPlan: true }` → 1.

The existing `liftGroundCap` assertions stay as they are and must pass.

### Tests to Run

- `dist/main/operations/liftRules.test.js`

### Verification

Phase Check passes. Every `liftGroundCap` assertion that passed in Phase 0 still passes.

---

## Phase 2 — Stranded Units and the Shared Lift Checks

**Edits:** `src/main/operations/campaignLiftLaunch.ts`

**Adds:** `src/main/operations/campaignStrandedUnits.ts`, `src/main/operations/campaignStrandedUnits.test.ts`

### Steps

1. **Create `campaignStrandedUnits.ts`** with a file comment in the style of `campaignLiftLaunch.ts`. Purpose: one definition of the ground units a campaign lift may carry, shared by the campaign lift launch and the raid search, so the two never disagree about when the campaign needs room.
2. **Add `campaignLiftObjectiveBlock`** (L2). Move the two checks from `campaignLiftForSeat`; do not change their conditions or reason text.
3. **Add `campaignStrandedUnitIds`** (L2). Move the code that builds `fromWaypoint`, `busy`, and `eligible` from `campaignLiftForSeat`. It builds its own `hexSet` from `args.state.hexes`. Return the `Set` of ids.
4. **Add `campaignLiftReserveApplies`** (L2).
5. **Imports** for the new file come from where `campaignLiftLaunch.ts` imports them today: `dbGetOne`, `readCampaignObjectives`, `getLandStepDistances` and `LandMassByH3`, `isLandUnitType`, `Operation`, the loggers, `cityHeldByPactPartner`, `campaignWaypoint` and `CAMPAIGN_REACH_LIMIT_STEPS`, `CAMPAIGN_LIFT_CANCEL_COOLDOWN_TURNS`, `OPERATION_MIN_GROUND_UNITS`. `CampaignObjective` is in `src/shared/campaignTypes.ts`. Do not import `operationCandidates.ts`, `campaignLiftLaunch.ts`, or `seaOperationCandidates.ts`.
6. **Change `campaignLiftForSeat`** as L4 says. Remove imports it no longer uses (lint reports them). Update its comment only if a sentence names code that moved.

### Tests to Write

New file `campaignStrandedUnits.test.ts`, with a file comment like the other test files. Import `withTempGameDb` from `../testSupport/withTempGameDb`, `dbGetOne` and `dbRun` from `../gameDb`, `writeCampaignObjectiveForSeat` from `../gameDb/campaignObjectiveMemory`, `STRATEGIC_LAND_MAX_WATER_PCT` and `LandMassByH3` from `../../shared/landTraversalStrategic`, and `CAMPAIGN_LIFT_CANCEL_COOLDOWN_TURNS` from `../openRouter/campaignSeaConstants`.

**Fixture.** A helper `twoLands()`, with an orienting comment, that builds a snapshot with no database. Each case calls it again, so no case changes another's units:

- `home = latLngToCell(0, 0, 1)` and `abroad = latLngToCell(0, 60, 1)`, from `h3-js`. Assert `gridDisk(home, 1)` and `gridDisk(abroad, 1)` share no hex.
- `hexes`: every hex of both disks, `{ h3Index, terrain: 'land', terrainKind: 'plains' }`.
- `landMass`: a record for every hex of both disks, `{ h3Index, waterPct: STRATEGIC_LAND_MAX_WATER_PCT - 1, continentIds: [1], islandIds: [] }`, as `landRecord` in `seaOperationCandidates.test.ts` builds it.
- `units` for seat `'opponent'`:
  - `inf-home` at `home`;
  - `inf-abroad-1` and `inf-abroad-2` at `abroad`;
  - `arm-abroad`, armor, on another hex of `gridDisk(abroad, 1)`;
  - `ship-1`, naval, at `abroad`.
- The snapshot fields as `snapshot()` in `seaOperationCandidates.test.ts` sets them, with `turnNumber: 20` and `strategicControl: []`.
- `objective`: `{ targetH3: <a hex of gridDisk(home, 1) other than home>, stagingH3: null, phase: 'assault', source: 'commander', chosenTurn: 1 }`.

Cases:

1. **`units that cannot walk to the campaign are stranded`.** `campaignStrandedUnitIds` with empty `active` and `protectedUnitIds` returns exactly `inf-abroad-1`, `inf-abroad-2`, and `arm-abroad`. `inf-home` and `ship-1` are not in it.
2. **`a unit aboard, in an operation, or protected is not stranded`.**
   - Give `inf-abroad-1` `embarkedOnCarrierUnitId: 'ship-1'`.
   - Pass an `active` sea operation whose `unitIds` holds `inf-abroad-2`. Build it with the fields `claimed()` in `seaOperationCandidates.test.ts` sets.
   - Pass `protectedUnitIds` holding `arm-abroad`.

   The result is empty.
3. **`the staging hex is the waypoint while the campaign assembles`.** With `phase: 'assemble'` and `stagingH3` = a hex of `gridDisk(abroad, 1)`, the result is exactly `inf-home`.
4. **`no stored objective means no reserve`.** Inside `withTempGameDb('aw-stranded-none-', ...)`, `campaignLiftReserveApplies` is false.
5. **`two stranded units reserve room for a campaign lift, one does not`.** Inside `withTempGameDb('aw-stranded-reserve-', ...)`:
   - store the objective with `writeCampaignObjectiveForSeat({ getOne: dbGetOne, run: dbRun }, 'opponent', objective)`;
   - `campaignLiftReserveApplies` is true with the fixture's units;
   - it is false when `inf-abroad-2` and `arm-abroad` are passed in `protectedUnitIds`, leaving one stranded unit.
6. **`a recent lift cancel holds the reserve off`.** As case 5, but store the objective with `liftCancelledTurn: 19`. `campaignLiftReserveApplies` is false. With `liftCancelledTurn: 20 - CAMPAIGN_LIFT_CANCEL_COOLDOWN_TURNS` it is true.

The pact case is already covered by `an engine target held by a pact partner gets no lift, and a commander target still does` in `campaignLiftLaunch.test.ts`, which now runs through `campaignLiftObjectiveBlock`.

### Tests to Run

- `dist/main/operations/campaignStrandedUnits.test.js`
- `dist/main/operations/campaignLiftLaunch.test.js` (unchanged, must pass)

### Verification

Phase Check passes with no new cycle. `campaignLiftLaunch.test.ts` passes with no edits.

---

## Phase 3 — The Raid Limit in the Sea Search

**Edits:** `src/main/operations/seaOperationCandidates.ts`, `src/main/operations/operationCandidates.ts`, `src/main/operations/seaOperationCandidates.test.ts`, `src/main/operations/operationCandidates.test.ts`

**Adds:** none.

### Steps

1. **`SeaLiftGroundShare`.** Add `reserveForCampaignLift?: boolean` with a Contract comment: true while `campaignLiftReserveApplies` holds for the seat, so a raid is held to `liftRaidRoom`. Absent or false keeps today's cap. Campaign lifts and the campaign route search omit it.
2. **`noForce`.** Add the optional `details` input (L3) and update its comment.
3. **`buildSeaLiftForce`.** Apply L3 steps 1 to 7. Update its comment's Expected outcome: it returns null for `raid share` too, when the raid limit leaves room for fewer than two units.
4. **`listSeaOperationCandidates`.** Add `reserveForCampaignLift?: boolean` with a comment in the style of its `settings` field, and pass it as L3 says. Update the function comment: while the reserve applies, rows are sized to the raid limit.
5. **`operationCandidatesForSeat`.** Import `campaignLiftReserveApplies` from `./campaignStrandedUnits`, compute `reserveForCampaignLift` as L3 says, and pass it to `listSeaOperationCandidates`. Update the function comment with one sentence: while the campaign has stranded units, sea rows are limited to the raid share.

`seaOperationCandidates.ts` is at 507 lines; it must stay at 600 or fewer.

### Tests to Write

**In `seaOperationCandidates.test.ts`:**

- Extend the `search` helper's `extra` with `settings?: PostureSettings` and `reserveForCampaignLift?: boolean`, and pass both to `listSeaOperationCandidates`. Import `POSTURE_SETTINGS` and the `PostureSettings` type from `../../shared/postureTypes`. Update the helper's comment.
- Add these cases. Each uses `coast({ radius: 3, ... })` with one city at ring 2 of the port, as `one ship carries all three units the cap allows` does. One ship carries 4 infantry (`NAVAL_CARGO_SLOTS`).

1. **`while a campaign needs room, a raid takes only half the lift share`.** Eight infantry, `inf-a` to `inf-h`. With `hasCampaignPlan: true` and `settings: POSTURE_SETTINGS.maritime`:
   - without `reserveForCampaignLift`, `candidates[0].unitIds` has 4 ids;
   - with `reserveForCampaignLift: true`, it has 2 ids, and both are in the first list.
2. **`raid units count against the raid half and campaign lift units do not`.** Ten infantry, `inf-a` to `inf-j`, `hasCampaignPlan: true`, `settings: POSTURE_SETTINGS.maritime`, `reserveForCampaignLift: true`:
   - with `active: [claimed(['inf-a', 'inf-b'])]` (a raid), there are no candidates;
   - with `active: [{ ...claimed(['inf-a', 'inf-b']), purpose: 'campaign', minGroundUnits: 2 }]`, `candidates[0].unitIds` has 2 ids, neither `inf-a` nor `inf-b`.

   Arithmetic, for the comment: the share is 5 of 10; the raid half is 2. A raid holding 2 leaves 0. A campaign lift holding 2 leaves the whole cap at 3 and the raid half at 2.

The existing cases run without `reserveForCampaignLift` and must pass unchanged.

**In `operationCandidates.test.ts`:**

- Change `placeMixedForce` to return `{ infantryHex }`, and update its comment. Existing callers may ignore the result.
- Add **`a stored campaign target the troops cannot walk to keeps sea raids out of the briefing list`**, set up as `a stored posture orders the briefing list` is:
  1. `const { infantryHex } = placeMixedForce(landMass);`
  2. `briefingMethods('maritime')` includes `'sea'`.
  3. Find the target. Let `hexSet` be the set of `getGameState().hexes` ids. The target is the first of those hexes, in `compareCodeUnits` order, whose `landMass` record has `waterPct < STRATEGIC_LAND_MAX_WATER_PCT` and that is **not** a key of `getLandStepDistances({ originH3s: [infantryHex], hexSet, data: landMass, maxDepth: CAMPAIGN_REACH_LIMIT_STEPS })`. Assert one exists. Land steps run both ways, so the infantry cannot walk to it.
  4. Store `{ targetH3: <that hex>, stagingH3: null, phase: 'assault', source: 'commander', chosenTurn: <state turn> }` with `writeCampaignObjectiveForSeat({ getOne: dbGetOne, run: dbRun }, 'opponent', ...)`.
  5. `briefingMethods('maritime')` no longer includes `'sea'` and still includes `'air'`.

  Why it holds: four infantry are stranded, the maritime share is 2, and the raid half is 1, fewer than the 2 a raid needs.

  Add only the imports the file lacks: `writeCampaignObjectiveForSeat` from `../gameDb/campaignObjectiveMemory`, `CAMPAIGN_REACH_LIMIT_STEPS` from `../openRouter/campaignRules`, and `compareCodeUnits` from `../../shared/codeUnitOrder`. `getLandStepDistances`, `STRATEGIC_LAND_MAX_WATER_PCT`, `dbGetOne`, `dbRun`, and `getGameState` are already used by `placeMixedForce`.

If `operationCandidates.test.ts` would pass 600 lines, stop and record it; it is at 306.

### Tests to Run

- `dist/main/operations/seaOperationCandidates.test.js`
- `dist/main/operations/operationCandidates.test.js`
- `dist/main/operations/campaignLiftLaunch.test.js`
- `dist/main/openRouter/campaignSeaFlow.test.js`

### Verification

Phase Check passes. Each new case fails if `reserveForCampaignLift` is ignored; check this once by setting `raidRoom` to `null` by hand, running the sea test, and restoring the code. Record that you did.

---

## Phase 4 — Prompt Text and Docs

**Edits:** `src/main/openRouter/promptSpec/campaignRuleText.ts`, `src/main/openRouter/promptSpec/campaignRuleText.test.ts`, `doc/hybrid-ai.md`, `doc/README.md`, `doc/ai-commander-prompts/strategic-prompt.md`, `doc/ai-commander-prompts/example-strategic-prompt.md`

**Adds:** none.

### Steps

1. **Prompt text.** Append the L5 sentence as L5 says. Update `buildCampaignRuleBlock`'s comment: when `operationsEnabled` is true, the lift paragraph also says a new sea operation gets only half the lift share while ground units are stranded.
2. **`hybrid-ai.md`, Operations section.** At the end of the paragraph that starts ``On `overland`, the engine launches a sea operation only for``, append, **Exact**:

   ```markdown
   While the campaign has stranded ground units, a new sea raid gets at most `LIFT_RAID_SHARE_WHILE_STRANDED` (0.5) of that share; see Room for campaign lifts below.
   ```

3. **`hybrid-ai.md`, after the paragraph that starts `**Campaign lifts.**`.** Insert a new paragraph, **Exact**:

   ```markdown
   **Room for campaign lifts.** While the campaign has stranded ground units, a new sea raid may use only part of the lift share, so raids cannot take it all. `campaignStrandedUnitIds` in `campaignStrandedUnits.ts` returns the units a campaign lift may carry: ground units not aboard, not in an operation, not protected, and unable to walk to the campaign waypoint within `CAMPAIGN_REACH_LIMIT_STEPS`. `campaignLiftReserveApplies` is true when the seat has a stored campaign objective, `campaignLiftObjectiveBlock` finds no reason to hold lifts back (an engine target a pact partner holds, or a cancel within `CAMPAIGN_LIFT_CANCEL_COOLDOWN_TURNS`), and at least `OPERATION_MIN_GROUND_UNITS` (2) units are stranded. `operationCandidatesForSeat` then passes `reserveForCampaignLift` to the sea search, and `buildSeaLiftForce` holds a raid to `liftRaidRoom`: `LIFT_RAID_SHARE_WHILE_STRANDED` (0.5) of the lift share, rounded down, less the ground units already in operations that are not campaign lifts. The usual cap still applies, so a raid takes the smaller of the two. The engine's launches and the commander's Operation Options use the same search, so both are held to it. Campaign lifts and the campaign route search keep the whole share, raids already stored keep their units, and air operations are unchanged. A raid the limit stops logs `buildSeaLiftForce: no force` with reason `raid share` and the counts.
   ```

4. **`doc/README.md`, engine constants.** In the sentence that starts `A lift's clear radius and ground-unit shares are`, change `` `LIFT_MAX_GROUND_SHARE`, and `LIFT_MAX_GROUND_SHARE_NO_CAMPAIGN` `` to `` `LIFT_MAX_GROUND_SHARE`, `LIFT_MAX_GROUND_SHARE_NO_CAMPAIGN`, and `LIFT_RAID_SHARE_WHILE_STRANDED` ``. That sentence asks for §9 of `doc/combat-rules-v3.md` to be updated when one of its constants changes. §9 does not state the lift share (checked on 2026-12-05) and points to `hybrid-ai.md` for operations, so leave it.
5. **`strategic-prompt.md`.** In the bullet about `buildCampaignRuleBlock`, change `(distance, lift share, required force, later lifts, the wait and the skip, all filled from the constants)` to, **Exact**: `(distance, lift share, required force, later lifts, the wait and the skip, all filled from the constants, and, when operations are on, that a new sea operation gets only half the lift share while ground units are stranded)`.
6. **`example-strategic-prompt.md`.** The example has operations on (its Campaign block contains `You may instead launch`). At the end of the paragraph that starts `A city that fewer than half your ground units can reach`, after `again for 20 turns.`, append, **Exact**: ` While at least 2 of your ground units that could sail cannot walk to the campaign, a new sea operation may use only half of that share, counting your ground units already in other operations, so the rest stays free for campaign lifts.`
7. **Search `doc/`.** Leave out `doc/release-notes/` and the historical documents. Search for `same posture lift share as raids`. Make sure the text near each hit doesn't contradict the new paragraph. Add a short clause pointing to Room for campaign lifts if it does.

### Tests to Write

In `campaignRuleText.test.ts`, add **`the lift paragraph says raids keep room for campaign lifts only when operations are on`**:

- `buildCampaignRuleBlock(true, false)` includes `a new sea operation may use only half of that share`;
- `buildCampaignRuleBlock(false, false)` does not;
- `LIFT_RAID_SHARE_WHILE_STRANDED` equals 0.5, with the assertion message `the campaign rule text says "half"; update it with the constant`.

### Tests to Run

- `dist/main/openRouter/promptSpec/campaignRuleText.test.js`

### Verification

Phase Check passes. The changed markdown reads as whole sentences, keeps its heading levels, and has a blank line between paragraphs.

---

## Phase 5 — Final Checks and Hand-Off

**Edits:** none, apart from fixes to files listed in Phases 1 to 4.

### Steps

1. Run the Phase Check static commands.
2. Run every test file named in Phases 1 to 4 once more.
3. Check the lines this plan added or changed, in code, comments, tests, and docs, for this plan's labels: `Phase 0` to `Phase 5` and `L1` to `L6`. Compare each edited file with its backup to find those lines. Existing text, such as a campaign "phase", is not a label. Remove any label you find.
4. Run `npm run rebuild:native:electron`, last.
5. **Hand-off.** In the Completion Log and the final message, tell the user:
   - which files and docs changed;
   - that no version or release notes changed, as agreed;
   - how to validate the change in a match (see Validation by the User).

### Verification

The Phase Check passes and every named test passes. No plan label appears in the changed files.

---

## Validation by the User

After the full test run, rerun the 3.10.0 match from turn 123 with the kit in `.test/campaign-rerun/`:

1. `powershell -ExecutionPolicy Bypass -File .test\campaign-rerun\run-logged-rerun.ps1`
2. Load `start-turn-123.agentwars` and enter the two commanders' keys.
3. Run at least 20 turns, then `node .test\campaign-rerun\summarize-campaign-log.cjs`.

Raids stored before the rerun keep their units until they end, so the change shows only after Northern America's current raids finish.

The change works when:

- After its current raids end, Northern America's raids hold at most half its lift share. `Select-String -Path debug.log -Pattern '"reason":"raid share"'` finds the limit stopping raids. Northern America is `opponent3` in this save.
- After its current raids end, the summary's `lift:` field for Northern America shows `no force` on few turns. `force too small` or a launch shows instead. The raid search logs `buildSeaLiftForce: no force` too, so judge the lift by the summary, not by those lines.
- At least one campaign lift launches for Northern America, so the summary shows `LAUNCHED`.
- Eastern Asia's raids are unchanged while its lift check says `too few units that cannot walk`.

---

## Success Definition

- While a campaign has at least 2 stranded ground units, a new sea raid, the engine's or the commander's, uses at most half the lift share, less the units already in raids.
- Campaign lifts and the campaign route search keep the whole share.
- `campaignLiftForSeat` and the raid search use one definition of stranded units.
- The prompt and docs state the rule.
- Every Phase Check passed. The user's full test run is still to come.

---

## Phase 0 Inventory

Static checks (build:main, lint, check:circular, naming:check) all passed. All six test files named in Phase 0 passed. Line counts before the change (non-empty lines): liftRules.ts 280, seaOperationCandidates.ts 496, operationCandidates.ts 225, campaignLiftLaunch.ts 268, seaOperationCandidates.test.ts 424, operationCandidates.test.ts 293, liftRules.test.ts 159.

## Defect Inventory

None. No phase failed.

## Completion Log

- **Phase Checks:** phases 1 to 5 passed the static checks and every named test. No new cycle. No baseline file changed.
- **Phase 1:** `liftShareFor`, `liftRaidRoom`, and `LIFT_RAID_SHARE_WHILE_STRANDED` added. The existing `liftGroundCap` assertions pass unchanged.
- **Phase 2:** `campaignStrandedUnits.ts` added with six tests. `campaignLiftForSeat` now calls `campaignLiftObjectiveBlock` and `campaignStrandedUnitIds`. Four imports it no longer used were removed (`cityHeldByPactPartner`, `campaignWaypoint`, `CAMPAIGN_REACH_LIMIT_STEPS`, `CAMPAIGN_LIFT_CANCEL_COOLDOWN_TURNS`). `campaignLiftLaunch.test.ts` passed with no edits.
- **Phase 3:** the three new cases (two in the sea test file, one in the operation menu test file) failed once with the raid limit disabled by hand and passed after it was restored. File sizes: seaOperationCandidates.ts 542 lines, seaOperationCandidates.test.ts 464, operationCandidates.test.ts 329.
- **Phase 4:** the prompt sentence is built into a `raidShareSentence` constant and appended to the lift paragraph only when operations are on. `doc/combat-rules-v3.md` left alone, as planned. The Room for campaign lifts paragraph was placed after the commander-cancel paragraph and before the closing prompt pointer, not directly after the Campaign lifts paragraph, so the lift launch paragraphs stay together. The Campaign lifts paragraph and the overland launch paragraph each gained a short pointer to it.
- **Phase 5:** no plan labels in the lines added or changed. `npm run rebuild:native:electron` ran last.
- **Not run, as instructed:** npm test, ui:smoke, doc:shots.
