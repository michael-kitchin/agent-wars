# Campaign Reach and Lift Window Execution Plan

**Audience:** A coding agent that runs this plan from start to finish without asking questions.

**Goal:** Release 3.10.1 with rules changes that end the late-match stalemate seen in the 3.10.0 test match, where two AI sides held about 235 hexes each for 100 turns:

1. **Lifts count the enemies near the target, not the whole enemy army.** A campaign lift counts enemy ground units that can reach the target within `CAMPAIGN_LIFT_REINFORCER_WINDOW_TURNS` (3) turns, or before the lift lands when that is sooner. Today it counts every unit that can arrive before the lift lands, which on the world map is most of the enemy's army. This applies to campaign lifts and to campaign sea-target choice only. Sea, air, and land raids keep today's rule.
2. **More sea targets are tested.** `CAMPAIGN_SEA_CITY_TEST_LIMIT` rises from 8 to 16, so a seat whose best-scored cities are too strongly held still finds one a lift can take.
3. **The engine's land target needs half the force.** The engine picks or keeps a city as a land target only when at least half the seat's ground units can walk to it (`CAMPAIGN_LAND_FORCE_SHARE`, 0.5). A city fewer can reach is a sea target and must pass the lift test. Two exceptions keep today's rule:
   - **The fallback.** When no city qualifies by half the force and no campaign lift can carry the force anywhere, the engine falls back to today's rule, so a side never loses its campaign for want of ships.
   - **The commander's target.** A city the commander names itself is judged by today's rule, as before.
4. **The posture advice uses the same half of the force** in place of 6 units.

**Shape:**

- Phase 0 records a baseline.
- Phase 1 adds the reinforcer window and raises the test limit.
- Phase 2 measures the engine's land reach from half the force, with the fallback, in the engine, the briefing, and the land rows of Operation Options.
- Phase 3 makes the posture advice use the same force.
- Phase 4 updates the prompt rule text.
- Phase 5 updates the docs, sets version 3.10.1, writes the release notes, runs the final checks, and hands off.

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
  - Do not edit other files, with two exceptions. You may remove an import that lint reports unused in a listed file. You may fix a file that no longer compiles only because a symbol this phase moves or renames changed its import path or its argument names.
  - Record every such file in the Completion Log.
- Find code by the quoted text or the symbol name, not by a line number. Line numbers in this plan were taken on 2026-12-05 and may have drifted.
- Keep each file's line endings as they are. The source files use CRLF.
- **Code blocks are sketches** unless marked **Exact**.
  - Write the real code from the file you just read. When a sketch and the file disagree, the file wins; record the difference in the Completion Log.
  - Copy text marked **Exact** character for character.
- **A moved function keeps its body.** When this plan moves a function, copy its body and its comment unchanged. Change only the import paths.

### House Rules for New Code

- **Comments (rule 04).** Every new or changed declaration, including new parameters and fields, gets an orienting comment in the house form: summary, Purpose (or Contract for an interface member), When to use, Expected outcome, Exceptions. Write specific text. Update the comment of every function whose behavior this plan changes.
- **Logging (rule 02).** A new exported function that only computes from its inputs logs with `logTrace`, as its neighbours `campaignLiftRequiredUnits` and `campaignApproachFor` do. A new exported function that reads state or does a search logs with `logDebug` when called, with counts and ids. A caught exception logs with `logError`.
- **Mutability (rule 13).** Use `const`, `readonly` parameter fields, `readonly` arrays, and `ReadonlyMap` for maps a caller must not change.
- **File size (rule 09).** No edited file may pass 600 lines because of this plan. `campaignLiftLaunch.test.ts` is at 541. If its new cases would take it past 600, see Phase 1, step 6.
- **No plan labels (rule 12).** Never copy a phase number, a decision label such as "L4", or any other label from this plan into code, comments, test names, docs, or release notes. Describe what the code does.
- **Reuse (rule 06).** Use the existing helpers this plan names. Do not copy a function body.

### Backup and Revert

Nothing is committed. Before each phase, copy every file the phase **edits** into a backup folder outside the repo. Set `$step` to the phase number and `$files` to that phase's **Edits** list.

```powershell
$step = '1'
$files = @('src/main/openRouter/campaignSeaConstants.ts')
$backup = Join-Path $env:TEMP "aw-campaign-reach\step-$step"
foreach ($f in $files) {
  $dest = Join-Path $backup $f
  New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
  Copy-Item $f $dest -Force
}
```

When a phase fixes a file outside its list, copy that file into the same backup folder before you edit it, and add it to `$files`.

To revert a phase, copy the backups back, then delete any file the phase **added** and the compiled copy of each added test under `dist` (`.js`, and `.js.map` if there is one).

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
- `check:circular` must print **no** new cycle. Phase 2 moves `forceLandSteps` out of `postureFit.ts` because `postureFit.ts` already imports `campaignObjectiveFlow.ts`; importing it back would make a cycle.
- A static check or a named test that already failed in Phase 0 is not yours to fix. A **new** failure is.
- Never refresh `scripts/circular-deps-baseline.json` or any other baseline file to make a check pass.
- **No test may call a real model.** Do not start the app.
- Record each Phase Check result in the Completion Log.

