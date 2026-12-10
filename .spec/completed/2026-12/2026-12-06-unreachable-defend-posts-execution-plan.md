# Unreachable Defend Posts Execution Plan

**Audience:** A coding agent that runs this plan from start to finish without asking questions.

**Goal:** Stop defend orders from pointing at a post the unit can never reach, and make sure Neutral garrisons keep defending the hex they stand on.

1. **A defend post the unit can never reach is accepted.** In the 3.10.1 validation match (2026-12-06), opponent3's model gave infantry `a3-i40`, which stood on Mauritius (hex `81a27`), a defend post in southern Spain (hex `81383`). That post is on another land mass. `assignOrder` checks only that a defend post is on the map, while a `march` to the same hex is route-checked and refused. After that, every turn, `refreshDefendPostProgress` and `generateOrdersForStandingOrders` each asked the route planner for a route back, failed, and logged `no route back` and `executePlanRouteWithSession: no path`. That was 46 failed routes for one unit, and the unit never moved.
2. **Neutral garrisons defend their own hex, and no test says so.** When a side is knocked out, `convertUnitsToNeutral` gives each of its units a `defend` order on the hex it stands on. The match log shows this works: after opponent3's knockout, `a3-i40` held its own hex with no failed routes. `knockoutConsequences.test.ts` checks that each unit gets a `defend` order but not where its post is, so a regression would go unnoticed.

The fixes:

- **Refuse an unreachable post when it is given.** `assignOrder` routes from the unit to a defend post it is not standing on, the same way the walk-back does. When no route exists, the order is refused with an error, like a `march` with no path. Air units and land units aboard a ship are not checked, because they never walk back.
- **Move an unreachable stored post to the unit.** When `refreshDefendPostProgress` finds no route back to a stored post, it moves the post to the hex the unit stands on and sets `holding`, instead of storing `blocked` and trying again every turn. This also covers posts that later become unreachable, and posts stored by older versions.
- **Lock the Neutral post with a test.** The knockout test also checks that each Neutral unit's post is the hex it stands on.

No version change and no release notes. The user releases this later.

**Shape:**

- Phase 0 records a baseline.
- Phase 1 adds the reachability check and uses it when a defend order is assigned.
- Phase 2 moves an unreachable stored post to the unit's hex.
- Phase 3 adds the Neutral post assertion to the knockout test.
- Phase 4 updates the docs.
- Phase 5 runs the final checks and hands off.

Each phase can be verified on its own once the phases before it are done. Phases 1 and 2 change behavior. Phase 3 changes only a test.

**Tech:** TypeScript (Electron main process), `node:test` and plain-assert test files, ESLint with the local `orienting-comments` rule, `scripts/check-circular-deps.cjs`, the naming checker.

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
- Find code by the quoted text or the symbol name, not by a line number. Line numbers in this plan were taken on 2026-12-06 and may have drifted.
- Keep each file's line endings as they are. The source files use CRLF. If your edit tool cannot match multi-line CRLF text, make the edit with a small Node script that reads the file, replaces the text, and writes it back with `\r\n` line endings.
- **Code blocks are sketches** unless marked **Exact**.
  - Write the real code from the file you just read. When a sketch and the file disagree, the file wins; record the difference in the Completion Log.
  - Copy text marked **Exact** character for character.
- **Watch every new test fail first.** Phases 1 and 2 say when to run a new test before the code change. A new test that passes before the change is a broken test: fix the test, not the code. Phase 3's test guards existing behavior, so it must pass at once; that phase proves it can fail by a temporary break, described in the phase.

### House Rules for New Code

- **Comments (rule 04).** Every new or changed declaration, including new parameters, interface members, and constants, gets an orienting comment in the house form: summary, Purpose (or Contract for an interface member), When to use, Expected outcome, Exceptions. Write specific text. Update the comment of every function whose behavior this plan changes. Copy the style of the neighbouring comments in `standingOrdersDefendPost.ts`, which uses real text. Do not copy the generic "Supports maintainability" placeholder comments found in `standingOrdersCore.ts`.
- **Logging (rule 02).** A new function in `src/main` that only computes from its inputs logs with `logTrace`. One that reads or writes the database logs with `logDebug`, with ids. A caught exception logs with `logError`.
- **Mutability (rule 13).** Use `const`, `readonly` parameter fields, and `readonly` tuples and arrays.
- **Arguments (rule 10).** A new function with more than two inputs takes one `args` object.
- **File size (rule 09).** No edited file may pass 600 lines. Before this plan: `standingOrdersCore.ts` 496, `standingOrdersDefendPost.ts` 172, `standingOrdersDefendPost.test.ts` 454, `standingOrdersDefendHex.test.ts` 125, `knockoutConsequences.test.ts` 259. Check with `(Get-Content <file> | Measure-Object -Line).Lines` at the end of each phase.
- **No plan labels (rule 12).** Never copy a phase number, a decision label such as "L2", or any other label from this plan into code, comments, test names, or docs. Describe what the code does.
- **Reuse (rule 06).** Use the helpers this plan names. Do not copy a function body; call it.

