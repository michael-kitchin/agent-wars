# Operation Stalls Execution Plan

**Audience:** A coding agent that runs this plan from start to finish without asking questions.

**Goal:** Fix three faults the 3.10.1 lift-room match showed in AI sea and air operations, and one endgame fault the same match showed in campaign targeting.

1. **A sea raid sails for a landing its ship can never enter.** Landing checks let a ship end on any land seaport. The order pathfinder blocks every hex another side's unit stands on, so a land-seaport landing ringed by enemy units is unreachable. The raid then sits in transit, its slot held, until the 20-turn transit timeout.
2. **An air operation (and, by the same rule, a sea muster) marches infantry to a hex they cannot walk into.** The muster search measures land steps outward from the muster hex. A land unit may step out of a hex that is at least `STRATEGIC_LAND_MAX_WATER_PCT` (85%) water but never into one, so the march fails every turn until the muster times out.
3. **A unit the commander takes out of an operation stays listed in it until the next advance.** When that unit dies in between, the operation reports `lost` where `abandoned` is right.
4. **A two-sided endgame never reaches the last enemy's home.** Late in the match only two sides were left. Each side's engine campaign target was a city outside the other's home, because no home city was within the engine's campaign reach. A side is knocked out only through its home, or by losing every city it holds, so neither side was moving toward a win.

The fixes:

- **Landings and return ports the ship can reach.** A new `arrivalSailTurns` on `LiftTerrain` measures the route to a land-seaport hex while avoiding every other side's unit, as the order pathfinder does. Landing and return-port choices use it.
- **A muster land units can enter.** A new `landUnitCanEnterHex`. When the muster hex fails it, only units already standing there count.
- **A sail stall rule.** When a transit's ships have not moved for `SEA_SAIL_STALL_TURNS` (3) turns, the operation picks another landing once. On a second stall it turns back. A return whose ships have not moved for that long ends as abandoned. Its cargo is unloaded where each ship stands when unloading is legal there, so the troops do not stay stuck aboard.
- **Release when the reply is applied.** After a strategic reply's orders are stored, every sea operation of that seat drops the units and ships whose stored order is no longer the operation's.
- **Campaign toward the last enemy's home.** In a Deathmatch with one active enemy left, when no home city of that enemy is in campaign reach, the engine targets the reachable city nearest that home, so the campaign advances in stages. When a home city is in reach, the usual score decides, as today. A stored target is kept or replaced exactly as today.
- **A Last enemy line for the commander.** The Campaign Objective section tells the commander that only knocking out the last enemy wins, that a city outside its home helps only as a step toward it, and how far a named target may be.

No version change and no release notes. The user releases this later with other changes.

**Shape:**

- Phase 0 records a baseline.
- Phase 1 adds `landUnitCanEnterHex` and applies it to air and sea musters.
- Phase 2 adds `arrivalSailTurns` and uses it for landings and return ports.
- Phase 3 moves the return phase into its own file, with no change in behavior.
- Phase 4 adds the sail stall rule.
- Phase 5 adds the release on reply.
- Phase 6 adds the last-enemy target choice.
- Phase 7 adds the Last enemy bullet to the Campaign Objective section.
- Phase 8 updates the docs.
- Phase 9 runs the final checks and hands off.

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
- Keep each file's line endings as they are. The source files use CRLF. If your edit tool cannot match multi-line CRLF text, make the edit with a small Node script that reads the file, replaces the text, and writes it back with `\r\n` line endings.
- **Code blocks are sketches** unless marked **Exact**.
  - Write the real code from the file you just read. When a sketch and the file disagree, the file wins; record the difference in the Completion Log.
  - Copy text marked **Exact** character for character.
- **Moved code keeps its behavior.** When this plan moves lines into another file, copy them unchanged. The existing tests must pass without edits.

### House Rules for New Code

- **Comments (rule 04).** Every new or changed declaration, including new parameters, interface members, and constants, gets an orienting comment in the house form: summary, Purpose (or Contract for an interface member), When to use, Expected outcome, Exceptions. Write specific text. Update the comment of every function whose behavior this plan changes. Copy the style of the neighbouring comments in the same file.
- **Logging (rule 02).** A new function in `src/main` that only computes from its inputs logs with `logTrace`. One that reads or writes the database logs with `logDebug`, with counts and ids. A caught exception logs with `logError`. Files under `src/shared` do not import the logger; follow that.
- **Mutability (rule 13).** Use `const`, `readonly` parameter fields, `readonly` arrays, and `ReadonlySet` for sets a caller must not change.
- **Arguments (rule 10).** A new function with more than two inputs takes one `args` object.
- **File size (rule 09).** No edited file may pass 600 lines. Check with `(Get-Content <file> | Measure-Object -Line).Lines` after each phase that edits a file this plan names as close to the limit: `seaOperationAdvance.ts` (510 before this plan), `requestOrdersApplyParsed.ts` (575), `operationMemory.ts` (516), `seaOperationCandidates.ts` (553).
- **No plan labels (rule 12).** Never copy a phase number, a decision label such as "L2", or any other label from this plan into code, comments, test names, or docs. Describe what the code does.
- **Reuse (rule 06).** Use the helpers this plan names. Do not copy a function body; move it or call it.

### Backup and Revert

Nothing is committed. Before each phase, copy every file the phase **edits** into a backup folder outside the repo. Set `$step` to the phase number and `$files` to that phase's **Edits** list.