---

## Evidence

Taken on 2026-12-05 from the 3.10.0 match `f48ab253-77dc-4d8b-9e2a-202f46ef1b01` (four Gemini 3.5 Flash-Lite commanders on the global map, Eastern Asia and Northern America left after turn 23) and from a logged rerun of its turn-123 autosave to turn 143. The rerun kit is in `.test/campaign-rerun/`. Counts marked approximate were measured outside the game with grid hops over non-water hexes.

### The Stalemate

From turn 28 to 127 the two sides took 221 and 233 hexes from each other and ended where they started, at 237 and 234 hexes. Both sat at their infantry and armor caps with about 10,000 credits each.

### Campaign Lifts Never Sail

- In the rerun, Northern America's campaign lift check failed every turn: 7 times "force too small", asking for 148 to 171 units with 2 to 25 available, and 12 times "no force". Its whole ground force is about 100 units. Its last campaign lift in the original match launched on turn 61.
- `countObjectiveReinforcers` counts every enemy infantry and armor unit within `etaTurns` grid hops of the target, outside `LIFT_OBJECTIVE_CLEAR_RADIUS`. `etaTurns` is the muster turns plus the sailing turns plus one, usually 6 to 12.
- Land units move one world-map hex a turn, and armor up to two (from the stored march routes at turn 127), so the hop count is a fair arrival test. The flaw is assuming that every unit in range converges on one city. Eastern Asia's 116 ground units were within 10 hops of almost every city it held.
- At turn 127, city `8131bffffffffff` had 6 of Eastern Asia's 116 ground units within 2 hops, 16 within 3, 18 within 4, 99 within 6, and all 116 within 10.

Cities a 25% lift could take (overland `liftGroundShare`), counting enemy units within each window, without friendly units near the target (approximate):

| Turn | Side | Enemy cities | 2 turns | 3 turns | 4 turns | 6 turns | 10 turns |
|---|---|---|---|---|---|---|---|
| 90 | Northern America | 130 | 99 | 81 | 58 | 10 | 0 |
| 110 | Northern America | 131 | 109 | 93 | 75 | 43 | 6 |
| 127 | Northern America | 117 | 92 | 78 | 64 | 33 | 1 |
| 127 | Eastern Asia | 97 | 70 | 49 | 37 | 27 | 6 |

### How Deep the Sea Search Must Go

- **The search today.** `chooseCampaignSeaRoutes` route-tests the best-scored cities that are not land targets, at most `CAMPAIGN_SEA_CITY_TEST_LIMIT` (8). In the rerun, Northern America's search tested only 1 city a consult, because almost every enemy city counted as a land target. After Phase 2 it has about 117 sea candidates, so the limit will matter.
- **Lift capacity is small.** In the rerun, lift capacity was 2 to 25 and often 0, because raids hold ships. When it is below `OPERATION_MIN_GROUND_UNITS` the search does nothing.
- **Cost.** A tested city takes about 45 to 60 ms: in the rerun, searches that tested 8 cities took 315 to 483 ms. Raising the limit to 16 costs up to about 0.8 s per consult for a seat with many sea candidates.

Rank of the first feasible city, by score, with the 3-turn window (approximate):

| Lift capacity | Turn 90, NA | Turn 110, NA | Turn 127, NA | Turn 110, EA | Turn 127, EA |
|---|---|---|---|---|---|
| 4 | 10 | 7 | 6 | 21 | 26 |
| 8 | 1 | 1 | 6 | 21 | 26 |
| 12 | 1 | 1 | 6 | 21 | 24 |

A limit of 16 reaches a feasible city for Northern America in every sample. Eastern Asia walks to its targets, so it rarely needs a sea target.

### One Unit Decides the Land Target

- `resolveCampaignObjectiveForSeat` measures land steps from every ground unit at once, so a city one unit can walk to counts as a land target.
- At turn 90 Northern America had 67 of 68 ground units in the Americas, and Eastern Asia held no city there. Its one unit in Asia put 129 Asian cities within 12 land steps. At turn 127, 23 units in Asia did the same for 116 cities, with 52 units in the Americas.
- The campaign plan listed only 2 to 41 campaign units in the rerun, because the rest cannot walk to the staging hex. It massed 6 or more units only on turns 131 and 132.
- Under the half-force rule, at turns 90 and 127 Northern America has no land target. On a turn when it also has no lift capacity, it would have no campaign at all without the fallback.

### Eastern Asia Is Not Blocked

Eastern Asia's whole army can walk to its targets, so its lift check reports "too few units that cannot walk", which is correct. It reached the assault phase four times in the rerun and took 18 targets after turn 24 in the original match. Its frequent retargeting is a non-goal.

### Map Sizes

The world map has 842 hexes, and regional maps have 257 to 352 (`doc/region-summary-1.md`). Phase 2 runs one land-step search per candidate city, at most 30 steps deep. That is a small cost on every map.

---

## Questions Settled With the User