### Backup and Revert

Nothing is committed. Before each phase, copy every file the phase **edits** into a backup folder outside the repo. Set `$step` to the phase number and `$files` to that phase's **Edits** list.

```powershell
$step = '1'
$files = @('src/main/tools/standingOrdersDefendPost.ts', 'src/main/tools/standingOrdersCore.ts', 'src/main/tools/standingOrdersDefendHex.test.ts')
$backup = Join-Path $env:TEMP "aw-defend-posts\step-$step"
foreach ($f in $files) {
  $dest = Join-Path $backup $f
  New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
  Copy-Item $f $dest -Force
}
```

When a phase fixes a file outside its list, copy that file into the same backup folder before you edit it, and add it to `$files`.

To revert a phase, copy the backups back, then delete any file the phase **added** and its compiled copy under `dist` (`.js`, and `.js.map` if there is one). Only Phase 1 adds a file.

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

- **Naming.** If `naming:check` rejects a name, rename the new symbol; never edit the naming rules. Record a rename in the Completion Log and use the new name in every later phase.
- **Tests.** Then run every test file the phase lists under **Tests to Run**, and no others, with `node dist/main/<path>.test.js`. All must pass.
- `check:circular` must print **no** new cycle. `standingOrdersDefendPost.ts` must not import `standingOrdersCore.ts`, `standingOrdersGeneration.ts`, or `standingOrders.ts`, because those import it, directly or through `standingOrdersGeneration.ts`.
- A static check or a named test that already failed in Phase 0 is not yours to fix. A **new** failure is.
- Never refresh `scripts/circular-deps-baseline.json` or any other baseline file to make a check pass.
- **No test may call a real model.** Do not start the app.
- Record each Phase Check result in the Completion Log.

### Tests That Touch Defend Orders

Phase 0 and Phase 5 run all of these. Phases 1 and 2 run the subsets they name.

| Test file (`dist/main/...`) | Why |
|---|---|
| `tools/standingOrdersDefendHex.test.js` | Defend post checks when assigned |
| `tools/standingOrdersDefendPost.test.js` | Walk-back status and post moves |
| `tools/standingOrders.test.js` | Assign, query, and generate for every order type |
| `tools/standingOrdersNextMove.test.js` | Next-step briefing of standing orders |
| `tools/standingOrdersInjectionMission.test.js` | Standing-order briefing text |
| `tools/standingOrdersHoldAutomaticFireAgainst.test.js` | Defenders' automatic fire |
| `tools/standingMarchReceding.test.js` | Receding-unit attention |
| `briefingRecedingAttention.test.js` | Defend walk-back attention in the briefing |
| `operations/operationActions.test.js` | Operations assign defend orders |
| `operations/operationCommands.test.js` | Operation commands that store defend orders |
| `operations/seaOperationAdvance.test.js` | Sea operations' defend actions |
| `operations/airOperationAdvance.test.js` | Air operations' defend actions |
| `openRouter/orderResponseParsing.test.js` | Model `assign_order` handling |
| `openRouter/envelopeOrderRowsOperationCargo.test.js` | Model orders for operation cargo |
| `openRouter/explicitMoveMarch.test.js` | Explicit moves turned into orders |
| `gameActions/unitOwnershipTransfer.test.js` | Units that turn Neutral get defend orders |
| `gameActions/neutralTurn.test.js` | Neutral landings get defend orders |
| `gameActions/knockoutConsequences.test.js` | Knocked-out units become Neutral garrisons |

---

## Evidence

All from the 3.10.1 validation match, `debug.log` of 2026-12-06:

- `standingOrders assignOrder {"playerId":"opponent3","unitId":"a3-i40","orderType":"defend"}` was accepted. The model's `march` orders to unreachable hexes in the same match were refused with `assign_order rejected ... "No path exists - destination is impassable for this unit type or unreachable. No path found (destination may be on a different land mass)."`
- Then every turn: `standingOrdersDefendPost refreshDefendPostProgress: no route back {"playerId":"opponent3","unitId":"a3-i40",...}` and `pathfinding executePlanRouteWithSession: no path {"unitId":"a3-i40","originH3":"81a27ffffffffff","destinationH3":"81383ffffffffff",...}`.
- After opponent3's knockout on turn 28, `standingOrders assignOrder {"playerId":"neutral","unitId":"a3-i40","orderType":"defend"}` gave a new post. From then on the unit logged only `refreshDefendPostProgress` and `appendNearestLegalEngagement`, with no failed routes.