```powershell
$step = '1'
$files = @('src/shared/landTraversalStrategic.ts', 'src/shared/landTraversalStrategic.test.ts')
$backup = Join-Path $env:TEMP "aw-operation-stalls\step-$step"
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

- **Naming.** If `naming:check` rejects a name, rename the new symbol or file; never edit the naming rules. Record a rename in the Completion Log and use the new name in every later phase.
- **Tests.** Then run every test file the phase lists under **Tests to Run**, and no others, with `node dist/main/<path>.test.js` (or `node dist/shared/<path>.test.js` for a file under `src/shared`). All must pass.
- `check:circular` must print **no** new cycle. `seaOperationStall.ts` and `seaOperationReturn.ts` must not import `seaOperationAdvance.ts`, because `seaOperationAdvance.ts` imports them.
- `briefingSectionsCampaign.ts` must not import `campaignPactPartners.ts` or `campaignLastEnemyTarget.ts`, because `campaignPactPartners.ts` imports `briefingSectionsCampaign.ts` and `campaignLastEnemyTarget.ts` imports `campaignPactPartners.ts`.
- A static check or a named test that already failed in Phase 0 is not yours to fix. A **new** failure is.
- Never refresh `scripts/circular-deps-baseline.json` or any other baseline file to make a check pass.
- **No test may call a real model.** Do not start the app.
- Record each Phase Check result in the Completion Log.

---

## Evidence

All from `debug.log` and the save of the 3.10.1 match started on 2026-12-05. The seats were opponent = Northern America, opponent2 = South America, opponent3 = Eastern Asia, opponent4 = Western Europe.

### A Landing the Ship Cannot Enter

- Raid `opponent-op25` (Northern America) loaded 4 infantry onto ship `a1-n22` at its port `8148bffffffffff` and entered transit on turn 27, for objective `812cbffffffffff`, an inland city of Eastern Asia.
- Its landing was `812dbffffffffff`: land terrain, 3 seaports, held by Eastern Asia. `liftTerrain.landingHexes` accepts it because `navalMayOccupyHex` (`src/shared/navalStrategicEdges.ts`) lets a ship enter every land seaport, whoever holds it, and `sailTurns` ignores units.
- Every turn from 28 on, the ship's march was refused: `pathfinding executePlanRouteWithSession: no path {"unitId":"a1-n22", ... "blockedEnemyCount":30, ... "hint":" Destination is land; naval units cannot move onto pure land. ..."}`. The order pathfinder (`buildBlockedEnemySetForUnit` in `src/main/tools/pathfindingRouteResolution.ts`) blocks every hex another side's unit stands on, except the origin and the destination. The only water ways into `812dbffffffffff` are `813f7ffffffffff` (16 Eastern Asia units) and `812d3ffffffffff` (1 unit). For a land-seaport destination `resolveNavalStrategicRoutePath` has no water fallback, so the route fails. The hint text is misleading; the destination is a legal seaport.
- The step stayed `transit-sail` with 0 actions and `cargoAboard: 4` while the ship sat in its home port. Transit only gives up at `OPERATION_TRANSIT_TIMEOUT_TURNS` (20).

### A Muster Land Units Cannot Enter

- Air operation `opponent-op11` (Northern America) mustered at airport `811abffffffffff`. Infantry `a1-i12` and `a1-i13` at `81263ffffffffff` failed their march there on every turn from 11 to 20 with `No path found (destination may be on a different land mass)`.
- `811abffffffffff` is 88.6% water in `data/generated/terrain_res1_landmass.json`, at or above `STRATEGIC_LAND_MAX_WATER_PCT` (85). `canLandUnitTraverseEdge` refuses any step **into** such a hex and allows a step **out** of it.
- `listAirOperationCandidates` measures `getLandStepDistances` outward from the air unit's hex. A replay with the shipped land-mass data: from the airport, the infantry hex is 4 steps away; from the infantry hex, the airport is unreachable.
- The edge rule's only one-way part is the water test on the destination; the shared-id test is symmetric. So a muster reached outward is reachable inward exactly when the muster hex passes the water test, or the unit already stands on it.
- `forceAtPort` in `seaOperationCandidates.ts` measures from the port the same way. The match has 14 seaport or airport hexes that are at least 85% water and still carry land-mass ids, so a sea muster can hit the same fault.

### A Unit the Commander Took Out

- Campaign lift `opponent-op20` launched on turn 20 with infantry `a1-i46`, `a1-i49`, `a1-i50`, `a1-i51` standing on muster `8158bffffffffff`, each given a defend there.
- In the turn-21 consult the commander's reply gave those four explicit moves to `8158fffffffffff`. `moveDefendPostsToExplicitMoveDestinations` (`src/main/openRouter/requestOrdersApplyParsed.ts`) moved their defend posts there. Under the operation rules, any other stored order takes a unit out of the operation, but that is only checked at the next advance.
- Turn 21 resolved; `a1-i46` and `a1-i49` disappear from the log after that move. At the turn-22 advance `a1-i50` and `a1-i51` were released, the other two were missing, and `emptyMusterOutcome` returned `lost` with reason `muster-empty`.
- `lost` and `abandoned` differ only in logs. The fault is that the operation still listed units the commander had already taken.

### A Campaign That Never Reaches the Last Enemy's Home

From the save at turn 103 of the same match:

- Only Northern America (opponent: 288 hexes, 1315 urban cells, 127 units) and Eastern Asia (opponent3: 172 hexes, 1039 urban cells, 114 units) were still active.
- Northern America held about 5.5% of Eastern Asia's home urban cells. Since turn 60 it had taken 36 hexes inside that home, and Eastern Asia had retaken 25. A knockout needs the other sides to hold `GLOBAL_HOME_CONTROL_WIN_MIN_URBAN_SHARE` (80%) of the home's city cells, or the side to hold no city.
- The stored engine targets were `81bcfffffffffff` (southern Africa) for Northern America and `8160bffffffffff` (India) for Eastern Asia. Neither is in the other side's home.
- `chooseCampaignTarget` (`src/main/openRouter/campaignTargetSelection.ts`) only considers cities within `CAMPAIGN_MAX_LAND_STEPS` (12) land steps or `CAMPAIGN_MAX_SEA_STEPS` (16) sea steps. No home city was in that reach, so `CAMPAIGN_ENEMY_HOME_WEIGHT` never applied. A kept target stays until it is taken, and the next pick is again whatever scores best nearby, not what leads toward the home.
- Nothing in the prompt tells the commander that, with one enemy left, a city outside its home does not bring a win nearer. A target the commander names may be up to `CAMPAIGN_REACH_LIMIT_STEPS` (30) land steps away, or `CAMPAIGN_SEA_REACH_LIMIT_STEPS` (30) steps by sea (`applyCampaignTargetOverride`).

---

## Questions Settled With the User

- **Landing fix:** keep enemy-held seaports as landings, but accept one only when the ship can reach it while avoiding other sides' units.
- **Transit stall:** yes. Pick another landing once. On the second stall, turn the ships back home rather than ending at sea, so the cargo is unloaded at a home port.
- **Return stall:** yes. A return whose ships do not move ends as abandoned. Cargo is unloaded where each ship stands when that hex allows unloading. Otherwise it stays aboard.
- **Scope:** fix the same faults at the two sibling call sites as well. Sea muster ports get the walk-in check, and return ports get the arrival route check.
- **Commander's orders:** the commander wins. A unit the commander's reply re-orders leaves the operation when the reply is applied.
- **Version:** no version change and no release notes.
- **Endgame:** the user asked for both remedies: the engine campaigns toward the last enemy's home in stages, and the prompt tells the commander that only its home wins.
- **Endgame scope:** every Deathmatch with one active enemy left, two-sided matches included.
- **Home city in reach:** the usual score decides, with the existing home weight. The engine does not limit the pick to home cities.
- **A stored target outside the home:** kept or replaced exactly as today: until it is taken, stops being an enemy city, or falls out of reach. The rule only changes how a new target is picked.

## Non-Goals

- No change to the order pathfinder, to `navalMayOccupyHex`, or to the misleading hint text in `navalMovementMessages.ts`.
- No stall rule for air operations. Their transit already times out after `OPERATION_AIR_TRANSIT_TIMEOUT_TURNS` (6).
- No release-on-reply for air operations. Air releases happen only in muster, and an emptied air muster already ends as `abandoned` (`infantry-missing`).
- No change to the prompt or the briefing text apart from the Last enemy bullet. The commander's rule ("any other order takes a unit out") is unchanged; only its timing is.
- No change to `OPERATION_TRANSIT_TIMEOUT_TURNS` or the other timeouts.
- No change to commander targets. The last-enemy rule changes only what the engine picks, and a stored commander target is kept as before.
- No change to when a stored target is kept or replaced.
- No change to the campaign reach limits, the score, the weights, or the sea route test slots (`CAMPAIGN_SEA_CITY_TEST_LIMIT`).
- No last-enemy rule under Most city hexes at turn limit, where cities held anywhere count toward the win.

## Accepted Consequences

- `arrivalSailTurns` blocks every unit of every other side in the operation snapshot, which includes units the seat has not seen. The order pathfinder may see fewer under fog. The check can therefore refuse a landing the pathfinder would accept, never the reverse.
- A raid that stalls in transit now turns back after at most two stalls (about 7 turns) instead of 20.
- A return that cannot move, on a hex where unloading is not legal, ends with its cargo still aboard. Only the commander can free those troops: the engine's sea search skips a ship that carries cargo (`freeShips` in `seaOperationCandidates.ts`), and embarked troops count against the lift share. Choosing return ports by `arrivalSailTurns` makes this rare.
- An operation the reply empties ends as `abandoned` at the next advance, not at once.
- The last-enemy rule also applies to every two-sided Deathmatch from turn 1, since there is only one enemy. It changes a pick only when no home city is in reach and some enemy city outside the home is.
- With a home city in reach, the usual score still decides, so a large nearby city outside the home can win the pick over a far home city.
- A stored target outside the home is kept until it is taken or falls out of reach, as today. In the turn-103 match each side first finishes its present target (southern Africa, India), and staging starts with the next pick.
- A stage city is chosen only among cities whose reach was measured. A city across the sea counts only when the sea route search tested it, and that search ranks cities by score, not by distance to the home.
- The stage is the reachable city with the fewest grid hops to any hex of the home (`computeGridDistanceWithPathFallbackPure`), not the shortest land or sea route. It may lie across water from the home.

## Locked Decisions

### L1. Entering a Muster

Add to `src/shared/landTraversalStrategic.ts`, after `landUnitCanOccupyHex`. **Exact** body:

```ts
export function landUnitCanEnterHex(h3: string, data: LandMassByH3): boolean {
  const record = data.get(h3);
  if (!record) return false;
  return record.waterPct < STRATEGIC_LAND_MAX_WATER_PCT && landUnitCanOccupyHex(h3, data);
}
```

Its comment says: a land unit can step into this hex from a neighbour that shares its land mass; it is the inward test `canLandUnitTraverseEdge` applies to the destination; use it for a hex units must march into; false for a hex missing from `data`.

- **Air musters.** In `listAirOperationCandidates`, before the infantry filter: `const musterEnterable = landUnitCanEnterHex(air.h3Index, args.landMass);`. The filter's `steps.has(unit.h3Index)` becomes `steps.has(unit.h3Index) && (musterEnterable || unit.h3Index === air.h3Index)`.
- **Sea musters.** In `forceAtPort` (`seaOperationCandidates.ts`): `const portEnterable = landUnitCanEnterHex(args.port, args.landMass);`. The `ordered` filter becomes `steps.has(unit.h3Index) && (portEnterable || unit.h3Index === args.port)`.
- **Reuse.** In `postureFit.ts`, `landUnitCanOccupyHex(h3, landMass) && (landMass.get(h3)?.waterPct ?? 100) < STRATEGIC_LAND_MAX_WATER_PCT` becomes `landUnitCanEnterHex(h3, landMass)`. The two are the same test. Remove imports lint then reports unused.

### L2. Arrival Routes

Add to `LiftTerrain` in `src/main/operations/liftTerrain.ts` a member `arrivalSailTurns: (fromH3: string, toH3: string) => number | null`, placed after `sailTurns` in both the interface and the returned object.

- **Contract:** zero when the hexes are equal. When `toH3` is a land seaport (`isLandSeaportHex` on the naval lookup's attributes), the naval estimate of a route that avoids every hex where a unit of another side stands, except `fromH3` and `toH3`. Otherwise the same as `sailTurns`. Null when no route exists. It counts in `routeChecks` exactly once per unequal call, like `sailTurns`.
- **Why only land seaports:** for a water or coastal destination, the order pathfinder falls back to the nearest reachable water hex, so a blocked route does not strand the ship. For a land-seaport destination it has no fallback.

Sketch inside `buildLiftTerrain`, after `sailTurns`:

```ts
const otherSideHexes: ReadonlySet<string> = new Set(
  args.state.units.filter((unit) => unit.player !== args.seatId).map((unit) => unit.h3Index),
);
const arrivalSailTurns = (fromH3: string, toH3: string): number | null => {
  if (fromH3 === toH3) return 0;
  const attrs = lookup(toH3);
  if (!attrs || !isLandSeaportHex(attrs)) return sailTurns(fromH3, toH3);
  routeCheckCount += 1;
  const blocked = new Set(otherSideHexes);
  blocked.delete(fromH3);
  blocked.delete(toH3);
  const found = getNavalStrategicDistanceAndTurns({
    originH3: fromH3,
    destinationH3: toH3,
    lookup,
    movementBudget: getMovementBudget('naval'),
    blocked,
  });
  return found?.estimatedTurns ?? null;
};
```

`isLandSeaportHex` comes from `src/shared/navalStrategicEdges.ts`. Check how `liftTerrain.ts` already imports from the naval modules and import it the same way.

Every choice of **where a ship must end** uses `arrivalSailTurns` in place of `sailTurns`:

- `chooseLandingAmong` in `operationTurnFlow.ts`;
- `chooseReturnPort` in `operationTurnFlow.ts` (its `sail` line);
- the landing loop at the end of `listSeaOperationCandidates` (`args.terrain.sailTurns(force.port, hex)`);
- the landing `sail` reduction in `campaignLiftForSeat` (`campaignLiftLaunch.ts`, `terrain.sailTurns(force.port, landing)`);
- `campaignSeaFlow.ts`, which passes `sailTurns: terrain.sailTurns` to `chooseCampaignSeaRoutes`; pass `terrain.arrivalSailTurns` instead. That argument is only used for port-to-landing sails (`bestRouteForCity` in `campaignSeaRules.ts`); update the `sailTurns` member comment of `CampaignSeaRouteArgs` to say it is the arrival measure.

Ship-to-port sailing in `forceAtPort` (`args.terrain.sailTurns(ship.h3Index, args.port)`) stays on `sailTurns`: a muster port is the seat's own and its units march there by land.

### L3. Sail Stall

**New type** in `src/shared/operationTypes.ts`, before `Operation`:

```ts
export interface SailWatch {
  readonly shipHexKey: string;   // every remaining ship as `<id>@<hex>`, sorted, joined with ','
  readonly sinceTurn: number;    // planning turn on which the ships were first seen at those hexes
}
```

**New optional members** of `Operation`, after `minGroundUnits`:

- `sailWatch?: SailWatch`: where the ships stood and since when, during `transit` or `return`. Absent in other phases and on rows stored by an earlier version.
- `landingRepicked?: boolean`: true once a stalled transit has picked another landing. Absent means false.

**Parsing** in `parseOperation` (`src/main/gameDb/operationMemory.ts`): add a private `parseSailWatch(value: unknown): SailWatch | undefined`. It returns the watch only for a plain object whose `shipHexKey` is a non-empty string and whose `sinceTurn` is an integer, and `undefined` otherwise. **An invalid watch is left out; it does not drop the operation**, because the watch only restarts. Copy `landingRepicked` only when it is exactly `true`. Update `parseOperation`'s comment.

**Constant** in `src/main/operations/operationRules.ts`, after `OPERATION_TRANSIT_TIMEOUT_TURNS`:

```ts
export const SEA_SAIL_STALL_TURNS = 3;
```

Comment: turns a transit's or a return's ships may stand on the same hexes before the operation reacts; the transit picks another landing once and then turns back; the return ends as abandoned.

**New file** `src/main/operations/seaOperationStall.ts`, pure, importing only types, `compareCodeUnits`, `logTrace`, and `SEA_SAIL_STALL_TURNS`:

```ts
export function shipHexKey(carrierIds: readonly string[], unitHexById: ReadonlyMap<string, string>): string {
  return carrierIds.map((shipId) => `${shipId}@${unitHexById.get(shipId) ?? ''}`).sort(compareCodeUnits).join(',');
}