| Question | Answer |
|---|---|
| How long a reinforcer window for lifts? | 3 turns, or the lift's arrival when that is sooner. |
| Does the window apply to raids? | No. Campaign lifts and campaign sea-target choice only. |
| What share of the force makes a land target? | Half. |
| Version? | 3.10.1, with release notes. |
| How should more sea targets be found? | Raise `CAMPAIGN_SEA_CITY_TEST_LIMIT`. The plan uses 16, from the Evidence. |
| Should the posture advice use the same force? | Yes. |

---

## Non-Goals

- Sea, air, and land raids. `seaOperationCandidates.ts`, `airOperationCandidates.ts`, and `landOperationCandidates.ts` keep passing the full `etaTurns` to `countObjectiveReinforcers`. Land rows change only in how reach is measured (Phase 2).
- `countObjectiveReinforcers` itself does not change.
- Raids holding the ships a campaign lift needs.
- `CAMPAIGN_LIFT_FORCE_RATIO`, `CAMPAIGN_MAX_LAND_STEPS`, `CAMPAIGN_REACH_LIMIT_STEPS`, and every other existing constant except `CAMPAIGN_SEA_CITY_TEST_LIMIT` keep their values.
- The commander's own target: `applyCampaignTargetH3` keeps its reach check, its drop reasons, and its keep rule.
- Retarget churn, the one-turn wait for a new target after a capture, and which posture a commander picks.
- Agreements left open after a knockout, and campaign entries left for knocked-out seats (seen in the same match).
- The save format. `EXPECTED_USER_VERSION` stays 26.
- The README test count. The user updates it after the full test run.
- Do not edit anything under `.spec/completed/`, release notes of versions before 3.10.1, or the historical documents named in `AGENTS.md`.

---

## Locked Decisions

### L1. The Reinforcer Window

- `src/main/openRouter/campaignSeaConstants.ts` gains `export const CAMPAIGN_LIFT_REINFORCER_WINDOW_TURNS = 3;`.
- `src/main/openRouter/campaignSeaRules.ts` gains a pure function. It logs with `logTrace`.

```ts
export function campaignLiftReinforcerTurns(etaTurns: number): number {
  return Math.min(etaTurns, CAMPAIGN_LIFT_REINFORCER_WINDOW_TURNS);
}
```

- Exactly two places pass it on:
  - `chooseCampaignSeaRoutes` calls `args.reinforcersFor(city.h3Index, campaignLiftReinforcerTurns(route.seaSteps - CAMPAIGN_SEA_STEP_PENALTY + 1))`.
  - `campaignLiftForSeat` calls `countObjectiveReinforcers({ state, seatId, cityH3: objective.targetH3, etaTurns: campaignLiftReinforcerTurns(etaTurns) })`. Its `etaTurns` local stays as it is.
- `campaignLiftRequiredUnits` does not change.

### L2. The Sea Search Limit

`CAMPAIGN_SEA_CITY_TEST_LIMIT` becomes 16. Its comment says the limit is sized so that a seat whose best-scored cities are too strongly held for a lift still reaches one it can take. Nothing else in the search changes.

### L3. The Half-Force Measure

`src/main/openRouter/campaignTargetSelection.ts` gains these exports:

- **`CAMPAIGN_LAND_FORCE_SHARE = 0.5`.**
- **`campaignLandForce(groundUnitCount: number): number`**, logging with `logTrace` and returning `Math.ceil(groundUnitCount * CAMPAIGN_LAND_FORCE_SHARE)`. That is 0 for 0 units, 1 for 1, and 38 for 75.
- **`forceLandSteps`**, moved here from `postureFit.ts` unchanged, body and comment. `postureFit.ts` and `postureFit.test.ts` import it from here. Moving it adds no log call.
- **`forceLandStepsByCity(args)`**, a pure function logging with `logTrace` (`cityCount`, `force`, `reached`):

```ts
export function forceLandStepsByCity(args: {
  readonly cityH3s: readonly string[];
  readonly unitHexes: readonly string[];
  readonly landStepsFromCity: (cityH3: string) => ReadonlyMap<string, number>;
  readonly force: number;
}): ReadonlyMap<string, number> {
  // For each city: the steps of every unit hex found in landStepsFromCity(city), one entry per unit
  // (stacked units repeat), then forceLandSteps({ distances, force }). Set the city only when that is not null.
}
```

The parameter object's type is inline, as its neighbours' are. Give each field the orienting comment rule 04 asks for. The distance runs outward from the city, as the posture advice already measures reach from an enemy home.

`campaignObjectiveFlow.ts` gains **`campaignForceLandStepsByCity(inputs, landMass, cityH3s, landStepsFromForce)`**. It logs one `logDebug('campaignObjectiveFlow campaignForceLandStepsByCity', { cityCount, measured, reached, force })`, and passes to `forceLandStepsByCity`:

- only the cities whose `landStepsFromForce` value is at most `CAMPAIGN_REACH_LIMIT_STEPS`, since no other city can be within reach of half the force;
- `unitHexes` set to the ground units' hexes;
- `landStepsFromCity` set to `(city) => campaignLandSteps(inputs, landMass, [city])`;
- `force` set to `campaignLandForce(inputs.groundUnits.length)`.

### L4. The Engine's Reach and the Fallback

`resolveCampaignObjective` takes a new argument, `forceLandStepsByCity: ReadonlyMap<string, number>`, beside `landStepsFromForce`. At its start it chooses one **reach map** for the engine:

```ts
const choices = args.cities.filter((city) => city.h3Index !== args.skip?.targetH3 && city.heldByPactPartner !== true);
const forceChoice = chooseCampaignTarget(choices, args.forceLandStepsByCity, args.seaStepsByH3);
const engineReach = forceChoice === null ? args.landStepsFromForce : args.forceLandStepsByCity;
```

- `forceChoice === null` means no city half the force can walk to within `CAMPAIGN_MAX_LAND_STEPS`, and no sea route. That is the fallback: the engine measures from the nearest unit, as today.
- The reach steps of the stored target come from `engineReach` when `stored.source === 'engine'`, and from `landStepsFromForce` when it is `'commander'`. They feed `landReachable`, `liftHoldsSeaTarget`, and the kept objective's `campaignApproachFor`.
- A new target is `chooseCampaignTarget(choices, engineReach, args.seaStepsByH3)`. Reuse `forceChoice` when `engineReach` is `forceLandStepsByCity`. Its approach is `campaignApproachFor({ landSteps: engineReach.get(targetH3), seaSteps })`.
- `chooseStagingHex` keeps `landStepsFromForce` everywhere.
- The debug log's `steps` reads the same map the decision used. Add `fallback: forceChoice === null` to that log.
- The function's Expected outcome comment describes the reach map, the fallback, and the commander exception.

The other callers:

| Where | Today | After |
|---|---|---|
| `resolveCampaignObjectiveForSeat`: steps passed to `campaignSkipFor` | `landStepsFromForce` | `forceLandStepsByCity` for an engine target, `landStepsFromForce` for a commander target |
| `chooseCampaignSeaRoutes` candidate filter | field `landStepsFromForce` | field renamed `forceLandStepsByCity` |
| `campaignSeaRoutesForState` port list | `landStepsFromForce` | unchanged; the function gains a `forceLandStepsByCity` argument for the candidate filter |
| `applyCampaignTargetH3` | `landStepsFromForce` | unchanged; it passes `landStepsFromForce` as `forceLandStepsByCity` to `campaignSeaRoutesForState`, so its routes are the same as today |
| `listLandOperationCandidates` filter, sort, and `etaTurns` | `steps` | `campaignForceLandStepsByCity` over `inputs.cities`; when no city qualifies that way, `steps` as today |
| `listLandOperationCandidates` staging | `steps` | unchanged |

`buildCampaignPlan` and the lift launch still measure each unit from the waypoint. Units that cannot walk to a land target are still lifted when a lift is feasible.

### L5. Exact Text

- **Briefing Approach bullet** (`briefingSectionsCampaign.ts`), **Exact**:
  `` `- Approach: by sea. Fewer than half your ground units can reach ${target} by land, so the engine sails the campaign there in campaign lifts. Active Operations shows the lift.` ``
  This is true for engine and commander sea targets alike.
- **Campaign rule paragraph** (`campaignRuleText.ts`), in the sixth paragraph:
  - replace `` `A city your ground units cannot reach within ${CAMPAIGN_MAX_LAND_STEPS} land steps` `` with **Exact** `` `A city that fewer than half your ground units can reach within ${CAMPAIGN_MAX_LAND_STEPS} land steps` ``;
  - replace `and those that can reach it first,` with **Exact** `` `and those that can reach it within ${CAMPAIGN_LIFT_REINFORCER_WINDOW_TURNS} turns or before the lift lands, whichever is sooner,` ``.
- **Posture fit paragraph** (`postureRuleText.ts`): replace `a real force of your ground units` with **Exact** `half your ground units`.
- The campaign target paragraph (`The engine keeps your target until ...`) and the drop reasons in `campaignTargetOverride.ts` describe the commander's target, which keeps today's rule. Leave them as they are.

### L6. Posture Advice Uses the Same Force

In `buildPostureFitReport`, `const landForce = Math.min(CAMPAIGN_ASSAULT_MIN_UNITS, marching.length);` becomes `const landForce = campaignLandForce(marching.length);`. Nothing else in `postureFit.ts` changes. The Fit line text already prints `landForce`.

### L7. Version and Release Notes

The version is 3.10.1 (`npm version 3.10.1 --no-git-tag-version`). The release notes follow `doc/releasing.md`. The What's in text is in Phase 5, **Exact**.

---

## Phase 0 — Baseline

### Steps

1. `npm run rebuild:native:node`.
2. Run the Phase Check static commands and record each result.
3. Run every test file named in Phases 1 to 4 under **Tests to Run**, and record which pass. A test that already fails is recorded in the Phase 0 Inventory and is not yours to fix.
4. Record the line counts of `campaignLiftLaunch.test.ts`, `campaignTargetSelection.ts`, `campaignObjectiveFlow.ts`, `campaignSeaRules.ts`, and `campaignObjectiveResolution.test.ts`.

### Verification

The Phase 0 Inventory lists each static check and each named test with its result, and the line counts.

---

## Phase 1 — The Reinforcer Window and the Search Limit