---

## Questions Settled With the User

- **Neutral garrisons.** No behavior change. Add a test that locks the Neutral post to the unit's own hex.
- **A stored post with no route back.** Move the post to the hex the unit stands on and set `holding`, so the unit holds and fires where it is. Do not keep the old post as `blocked`.

---

## Non-Goals

- No change to `march`, `pursue`, or `patrol` checks.
- No change to the model's prompt text or the order JSON schema. A refused defend order already reaches the model through the existing `assign_order` drop reason, as a refused march does.
- No change to how Neutral units are given orders, in `convertUnitsToNeutral` or `neutralTurn.ts`.
- No change to `moveDefendPostsToExplicitMoveDestinations`. It moves a post only to a validated explicit-move destination, which the unit can already reach.
- No version bump and no release notes.

---

## Accepted Consequences

- **Order cost.** Each defend order with a post away from the unit now asks the route planner once when it is assigned. A march already does this. The assign call reuses the `pathfindingSession` that `assignOrder` already creates.
- **Moved posts stay moved.** A post that later becomes reachable again is not restored. The briefing now shows the unit `holding` on its own hex, and the commander can give a new defend order.
- **`blocked` defend rows.** A defend order no longer stays `blocked`. A save made before this change that holds a `blocked` defend row is fixed at the next refresh: its post moves to the unit's hex.
- **A route that fails only for a turn.** The walk-back route ignores enemy units (`avoidEnemies: false`), so a missing route almost always means terrain: another land mass, or a ship whose post is on land or on another sea. If a route fails for some other passing reason, the post still moves to the unit's hex. That is accepted.

---

## Locked Decisions

### L1. The Reachability Check

Add one exported function to `src/main/tools/standingOrdersDefendPost.ts`. It decides whether a unit can walk to a defend post, using the same route call as the walk-back in `refreshDefendPostProgress`.

```ts
// Sketch.
export function defendPostRouteProblem(args: {
  readonly unit: GameStateSnapshot['units'][number];
  readonly post: readonly [number, number];
  readonly postH3: string;
  readonly session: PathfindingSession;
}): string | null {
  logTrace('standingOrdersDefendPost defendPostRouteProblem', { unitId: args.unit.id, postH3: args.postH3 });
  if (args.unit.unitType === 'air') return null;
  if (isLandUnitType(args.unit.unitType) && args.unit.embarkedOnCarrierUnitId) return null;
  if (args.unit.h3Index === args.postH3) return null;
  const routeResult = executePlanRouteWithSession(args.unit.id, [args.post[0], args.post[1]], { avoidEnemies: false }, args.session);
  if (routeResult.status === 'ok' && routeResult.path.length > 0) return null;
  return routeResult.status === 'error' ? routeResult.error : 'empty path';
}
```

- **Return value.** `null` means the order may stand. A string is the reason the unit cannot walk there.
- **Air units** return `null`, because they hold station and never walk back (`refreshDefendPostProgress` and the defend branch of `generateOrdersForStandingOrders` both skip them).
- **Land units aboard a ship** return `null`, because `expireAndUpdateStatus` and `generateOrdersForStandingOrders` skip them (search `embarked unit holds`). Use `isLandUnitType` from `src/shared/landUnitType.ts`, as those functions do. Operations give cargo defend posts while it is still aboard. Checking a route from the ship's sea hex would refuse those orders.
- **Logging.** The function only reads the route planner, so it logs with `logTrace`. The caller logs the refusal.
- **Who is affected.** Every defend order goes through `assignOrder`. The game's own callers were checked on 2026-12-06, and none gives a post the check would refuse:
  - Operations (`seaOperationAdvance.ts`, `seaOperationMuster.ts`, `seaOperationReturn.ts`, `airOperationAdvance.ts`, applied by `operationActions.ts`) give a defend post only on the hex where the unit or ship already stands, or to cargo still aboard its ship or plane.
  - `convertUnitsToNeutral` and `neutralTurn.ts` give the unit's own hex, or the hex of the ship or plane its cargo is aboard.
  - So only a model's `assign_order` with a post away from the unit can be refused. If an existing test of those callers fails in Phase 1, the audit missed a case: follow the stop rule in Phase 1.
- **Comment.** Write a full house comment. Say that the options must match the walk-back in `refreshDefendPostProgress`, so a post that is accepted can also be walked back to.

### L2. Refusing an Unreachable Post When It Is Given