export function watchSail(args: {
  readonly operation: Operation;
  readonly facts: OperationFacts;
  readonly carrierIds: readonly string[];
}): { readonly watch: SailWatch; readonly stalled: boolean } {
  const key = shipHexKey(args.carrierIds, args.facts.unitHexById);
  const prior = args.operation.sailWatch;
  const watch = prior !== undefined && prior.shipHexKey === key ? prior : { shipHexKey: key, sinceTurn: args.facts.turnNumber };
  const stalled = args.facts.turnNumber - watch.sinceTurn >= SEA_SAIL_STALL_TURNS;
  logTrace('seaOperationStall watchSail', { id: args.operation.id, key, sinceTurn: watch.sinceTurn, stalled });
  return { watch, stalled };
}
```

With `SEA_SAIL_STALL_TURNS` at 3: ships first seen on turn T and still there on turn T + 3 are stalled.

**`continueOperation`** (`seaOperationStepHelpers.ts`) gains two optional patch fields:

- `sailWatch?: SailWatch | null`: a watch to store, or null to remove it.
- `landingRepicked?: boolean`.

Rules: when `patch.phase !== operation.phase`, both stored values are dropped unless the patch supplies them. An omitted field otherwise keeps the stored value. `sailWatch: null` removes it. Write the result without the keys when they are absent, so a row with no watch reads back unchanged:

```ts
const phaseChanged = patch.phase !== operation.phase;
const { sailWatch: priorWatch, landingRepicked: priorRepicked, ...rest } = operation;
const sailWatch = patch.sailWatch === undefined ? (phaseChanged ? undefined : priorWatch) : (patch.sailWatch ?? undefined);
const landingRepicked = patch.landingRepicked ?? (phaseChanged ? undefined : priorRepicked);
return {
  ...rest,
  unitIds: patch.unitIds,
  carrierIds: patch.carrierIds,
  phase: patch.phase,
  phaseTurn: patch.phaseTurn,
  landingH3: patch.landingH3 !== undefined ? patch.landingH3 : operation.landingH3,
  musterH3: patch.musterH3 ?? operation.musterH3,
  ...(sailWatch === undefined ? {} : { sailWatch }),
  ...(landingRepicked === true ? { landingRepicked: true } : {}),
};
```

**Landing choice with an exclusion.** `OperationFacts.chooseLanding` becomes `(fromH3: string, excludeH3?: string) => string | null`. `chooseLandingAmong` in `operationTurnFlow.ts` takes `excludeH3?: string` and skips that hex. Update both comments. The fixture `chooseLanding: () => BEACH` in `src/main/testSupport/seaOperationTestFixtures.ts` still type-checks and stays as is.

**Transit** (`advanceTransit` in `seaOperationAdvance.ts`), after `const unloaded = unloadAtLanding(...)` and its all-unloaded `assault` branch, replace the final `transit-sail` return with:

```ts
const landedThisTick = unloaded.carrierIds.length < carrierIds.length;
const sail = landedThisTick ? null : watchSail({ operation, facts, carrierIds: unloaded.carrierIds });
if (sail !== null && sail.stalled) {
  return stalledTransit({ operation, facts, unitIds, carrierIds: unloaded.carrierIds, releasedIds });
}
return {
  next: continueOperation(operation, {
    unitIds,
    carrierIds: unloaded.carrierIds,
    phase: 'transit',
    phaseTurn: operation.phaseTurn,
    sailWatch: sail?.watch ?? null,
  }),
  actions: unloaded.actions,
  releasedIds,
  outcome: 'running',
  reason: 'transit-sail',
};
```

New private `stalledTransit(args)` in `seaOperationAdvance.ts`:

1. `fromHex` is the hex of the first ship in `args.carrierIds`, or `operation.musterH3` when it has none.
2. When `operation.landingRepicked !== true` and `operation.landingH3 !== null`, call `facts.chooseLanding(fromHex, operation.landingH3)`. When that returns a hex, return a running step: `next` is `continueOperation(operation, { unitIds, carrierIds, phase: 'transit', phaseTurn: operation.phaseTurn, landingH3: <new hex>, sailWatch: null, landingRepicked: true })`, actions are one `march` per ship to the new hex, `releasedIds` passed through, reason **Exact** `transit-relanding`.
3. Otherwise turn back, as the timeout branch does: `turnSeaOperationBack(continueOperation(operation, { unitIds, carrierIds, phase: operation.phase, phaseTurn: operation.phaseTurn }), facts)`, returned with `releasedIds` passed through and reason **Exact** `transit-stalled`.

Comment: a transit whose ships stood still for `SEA_SAIL_STALL_TURNS` tries one other landing, then turns back; turning back rather than ending at sea brings the cargo home, and a return that cannot move ends under the return stall rule.

**Unload check in the facts.** `OperationFacts` (`operationStepTypes.ts`) gains a required member `unloadLegalAt: (h3Index: string) => boolean`. Contract: true when cargo may be put ashore on that hex. It is the same test as `LiftTerrain.debarkLegal`. Used only by a stalled return. `buildOperationFacts` sets `unloadLegalAt: (h3Index) => terrain.debarkLegal(h3Index)`. The two hand-built facts objects get a default of `() => false`, which keeps every existing test's behavior:

- the `facts` fixture in `src/main/testSupport/seaOperationTestFixtures.ts`;
- the facts object in `src/main/operations/airOperationAdvance.test.ts`, the one with `chooseReturnPort: () => null`.

Search for `chooseReturnPort:` again before you edit. Any other object that builds `OperationFacts` needs the member too.

**Return** (`advanceReturn`, in `seaOperationReturn.ts` after Phase 3), after the `return-home` branch:

```ts
const arrivedThisTick = unloaded.carrierIds.length < carrierIds.length;
const sail = arrivedThisTick ? null : watchSail({ operation, facts, carrierIds: unloaded.carrierIds });
if (sail !== null && sail.stalled) {
  return ended('abandoned', 'return-stalled', stuckReturnActions(facts, unloaded.unitIds, unloaded.carrierIds), releasedIds);
}
```

New private `stuckReturnActions(facts, unitIds, carrierIds)` in `seaOperationReturn.ts`. For each ship, in the order given:

1. Find the ship's hex in `facts.unitHexById`. When it is missing, add `cancelOrder` for the ship and go on.
2. When `facts.unloadLegalAt(hex)` is true, add an `unload` and then a `defend` at that hex for each unit in `unitIds` that `facts.carrierByCargoId` names as aboard that ship. Use the same order as `unloadAtHome`.
3. Add a `defend` for the ship at its hex. That replaces the march home that kept failing.

Its comment says that a stalled return frees its troops where unloading is legal, and that otherwise they stay aboard for the commander, because the engine's sea search skips a ship that carries cargo.

The running `return-sail` step passes `sailWatch: sail?.watch ?? null` to `continueOperation`. Reason **Exact** `return-stalled`.

Update `advanceReturn`'s comment so it no longer says "There is no timeout". It now says that a return whose ships do not move for `SEA_SAIL_STALL_TURNS` ends as abandoned, and that each ship unloads its cargo where it stands when that is legal.

### L4. Release on Reply

In `seaOperationAdvance.ts`:

- `remainingForce(operation, facts)` gains a third parameter `honorLaunchTick: boolean`. The skip becomes `const claimedThisTurn = honorLaunchTick && operation.launchedTurn === facts.turnNumber;`. `advanceSeaOperation` passes `true`. Update the comment.
- New export:

```ts
export function seaOperationReleasedIds(operation: Operation, facts: OperationFacts): readonly string[] {
  const released = remainingForce(operation, facts, false).releasedIds;
  logTrace('seaOperationAdvance seaOperationReleasedIds', { id: operation.id, releasedCount: released.length });
  return released;
}
```

Comment: the units and ships whose stored order is not one this phase assigns, plus the cargo of a released ship, with no launch-tick exception, because a reply's orders come after the launch's orders; use it once a reply's orders are stored.

**New file** `src/main/operations/operationReplyRelease.ts`:

```ts
const configOps = { getOne: dbGetOne, run: dbRun };