**Edits:** `src/main/openRouter/campaignSeaConstants.ts`, `src/main/openRouter/campaignSeaRules.ts`, `src/main/operations/campaignLiftLaunch.ts`, `src/main/openRouter/campaignSeaRules.test.ts`, `src/main/operations/campaignLiftLaunch.test.ts`

**Adds (only if step 6 needs it):** `src/main/testSupport/campaignLiftTestFixtures.ts`

### Steps

1. Add `CAMPAIGN_LIFT_REINFORCER_WINDOW_TURNS` (L1) after `CAMPAIGN_LIFT_FORCE_RATIO`. Its comment says the window keeps a lift from waiting for the enemy's whole army, and that raids do not use it.
2. Set `CAMPAIGN_SEA_CITY_TEST_LIMIT` to 16 and update its comment (L2).
3. Add `campaignLiftReinforcerTurns` (L1) beside `campaignLiftRequiredUnits`.
4. In `chooseCampaignSeaRoutes`, pass the capped turns to `reinforcersFor` (L1), and update the function's comment.
5. In `campaignLiftForSeat`, pass the capped turns to `countObjectiveReinforcers` (L1), and update the function's comment.
6. **Write the tests below.** In `campaignLiftLaunch.test.ts`, use the file's own helpers (`arrange`, `storeObjective`, `placeDefenders`, `setTurn`, `storedLifts`). Pick hexes at a given ring with `gridDisk` from `h3-js`, which the file already imports.
   - If the file would pass 600 lines, move those helpers and the constants they use, unchanged, into `src/main/testSupport/campaignLiftTestFixtures.ts`, exported, and import them in the test file.
   - Record the move.

### Tests to Write

- `campaignSeaRules.test.ts`: **The window caps the arrival turns.** A city whose route arrives in 10 turns keeps its route when `reinforcersFor` returns a small count for 3 turns and a count above the lift capacity for 10. The test records the turns `reinforcersFor` was asked for, and none is above 3.
- `campaignLiftLaunch.test.ts`:
  - **Enemies beyond the window do not block a lift.** Enemy ground units 4 or more hexes from the target, enough to block the lift under the old rule, leave the lift to launch.
  - **Enemies inside the window still count.** The same units 3 hexes from the target block it. Check that the fixture's lift arrives in at least 3 turns. If it does not, use a ring the arrival time still covers, and record the ring you used.

Remove or update any existing case that asserts the uncapped arrival turns, and record it.

### Tests to Run

`openRouter/campaignSeaRules.test`, `openRouter/campaignSeaFlow.test`, `operations/campaignLiftLaunch.test`, `operations/operationTurnFlow.test`.

### Verification

The Phase Check passes.

---

## Phase 2 — The Engine's Land Reach From Half the Force

**Edits:**

- Code: `src/main/openRouter/campaignTargetSelection.ts`, `src/main/openRouter/postureFit.ts`, `src/main/openRouter/campaignObjectiveFlow.ts`, `src/main/openRouter/campaignObjectiveResolution.ts`, `src/main/openRouter/campaignSeaRules.ts`, `src/main/openRouter/campaignSeaFlow.ts`, `src/main/openRouter/campaignTargetOverride.ts`, `src/main/operations/landOperationCandidates.ts`, `src/main/openRouter/briefingSectionsCampaign.ts`
- Tests: `src/main/openRouter/campaignTargetSelection.test.ts`, `src/main/openRouter/postureFit.test.ts`, `src/main/openRouter/campaignObjectiveResolution.test.ts`, `src/main/openRouter/campaignSeaRules.test.ts`, `src/main/openRouter/campaignSeaFlow.test.ts`, `src/main/operations/landOperationCandidates.test.ts`, `src/main/openRouter/briefingSectionsCampaign.test.ts`, and `src/main/openRouter/campaignRules.test.ts` only if it no longer compiles

### Steps

1. **Move `forceLandSteps`** to `campaignTargetSelection.ts` (L3) and import it in `postureFit.ts`. Move its test case from `postureFit.test.ts` to `campaignTargetSelection.test.ts` unchanged.
2. **Add the measure.** Add `CAMPAIGN_LAND_FORCE_SHARE`, `campaignLandForce`, and `forceLandStepsByCity` (L3).
3. **Add the flow helper.** Add `campaignForceLandStepsByCity` to `campaignObjectiveFlow.ts` (L3).
4. **Change the resolution.** Add the `forceLandStepsByCity` argument and the reach map to `resolveCampaignObjective` (L4).
5. **Rename the route field.** In `CampaignSeaRouteArgs`, rename `landStepsFromForce` to `forceLandStepsByCity`, and update its comment and the candidate filter in `chooseCampaignSeaRoutes`.
6. **Thread the map through the sea routes.** `campaignSeaRoutesForState` gains a `forceLandStepsByCity` argument and passes it to `chooseCampaignSeaRoutes`. Its port list keeps `landStepsFromForce`.
7. **Compute it once per consult.** In `resolveCampaignObjectiveForSeat`, compute `forceLandStepsByCity` over `inputs.cities` right after `landStepsFromForce`. Pick the `campaignSkipFor` steps by the stored target's source (L4), and pass the map to `campaignSeaRoutesForState` and `resolveCampaignObjective`.
8. **The commander's target.** In `applyCampaignTargetH3`, pass `landStepsFromForce` as the new `forceLandStepsByCity` argument of `campaignSeaRoutesForState` (L4). Change nothing else in that file.
9. **Land rows.** In `listLandOperationCandidates`:
   - Compute `campaignForceLandStepsByCity(inputs, args.landMass, inputs.cities.map((city) => city.h3Index), steps)`.
   - Use it for the filter, the sort, and `etaTurns`.
   - When it leaves no city, use `steps` as today (L4). Staging keeps `steps`.
   - Update the function's comment.