In `assignOrder` in `src/main/tools/standingOrdersCore.ts`, extend the existing defend block that starts with the comment `// Null and omitted both mean "defend the unit's own hex"`. After the on-map check passes, call `defendPostRouteProblem` with the unit, the post pair, `postH3`, and the `pathfindingSession` created at the top of `assignOrder`. When it returns a string, log and refuse:

```ts
// Sketch. The error text is Exact.
const routeProblem = defendPostRouteProblem({ unit, post: [post[0], post[1]], postH3, session: pathfindingSession });
if (routeProblem !== null) {
  logDebug('standingOrders assignOrder: defend post out of reach', { playerId, unitId, postH3, routeProblem });
  return { status: 'error', error: `Defend post is out of reach for this unit: ${routeProblem}` };
}
```

**Exact** error text: `Defend post is out of reach for this unit: ${routeProblem}`

- **Type narrowing.** In today's block, `post` is `unknown` and `isLatLngPair(post)` is used inside a ternary, so TypeScript does not know `post` is a pair after the on-map check. Restructure the block so the pair check narrows `post`: return the existing on-map error when `!isLatLngPair(post)`, then resolve `postH3`, then return the same error when `!postH3 || !hexSet.has(postH3)`. Keep the existing error text unchanged. The existing tests in `standingOrdersDefendHex.test.ts` prove the same inputs are still refused.
- A `null` or omitted `defendHex` means the unit's own hex. It is never route-checked, because the block runs only when `order.defendHex != null`.
- Nothing is stored for a refused order. The unit's previous standing order, if any, stays as it was, as with any other refused order.
- Do not store the route that the check computed. `refreshDefendPostProgress` computes and stores the walk-back route before each briefing, as today.
- Update `assignOrder`'s comment. It is a generic placeholder today. Replace it with a real one that says which orders are route-checked: march, pursue, and defend posts away from the unit.

### L3. Moving an Unreachable Stored Post to the Unit

In `refreshDefendPostProgress` in `src/main/tools/standingOrdersDefendPost.ts`, change only the final no-route branch: the code after the `if (routeResult.status === 'ok' && routeResult.path.length > 0)` block. Today it logs `no route back` and writes `blocked`. Instead, it rewrites the post to the center of the unit's own hex and writes `holding`:

```ts
// Sketch.
const error = routeResult.status === 'error' ? routeResult.error : 'empty path';
const [lat, lng] = cellToLatLng(args.unit.h3Index);
const params = parseOrderParams(args.row);
params.defendHex = [lat, lng];
dbRun(
  'UPDATE standing_orders SET params = ?, status = ?, computed_route = ? WHERE player_id = ? AND unit_id = ?',
  [JSON.stringify(params), 'holding', JSON.stringify({ turnsRemaining: 0 }), args.playerId, args.row.unit_id]
);
logDebug('standingOrdersDefendPost refreshDefendPostProgress: no route back, post moved to the unit', {
  playerId: args.playerId,
  unitId: args.row.unit_id,
  oldPost: postH3,
  newPost: args.unit.h3Index,
  error,
});
```

- Import `cellToLatLng` from `h3-js`. `resolveDefendPostH3` (through `strategicCellAt`) and the game's `resolveToH3` both map a hex's exact center back to that hex, so the next refresh finds the unit on its post.
- Do **not** call `saveDatabase`. `expireAndUpdateStatus` saves once after every row (see the comment on `writeDefendProgress`).
- Air units never reach this branch (`refreshDefendPostProgress` returns early for them). Land units aboard a ship never reach it (`expireAndUpdateStatus` skips them).
- Update the comments that describe the old behavior:
  - the file's top comment ("`blocked` when no route exists");
  - `refreshDefendPostProgress`'s Expected outcome ("Off the post with no route, `blocked`...") and Exceptions ("A route error is stored as `blocked` and logged");
  - `writeDefendProgress`'s When to use, if it no longer matches.
- `writeDefendProgress` stays for the `holding` and `en_route` writes.

### L4. The Neutral Post Test

In `src/main/gameActions/knockoutConsequences.test.ts`, test `a knocked-out seat becomes neutral garrisons and loses its private rows`, extend the loop `for (const id of beforeIds)`.

- Read the unit's `h3_index` from `units` and the order's `params` from `standing_orders`.
- Assert that `strategicCellAt(defendHex[0], defendHex[1])` equals the unit's `h3_index`. Import `strategicCellAt` from `../../shared/h3Resolutions`.
- Change the test's name only if it no longer describes the test; it still does, so keep it.

Do not change `convertUnitsToNeutral`.

### L5. Docs