export function releaseUnitsTheReplyTook(args: {
  readonly state: GameStateSnapshot;
  readonly seatId: AiSeatId;
  readonly coordinates: KnockoutCoordinates;
}): number {
  try {
    const stored = readOperations(configOps).get(args.seatId) ?? [];
    let releasedCount = 0;
    const next = stored.map((operation) => {
      if (operation.method !== 'sea') return operation;
      const facts = buildOperationFacts({ state: args.state, seatId: args.seatId, operation, coordinates: args.coordinates });
      if (facts === null) return operation;
      const released = new Set(seaOperationReleasedIds(operation, facts));
      if (released.size === 0) return operation;
      releasedCount += released.size;
      logDebug('operationReplyRelease released', { seatId: args.seatId, id: operation.id, releasedIds: [...released] });
      return {
        ...operation,
        unitIds: operation.unitIds.filter((unitId) => !released.has(unitId)),
        carrierIds: operation.carrierIds.filter((shipId) => !released.has(shipId)),
      };
    });
    if (releasedCount > 0) writeOperationsForSeat(configOps, args.seatId, next);
    logDebug('operationReplyRelease releaseUnitsTheReplyTook', { seatId: args.seatId, operationCount: stored.length, releasedCount });
    return releasedCount;
  } catch (err) {
    logError('operationReplyRelease: could not release units the reply took', { seatId: args.seatId }, err);
    return 0;
  }
}
```

Take each import from where `operationCommands.ts` takes it: `readOperations` and `writeOperationsForSeat` from `../gameDb/operationMemory`, `dbGetOne` and `dbRun` from `../gameDb`, `buildOperationFacts` from `./operationTurnFlow`. `operationCommands.ts` already imports `buildOperationFacts`, so `requestOrdersApplyParsed.ts` gains no new cycle.

An operation left with no ground unit stays stored. The next advance ends it as `abandoned`, because the released units are no longer named in it.

**Hook** in `applyParsedRequestOrders` (`src/main/openRouter/requestOrdersApplyParsed.ts`), right after the `const defendPostsMoved = ...` statement, so it runs after the operation commands, the standing-order expansion, and the defend-post moves:

```ts
if (flags.ordersEnabled && !tacticalBattle) {
  releaseUnitsTheReplyTook({ state: planState, seatId, coordinates: { latLngByH3, resolveToH3 } });
}
```

`planState` is the state `applyOperationCommands` already receives. Add a one-line `//` comment above the block that says a unit this reply re-ordered leaves its sea operation now, not at the next advance.

### L5. Docs

- `doc/hybrid-ai.md`:
  - the air operation paragraph ("An air operation stores one air unit ..."): infantry counts only when it can walk into the airport; an airport hex at least `STRATEGIC_LAND_MAX_WATER_PCT` (85%) water takes only infantry already on it (`landUnitCanEnterHex`).
  - the sea force: in the paragraph that describes how the sea search picks its muster port and force, the same rule for the port (`forceAtPort`). Search the file for `buildSeaLiftForce` or `muster port` to find it.
  - landing choice: a landing or return port that is a land seaport counts only when the ships can reach it avoiding every other side's unit, as the order pathfinder does (`arrivalSailTurns`). Put this in the `transit` paragraph's neighbourhood or wherever the file first describes landing hexes.
  - `transit`: add the stall rule with `SEA_SAIL_STALL_TURNS` (3) and the reasons `transit-relanding` and `transit-stalled`.
  - `return`: replace "Return has no timeout, and it does not end while a ship still carries cargo." with the stall rule and `return-stalled`. Say that each ship unloads its cargo where it stands when that hex allows unloading, and otherwise the cargo stays aboard for the commander.
  - the commander release: in the paragraph about cancels or the muster-empty sentence, add that a strategic reply's orders take units out of a sea operation when the reply is applied (`releaseUnitsTheReplyTook`), so an operation the commander emptied ends as abandoned.
- `doc/README.md`: add `SEA_SAIL_STALL_TURNS` to the sea operation constants list, after `OPERATION_TRANSIT_TIMEOUT_TURNS`.
- `doc/combat-rules-v3.md`, the paragraph that starts "When a strategic turn becomes ready, after fog refresh ...": after "After that tick, a standing order that is not the one the operation assigned releases that unit.", add one sentence: a strategic reply's own orders release those units as soon as the reply is applied. The README says to update §9 of this file when a listed constant changes; read §9, and add `SEA_SAIL_STALL_TURNS` there only if §9 lists the other transit timeouts.
- Leave `doc/ai-commander-prompts/` alone apart from the Last enemy bullet, which L7 lists.
- For the last-enemy rule, L6 and L7 list the doc edits.

### L6. Last-Enemy Target

**Reach helper.** In `campaignTargetSelection.ts`, move the reach test out of `chooseCampaignTarget` into an exported helper, with no change in behavior. `chooseCampaignTarget` calls it.

```ts
export function campaignReachSteps(args: {
  readonly city: CampaignCity;
  readonly landStepsFromForce: ReadonlyMap<string, number>;
  readonly seaStepsByH3?: ReadonlyMap<string, number>;
}): number | undefined {
  const landSteps = args.landStepsFromForce.get(args.city.h3Index);
  const seaSteps = args.seaStepsByH3?.get(args.city.h3Index);
  const steps =
    landSteps !== undefined && landSteps <= CAMPAIGN_MAX_LAND_STEPS
      ? landSteps
      : seaSteps !== undefined && seaSteps <= CAMPAIGN_MAX_SEA_STEPS
        ? seaSteps
        : undefined;
  logTrace('campaignTargetSelection campaignReachSteps', { h3Index: args.city.h3Index, steps: steps ?? null });
  return steps;
}
```

Comment: the distance a city counts at when the engine picks a target: its land steps within `CAMPAIGN_MAX_LAND_STEPS`, otherwise its sea steps within `CAMPAIGN_MAX_SEA_STEPS`, otherwise undefined, meaning out of reach.

**New file** `src/main/openRouter/campaignLastEnemyTarget.ts`, with a header comment in the style of `campaignTargetSelection.ts`: with one active enemy left in a Deathmatch, only its home leads to a win, so the engine campaigns toward that home.

```ts
export function lastEnemyHomeHexesForState(state: GameStateSnapshot, seatId: string): readonly string[] | null {
  const enemySeatIds = [...activeOtherSeatIds(state, seatId)];
  const enemySeatId = enemySeatIds.length === 1 ? enemySeatIds[0]! : null;
  const home =
    state.victory?.rule === 'most_city_hexes_at_turn_limit' || enemySeatId === null
      ? []
      : (state.homeRegionHexesBySeat?.[enemySeatId] ?? []);
  logTrace('campaignLastEnemyTarget lastEnemyHomeHexesForState', { seatId, enemySeatId, homeHexCount: home.length });
  return home.length > 0 ? home : null;
}
```

Comment: the home hexes of the one active enemy left; null under the city-hex rule, with more than one active enemy, or when that enemy's home is not known. Take `state.victory?.rule` the way `consultPromptParts.ts` reads it for `turnLimitVictory`. Import `activeOtherSeatIds` from `./campaignPactPartners`.

```ts
function hopsToHome(args: { readonly h3Index: string; readonly homeHexes: readonly string[]; readonly hopDistance: HopDistance }): number | null {
  let best: number | null = null;
  for (const homeH3 of args.homeHexes) {
    const hops = args.hopDistance(args.h3Index, homeH3);
    if (hops !== null && (best === null || hops < best)) best = hops;
  }
  return best;
}

export function lastEnemyHomeCityInReach(args: {
  readonly cities: readonly CampaignCity[];
  readonly landStepsFromForce: ReadonlyMap<string, number>;
  readonly seaStepsByH3: ReadonlyMap<string, number>;
  readonly lastEnemyHomeHexes: readonly string[] | null;
}): boolean {
  const inReach =
    args.lastEnemyHomeHexes !== null &&
    args.cities.some(
      (city) =>
        city.inEnemyHome &&
        campaignReachSteps({ city, landStepsFromForce: args.landStepsFromForce, seaStepsByH3: args.seaStepsByH3 }) !== undefined
    );
  logTrace('campaignLastEnemyTarget lastEnemyHomeCityInReach', { cityCount: args.cities.length, inReach });
  return inReach;
}

export function chooseLastEnemyCampaignTarget(args: {
  readonly cities: readonly CampaignCity[];
  readonly landStepsFromForce: ReadonlyMap<string, number>;
  readonly seaStepsByH3: ReadonlyMap<string, number>;
  readonly lastEnemyHomeHexes: readonly string[] | null;
  readonly hopDistance: HopDistance;
}): string | null {
  if (args.lastEnemyHomeHexes === null || lastEnemyHomeCityInReach(args)) {
    return chooseCampaignTarget(args.cities, args.landStepsFromForce, args.seaStepsByH3);
  }
  let best: { readonly city: CampaignCity; readonly steps: number; readonly hops: number } | null = null;
  for (const city of args.cities) {
    const steps = campaignReachSteps({ city, landStepsFromForce: args.landStepsFromForce, seaStepsByH3: args.seaStepsByH3 });
    if (steps === undefined) continue;
    const hops = hopsToHome({ h3Index: city.h3Index, homeHexes: args.lastEnemyHomeHexes, hopDistance: args.hopDistance });
    if (hops === null) continue;
    const better =
      best === null ||
      hops < best.hops ||
      (hops === best.hops &&
        (campaignScoreBeats(city, steps, best.city, best.steps) ||
          (!campaignScoreBeats(best.city, best.steps, city, steps) &&
            (steps < best.steps || (steps === best.steps && city.h3Index < best.city.h3Index)))));
    if (better) best = { city, steps, hops };
  }
  logTrace('campaignLastEnemyTarget chooseLastEnemyCampaignTarget', { chosen: best?.city.h3Index ?? null, hops: best?.hops ?? null });
  return best?.city.h3Index ?? null;
}
```