10. **Briefing text.** Use the L5 Approach bullet in `briefingSectionsCampaign.ts`.
11. **Existing tests.**
    - Where an existing test passes one land-step map to `resolveCampaignObjective` or builds `CampaignSeaRouteArgs`, pass the same map as `forceLandStepsByCity`, so the case keeps its meaning.
    - Update the asserted Approach bullet to the L5 text.

### Tests to Write

- `campaignTargetSelection.test.ts`:
  - **The force size.** `campaignLandForce` gives 0, 1, and 38 for 0, 1, and 75 units.
  - **A city's steps come from half the force.** `forceLandStepsByCity` gives each city the steps of its force-th nearest unit, counting stacked units, and leaves out a city that fewer than the force can reach.
- `campaignObjectiveResolution.test.ts`:
  - **A straggler does not make a land target.** With one city half the force can reach and a better-scored city only one unit can reach, the first is chosen.
  - **A sea route wins over a straggler city.** A city only one unit of six can walk to, with a feasible sea route, is chosen with `approach: 'sea'`.
  - **The fallback keeps a campaign.** With no city half the force can reach and no sea route, the city one unit can walk to is chosen, as today.
  - **A stored engine target follows the force.** A stored engine land target that half the force can no longer reach within `CAMPAIGN_REACH_LIMIT_STEPS` is replaced when another city qualifies.
  - **A stored commander target keeps today's rule.** The same stored target with `source: 'commander'` is kept.
- `landOperationCandidates.test.ts`:
  - **Rows follow half the force.** A city only one unit of the force can walk to is not listed when a city half the force can reach is.
  - **Rows fall back.** When no city qualifies by half the force, the rows are the same as today's.

### Tests to Run

`openRouter/campaignTargetSelection.test`, `openRouter/postureFit.test`, `openRouter/campaignObjectiveResolution.test`, `openRouter/campaignObjectiveFlow.test`, `openRouter/campaignRules.test`, `openRouter/campaignSeaRules.test`, `openRouter/campaignSeaFlow.test`, `openRouter/campaignTargetOverride.test`, `openRouter/briefingSectionsCampaign.test`, `operations/landOperationCandidates.test`, `operations/operationCommandsLand.test`, `operations/campaignLiftLaunch.test`, `operations/operationTurnFlow.test`.

### Verification

The Phase Check passes, and `check:circular` shows no new cycle. `campaignTargetOverride.test` should pass without changes. If an `operationCommandsLand.test` assertion about the listed land rows must change, the change must follow from the half-force rule for land rows. Record it; any other change there is a defect.

---

## Phase 3 — Posture Advice Uses the Same Force

**Edits:** `src/main/openRouter/postureFit.ts`, `src/main/openRouter/postureFit.test.ts`

### Steps

1. Apply L6. Remove the `CAMPAIGN_ASSAULT_MIN_UNITS` import if lint reports it unused.
2. Update the comment of `buildPostureFitReport` where it describes the force.
3. **Existing tests.** Update each expected Fit line whose force count changes. The new count is `Math.ceil(n / 2)` of that case's ground units not aboard. Record each changed expectation.

### Tests to Write

`postureFit.test.ts`: **Six units near is no longer enough.** A home that 6 of 20 ground units can reach within 4 land steps, with the other 14 more than `CAMPAIGN_REACH_LIMIT_STEPS` away, is not near by land.

### Tests to Run

`openRouter/postureFit.test`, `openRouter/briefingSectionsPosture.test`.

### Verification

The Phase Check passes.

---

## Phase 4 — Prompt Rule Text

**Edits:** `src/main/openRouter/promptSpec/campaignRuleText.ts`, `src/main/openRouter/promptSpec/postureRuleText.ts`, `src/main/openRouter/promptSpec/campaignRuleText.test.ts`, `src/main/openRouter/promptContracts.test.ts`, `src/main/openRouter/promptSpec/coachingText.test.ts`

### Steps

1. Apply the L5 rule-text replacements. Import `CAMPAIGN_LIFT_REINFORCER_WINDOW_TURNS` in `campaignRuleText.ts`.
2. Update every assertion in the three test files that quotes a replaced sentence to the new text. Change only those assertions.

### Tests to Run

`openRouter/promptSpec/campaignRuleText.test`, `openRouter/promptContracts.test`, `openRouter/promptSpec/coachingText.test`.

### Verification