| Document | Change |
|---|---|
| `doc/combat-rules-v3.md` | Search `refreshDefendPostProgress` (about line 171). Replace "and `blocked` when no route back exists" with the new rule: when no route back exists, the post moves to the unit's own hex and the status is `holding`. Add one sentence where defend orders are assigned or described: a defend post the unit cannot walk to is refused when the order is given, like a march with no route, except for air units and land units aboard a ship. |
| `doc/ai-commander-prompts/strategic-prompt.md` | Search `refreshDefendPostProgress` (about line 508). Replace "and `blocked` when no route back exists" the same way. |
| `doc/ai-commander-prompts/source-inventory.md` | Search `` `defend` requires `defendHex` `` (about line 261). Add that a post away from the unit must be reachable, or the order is refused. |

Then search `doc/` for `blocked` together with `defend`, and for `no route back`. Fix every other maintained document that still says a defend order stays `blocked`. Leave alone the historical documents listed in `AGENTS.md` (Documents to Leave Alone) and every file in `doc/release-notes/`.

---

## Phase 0 — Baseline

**Edits:** none.

### Steps

1. Run `npm run rebuild:native:node`.
2. Run the Phase Check static commands.
3. Run every test in Tests That Touch Defend Orders.
4. Record the line counts of the five files in House Rules (File size).
5. Record every result in the Phase 0 Inventory. A failure here is not yours to fix. Note it and go on.

### Verification

The Phase 0 Inventory lists each static check, each test file, and each line count, with its result.

---

## Phase 1 — Refuse an Unreachable Post When It Is Given

**Edits:** `src/main/tools/standingOrdersDefendPost.ts`, `src/main/tools/standingOrdersCore.ts`, `src/main/tools/standingOrdersDefendHex.test.ts`.

**Adds:** `src/main/testSupport/landMassFixtures.ts`.

### Tests to Write

Add three tests to `standingOrdersDefendHex.test.ts`, using its `withMatch` and `storedOrderType` helpers.

1. `a defend post on another land mass is refused and stores nothing`
   - Find a land hex the unit cannot walk to. Use `getStrategicLandMassByH3()` from `../terrainClassificationCache` and `landUnitCanOccupyHex` from `../../shared/landTraversalStrategic`. The unit's record and the post's record each have `continentIds` and `islandIds`. Pick an on-map hex (`getGameState().hexes`) where `landUnitCanOccupyHex(h3, landMass)` is true and none of its `continentIds` or `islandIds` appear in the unit hex's record. If the unit's hex has no record, or no such hex exists, call `t.skip(...)` with a reason and return. (Use the `(t) => { ... }` form of `test` for this.)
   - Choose deterministically: sort the candidates by H3 index and prefer one whose record has an `islandIds` entry, so the post is on an island apart from the unit's land.
   - Put this search in the new shared test-support file `src/main/testSupport/landMassFixtures.ts`, as one exported function `findLandHexOffUnitLandMass(args: { readonly unitH3: string; readonly hexes: readonly { readonly h3Index: string }[] }): string | undefined`, because Phase 2 needs the same post. Give the file a top comment and the function a house comment, in the style of `scenarioFixtures.ts` in the same folder. It returns `undefined` when there is no candidate; the test then skips.
   - If, after the Phase 1 change, test 1 still sees the order accepted, the route planner found a land route to that hex. Do not weaken the assertion. Make the helper also skip any candidate whose record shares an id with the record of any hex in `gridDisk(unitH3, 1)`, rebuild, and run again. Record what you changed in the Completion Log. If it still passes, stop and record it in the Defect Inventory.
   - Assign `{ type: 'defend', defendHex: cellToLatLng(post) }` with `executeStandingOrderActionForPlayer`, as the existing tests do.
   - Assert `result.status === 'error'`, that `result.error` starts with `Defend post is out of reach for this unit: `, and that `storedOrderType(unitId)` is `undefined`.
2. `a defend post the unit can walk to is still accepted`
   - Pick the post as `testOffPostDefendBriefsTheWalkBack` in `standingOrdersDefendPost.test.ts` does: a neighbor in `gridDisk(unitH3, 1)`, not the unit's own hex, that is on the map with terrain other than `water`. That test already proves the route planner finds a walk-back to such a hex. Do not pick a hex farther away: a hex on the same land mass can still be unreachable across a strait. Skip with a reason if none.
   - Assign the defend order. Assert the status is not `error` and `storedOrderType(unitId)` is `defend`.
3. `a ship's defend post on land is refused`
   - Use an opponent `naval` unit from `getGameState().units`. Skip with a reason if none.
   - Pick an **inland** on-map hex at least two rings from the ship: the hex and every hex in `gridDisk(h3, 1)` are on the map with terrain other than `water`. A ship may enter a coastal seaport hex, so a coastal post could be reachable and the test would be wrong.
   - Assert the order is refused with the Exact prefix and nothing is stored.