Comments:

- `hopsToHome`: the fewest grid hops from a city to any hex of the home; null when no hex can be measured.
- `lastEnemyHomeCityInReach`: true when the rule is on and some candidate city in the enemy's home is within the engine's reach. With one active enemy, `inEnemyHome` marks exactly that enemy's home (`knownCampaignCities`).
- `chooseLastEnemyCampaignTarget`: with no last enemy, or with a home city in reach, the usual `chooseCampaignTarget` over every city, so the score and its home weight decide. Otherwise the reachable city with the fewest hops to the home; ties go to the higher score (`campaignScoreBeats`), then fewer steps, then the lower H3 index. Null when no city is in reach.

`HopDistance` comes from `./campaignRules`. `campaignReachSteps`, `campaignScoreBeats`, `chooseCampaignTarget`, and `CampaignCity` come from `./campaignTargetSelection`.

**In `resolveCampaignObjective`** (`campaignObjectiveResolution.ts`):

- New optional argument `lastEnemyHomeHexes?: readonly string[] | null`, with an interface member comment. Contract: from `lastEnemyHomeHexesForState`. Absent or null leaves the choice exactly as before. Optional, so the existing tests compile unchanged.
- `const lastEnemyHomeHexes = args.lastEnemyHomeHexes ?? null;`
- A commented local `pick` that takes a reach map and returns `chooseLastEnemyCampaignTarget({ cities: choices, landStepsFromForce: reach, seaStepsByH3: args.seaStepsByH3, lastEnemyHomeHexes, hopDistance: args.hopDistance })`. Both existing `chooseCampaignTarget` calls become `pick(...)` with the same reach map they pass today, so the fallback to `landStepsFromForce` works as before.
- Do not add a reason to replace the stored target. The `if` that decides whether to keep it stays as it is.
- Update the function comment: with one active enemy left (`lastEnemyHomeHexes`), a new engine target comes from `chooseLastEnemyCampaignTarget`. Keeping or replacing a stored target is unchanged. Add `lastEnemy: lastEnemyHomeHexes !== null` to the closing `logDebug`.

**In `resolveCampaignObjectiveForSeat`** (`campaignObjectiveFlow.ts`): pass `lastEnemyHomeHexes: lastEnemyHomeHexesForState(state, seatId)` to `resolveCampaignObjective`. Update its comment if it lists what the resolution receives.

### L7. Last Enemy Bullet

In `briefingSectionsCampaign.ts`:

- Move the active-enemy set that `campaignTargetHolderSeatId` builds into a private helper `activeEnemySeatIdsOf(state: GameStateSnapshot): ReadonlySet<string>` (roster rows other than `briefingOwnSeatId(state)` with no out turn), with a comment. `campaignTargetHolderSeatId` calls it, with no change in behavior. Do not import `activeOtherSeatIds`: see the Phase Check note on cycles.
- New private `lastEnemyBullet(state: GameStateSnapshot): string | null`, with a comment. It returns null when `state.victory?.rule === 'most_city_hexes_at_turn_limit'`, when `activeEnemySeatIdsOf(state)` does not hold exactly one seat, or when that seat's roster row has no `homeRegion`. Otherwise it returns this text. **Exact**:

```ts
`- Last enemy: ${name} is the only side left. Only knocking it out wins, by taking its home's cities or every city it holds. A city outside its home helps only as a step toward it. A "campaignTarget" you name may be up to ${CAMPAIGN_REACH_LIMIT_STEPS} land steps away, or ${CAMPAIGN_SEA_REACH_LIMIT_STEPS} steps by sea.`
```

  `name` is the seat's `homeRegion`. Import `CAMPAIGN_REACH_LIMIT_STEPS` from `./campaignRules` (the file already imports from it) and `CAMPAIGN_SEA_REACH_LIMIT_STEPS` from `./campaignSeaConstants`.
- `buildCampaignObjectiveSection` pushes the bullet last, after the home defenders bullet, when it is not null. Update its comment: Expected outcome names the Last enemy bullet and when it prints.

Docs for L6 and L7:

- `doc/hybrid-ai.md`, Campaign section:
  - after the paragraph that starts "The highest score wins, compared by `campaignScoreBeats`", a new paragraph: in a Deathmatch with one active enemy left (`lastEnemyHomeHexesForState`), when no city in that enemy's home is in reach, a new engine target is the reachable city with the fewest grid hops to any hex of that home, ties by score, then steps, then H3 index (`chooseLastEnemyCampaignTarget` in `campaignLastEnemyTarget.ts`). When a home city is in reach, the usual score decides. Say that this applies in every two-sided Deathmatch, not under Most city hexes at turn limit, and not to a stored target, which is kept or replaced as before.
- `doc/ai-commander-prompts/strategic-prompt.md`, the Campaign Objective **Content** bullet: add the Last enemy bullet, its text with the two numbers and their symbols, and when it prints (one active enemy left, not under the city-hex rule, last in the section).
- `doc/ai-commander-prompts/information-decision-model.md`, the `CAMPAIGN_OBJECTIVE` row: add that with one enemy left the section says only its home wins and how far a named target may be.
- `doc/ai-commander-prompts/example-strategic-prompt.md` copies a two-sided Deathmatch prompt (Southern Africa against Eastern Africa; its win paths have no turn-limit sentence). Add the bullet as the last line of its Campaign Objective section, after the `- Home defenders:` line, with `Eastern Africa` as the name and both numbers as 30.

---

## Phase 0 — Baseline

**Edits:** none.

### Steps

1. Run `npm run rebuild:native:node`.
2. Run the Phase Check static commands. Record pass or fail for each.
3. Run each of these test files once and record pass or fail:
   - `node dist/shared/landTraversalStrategic.test.js`
   - `node dist/main/operations/liftTerrain.test.js`
   - `node dist/main/operations/airOperationCandidates.test.js`
   - `node dist/main/operations/seaOperationCandidates.test.js`
   - `node dist/main/operations/seaOperationAdvance.test.js`
   - `node dist/main/operations/seaOperationMuster.test.js`
   - `node dist/main/operations/airOperationAdvance.test.js`
   - `node dist/main/operations/operationTurnFlow.test.js`
   - `node dist/main/operations/operationCommands.test.js`
   - `node dist/main/operations/operationCandidates.test.js`
   - `node dist/main/operations/campaignLiftLaunch.test.js`
   - `node dist/main/openRouter/campaignSeaFlow.test.js`
   - `node dist/main/openRouter/campaignSeaRules.test.js`
   - `node dist/main/openRouter/campaignTargetOverride.test.js`
   - `node dist/main/openRouter/postureFit.test.js`
   - `node dist/main/gameDb/operationMemory.test.js`
   - `node dist/main/openRouter/campaignTargetSelection.test.js`
   - `node dist/main/openRouter/campaignObjectiveResolution.test.js`
   - `node dist/main/openRouter/campaignObjectiveFlow.test.js`
   - `node dist/main/openRouter/campaignPactPartners.test.js`
   - `node dist/main/openRouter/briefingSectionsCampaign.test.js`
   - `node dist/main/briefingFormatter.test.js`
   - `node dist/main/openRouter/promptSpec/sectionHeadings.test.js`
4. Record the line counts of `seaOperationAdvance.ts`, `requestOrdersApplyParsed.ts`, `operationMemory.ts`, and `seaOperationCandidates.ts` in the Phase 0 Inventory.

### Verification

The Phase 0 Inventory lists every result. A failure here is recorded and is not this plan's to fix.

---

## Phase 1 — Musters Land Units Can Enter

**Edits:** `src/shared/landTraversalStrategic.ts`, `src/shared/landTraversalStrategic.test.ts`, `src/main/operations/airOperationCandidates.ts`, `src/main/operations/airOperationCandidates.test.ts`, `src/main/operations/seaOperationCandidates.ts`, `src/main/operations/seaOperationCandidates.test.ts`, `src/main/openRouter/postureFit.ts`. Also edit a fixture in another named test file only when the rule under Tests to Run allows it; back it up first.

### Steps

1. Add `landUnitCanEnterHex` as L1 says, with its comment.
2. Apply it in `listAirOperationCandidates` and `forceAtPort` as L1 says. Update the comments of both functions: a unit counts only when it can walk into the muster, or already stands on it.
3. Replace the inline test in `postureFit.ts` as L1 says.

### Tests to Write

In `landTraversalStrategic.test.ts`, read the file's record helpers first:

- **`landUnitCanEnterHex follows the inward water test`**: a record below `STRATEGIC_LAND_MAX_WATER_PCT` with a continent id is enterable; the same record at exactly `STRATEGIC_LAND_MAX_WATER_PCT` is not; a record with no continent or island id is not; a hex missing from the map is not.

In `airOperationCandidates.test.ts`, using `field`, `landRecord`, and `search`:

- **`an airport infantry cannot walk into takes only infantry already on it`**: copy the city choice of `an empty city in range of the air unit uses that airport`. Build `field({ steps: 2, cities })`, copy its `landMass` into a new `Map`, and set the airport's record to `{ ...landRecord(airport), waterPct: STRATEGIC_LAND_MAX_WATER_PCT + 1 }`. `search` returns `[]`. Then build a second field with `extraUnits: [{ id: 'inf-b', player: SEAT, unitType: 'infantry', h3Index: <airport> }]`, apply the same record change, and assert one candidate whose `unitIds` are `['inf-b']`.

In `seaOperationCandidates.test.ts`, using `coast` and `search`:

- **`a muster port units cannot walk into is not used`**: copy the setup of `a clear coastal city across water is one candidate` with four infantry. Copy `built.landMass` into a new `Map` and set the port's record to `{ ...landRecord(built.port), waterPct: STRATEGIC_LAND_MAX_WATER_PCT + 1 }`. `search(built.state, landMass).candidates` is `[]`.

Run each new test once with the new filter removed by hand and confirm it fails, then restore the filter. Record that in the Completion Log.

### Tests to Run

`landTraversalStrategic.test`, `airOperationCandidates.test`, `seaOperationCandidates.test`, `campaignLiftLaunch.test`, `postureFit.test`, `operationCandidates.test`, `operationTurnFlow.test`, `operationCommands.test`, `campaignStrandedUnits.test`.

**When an existing test fails after this phase**, first check whether its fixture uses as a muster a port or airport that land units cannot enter: the hex is missing from the fixture's land mass, or its `waterPct` is at least `STRATEGIC_LAND_MAX_WATER_PCT`.
- If it does, the fixture depended on the fault this phase fixes. Choose that fixture's port with the land filter the same file already uses (`record.waterPct < STRATEGIC_LAND_MAX_WATER_PCT`), or add a land record for it. Then record the change in the Completion Log.
- Never weaken `landUnitCanEnterHex` or the new filters to make an old test pass.
- Any other failure is a defect. Revert the phase.

### Verification

Phase Check passes. Every named test passes, including the ones that existed before.

---

## Phase 2 — Arrival Routes

**Edits:** `src/main/operations/liftTerrain.ts`, `src/main/operations/liftTerrain.test.ts`, `src/main/operations/operationTurnFlow.ts`, `src/main/operations/seaOperationCandidates.ts`, `src/main/operations/campaignLiftLaunch.ts`, `src/main/openRouter/campaignSeaFlow.ts`, `src/main/openRouter/campaignSeaRules.ts` (comment only).

### Steps

1. Add `arrivalSailTurns` to `LiftTerrain` and `buildLiftTerrain` as L2 says, with the interface member comment in the house form.
2. Switch every call site L2 lists to `arrivalSailTurns`. Update each changed function's comment where it names `sailTurns` or says how the landing or port is chosen.
3. Search `src/main` for any other `LiftTerrain` object built by hand (for example a test fake with `routeChecks:`). Add `arrivalSailTurns` to each one so it type-checks, and record each in the Completion Log.

### Tests to Write

In `liftTerrain.test.ts`, using `ring` and `snapshot`:

- **`arrivalSailTurns avoids other sides on the way into a land seaport`**:
  - `origin` from `ring()` is a land hex with one seaport (`strategicInfrastructure: [{ h3Index: origin, urbanHexCount: 1, airportCount: 0, seaportCount: 1 }]`), held by `'human'`.
  - `sea` is `neighbors[0]`, water. `start` is a neighbour of `sea` that is not in `gridDisk(origin, 1)`, water. These three are the only hexes.
  - With no units: `sailTurns(start, origin)` is a number and `arrivalSailTurns(start, origin)` equals it.
  - With a `'human'` naval unit on `sea`: `sailTurns(start, origin)` is still a number, and `arrivalSailTurns(start, origin)` is `null`.
  - With that unit on `origin` instead: `arrivalSailTurns(start, origin)` equals `sailTurns(start, origin)`.
  - With the unit on `sea`: `arrivalSailTurns(start, sea)` equals `sailTurns(start, sea)`, because `sea` is not a land seaport.
  - `arrivalSailTurns(origin, origin)` is `0` and does not add to `routeChecks()`.

Run it once with `blocked` left out of the call by hand and confirm the null assertion fails, then restore it.

### Tests to Run

`liftTerrain.test`, `seaOperationCandidates.test`, `campaignLiftLaunch.test`, `campaignSeaFlow.test`, `campaignSeaRules.test`, `campaignTargetOverride.test`, `operationTurnFlow.test`, `operationCandidates.test`, `postureFit.test`.

### Verification

Phase Check passes. `seaOperationCandidates.test`'s bounded route count still passes, which shows `arrivalSailTurns` makes one route search per call.

---

## Phase 3 — The Return Phase in Its Own File

**Edits:** `src/main/operations/seaOperationAdvance.ts`. **Adds:** `src/main/operations/seaOperationReturn.ts`.

### Steps

1. Move `unloadAtHome` and `advanceReturn`, with their comments, unchanged, from `seaOperationAdvance.ts` into the new `seaOperationReturn.ts`. Export `advanceReturn`; keep `unloadAtHome` private.
2. Give the new file a header comment in the style of `seaOperationMuster.ts`: what the return phase does and why it lives apart.
3. Import what the moved code needs from `./seaOperationStepHelpers` and the type modules. The new file must not import `./seaOperationAdvance`.
4. In `seaOperationAdvance.ts`, import `advanceReturn` from `./seaOperationReturn` and remove imports that are now unused.

### Tests to Run

`seaOperationAdvance.test`, `seaOperationMuster.test`, `operationCommands.test`, `operationTurnFlow.test`. They must pass with no edits.

### Verification

Phase Check passes with no new cycle. Record the new line count of `seaOperationAdvance.ts`.

---

## Phase 4 — Sail Stall

**Edits:** `src/shared/operationTypes.ts`, `src/main/gameDb/operationMemory.ts`, `src/main/gameDb/operationMemory.test.ts`, `src/main/operations/operationRules.ts`, `src/main/operations/seaOperationStepHelpers.ts`, `src/main/operations/operationStepTypes.ts`, `src/main/operations/operationTurnFlow.ts`, `src/main/operations/seaOperationAdvance.ts`, `src/main/operations/seaOperationReturn.ts`, `src/main/operations/seaOperationAdvance.test.ts`, `src/main/testSupport/seaOperationTestFixtures.ts`, `src/main/operations/airOperationAdvance.test.ts`. **Adds:** `src/main/operations/seaOperationStall.ts`, `src/main/operations/seaOperationStall.test.ts`.

### Steps

1. Add `SailWatch`, `sailWatch`, and `landingRepicked` to `operationTypes.ts` as L3 says. Update the `Operation` interface comment to mention the stall record.
2. Add `parseSailWatch` and copy both fields in `parseOperation`, as L3 says.
3. Add `SEA_SAIL_STALL_TURNS` to `operationRules.ts`.
4. Add `seaOperationStall.ts` with `shipHexKey` and `watchSail`, as L3 says, with a header comment.
5. Extend `continueOperation` as L3 says.
6. Add `excludeH3` to `OperationFacts.chooseLanding` and `chooseLandingAmong`, as L3 says. In `buildOperationFacts`, `chooseLanding` becomes `(fromH3, excludeH3) => chooseLandingAmong(terrain, landings, fromH3, excludeH3)`.
7. Add `unloadLegalAt` to `OperationFacts`, `buildOperationFacts`, and the two hand-built facts objects, as L3 says.
8. Change `advanceTransit` and add `stalledTransit` in `seaOperationAdvance.ts`. Update the comments of `advanceTransit` and `advanceSeaOperation` where they list outcomes.
9. Change `advanceReturn` and add `stuckReturnActions` in `seaOperationReturn.ts`.
10. Check that `seaOperationAdvance.ts` is still at most 600 lines.

### Tests to Write

`seaOperationStall.test.ts`, with the fixtures in `src/main/testSupport/seaOperationTestFixtures.ts` (`operation`, `facts`, `placed`, `PORT`):

- **`the first sighting starts the watch`**: transit op with no `sailWatch`, `ship-1` at `PORT`, turn 5. The watch is `{ shipHexKey: 'ship-1@port', sinceTurn: 5 }` and `stalled` is false.
- **`ships on the same hexes stall after the stall turns`**: op with `sailWatch: { shipHexKey: 'ship-1@port', sinceTurn: 5 }`. At turn 7 `stalled` is false and the watch is the stored one; at turn 8 `stalled` is true.
- **`a ship that moved restarts the watch`**: same stored watch, `ship-1` now at `'sea-2'`, turn 9. The watch is `{ shipHexKey: 'ship-1@sea-2', sinceTurn: 9 }` and `stalled` is false.
- **`the key sorts ships and names a missing hex as empty`**: `shipHexKey(['ship-b', 'ship-a'], new Map([['ship-a', 'x']]))` is `'ship-a@x,ship-b@'`.

`seaOperationAdvance.test.ts`, with the same fixtures. Use a transit op: `phase: 'transit'`, `unitIds: ['inf-a']`, `carrierIds: ['ship-1']`, `landingH3: BEACH`, `phaseTurn: 1`, with `inf-a` aboard `ship-1` (`carrierByCargoId`) and both at `PORT`:

- **`a sailing transit stores where its ships stand`**: no stored watch, turn 2. `next.phase` is `transit` and `next.sailWatch` is `{ shipHexKey: 'ship-1@port', sinceTurn: 2 }`.
- **`a stalled transit tries one other landing`**: `sailWatch: { shipHexKey: 'ship-1@port', sinceTurn: 2 }`, turn 5, `chooseLanding: (_from, exclude) => (exclude === BEACH ? 'beach-2' : BEACH)`. `reason` is `transit-relanding`, `next.landingH3` is `'beach-2'`, `next.landingRepicked` is true, `next.sailWatch` is undefined, and the actions are `[{ kind: 'march', unitId: 'ship-1', toH3: 'beach-2' }]`.
- **`a transit that stalls again turns back`**: as above plus `landingRepicked: true`. `reason` is `transit-stalled`, `next.phase` is `return`, and `next.sailWatch` and `next.landingRepicked` are both undefined.
- **`a stalled transit with no other landing turns back`**: no `landingRepicked`, `chooseLanding: () => null`. `reason` is `transit-stalled` and `next.phase` is `return`.
- **`a stalled return unloads where it may and ends as abandoned`**: `phase: 'return'`, `musterH3: 'home'`, `inf-a` aboard `ship-1`, both at `PORT`, `sailWatch: { shipHexKey: 'ship-1@port', sinceTurn: 2 }`, turn 5, `unloadLegalAt: () => true`. The checks:
  - `next` is null;
  - `outcome` is `abandoned`;
  - `reason` is `return-stalled`;
  - the actions are `[{ kind: 'unload', unitId: 'inf-a' }, { kind: 'defend', unitId: 'inf-a', atH3: PORT }, { kind: 'defend', unitId: 'ship-1', atH3: PORT }]`.
- **`a stalled return where unloading is not legal keeps the cargo aboard`**: the same with `unloadLegalAt: () => false`. The actions are `[{ kind: 'defend', unitId: 'ship-1', atH3: PORT }]`.
- **`a moving return keeps sailing`**: the same stored watch, but `ship-1` and `inf-a` now at `'sea-2'`. `reason` is `return-sail`, and `next.sailWatch` is `{ shipHexKey: 'ship-1@sea-2', sinceTurn: 5 }`.

`operationMemory.test.ts`, following how that file already writes and reads rows:

- **`a stored sail watch and repick read back`**: an operation with `sailWatch` and `landingRepicked: true` round-trips unchanged.
- **`a bad sail watch is left out and the operation kept`**: a stored row whose `sailWatch` is `{ shipHexKey: '', sinceTurn: 1.5 }` reads back without `sailWatch` and with every other field.

Run the transit stall tests once with the `stalledTransit` call removed by hand and confirm they fail, then restore it.

### Tests to Run

`seaOperationStall.test`, `seaOperationAdvance.test`, `seaOperationMuster.test`, `airOperationAdvance.test`, `operationMemory.test`, `operationTurnFlow.test`, `operationCommands.test`, `campaignLiftLaunch.test`.

### Verification

Phase Check passes. Every file is at most 600 lines.

---

## Phase 5 — Release on Reply

**Edits:** `src/main/operations/seaOperationAdvance.ts`, `src/main/operations/seaOperationAdvance.test.ts`, `src/main/openRouter/requestOrdersApplyParsed.ts`, `src/main/operations/operationTurnFlow.test.ts`. **Adds:** `src/main/operations/operationReplyRelease.ts`.

### Steps

1. Add `honorLaunchTick` to `remainingForce` and export `seaOperationReleasedIds`, as L4 says.
2. Add `operationReplyRelease.ts` with a header comment and `releaseUnitsTheReplyTook`, as L4 says.
3. Add the hook in `applyParsedRequestOrders`, as L4 says. Check that `requestOrdersApplyParsed.ts` is at most 600 lines.

### Tests to Write

`seaOperationAdvance.test.ts`:

- **`on the launch tick the advance keeps a re-ordered unit but the reply release takes it`**: a muster op with `unitIds: ['inf-a', 'inf-b']`, `carrierIds: ['ship-1']`, `launchedTurn: 3`, turn 3. All three are at `'inland'`, not `PORT`, so the muster neither loads nor empties. `inf-a` has the stored order `{ type: 'march', h3Index: 'elsewhere' }`. `inf-b` and `ship-1` have `{ type: 'march', h3Index: PORT }`. The checks:
  - `advanceSeaOperation(...).releasedIds` is `[]`;
  - `seaOperationReleasedIds(...)` is `['inf-a']`.
- **`releasing a loaded ship releases its cargo`**: a transit op, `ship-1` with stored order `{ type: 'defend', h3Index: PORT }` and `inf-a` aboard it. `seaOperationReleasedIds` contains both.

`operationTurnFlow.test.ts`, as a new test after `one call stores a muster and the next call does not store another`, copying its setup through the turn-6 advance:

- **`a unit the reply re-orders leaves its sea operation at once`**:
  1. Read the stored muster `first[0]`. Take `unitId = first[0].unitIds[0]` and its current hex from `listUnitsForSnapshot()`. Assert that hex differs from `first[0].musterH3`.
  2. Build `state = { ...getGameStateForPlayer(SEAT, { maskUnexploredTerrain: false }), units: listUnitsForSnapshot() }`.
  3. Call `applyOperationActions({ seatId: SEAT, actions: [{ kind: 'defend', unitId, atH3: <that hex> }], state, coordinates: coords })`.
  4. `releaseUnitsTheReplyTook({ state, seatId: SEAT, coordinates: coords })` returns 1. The stored operation no longer lists `unitId` and still lists the other unit and the ship.
  5. A second call returns 0.

Import `applyOperationActions` from `./operationActions` and `releaseUnitsTheReplyTook` from `./operationReplyRelease`.

### Tests to Run

`seaOperationAdvance.test`, `seaOperationMuster.test`, `operationTurnFlow.test`, `operationCommands.test`.

### Verification

Phase Check passes with no new cycle.

---

## Phase 6 — Last-Enemy Target

**Edits:** `src/main/openRouter/campaignTargetSelection.ts`, `src/main/openRouter/campaignObjectiveResolution.ts`, `src/main/openRouter/campaignObjectiveResolution.test.ts`, `src/main/openRouter/campaignObjectiveFlow.ts`. **Adds:** `src/main/openRouter/campaignLastEnemyTarget.ts`, `src/main/openRouter/campaignLastEnemyTarget.test.ts`.

### Steps

1. Add `campaignReachSteps` to `campaignTargetSelection.ts` and make `chooseCampaignTarget` call it, as L6 says. Run `campaignTargetSelection.test` before going on; it must pass unchanged.
2. Add `campaignLastEnemyTarget.ts` with `lastEnemyHomeHexesForState`, `hopsToHome`, `lastEnemyHomeCityInReach`, and `chooseLastEnemyCampaignTarget`, as L6 says.
3. Change `resolveCampaignObjective` as L6 says.
4. Pass `lastEnemyHomeHexes` from `resolveCampaignObjectiveForSeat`, as L6 says.

### Tests to Write

`campaignLastEnemyTarget.test.ts`, with a header comment and a run line like `campaignObjectiveResolution.test.ts`. Copy that file's `hop` helper (king-move distance on an `x:y` grid), and write a `city(h3Index, urbanHexCount, inEnemyHome)` helper that returns a `CampaignCity` with `ownerSeatId: 'a2'`, `heldByHomeSide` equal to `inEnemyHome`, no near-knockout, and no forts. The home is `HOME = ['20:0', '21:0']`.

- **`with no last enemy the choice is the usual one`**: cities `'9:0'` (urban 50) and `'15:0'` (urban 5), land steps 2 and 10. With `lastEnemyHomeHexes: null` the result equals `chooseCampaignTarget` over the same inputs, `'9:0'`.
- **`with a home city in reach the usual score decides`**: `'20:0'` in the home (urban 5, land steps 11) and `'5:0'` outside it (urban 100, land steps 1). The result is `'5:0'`, the same as `chooseCampaignTarget` over the same inputs.
- **`with no home city in reach the city nearest the home is chosen`**: `'20:0'` in the home with no steps, `'15:0'` (urban 5, land steps 10), and `'9:0'` (urban 50, land steps 2). The result is `'15:0'`.
- **`equal hops to the home go to the better score`**: `'15:0'` (urban 5) and `'15:3'` (urban 20), both 5 hops from the home, both land steps 10. The result is `'15:3'`.
- **`a city beyond both reach limits is not a stage`**: `'19:0'` with land steps `CAMPAIGN_MAX_LAND_STEPS + 1` and sea steps `CAMPAIGN_MAX_SEA_STEPS + 1`, and `'15:0'` with land steps 10. The result is `'15:0'`. Then give `'19:0'` sea steps `CAMPAIGN_MAX_SEA_STEPS`: the result is `'19:0'`.
- **`a city the hop distance cannot measure is skipped`**: a hop function that returns null for `'19:0'` and the king-move distance otherwise. `'19:0'` and `'15:0'` both in land reach. The result is `'15:0'`.
- **`no city in reach gives no target`**: every city without steps. The result is null.
- **`a home city is in reach only when the rule is on`**: `lastEnemyHomeCityInReach` is true with `HOME` and a home city at land steps 11, false with no steps for it, and false with `lastEnemyHomeHexes: null`.
- **`the last enemy's home comes from the roster and the rule`**: build states with `as unknown as GameStateSnapshot` holding `seats`, `homeRegionHexesBySeat`, and `victory`, in the shape `briefingSectionsCampaign.test.ts` uses for `cityState`. For viewer `'a1'`:
  - one other active seat `'a2'` with home `['20:0']`: `['20:0']`;
  - a second active seat `'a3'`: null;
  - `'a3'` with `outTurn: 40`: `['20:0']` again;
  - `victory: { rule: 'most_city_hexes_at_turn_limit', turnLimit: 50 }`: null (use the field shape `GameStateSnapshot` declares);
  - `'a2'` with an empty home: null.