The Phase Check passes. A search of `src/main` for `can reach it first`, `a real force of your ground units`, and `No ground unit of yours can reach` finds nothing. `no ground unit of yours can reach` (lower case, the commander's drop reasons) remains.

---

## Phase 5 — Docs, Version 3.10.1, Final Checks, and Hand-Off

**Edits:**

- Docs: `doc/hybrid-ai.md`, `doc/README.md`, `doc/ai-commander-prompts/strategic-prompt.md`, `doc/ai-commander-prompts/example-strategic-prompt.md`, `doc/ai-commander-prompts/information-decision-model.md` (only if it states the old reach rule), `doc/how-to-play.md`
- Release: `README.md`, `package.json`, `package-lock.json`

**Adds:** `doc/release-notes/v3.10.1.md`

### Steps

1. **`hybrid-ai.md`, Campaign section.** Say the following, naming the symbols:
   - **Distance.** The engine measures a city's land steps from the force-th nearest ground unit, where the force is `campaignLandForce` (half the ground units, rounded up, `CAMPAIGN_LAND_FORCE_SHARE`), measured outward from the city (`forceLandStepsByCity`, `campaignForceLandStepsByCity`).
   - **The fallback.** When no city qualifies that way and no sea route exists, `resolveCampaignObjective` falls back to the nearest unit.
   - **The commander exception.** A commander's stored target and `applyCampaignTargetH3` use the nearest unit.
   - **Staging and ports** use the nearest unit.
   - **The search limit.** `CAMPAIGN_SEA_CITY_TEST_LIMIT` is now 16.
   - **Reinforcers.** Campaign routes and campaign lifts count reinforcers within `campaignLiftReinforcerTurns` of the arrival, at most `CAMPAIGN_LIFT_REINFORCER_WINDOW_TURNS` (3). Raids use the full arrival time.
   - **Land rows** follow half the force and fall back the same way. Naming a land city keeps the nearest-unit check.
2. **`hybrid-ai.md`, Posture section.** The Fit line's force is `campaignLandForce` of the ground units not aboard, in place of the smaller of `CAMPAIGN_ASSAULT_MIN_UNITS` and that count.
3. **`doc/README.md`, engine constants paragraphs.**
   - Add `CAMPAIGN_LAND_FORCE_SHARE` to the `campaignTargetSelection.ts` list and `CAMPAIGN_LIFT_REINFORCER_WINDOW_TURNS` to the `campaignSeaConstants.ts` list.
   - The posture fit "measures reach with `CAMPAIGN_LAND_FORCE_SHARE`, `CAMPAIGN_MAX_LAND_STEPS`, and `CAMPAIGN_REACH_LIMIT_STEPS`".
4. **`strategic-prompt.md`.** Update the Approach bullet quote (L5) and the Fit-line force description (L6).
5. **`example-strategic-prompt.md`.**
   - Replace the changed rule sentences with the L5 text.
   - Update the example Fit line's force count to `Math.ceil(n / 2)` of the example roster's ground units not aboard, and record the count you used. If the roster does not show it, leave the line and record that.
6. **`information-decision-model.md`.** Change any sentence that states the one-unit reach rule for the engine's target. Leave it alone otherwise.
7. **`how-to-play.md`, Campaigns and postures bullet.** Replace `When they can't march there, the game gathers them at a port` with **Exact** `When fewer than half of them can march there, the game gathers them at a port`.
8. **Search `doc/`.** Leave out `doc/release-notes/` and the historical documents. Search for `can reach it first`, `a real force`, `No ground unit of yours can reach`, `smaller of \`CAMPAIGN_ASSAULT_MIN_UNITS\``, and `CAMPAIGN_SEA_CITY_TEST_LIMIT\` (8)`. Fix each hit that describes the changed rules.
9. **Set the version.** `npm version 3.10.1 --no-git-tag-version`.
10. **Release notes.** Copy `doc/release-notes/v3.10.0.md` to `v3.10.1.md` and follow `doc/releasing.md` step 2. In the copy:
    - **Downloads and first launch.** Change every `3.10.0` to `3.10.1`.
    - **Saves.** Change `A save from 2.12.0 through 3.9.0 still opens.` to `A save from 2.12.0 through 3.10.0 still opens.` Change `will not load in 3.10.0` to `will not load in 3.10.1`, and `as 3.10.0 ships it` to `as 3.10.1 ships it`. Leave the rest of Before you play as it is.
    - **What's in.** Rename `## What's in 3.10.0` to `## What's in 3.10.1` and replace its bullets with these, **Exact**:

      ```markdown
      - **Campaigns use the whole army.** An AI commander's campaign now picks a city to march on only when at least half its ground units can walk there. A city that fewer can reach is a target by sea, and the engine first checks that a campaign lift could take it. Before, one unit that could walk to a city was enough, so a small force abroad could tie the campaign to a city the main army could never reach. When no city qualifies either way, the campaign keeps the old rule, so a side whose ships are busy still has one. A city a commander names itself is judged as before.
      - **Campaign lifts sail again.** A campaign lift now counts the enemy units that could reach its target within 3 turns, or before it lands if that is sooner. Before, it counted every enemy unit that could arrive before it landed, often ten turns or more on the world map, which meant almost the enemy's whole army, so late in a match lifts almost never sailed. The engine also considers up to 16 cities across the sea, up from 8. Raids keep their own rule.
      - **Posture advice to match.** The Posture section now measures how far half your ground units are from each enemy's home, the same force a campaign needs, in place of 6 units.
      - **Prompts follow the rules.** The campaign and posture rules and the briefing's campaign lines say the same.
      ```

    - **Earlier 3.x releases.** Add 3.10.0's What's in section as a new top block, `<summary><strong>3.10.0</strong></summary>`, with its subheadings one level deeper. Move the fourth top-level block (3.8.1) to the top of the More block, and change the More summary to `More releases (3.8.1 to 3.0.0)`. Keep the blank lines `releasing.md` requires, and keep the file under 125,000 characters.
11. **`README.md`.**
    - Change the executable names under Play it and the version under Status to 3.10.1.
    - Add at the top of the Releases After 2.5.0 list, **Exact**: `- **3.10.1** lets an AI campaign march on a city only when half its ground units can walk there, so a side whose army is across the sea campaigns by sea, and counts only enemy units within 3 turns of the target when deciding whether a campaign lift can sail.`
    - Leave the test count.
12. **`doc/README.md`.**
    - Change the shipping version to **3.10.1**.
    - Add above the 3.10.0 paragraph, **Exact**: `Release **3.10.1** lets an AI campaign march on a city only when half its ground units can walk there, so a side whose army is across the sea campaigns by sea, and counts only enemy units within 3 turns of the target when deciding whether a campaign lift can sail.`
13. **Final checks.** Run the Phase Check static commands. Then run every test file named in Phases 1 to 4 once more.
14. **Rebuild for the app.** `npm run rebuild:native:electron`, last.
15. **Hand-off.** Tell the user, in the Completion Log and the final message:
    - which docs changed;
    - that the README test count needs the number from their full `npm test` run;
    - how to validate the change in a match (see Validation by the User).

### Verification

The Phase Check passes and every named test passes. `package.json` reads 3.10.1. A search of the changed code and docs for this plan's phase and decision labels finds none.

---

## Validation by the User

After the full test run, rerun the 3.10.0 match from turn 123 with the kit in `.test/campaign-rerun/`:

1. `powershell -ExecutionPolicy Bypass -File .test\campaign-rerun\run-logged-rerun.ps1`
2. Load `start-turn-123.agentwars` and enter the two commanders' keys.
3. Run at least 15 turns, then `node .test\campaign-rerun\summarize-campaign-log.cjs`.

The change works when:

- Northern America has a campaign target on every turn.
- On turns its lift capacity allows, its target is a sea target, shown with staging `-` in the summary.
- At least one campaign lift launches for Northern America, so the summary shows `LAUNCHED`.

Raids still hold ships, so some turns may fall back to a land target. In `debug.log`, the time between `campaignSeaFlow campaignSeaRoutesForState` and the next `campaignSeaRules chooseCampaignSeaRoutes` line should stay near or under 1 s.

---

## Success Definition

- Campaign lifts and campaign sea-target choice count reinforcers within at most 3 turns. Raids are unchanged.
- The sea search tests up to 16 cities.
- The engine picks or keeps a land target only when half the seat's ground units can walk to it, except under the fallback, and the commander's own target keeps today's rule.
- Land rows follow the same rule and fallback.
- The posture advice measures reach with the same force.
- The prompt, briefing, and docs state the new rules, and no doc states the old ones.
- Version 3.10.1 with its release notes.
- Every Phase Check passed. The user's full test run is still to come.

---

## Phase 0 Inventory

Static checks (build:main, lint, check:circular, naming:check) all passed. Every test file named in Phases 1 to 4 passed. Line counts: campaignLiftLaunch.test.ts 541, campaignTargetSelection.ts 318, campaignObjectiveFlow.ts 338, campaignSeaRules.ts 521, campaignObjectiveResolution.test.ts 251.

## Defect Inventory

None. No phase failed.

## Completion Log

- **Phase Checks:** phases 1 to 5 passed the static checks and every named test. No new cycle. No baseline file changed.
- **Phase 1:** the lift test file grew to 589 lines, so the helpers stayed in place. The far-ring test was confirmed to fail with the cap removed and pass with it. The ring used for the near case is the window's own size (3). The existing sea-limit case now sizes its strong cities from CAMPAIGN_SEA_CITY_TEST_LIMIT.
- **Phase 2:** campaignRules.test.ts no longer compiled, so its local resolve wrapper now passes the same map as forceLandStepsByCity. campaignSeaFlow.test.ts builds the force map with campaignForceLandStepsByCity. The resolution test helper takes an optional force map and ground hexes. Land rows: when a city is named, the force map still applies; the fallback is judged over all cities. Existing landOperationCandidates and operationCommandsLand cases passed unchanged.
- **Phase 3:** no existing posture test builds a report, so no Fit expectation changed. A seeded-match test was added.
- **Phase 4:** no existing assertion quoted a replaced sentence, so one assertion was added to campaignRuleText.test.ts.
- **Phase 5:** information-decision-model.md states no one-unit rule and was left alone. The example prompt's Fit line (6 of your ground units) was left because the roster does not show the unit total. The label search found only the existing Phase wording in doc/README.md.
- **Not run, as instructed:** npm test, ui:smoke, doc:shots.