Each new test gets an orienting comment above it if the file's other tests have one; they use `test(...)` names only, so match that.

### Steps

1. Add `landMassFixtures.ts`, then write the three tests. Run `npm run build:main`, then `node dist/main/tools/standingOrdersDefendHex.test.js`. Tests 1 and 3 must **fail**, because the post is accepted today. Test 2 must pass. Record this in the Completion Log. If test 1 or 3 passes, the fixture is wrong: fix the fixture until it fails for the right reason.
2. Add `defendPostRouteProblem` to `standingOrdersDefendPost.ts` as L1 says. Add the imports it needs (`isLandUnitType`, and `logTrace` is already imported).
3. Call it from `assignOrder` as L2 says. Import it from `./standingOrdersDefendPost`.
4. Replace `assignOrder`'s placeholder comment as L2 says.
5. Update the top comment of `standingOrdersDefendHex.test.ts` (Purpose and Expected outcome) to include the reachability cases.

### Tests to Run

- `tools/standingOrdersDefendHex.test.js` (all pass now, including the three new tests)
- `tools/standingOrdersDefendPost.test.js`
- `tools/standingOrders.test.js`
- `operations/operationActions.test.js`
- `operations/operationCommands.test.js`
- `operations/seaOperationAdvance.test.js`
- `operations/airOperationAdvance.test.js`
- `openRouter/orderResponseParsing.test.js`
- `openRouter/envelopeOrderRowsOperationCargo.test.js`
- `openRouter/explicitMoveMarch.test.js`
- `gameActions/unitOwnershipTransfer.test.js`
- `gameActions/neutralTurn.test.js`
- `gameActions/knockoutConsequences.test.js`

If an existing test now fails because it assigns a defend post the unit cannot reach, read that test. Then:

- **If the test's post was unreachable by mistake** (for example, a ship given a land post that the test does not care about), move the post to the unit's own hex or a reachable hex. Record it in the Completion Log.
- **If production code relies on assigning such a post** (for example, an operation that gives cargo still on land a post across the sea), stop. Revert the phase and record the case in the Defect Inventory. That would mean L1 needs another exemption, which is a Locked Decision.

### Verification

The Phase Check passes. Every test above passes. Tests 1 and 3 were seen failing before the change.

---

## Phase 2 — Move an Unreachable Stored Post to the Unit

**Edits:** `src/main/tools/standingOrdersDefendPost.ts`, `src/main/tools/standingOrdersDefendPost.test.ts`.

### Tests to Write

Add one plain-assert function to `standingOrdersDefendPost.test.ts`, in the file's style (an orienting comment, a temp database, `try`/`finally` closing it), and add it to the list of cases run at the end of the file.

`testUnreachablePostMovesToTheUnit`:

- Open a new match as `testOffPostDefendBriefsTheWalkBack` does. Take an opponent infantry unit.
- Find a land hex on another land mass with `findLandHexOffUnitLandMass` from `../testSupport/landMassFixtures`, the helper Phase 1 added. If none, log a skip with `console.log` and return, as the file's other optional cases do (see its top comment: "A map with no receding enemy cell skips that case").
- Insert a defend row with that post and status `en_route`, using `briefingRowAfterDefendInsert`. That helper builds the briefing, which runs `expireAndUpdateStatus`, which runs `refreshDefendPostProgress`.
- Assert from the returned briefing row: status (`cells[4]`) is `holding`.
- Read the stored row. Assert:
  - `status` is `holding`;
  - `JSON.parse(computed_route)` deep-equals `{ turnsRemaining: 0 }`;
  - `strategicCellAt(params.defendHex[0], params.defendHex[1])` equals the unit's `h3Index`.
- Call `generateOrdersForStandingOrders('opponent', getGameState(), latLngByH3, resolveToH3)`, with the maps from `buildLatLngCoordinateMap(state.hexes.map((hex) => hex.h3Index))` (import from `../mapData`). Assert `movementOrders` has no order for the unit. Read the row again and assert the status is still `holding`.

### Steps

1. Write the test. Build and run `node dist/main/tools/standingOrdersDefendPost.test.js`. The new case must **fail** on the status, which is `blocked` today. Record this.
2. Change the no-route branch of `refreshDefendPostProgress` as L3 says.
3. Update the comments L3 lists, and the test file's top comment (Expected outcome) to include the moved post.
4. Search `src/main` for `'blocked'` in files that read defend rows: `standingOrdersInjectionText.ts`, `standingOrdersGeneration.ts`, and any file under `src/main/briefing`. Defend rows are no longer stored as `blocked` after a refresh. Change nothing, unless code shows text that says a defend order is blocked; record what you found in the Completion Log.