`campaignObjectiveResolution.test.ts`: add `readonly lastEnemyHomeHexes?: readonly string[] | null` to the `resolve` helper and pass it through. Then:

- **`with one enemy left a new engine target is the city nearest its home`**: no stored target, cities `'15:0'` (urban 5) and `'9:0'` (urban 50), land steps 10 and 2. Without `lastEnemyHomeHexes` the target is `'9:0'`. With `['20:0']` it is `'15:0'`.
- **`with one enemy left a stored engine target outside the home is kept`**: stored `{ targetH3: '9:0', stagingH3: null, phase: 'assault', source: 'engine', chosenTurn: 3 }`. Cities `'9:0'` (land steps 2), `'15:0'` (land steps 10), and a home city `'20:0'` (`inEnemyHome: true`) with no steps. With `['20:0']` the target stays `'9:0'`. Then give `'20:0'` land steps 11: the target still stays `'9:0'`.
- **`with one enemy left the nearest-unit fallback also campaigns toward the home`**: no stored target, cities `'15:0'` (urban 5) and `'9:0'` (urban 50), `landSteps` 10 and 2, `forceSteps: new Map()`, `lastEnemyHomeHexes: ['20:0']`. Half the force reaches no city, so the fallback measures from the nearest unit, and the target is `'15:0'`.