### Tests to Run

- `tools/standingOrdersDefendPost.test.js` (all pass now)
- `tools/standingOrdersDefendHex.test.js`
- `tools/standingOrders.test.js`
- `tools/standingOrdersNextMove.test.js`
- `tools/standingOrdersInjectionMission.test.js`
- `tools/standingOrdersHoldAutomaticFireAgainst.test.js`
- `tools/standingMarchReceding.test.js`
- `briefingRecedingAttention.test.js`
- `gameActions/neutralTurn.test.js`

An existing test that expects a defend row to be `blocked` after a refresh is testing the old rule. Change its expectation to the new rule (status `holding`, post on the unit's hex), and record it in the Completion Log.

### Verification

The Phase Check passes. Every test above passes. The new case was seen failing before the change.

---

## Phase 3 — Lock the Neutral Post

**Edits:** `src/main/gameActions/knockoutConsequences.test.ts`. Temporarily `src/main/gameActions/unitOwnershipTransfer.ts` (restored from backup in step 3).

### Steps

1. Add the assertion L4 describes. Build and run `node dist/main/gameActions/knockoutConsequences.test.js`. It must **pass**, because this behavior already works.
2. **Prove the assertion can fail.** In `convertUnitsToNeutral` in `unitOwnershipTransfer.ts`, change `defendHex: coordinates.latLngByH3.get(unit.h3Index)` to `defendHex: [0, 0] as [number, number]`. Build and run the knockout test again. It must **fail** on the new assertion. If it does not, the assertion is not checking the post: fix it and repeat.
3. Restore `unitOwnershipTransfer.ts` from the backup. Confirm with `git diff --stat src/main/gameActions/unitOwnershipTransfer.ts` that it shows no change.
4. Record steps 1 to 3 in the Completion Log.

### Tests to Run

- `gameActions/knockoutConsequences.test.js`
- `gameActions/unitOwnershipTransfer.test.js`

### Verification

The Phase Check passes with `unitOwnershipTransfer.ts` restored. Both tests pass. The new assertion was seen failing with the temporary break.

---

## Phase 4 — Docs

**Edits:** `doc/combat-rules-v3.md`, `doc/ai-commander-prompts/strategic-prompt.md`, `doc/ai-commander-prompts/source-inventory.md`, and any other maintained document the L5 search finds.

### Steps

1. Make the changes L5 lists. Match each document's voice. Name the symbols (`assignOrder`, `defendPostRouteProblem`, `refreshDefendPostProgress`) where the neighbouring text names symbols.
2. Run the L5 search and fix what it finds.
3. Keep paragraphs short. Keep heading levels as they are.

### Tests to Run

None. Run only the Phase Check static commands, to catch nothing broken elsewhere.

### Verification

`Select-String -Path doc\combat-rules-v3.md, doc\ai-commander-prompts\strategic-prompt.md -Pattern 'blocked. when no route back'` finds nothing. The L5 search finds no maintained document that still says a defend order stays `blocked`.

---

## Phase 5 — Final Checks and Hand-Off

**Edits:** none, apart from fixes to files listed in Phases 1 to 4.

### Steps

1. Run the Phase Check static commands.
2. Run every test in Tests That Touch Defend Orders once more.
3. Check the lines this plan added or changed, in code, comments, tests, and docs, for this plan's labels: `Phase 0` to `Phase 5` and `L1` to `L5`. Compare each edited file with its backup to find those lines. Remove any label you find.
4. Check every edited file is at most 600 lines.
5. Confirm `git status --short` lists only files this plan edits or adds, plus this plan file. `static/renderer.js` was already modified before this plan; leave it alone.
6. Run `npm run rebuild:native:electron`, last.
7. **Hand-off.** In the Completion Log and the final message, tell the user:
   - which files and docs changed;
   - that no version or release notes changed, as agreed;
   - how to validate the change in a match (see Validation by the User).

### Verification

The Phase Check passes and every named test passes. No plan label appears in the changed files.

---

## Validation by the User

After the full test run, start a new match and run at least 40 turns. Then, in `debug.log`:

- `Select-String -Path debug.log -Pattern 'Defend post is out of reach for this unit'` shows refused defend orders, if a model gave any.
- `Select-String -Path debug.log -Pattern 'no route back, post moved to the unit'` shows each stored post that was moved. No unit appears in it more than once in a row.
- `Select-String -Path debug.log -Pattern 'refreshDefendPostProgress: no route back \{'` finds nothing: the old message is gone.
- No unit repeats `executePlanRouteWithSession: no path` with the same `destinationH3` across many turns because of a defend order.
- After a knockout, the knocked-out side's units hold their own hexes, as before.

---

## Success Definition

- A defend post the unit cannot walk to is refused when it is given, with the Exact error text. Air units and land units aboard a ship are not checked.
- A stored defend post with no route back is moved to the unit's own hex, with status `holding`, at the next refresh.
- The knockout test checks that each Neutral unit's post is its own hex.
- The docs state each rule.
- Every Phase Check passed. The user's full test run is still to come.

---

## Phase 0 Inventory

Baseline on 2026-12-06: `build:main`, `lint`, `check:circular`, and `naming:check` passed. All 18 test files in Tests That Touch Defend Orders passed. Line counts before edits: `standingOrdersCore.ts` 496, `standingOrdersDefendPost.ts` 172, `standingOrdersDefendPost.test.ts` 454, `standingOrdersDefendHex.test.ts` 125, `knockoutConsequences.test.ts` 259.

## Defect Inventory

(Filled in only when a phase fails.)

## Completion Log

All phases ran in order. The Phase Check and every named test passed after each phase and again at the end (18 test files, 0 failures, 0 skipped cases in the new tests). `npm run test:orienting-comments` passed. Corrections and notes:

- **Phase 1, ship test.** The plan's third test assumed a ship given an inland defend post is refused. It is not: for a naval unit the route planner sends a land destination to the nearest coast (`PLAN_ROUTE_HINT_DESTINATION_LAND`), and the walk-back uses the same call, so a route exists. The test was seen failing first (the order was accepted), then rewritten to lock the behavior: `a ship's inland defend post is accepted, because the route planner sends it to the nearest coast`. The check itself is unchanged, so L1 and L2 stand. The test uses `gridDisk` to keep the post out of the ship's one-ring disk, because `gridDistance` throws for far-apart hexes at this resolution.
- **Phase 1, red step.** The other-land-mass test and the ship test both failed first with the order accepted. The reachable-neighbour test passed before and after.
- **Phase 1, narrowing.** The defend block in `assignOrder` now returns the on-map error when `isLatLngPair(post)` is false, so `post` is narrowed before `defendPostRouteProblem` takes it.
- **Phase 2, red step.** `testUnreachablePostMovesToTheUnit` failed first on status (`blocked`, expected `holding`). The land-mass helper found a hex in this map, so the case ran and was not skipped.
- **Phase 2, readers of `blocked`.** The remaining `blocked` checks in `standingOrdersGeneration.ts` are for march rows. Nothing says a defend order is blocked. No change.
- **Phase 3.** The new post assertion passed at once. With `defendHex` forced to `[0, 0]` in `convertUnitsToNeutral`, the knockout test failed. The file was restored from backup, and `git diff` shows no change to it.
- **Phase 4.** Updated `doc/combat-rules-v3.md`, `doc/ai-commander-prompts/strategic-prompt.md`, and `doc/ai-commander-prompts/source-inventory.md`. No other maintained document says a defend order stays `blocked`. `example-strategic-prompt.md` was left alone, because the prompt builders did not change.
- **Phase 5.** No plan labels in changed lines. Every edited file is under 600 lines (largest: `standingOrdersDefendPost.test.ts`, 503). `git status` shows only this plan's files plus the earlier `static/renderer.js`. The native module was rebuilt for Electron last.
- **Not run.** `npm test` and `npm run ui:smoke`, as the plan says. The user runs the full pass.

### Review Fixes

- **Empty path refused a valid order.** The route planner answers `ok` with an empty path when a unit is already as close as it can get to its destination, such as a ship on the water nearest a land post (`buildAlreadyAtDestinationResult`). `defendPostRouteProblem` refused that order with `empty path`, where the old code stored it. It now treats any `ok` answer as reachable; the walk-back then moves such a post to the unit. Test: `a ship's land post it is already as close to as it can get is accepted`. It searches every ship's posts within three rings for that planner answer, and it failed first with `Defend post is out of reach for this unit: empty path`.
- **Docs.** The DEFEND paragraph in `doc/combat-rules-v3.md` was split into four paragraphs (automatic fire, defend posts, refusal when assigned, explicit moves), with no rule text dropped. It now also covers the empty-path case and ships given land posts.
- **Full run.** `npm test` found one regression the targeted runs missed: `assignOrderHexParams.test.ts` gave a defend post on the hex of the first seeded land unit, which could belong to another side on another land mass, so the new check refused it. The fixture now puts the tested unit's own hex first. After that, `npm test` passed 3348 of 3348 with none skipped, and `npm run ui:smoke` passed 881 checks.
- **Checks.** `build:main`, `lint`, `check:circular`, `naming:check`, and `test:orienting-comments` passed. All 18 test files in Tests That Touch Defend Orders passed, with no skipped cases in the new tests.