Run the first resolution case once with `pick` calling `chooseCampaignTarget` directly by hand, confirm it fails, then restore it. Record that in the Completion Log.

### Tests to Run

`campaignLastEnemyTarget.test`, `campaignTargetSelection.test`, `campaignObjectiveResolution.test`, `campaignObjectiveFlow.test`, `campaignTargetOverride.test`, `campaignSeaFlow.test`, `campaignSeaRules.test`, `campaignPactPartners.test`.

**When an existing campaign test fails after this phase**, check whether its fixture has exactly one active enemy and no city-hex rule, so the new rule now applies to it. If so, and the test is about something else, add a second active seat with no home hexes to that fixture so the test keeps its meaning, and record the change in the Completion Log. Any other failure is a defect. Revert the phase.

### Verification

Phase Check passes with no new cycle. Every named test passes.

---

## Phase 7 — The Last Enemy Bullet

**Edits:** `src/main/openRouter/briefingSectionsCampaign.ts`, `src/main/openRouter/briefingSectionsCampaign.test.ts`.

### Steps

1. Add `activeEnemySeatIdsOf` and make `campaignTargetHolderSeatId` use it, as L7 says.
2. Add `lastEnemyBullet` and push it in `buildCampaignObjectiveSection`, as L7 says.

### Tests to Write

`briefingSectionsCampaign.test.ts`. Read `briefingOwnSeatId` in `src/main/briefing/briefingPerspective.ts` first, so the fixture's viewer is the seat you mean.

- The existing `cityState` sets no `playerPerspective`, so the viewer is `opponent` (`AI_SEAT_IDS[0]`) and its seats `a1` and `a3` are two active enemies. The existing tests print no new bullet and need no change. If one of them fails anyway, that is a defect.
- **`with one enemy left the section ends with the last enemy bullet`**: `{ ...cityState(true, false), seats: [<an 'opponent' row shaped like the a1 row, homeRegion 'Northern America'>, <the a3 row, homeRegion 'Western Europe'>] }`. The last line of the section is the Exact text from L7 with `Western Europe`, `30`, and `30`.
- **`no last enemy bullet with two enemies or under the city-hex rule`**: `cityState(true, false)` as it is prints no line starting `- Last enemy:`. The one-enemy state with `victory: { rule: 'most_city_hexes_at_turn_limit', turnLimit: 50 }` prints none either. The one-enemy state with the enemy's `outTurn` set to 40 prints none, since no enemy is left.

### Tests to Run

`briefingSectionsCampaign.test`, `campaignPactPartners.test`, `briefingFormatter.test`, `sectionHeadings.test`.

### Verification

Phase Check passes with no new cycle; `briefingSectionsCampaign.ts` imports neither `campaignPactPartners.ts` nor `campaignLastEnemyTarget.ts`.

---

## Phase 8 — Docs

**Edits:** `doc/hybrid-ai.md`, `doc/README.md`, `doc/combat-rules-v3.md`, `doc/ai-commander-prompts/strategic-prompt.md`, `doc/ai-commander-prompts/information-decision-model.md`, `doc/ai-commander-prompts/example-strategic-prompt.md`.

### Steps

1. Make the edits L5, L6, and L7 list. Take every number and name from the code, and name the symbol.
2. Match the voice of the paragraph you edit: plain sentences, no bullet lists inside those paragraphs.
3. Search `doc/` for "Return has no timeout" and for "no timeout" next to "return", and fix any other maintained mention. Leave the historical documents and release notes alone.

### Tests to Run

None beyond the static checks.

### Verification

Phase Check passes. The changed markdown reads as whole sentences, keeps its heading levels, and has a blank line between paragraphs.

---

## Phase 9 — Final Checks and Hand-Off

**Edits:** none, apart from fixes to files listed in Phases 1 to 8.

### Steps

1. Run the Phase Check static commands.
2. Run every test file named in Phases 1 to 7 once more.
3. Check the lines this plan added or changed, in code, comments, tests, and docs, for this plan's labels: `Phase 0` to `Phase 9` and `L1` to `L7`. Compare each edited file with its backup to find those lines. Existing text, such as an operation "phase", is not a label. Remove any label you find.
4. Check every edited file is at most 600 lines.
5. Run `npm run rebuild:native:electron`, last.
6. **Hand-off.** In the Completion Log and the final message, tell the user:
   - which files and docs changed;
   - that no version or release notes changed, as agreed;
   - how to validate the change in a match (see Validation by the User).

### Verification

The Phase Check passes and every named test passes. No plan label appears in the changed files.

---

## Validation by the User

After the full test run, start a new match with the same four AI seats and run at least 60 turns. Then:

- `Select-String -Path debug.log -Pattern 'Destination is land; naval units cannot move onto pure land'` finds far fewer lines, and none repeat for one ship over many turns.
- `Select-String -Path debug.log -Pattern '"reason":"transit-relanding"|"reason":"transit-stalled"|"reason":"return-stalled"'` shows when the stall rule acts. A raid stuck like `opponent-op25` now ends within about 7 turns of entering transit, not 20.
- An air operation's infantry no longer fail a march to the air muster on every turn: no repeated `No path found` for the same infantry unit across one air operation's muster.
- `Select-String -Path debug.log -Pattern 'operationReplyRelease released'` shows units leaving an operation in the consult that re-ordered them. An operation the commander emptied ends as `abandoned`, not `lost (muster-empty)`.
- Campaign lifts and the raid share behave as before: the lift-room summary script still shows lifts launching.
- **Last enemy.** Reload the turn-103 match and play on. The `campaignObjectiveResolution resolveCampaignObjective` lines in `debug.log` now carry `"lastEnemy":true`. Each side keeps its present target until it takes it or loses reach. Its next engine target is then a city of the other side's home when one is in reach, and otherwise the reachable city nearest that home. The latest `debug-last-strategic-prompt-*.txt` ends its Campaign Objective section with the Last enemy bullet. A fresh two-sided Deathmatch shows the same bullet.

---

## Success Definition

- A landing or return port that is a land seaport is chosen only when the ships can reach it avoiding other sides' units.
- Air and sea musters count only units that can walk into the muster or already stand on it.
- A transit whose ships stand still for 3 turns tries one other landing, then turns back. A return that stands still for 3 turns ends as abandoned, and its cargo is unloaded where that is legal.
- A strategic reply's orders take units out of a sea operation when the reply is applied.
- With one active enemy left in a Deathmatch and no home city of that enemy in reach, a new engine target is the reachable city nearest that home. With a home city in reach the usual score decides, and stored targets are kept as before. The commander is told only that home wins.
- The docs state each rule.
- Every Phase Check passed. The user's full test run is still to come.

---

## Phase 0 Inventory

Baseline on 2026-12-05: build:main, lint, check:circular, and naming:check passed. Every test file the plan names passed. Line counts before edits: `seaOperationAdvance.ts` 510, `requestOrdersApplyParsed.ts` 575, `operationMemory.ts` 516, `seaOperationCandidates.ts` 553.

## Defect Inventory

(Filled in only when a phase fails.)

## Completion Log

All phases ran in order. Phase Check and every named test passed after each phase, and again at the end. Corrections to plan details:

- **Muster port filter.** The ports list in `buildSeaLiftForce` already requires `fromTroops.has(port)`, which uses the inward walk, so a port nobody can walk into never reaches `forceAtPort`. The new filter in `forceAtPort` matters only when a unit stands on the port. The sea muster test therefore puts one infantry on the port. Both muster tests were run with the filter removed by hand and failed.
- **Arrival route.** `arrivalSailTurns` test run with `blocked` left out: the null assertion failed. Restored.
- **Sail stall.** Transit stall tests run with the `stalledTransit` call disabled: 3 failed. Restored.
- **Last-enemy target.** Resolution cases run with `lastEnemyHomeHexes` forced to null: 2 failed. Restored.
- **Argument objects.** New functions with more than two inputs (`stalledTransit`, `stuckReturnActions`) take one args object, per the house rule, though the sketch listed positional arguments.
- **Briefing tests.** `cityState` has two enemies, so no existing briefing test printed the new bullet and none changed.
- **Doc fixes.** `doc/combat-rules-v3.md` section 9 does not list the transit timeouts, so `SEA_SAIL_STALL_TURNS` was not added there.
- **Not run.** `requestOrdersApplyParsed` has its own tests that this plan does not name; the release hook was not exercised through them.
- **Native module.** Rebuilt for Node in Phase 0 and for Electron at the end.
- **Review fix.** When no reachable city has a measurable hop count to the last enemy's home, `chooseLastEnemyCampaignTarget` now falls back to `chooseCampaignTarget` instead of returning null, which would have left the side with no campaign. Test: `with no hop measurable from any city in reach the usual choice decides`, which failed first.
