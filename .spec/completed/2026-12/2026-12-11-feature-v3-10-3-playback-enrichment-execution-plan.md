# Reference Freeze and Golden Data Execution Plan

**Audience:** A coding agent that runs one or more phases of this plan and can't ask the user questions directly.

**Source:** Milestone G0.1 in `F:\Projects\Personal\agent-wars-godot\doc\devleopment-plan-godot-v2.md`.

**Branch:** `feature/v3.10.3-playback-enrichment`, based on `main`.

## Goal

The Godot port will replay recorded matches from this build and compare results exactly. For that, a recording must hold everything a turn's outcome depends on. This plan delivers:

1. An opt-in recording mode that stores the state just before each resolution, every random draw that affects the match, every commander's view, and every model request and reply.
2. A command that checks recordings against the coverage the port needs.
3. Golden files for the 18 h3-js functions this repository uses, and the script that writes them.
4. A setup guide for the reference matches, and an audit table of what a turn's outcome depends on.
5. Version 3.10.3, prepared but not published, as the new frozen reference.
6. Matching document edits in `agent-wars-godot`, left uncommitted.

**Not part of this branch:** playing the reference matches (the user does that after the merge), publishing or tagging the release, changing any game rule or prompt, and the leftover 3.10.2 plan move (already done in commit 79ae036).

## Binding Decisions

Read `.spec/2026-12-11-feature-v3-10-3-playback-enrichment-decisions.md` before starting. `User` rows are binding. If you depart from this plan, append a row to that log.

## Phase Overview

| Phase | Delivers | Depends on |
|---|---|---|
| 1 | Random draws can be captured in order | None |
| 2 | The full-detail flag, and capture of world-map turns | 1 |
| 3 | Capture of battles, new matches, and agreement choices | 2 |
| 4 | Every commander's view after each frame | 2 |
| 5 | Every model request and reply | 2 |
| 6 | Export and reading that can handle large recordings, and the coverage command | 2 to 5 |
| 7 | H3 golden files | None |
| 8 | The input audit and the reference match guide | 2 to 6 |
| 9 | Version 3.10.3 | 1 to 8 |
| 10 | Document edits in `agent-wars-godot` | 7 to 9 |

Each phase is one reviewable commit. Commit only when your run has permission.

## Rules for Every Phase

### Behavior That Must Not Change

- **With the flag off, nothing changes.** No new rows, no extra snapshots, the same return values, and the same errors. There are two exceptions: one new boolean on `match_started`, and a recording file that is compressed in several gzip parts instead of one. Its lines are the same, and earlier builds can still read it.
- **Recording never changes a draw.** The order, number, and values of random draws are the same with the flag on, with it off, and before this branch.
- **Recording never breaks a turn.** Catch and log failures in recording code. Errors thrown by game code must still reach their original caller.
- **No rule, prompt, schema, or save version change.** `EXPECTED_USER_VERSION` stays 26, `RECORDING_FILE_FORMAT_VERSION` stays 1, and no existing event's format version changes.

### Code Conventions

- Every new or changed declaration needs the five-part JSDoc block from rule 04. This includes interface fields, which use `Contract:` in place of `Purpose:`. `npm run lint` checks it. The code samples below leave the comments out to stay short; your code must have them.
- Exported functions in `src/main/` call `logDebug`, or `logTrace` when they only read. Each `catch` calls `logError` with the error. Exception: don't log per random draw.
- Log counts and ids. Never log prompts, replies, keys, or whole payloads.
- Never put this plan's phase numbers, or the milestone's number, in code, comments, `doc/`, or commit messages.
- Several files you may touch are already over 600 lines. Don't make them longer. The phases say how.

### How to Verify

Run targeted checks only. Don't run `npm test`, `verify:modularization`, `ui:smoke`, a baseline run, or any full suite. A later stage does that.

```
npm run rebuild:native:node     # once per session, so better-sqlite3 loads in Node
npm run build:main              # compiles src/main and src/shared, tests included
node dist/main/<path>.test.js   # one test file
npm run lint
npm run naming:check
npm run check:circular
```

Run `build:main`, `lint`, `naming:check`, and `check:circular` at the end of every phase that changes `src/`. Run `node scripts/check-doc-links.cjs <files>` on every Markdown file you change.

If `rebuild:native:node` fails because a running app holds the file, don't stop the user's app. Report it as a blocker.

New tests belong beside the code as `*.test.ts`, and cover only the happy path and essential failures. Use `withSeatedTempGameDb` (`src/main/testSupport/withSeatedTempGameDb.ts`) for a real temporary match and `withEnvValue` (`src/main/testSupport/withEnvValue.ts`) for the flag. `src/main/replay/replayRecording.test.ts` shows the pattern.

### Documentation

Phases 2 to 5 each update `doc/match-recording.md` for the events they add: the event table, the event-type count ("eighteen event types" today), and the visibility section. Name the symbol behind each fact.

## New Names

Use these names exactly, so later phases and the port agree.

| Name | Meaning |
|---|---|
| `AGENT_WARS_RECORD_FULL_DETAIL` | The environment flag. Off by default |
| `resolution_input` | Event: the state just before something resolves |
| `random_draws` | Event: the draws made while it resolved |
| `seat_view` | Event: one AI commander's view |
| `consultation_exchange` | Event: one consultation's requests and replies |
| `fullDetail` | Boolean on the `match_started` payload |

All four events start at format version 1.

---

## Phase 1: Capture Random Draws in Order

**Why:** Combat dice are recorded today, but other draws aren't: which unit absorbs a hit, missile effects, head-on contact, mercenary desertion, fortification placement, and more.

### Files

- Create `src/main/randomDrawCapture.ts` and `src/main/randomDrawCapture.test.ts`.
- Change `src/main/seededRng.ts`.
- Change the callers listed below.

### The Capture Module

`randomDrawCapture.ts` imports only `./logger`.

```ts
export type RandomDrawPurpose =
  | 'combat' | 'headOnContact' | 'fortificationPlacement' | 'mercenaryOrder'
  | 'doctrine' | 'battlePlacement' | 'gameSeed' | 'agreementLimits';

export interface RandomDrawStream {
  readonly purpose: RandomDrawPurpose;
  readonly seed: number | null;     // null for Math.random
  readonly skippedDraws: number;    // draws burned before the first recorded one
}

export interface RandomDrawLog {
  readonly streams: readonly RandomDrawStream[];
  readonly draws: readonly (readonly [streamIndex: number, value: number])[];
}

export function captureRandomDraws<T>(work: () => T): { readonly result: T; readonly log: RandomDrawLog };
export function trackRandomSource(stream: RandomDrawStream, next: () => number): () => number;
export function isCapturingRandomDraws(): boolean;
```

- The active capture is one module-level variable. Set it before `work`, and clear it in `finally`.
- `work` must be synchronous. Say so in the comment. An `await` inside would let another match action's draws in.
- `draws` is one flat list across all streams, because the port must check the order between streams too.
- `trackRandomSource` returns `next` itself when no capture is active. Otherwise it registers the stream and returns a wrapper that calls `next` once, appends the value, and returns it.
- A nested call to `captureRandomDraws` must not throw. Log an error, let the outer capture keep collecting, and return an empty log for the inner call.

### Changes to `seededRng.ts`

Keep the generator arithmetic unchanged.

```ts
export interface SeededRngOptions {
  readonly purpose?: RandomDrawPurpose; // default 'combat'
  readonly skippedDraws?: number;       // default 0
}
export function createSeededRng(seed: number, options: SeededRngOptions = {}): () => number;
export function createUnseededRandom(purpose: RandomDrawPurpose): () => number;
```

`createSeededRng` burns `skippedDraws` values first, then passes the generator to `trackRandomSource`. The default purpose is `combat` so that `createCombatRng` in `combatResolution.ts` (830 lines) doesn't need an edit. `createUnseededRandom` wraps `Math.random` with a null seed.

Replace the filler comment on `createSeededRng` with a specific one.

### Callers

| File | Change |
|---|---|
| `src/main/headOnInitiative.ts` | Pass purpose `headOnContact` |
| `src/main/gameActions/fortificationProduction.ts` | Pass `fortificationPlacement` |
| `src/main/mercenaryPayroll.ts` (`shuffleWithSeed`) | Pass `mercenaryOrder`. It serves both desertion and hiring |
| `src/main/gameDb/resetGame.ts` (`drawDoctrineForSeat`) | Pass `doctrine` |
| `src/main/gameDb/gameConfigKv.ts` (`seedGameSeedIfMissingWithOps`) | Use `createUnseededRandom('gameSeed')()` in place of `Math.random()` |
| `src/main/sideAgreements/sideAgreementTalkPersistence.ts` | Default to `createUnseededRandom('agreementLimits')` in place of `Math.random`. Update the comment that names the default |
| `src/main/gameActions/meleeInterceptStrategicResolve.ts` | Replace the burn loop and `createCombatRng` with `createSeededRng(pending.combatSeed, { purpose: 'combat', skippedDraws: pending.rngInvocationsBeforeMelee })` |
| `src/main/tacticalBattle/computeTacticalBattleSnapshot.ts` | Delete the local `mulberry32` and call `createSeededRng(seed, { purpose: 'battlePlacement' })`. The two generators gave identical values for 2,000 seeds and 50 draws each when this plan was written. The file gets shorter, which it needs |

Leave the retry delays in `malformedCompletionRetry.ts` and `openRouterChatTransport.ts` alone, and the New Game dialog's randomize buttons. They don't affect a match.

### Tests

In `randomDrawCapture.test.ts`:

- Two interleaved streams come back in call order, with purposes and seeds.
- A seeded generator gives the same first 20 values with and without a capture. Pin the first three values for one seed as literals, taken from the code before your change.
- `skippedDraws: 5` gives the same next values as calling a plain generator five times first, and records only the later ones.
- When `work` throws, the error propagates and the next capture starts empty.

### Verify

Run the new test, plus `headOnInitiative`, `mercenaryPayroll`, `combatResolution`, `gameActions/fortificationProduction`, `sideAgreements/sideAgreementTalkPersistence`, `tacticalBattle/computeTacticalBattleSnapshot`, and `tacticalBattle/computeTacticalBattleSnapshotDb`. Then run the standard checks.

### Done When

A search finds no `mulberry32` under `src/`, and every remaining `Math.random` under `src/main/` is a retry delay, the one inside `createUnseededRandom`, or a comment.

---

## Phase 2: The Flag and World-Map Turns

**Why:** A frame is taken at the start of a turn. Build queue edits, standing orders, and other changes made later in the turn affect the result, but aren't in that frame or in `orders_committed`.

### Files

- Create `src/main/recorder/fullDetailFlag.ts`, `src/main/recorder/resolutionDetailRecording.ts`, and `src/main/recorder/resolutionDetailRecording.test.ts`.
- Change `src/shared/matchRecording.ts`, `src/main/recorder/matchRecorder.ts`, `src/main/recorder/matchFrameCapture.ts`, `src/main/strategicUnitPreviousHex.ts`, `src/main/gameIpcHandlers.ts`, and `src/main/ipc/meleeInterceptResolveIpc.ts`.
- Update `doc/match-recording.md`, `doc/save-files.md`, and the environment flag list in `README.md`.

### Steps

1. **Flag.** `isFullDetailRequested()` in `fullDetailFlag.ts` returns `isEnvFlagEnabled('AGENT_WARS_RECORD_FULL_DETAIL')`. It reads the flag on every call, as `isRecorderEnabled` does. It must not import `matchRecorder.ts`, which would create a cycle.

2. **Event types.** Add all four new types to `MATCH_EVENT_TYPES` and `MATCH_EVENT_FORMAT_VERSIONS` now, so later phases don't edit the shared file again.

3. **Match start.** Add `fullDetail: isFullDetailRequested()` to the `match_started` payload. Adding a field needs no version change.

4. **Full state.** Add `buildFullStatePayload(ops)` to `matchFrameCapture.ts`. It returns `buildFramePayload(ops)` plus the three growing tables a frame leaves out: `turn_notes_history`, `side_messages`, and `commander_propaganda`. Briefings read them. It must start from `buildFramePayload`, so API keys and other machine-local rows stay out.

5. **In-memory state.** Add `listStrategicPreviousHexes(): readonly (readonly [unitId: string, h3Index: string])[]` to `strategicUnitPreviousHex.ts`, sorted by unit id. This map is never saved, and it decides which side of a battle a unit enters from.

6. **The wrapper.** In `resolutionDetailRecording.ts`:

```ts
export type ResolutionKind =
  | 'orderGathering' | 'strategicTurn' | 'meleeDecision' | 'battleStart' | 'tacticalBeat' | 'battleExit'
  | 'newGame' | 'agreementLimits';

export interface ResolutionDetailRequest<T> {
  readonly kind: ResolutionKind;
  readonly step: StepKey | null;
  readonly context?: unknown;
  readonly succeeded: (result: T) => boolean;
  readonly work: () => T;
}
export function runWithResolutionDetail<T>(request: ResolutionDetailRequest<T>): T;

// Reads the state now and writes nothing. Null when detail is off or the state can't be read.
export interface CapturedResolutionInput {
  readonly step: StepKey;
  readonly payload: unknown;
}
export function captureResolutionInput(
  kind: ResolutionKind, step: StepKey | null, context?: unknown
): CapturedResolutionInput | null;
export function recordResolutionInput(input: CapturedResolutionInput | null): void;
```

   - When the flag is off, the recorder is off, there's no database, or `step` is null, return `request.work()` directly.
   - Otherwise build the input first with `captureResolutionInput`. If that fails, log it and continue without an input event.
   - Run `work` through `captureRandomDraws`, outside any `catch`, so its errors propagate.
   - If `succeeded(result)`, write `resolution_input`, then `random_draws`. If not, write nothing.
   - Both events use visibility `engine`.
   - If a capture is already active (a wrapped call reached from inside another wrapped call), return `request.work()` directly and write nothing, so the outer event keeps the draws and no misleading empty `random_draws` row appears. Add a test case for it.

   Payloads:

```ts
// resolution_input
{ kind, context: context ?? null, tables, strategicPreviousHexes }
// random_draws
{ kind, streams, draws }
```

   Write `random_draws` even when no draw was made. An empty list is a fact the port checks.

7. **Ready.** In `handleGameReady`, wrap only `deps.ready(ordersByOwner)`, with kind `strategicTurn`, step `resolvedStep`, and `succeeded: (result) => result.success`. Leave everything else in order. A turn that pauses for a melee decision has succeeded, so its first part is recorded here.

   **Also capture the state before orders are gathered.** `gatherCommanderOrdersForReady` runs first. It empties the stored AI orders and updates standing orders (status, route, and deleted rows), so the `strategicTurn` input can't show what an unconsulted commander's orders were built from. Right after `seatsWithStoredPlan` is read, before the `await`, call `captureResolutionInput('orderGathering', strategicStep(state.turnNumber), { seatsWithStoredPlan: [...seatsWithStoredPlan] })`. Pass the result to `recordResolutionInput` straight after the success check, before `recordStrategicOrders`. A turn that fails writes nothing. This kind has no `random_draws` event, because gathering draws nothing.

   Two facts to document. A commander that is still planning can store its orders during the wait, so compare `orderGathering` with `orders_committed` only for seats that had finished. And if the app restarts during a melee decision, the turn is planned and resolved again at the same step (`repairStrandedStrategicResolutionPhaseOnDbBootstrap`), so the last `strategicTurn` pair before the `strategic_resolution` is the one that counts.

8. **Melee decision.** In `handleResolveMeleeIntercept`, wrap `deps.resolveMeleeIntercept(payload)` with kind `meleeDecision` and context `{ decision, selectedH3Index: payload.selectedH3Index ?? null }`. That choice isn't recorded anywhere today.

### Tests

In `resolutionDetailRecording.test.ts`, with a seated temporary match:

- Flag on: one input event and one draws event at the given step, in that order. The input holds the state from before `work` changed a table.
- Flag off: no new rows, and the same result.
- `succeeded` returning false writes nothing. A throwing `work` propagates and writes nothing.
- No machine-local value reaches the payload. Copy the sentinel approach from `replayRecording.test.ts`, and keep the comment saying the value is for testing.

Add one case that calls `handleGameReady` with a `ready` fake and the flag on, and checks that the `orderGathering` and `strategicTurn` inputs and the draws all come before `orders_committed`. Give one AI seat stored orders, and check that only the `orderGathering` input still has its `ai_pending_orders` row.

### Documentation

- `doc/match-recording.md`: a new section, Full Detail, describing the flag, when it's read, what it adds, and why the input exists in addition to the frame. Add the `resolution_input` and `random_draws` rows, and the `fullDetail` field.
- `doc/save-files.md`: one sentence saying a match recorded in full detail makes larger saves, and that those saves contain prompts and replies.
- `README.md`: add the flag beside `AGENT_WARS_LOG_FULL_PROMPTS`, with a warning about file size.

### Verify

Run the new test, `gameIpcHandlers`, `recorder/matchRecorder`, `recorder/matchFrameCapture`, `recorder/matchFramePolicy`, `recorder/matchRecordingEvents`, `replay/replayRecording`, and `replay/replayReading`. Then run the standard checks, with `npm run check:renderer-types` because a shared file changed.

---

## Phase 3: Battles, New Matches, and Agreement Choices

### Files

- Create `src/main/openRouter/tacticalDraftStore.ts`.
- Change `src/main/openRouter/commanderPool.ts`, `src/main/ipc/tacticalCommitIpcHandler.ts`, `src/main/ipc/newGameIpcHandler.ts`, `src/main/main.ts`, and `src/main/openRouter/talk/talkRoundPersistence.ts`.
- Extend `src/main/recorder/resolutionDetailRecording.test.ts`. Add `src/main/openRouter/tacticalDraftStore.test.ts`.
- Update `doc/match-recording.md`.

### Steps

1. **Make stored battle drafts readable.** A battle commit takes the commanders' plans from a private map in `commanderPool.ts`. In an AI-only battle, that's where both sides' orders come from, and `tactical_orders_committed` doesn't hold them.

   `commanderPool.ts` is 757 lines, so move the code instead of adding to it. Move the `tacticalDrafts` map and `takeTacticalDraft` into `tacticalDraftStore.ts`. Re-export `takeTacticalDraft` from `commanderPool.ts`, so its importers don't change. The pool's other uses of the map (reset, the launch check, and the settle context) import it from the new module. Add:

```ts
export function listTacticalDrafts(battleId: string): readonly { readonly seatId: AiSeatId; readonly plan: TacticalOpponentPlanPayload }[];
```

   It only reads. It must not remove a draft. Look up each id in `AI_SEAT_IDS` with `tacticalDraftKey`, so nothing has to parse a key. The new module may import `commanderPoolSupport.ts`, but not `commanderPool.ts`, which would create a cycle.

2. **Battle beats.** In the tactical commit handler, wrap `commitHumanTacticalDraftOrders(orders)`:
   - kind `tacticalBeat`, step `beatStep`, `succeeded: (result) => result.success`
   - context `{ battleId, leadPartyId, opposingPartyId, storedDrafts }`, read before the commit. `leadPartyId` and `opposingPartyId` are null when absent.

   Don't change the `orders` object. Its event keeps its current shape.

3. **Battle start and exit.** In `main.ts`, wrap `startTacticalBattleForEnclosingHex(...)` with kind `battleStart` and context `{ enclosingStrategicH3Index }`. Wrap the two `endTacticalBattleSession...` calls with kind `battleExit`, `context: null`, and `succeeded: () => true`. Take `step` from `currentStepKey()` before the call. Keep `stopModelWork` and `clearDeferredPlaybackConsultPending` outside the wrapper, in their current order.

   Opening placement uses a seed made from the battle id, which contains a timestamp, so these draws must be recorded.

   The check for which hexes can offer a battle runs the same placement during Ready, with a fixed probe id (`filterMeleeCandidateHexesWithTacticalEntry`). Its `battlePlacement` draws therefore appear inside `strategicTurn`. They only test whether a battle is possible. Say so in `doc/match-recording.md`.

4. **New match.** In the new-game handler, wrap `resetGameForNewMatch(...)` with kind `newGame`, step `strategicStep(1)`, and `succeeded: () => true`. The wrapper must write after the reset, because the reset clears `match_records`. For this kind, write only `random_draws`: the state before a new match belongs to the previous match. `match_started` is written later by the step boundary, which already handles an earlier row.

5. **Agreement choices.** In `talkRoundPersistence.ts`, wrap the `persistTalkAgreements(...)` call with kind `agreementLimits`, the round's step, and `succeeded: () => true`. Write only `random_draws`, and only when at least one draw was made. The context isn't stored with draws, so add an optional `seatId` to the `random_draws` payload and set it here. It's null for other kinds.

   This call runs inside a transaction, so a rollback also removes the row. That's correct.

Put the rules from steps 4 and 5 in `resolutionDetailRecording.ts`, as a small per-kind setting with a comment, not as conditions at each call site.

### Tests

- `tacticalDraftStore.test.ts`: listing doesn't remove a draft; taking does; another battle's draft isn't listed.
- `resolutionDetailRecording.test.ts`:
  - `newGame` writes draws and no input, and the draws survive a real `resetGameForNewMatch` inside `work`. With one seat set to a random doctrine, the streams include `gameSeed` and `doctrine`.
  - `agreementLimits` writes nothing without a draw, and one row with `seatId` when there is a draw.

### Verify

Run the two tests above, `openRouter/commanderPool`, `openRouter/commanderPoolSupport`, `openRouter/talk/talkRoundPersistence`, `gameActions/aiOnlyTacticalCommit`, and `tacticalBattle/tacticalBattleSession`. Then run the standard checks. Confirm that `commanderPool.ts` has fewer lines than before.

---

## Phase 4: Every Commander's View

**Why:** Today only the human's view and the all-sides view are stored.

### Files

Change `src/main/replay/replayRecording.ts`, `src/main/replay/replayRecording.test.ts`, and `doc/match-recording.md`.

### Steps

1. Add a private `recordSeatViews(step)` to `replayRecording.ts`. When `isFullDetailRequested()`, it writes one `seat_view` per seat in `activeAiSeatIds(getSeatRoster())`.
   - Payload: `{ seatId, snapshot: storedSnapshot(playerViewSnapshot(seatId), false) }`
   - Visibility: `{ seats: [seatId] }`
2. Call it in `recordReplayViewsIfNeeded`, straight after the all-sides snapshot and **before** the early return for a match with no human seat. AI-only matches need these views most.

**Don't use `view_snapshot` for this.** Replay treats any `view_snapshot` whose visibility starts with `seats:` as the player's view (`headerIsInView` in `replayReading.ts`). An AI commander's view stored that way would appear in the player's replay.

`playerViewSnapshot` uses `maskUnexploredTerrain: false`, as the consultation code does, so the stored view matches what planning reads.

### Tests

- Flag on, one human and two AI seats: two `seat_view` rows with the right visibility, no `hexes` list, and fog lists present.
- Flag on, no human seat: one row per AI seat.
- Flag on: `readReplayTimeline` lists the same steps as with the flag off.
- The existing cases, with the flag off, still pass unchanged.

### Verify

Run `replay/replayRecording` and `replay/replayReading`, then the standard checks.

---

## Phase 5: Every Model Request and Reply

**Why:** The port compares briefing text exactly. Only telemetry totals are recorded today.

### Files

- Create `src/main/openRouter/consultExchangeLog.ts` and its test.
- Create `src/main/openRouter/consultRecording.ts`.
- Change `ordersChatRequestHelpers.ts`, `requestOrdersFlow.ts`, and `talk/requestTalk.ts`, all under `src/main/openRouter/`, and `src/main/recorder/matchRecordingEvents.ts`.
- Update `doc/match-recording.md`.

### The Exchange Log

```ts
export interface ConsultExchangeRequest {
  readonly requestLabel: string;
  readonly settings: Readonly<Record<string, unknown>> | null; // body without messages; null = same as the previous request
  readonly sharedMessageCount: number;                          // leading messages repeated from the previous request
  readonly messages: readonly unknown[];                        // the messages after those
  readonly reply: { readonly ok: true; readonly status: number; readonly bodyText: string }
    | { readonly ok: false; readonly status: number | null } | null;
}
export interface ConsultExchangeLog {
  readonly stateAtStart: FramePayload;
  noteRequest(requestLabel: string, body: Readonly<Record<string, unknown>>): (result: OpenRouterChatTransportResult) => void;
  requests(): readonly ConsultExchangeRequest[];
}
export function createConsultExchangeLog(): ConsultExchangeLog | null;
```

- `createConsultExchangeLog` returns null when the flag is off or the state can't be read. It calls `buildFullStatePayload`.
- A consultation resends its whole conversation each round. Storing only the new messages keeps rows small. Compare messages by their JSON text. A retry can change earlier messages, so count only the leading messages that match.
- `noteRequest` must copy the body to JSON **when called**. The tool loop keeps adding to the same `messages` array.
- Don't store a failed reply's error text. Provider errors can contain account details. The status is enough, and telemetry already has the error.
- Nothing here may throw into a consultation.

To rebuild request N: take request N-1's full messages, keep the first `sharedMessageCount`, and append `messages`.

### Steps

1. Add an optional `exchangeLog?: ConsultExchangeLog | null` field to `OrdersChatRequestSettings`.
2. In `postOrdersChatRequest`, change only the inner `send`. Build the final body with `applyProviderSortToChatBody`, note the request, await `post`, note the result, and return it. Every caller and every fallback retry already goes through `send`.
3. `requestOrdersFlow.ts` is 616 lines and must not grow. Create `consultRecording.ts` with one function that does what both `finally` blocks do now: build the summary, log it, check `consultStillOnOpenMatch`, and record. It returns nothing, and takes one parameter object with `telemetry`, `exchangeLog`, `matchIdAtStart`, `generationAtStart`, `step`, and `stage`. Use it in both `requestOrdersFlow.ts` and `requestTalk.ts`.
4. Create the exchange log:
   - In `requestOrdersFlow.ts`, after the early failure checks and **before** `expireAndUpdateStatus`, which changes stored state.
   - In `requestTalk.ts`, before `readTalkPromptInput`.
5. Add `recordConsultationExchange` to `matchRecordingEvents.ts`. Payload: `{ stage, seatId, modelId, stateAtStart, requests }`. Visibility matches `recordConsultation`. Write it directly after the `consultation` event, and only when at least one request was sent.

### Tests

`consultExchangeLog.test.ts`:

- Two requests that share messages rebuild to the exact originals, even when the source array changed after `noteRequest`.
- A changed earlier message lowers `sharedMessageCount`.
- A failed reply stores its status and no error text.

Add one case to the existing `openRouter/talk/requestTalk.test.ts` and one to a test that already runs `requestOrders` with `setChatTransportOverrideForTests` (`holdAutomaticFireAgainstConsult.test.ts` shows how). With the flag on, the recorded situation text equals what the fake transport received, and the saved API key appears nowhere in the payload. With it off, there's no row.

### Documentation

Say in `doc/match-recording.md` that the low-level transport can resend a request after a network error or with a lower token limit, that those resends appear in telemetry `attempts` and not as separate requests, and how to rebuild a conversation.

### Verify

Run the new test, `openRouter/ordersChatRequestHelpers`, `openRouter/talk/requestTalk`, `openRouter/requestOrdersSeats`, `openRouter/promptContracts`, `openRouter/holdAutomaticFireAgainstConsult`, and `recorder/matchRecordingEvents`. Then run the standard checks. Confirm that `requestOrdersFlow.ts` is 616 lines or fewer.

---

## Phase 6: Large Recordings and the Coverage Command

**Why:** The user needs to know whether the matches they played are enough, and whether a recording is complete. A full-detail match is also much larger than an ordinary one, and today's export may not handle it.

### Large Recordings

On turn 1, with two sides, one stored state is about 290 KB of JSON on the global map and 480 KB for Western Europe. Full detail stores several per turn, and several more per battle beat, so a long match with AI-only battles can decode to hundreds of megabytes. `writeMatchRecordingFile` decodes every record into memory at once, in the main process, then joins and compresses everything in one call. If that runs out of memory, the match can't be exported. Fix it before adding the command:

1. In `matchRecordingExport.ts`, list only the record ids (`SELECT record_id FROM match_records ORDER BY record_id`), then read, encode, and release one record at a time with `readMatchRecord`. Take `recordCount` and `lastRecordId` from the ids. Throw if a record is missing. Don't add to `matchRecordStore.ts`, which has 588 lines.
2. Write the file in parts. Collect encoded lines until they pass 4 MB, compress them with `gzipSync`, and append them to the temporary file. A gzip file may hold several parts in a row, and `gunzipSync` and the header check in `readRecordingFileSummary` both read them. Keep the temporary name, the rename, and the cleanup. Also close and delete the temporary file when a write fails.
3. In `matchRecordingFile.ts`, add an async reader that never holds the whole file. It reports the header, then each record, and rejects on a cut-off or invalid file. Build it on `pipeline` from `node:stream/promises` with `createGunzip` and `readline`, because a plain `.pipe` loses errors. Reuse the existing line parsers.

```ts
export function visitRecordingFile(filePath: string, visit: {
  readonly header: (header: RecordingHeader) => void;
  readonly record: (record: MatchRecord) => void;
}): Promise<void>;
```

`RECORDING_FILE_FORMAT_VERSION` stays 1, because the lines don't change. Leave `recording:summary` as it is, and say in `doc/match-recording.md` that it loads the whole file.

### Files

- Create `src/main/recorder/recordingCoverage.ts`, `recordingCoverageCli.ts`, and `recordingCoverage.test.ts`.
- Add `"recording:coverage": "node dist/main/recorder/recordingCoverageCli.js"` to `package.json`.
- Change `src/main/recorder/matchRecordingExport.ts` and `src/main/recorder/matchRecordingFile.ts`, and their tests.
- Update `doc/match-recording.md`, including its section on the recording file.

Split `recordingCoverage.ts` into a completeness module and a mechanics module if it passes 600 lines.

### Behavior

`npm run recording:coverage -- <file> [<file> ...]` reads each recording, prints a report, and exits 0 only when every file is complete and the set covers everything. Follow `recordingSummaryCli.ts` for structure and messages. Read each file with `visitRecordingFile`, one at a time, and keep only its facts: never a list of records or payloads. The sealift and airlift checks need only small sets of unit ids carried between records. A file that can't be read is reported and counts as rejected, and the other files are still checked. If the same match (`matchId`) is passed twice, count its map once.

### Completeness, per File

A file that fails any check is rejected: it's listed with its reasons, and its mechanics don't count.

| Check | Rule |
|---|---|
| Full detail | `match_started.fullDetail` is `true`. Otherwise report "Recorded without full detail" and skip the other checks |
| From the start | `firstRecordedTurn` is 1, and there is a `random_draws` of kind `newGame` |
| Finished | A `match_ended` event exists |
| Turns | Every step with a `strategic_resolution` has a `resolution_input` of kind `orderGathering`, and a `resolution_input` and a `random_draws` of kind `strategicTurn` |
| Melee decisions | Every `resolution_input` of kind `meleeDecision` has a `random_draws` of that kind at its step |
| Battle starts | The battles that appear in `tactical_resolution` steps of one turn don't outnumber the `battleStart` inputs, or the `battleStart` draws, at that turn's strategic step |
| Beats | Every step with a `tactical_resolution` has both events of kind `tacticalBeat` |
| Views | Every frame's step has a `seat_view` for each seat in that frame whose `kind` is `ai` and whose `out_turn` is null |
| Consultations | For each step, seat, and stage, there are at least as many `consultation_exchange` events as `consultation` events with `modelCalls` above 0 |

These per-step checks also catch a match that was resumed with the flag off.

### Mechanics, Across the Set

| Requirement | Evidence |
|---|---|
| One global match, three or more sides | The frame's `game_config` has no `game_map_id`, or `global`; three or more `seats` rows |
| Two regional matches on different maps, three or more sides | Two other distinct `game_map_id` values |
| Sealift | A land unit assigned to a naval unit in `unit_transport_assignments`, and later alive, unassigned, and on a different hex |
| Airlift | An `airDropMoves` entry with `infantryUnitIds`, or a `resolvedFerryMoves` unit that carries a land unit in the same step's `resolution_input` |
| Missiles | A non-empty `missileLaunches` |
| Air strike on urban, airport, and seaport | One requirement each: an `airStrikeDiceRolls` entry with that `infrastructureType`. Every strike on infrastructure records one, hit or miss, because the target always fires back |
| Fortifications | A non-empty `fortificationReports` |
| Mercenaries | A unit with `is_mercenary` 1 |
| Agreements, and messages | One requirement each: `agreement_recorded`, and `message_sent` |
| Human battle | A `tacticalBeat` input whose context has a null `leadPartyId` |
| AI-only battle | A `tacticalBeat` input whose context has a `leadPartyId` |

Read combat evidence from both `strategic_resolution` and `tactical_resolution`. Confirm each field name against its type in `src/shared/ipc/` before using it. Read table columns by name from `columns`, never by position.

### Tests

Build small synthetic recordings in the test:

- A complete set passes.
- A recording without full detail is rejected, and its mechanics don't count.
- A missing draws event names the step.
- Two matches on the same region count once.
- Each mechanic's evidence rule matches one positive case. Use a table-driven test.
- The command exits 1 with one sentence for an unreadable file.

In the existing export and file tests:

- A recording that spans more than one gzip part reads back the same with `readRecordingFile` and `visitRecordingFile`, and `readRecordingFileSummary` returns its counts. Pass a small part size through an optional argument, so the test stays small.
- `visitRecordingFile` rejects a cut-off file.

### Verify

Run `recorder/recordingCoverage`, `recorder/matchRecordingExport`, `recorder/matchRecordingFile`, and `recorder/matchRecordingSummary`, then the standard checks.

---

## Phase 7: H3 Golden Files

**Why:** The port replaces h3-js with pocketken.H3 and must prove they agree.

### Files

- Create `scripts/golden-data/h3GoldenCases.cjs` (builds the cases), `scripts/golden-data/export-h3-golden.cjs` (the command), and `scripts/golden-data/h3GoldenCases.test.cjs`.
- Add `"golden:h3": "node scripts/golden-data/export-h3-golden.cjs"` to `package.json`.
- Add the test to the script test list in `scripts/run-main-node-tests.cjs`, so the full suite runs it.
- Write output to `F:\Projects\Personal\agent-wars-godot\reference\h3\`. Don't commit golden files to this repository.

### Command

`npm run golden:h3 -- <output folder>`. The folder is required; there's no default. It writes one `<functionName>.jsonl.gz` per function, plus `manifest.json`. It needs the extracted `region_manifest.json` files, and names `npm run generated:extract` when they're missing.

Each line is one case:

```json
{"args":["81083ffffffffff",2],"result":["..."]}
{"args":["81083ffffffffff","8126bffffffffff"],"errorCode":1}
```

**Errors are golden values too.** `gridPathCells` and `cellToLocalIj` fail for most distant pairs on the global map, and the game's fallback code relies on that. Record the h3-js error's `code`. Never drop a failing case.

Keep full double precision and h3-js's own array order. Output must be identical on every run, so use no timestamps, no `Math.random`, and sorted inputs. `manifest.json` holds the h3-js version, the app version, the case count per file, and the SHA-256 of each file's **uncompressed** text.

### Cells

| Map | Strategic resolution | Battle resolution | Cells |
|---|---|---|---|
| Global | 1 | 4 | All 842 |
| Western Europe (`western_europe`) | 3 | 6 | Manifest `hexes[].h3_index` (272) |
| Eastern Asia (`eastern_asia`) | 2 | 5 | Manifest `hexes[].h3_index` (276) |

Read the regional resolutions from `res_s` and `res_t`.

### Cases for All 18 Functions

| Function | Cases |
|---|---|
| `latLngToCell` | At least 400 points at resolutions 1 to 6: an even spread over the globe, both sides of the 180° meridian, near and at both poles, pentagon centers, and the center of every regional cell |
| `cellToLatLng`, `cellToBoundary`, `getResolution`, `isPentagon`, `isValidCell` | Every map cell, plus all pentagons at resolutions 1 to 6. `isValidCell` also gets invalid strings |
| `cellToChildren` | Every map cell, to its battle resolution |
| `cellToCenterChild` | Every map cell, to its battle resolution |
| `cellToParent` | The first and last child of every map cell, to its strategic resolution |
| `gridDisk` | Every map cell at distances 0 to 3, plus pentagons |
| `gridDistance`, `gridPathCells`, `cellToLocalIj` | Every map cell with each neighbor within 2, and with 5 cells spread across its map by a fixed stride. Include battle-resolution pairs inside 10 parents per map, and pairs that cross the 180° meridian |
| `originToDirectedEdges` | Every map cell, plus pentagons |
| `directedEdgeToCells`, `directedEdgeToBoundary` | Every edge from the row above |
| `getRes0Cells` | One case |
| `getPentagons` | Resolutions 0 to 6 |

When this plan was written, the largest file (`cellToChildren`) compressed to about 1.2 MB, so size isn't a concern.

### Tests

- **Drift guard:** scan non-test `.ts` files under `src/` for names imported from `h3-js`, ignoring type-only imports, and check that the exporter covers exactly that set.
- Building the cases twice gives identical text.
- Distant global pairs include at least one `errorCode`.
- `latLngToCell` has at least 400 cases.

### Verify

Run `node scripts/golden-data/h3GoldenCases.test.cjs`. Run the command twice, into two scratch folders, and compare the manifests. Then write to the `agent-wars-godot` folder above.

In that repository, create only files under `reference/`. Never stage, commit, push, or switch branches there, and leave its existing change to `agent-wars-godot.code-workspace` alone. Check with `git status --short` before and after.

---

## Phase 8: Input Audit and Match Guide

### The Input Audit

The milestone's hypothesis is that each recorded turn holds everything its outcome depends on. Test it by reading; don't just copy the table below.

Add a section, What a Turn's Outcome Depends On, to `doc/match-recording.md`. It's a table with the columns Input, Where It Is Recorded, and Notes. Work through `doc/combat-rules-v3.md`, `doc/hybrid-ai.md`, `doc/ai-tools.md`, and `doc/commander-messages.md` section by section, and check each claim in the code. Start from these rows:

| Input | Where it is recorded |
|---|---|
| Units, control, production, treasury, infrastructure, weather settings, match options | `resolution_input` tables |
| Terrain | The recording's `static` line, plus the generated packs of the same version |
| Human orders | `orders_committed`, and the pending tables in `resolution_input` |
| AI orders, including standing orders and operations | `orders_committed` per owner. What they were built from is the `resolution_input` of kind `orderGathering` |
| The melee decision | `resolution_input` context, kind `meleeDecision` |
| Battle orders from the player | `tactical_orders_committed` |
| Battle orders from commanders | `resolution_input` context `storedDrafts`, or the player's payload |
| Previous hexes, for battle entry sides | `strategicPreviousHexes` |
| Random draws | `random_draws` |
| Choices made from a hash of the match seed, such as which AI-only battle is offered and where a unit is born | Not draws. Derived from `game_seed` and the state |
| Opening positions in a battle | `random_draws`, kind `battleStart`, and the next frame |
| What a briefing was built from | `consultation_exchange` `stateAtStart` |
| Briefing text and reply | `consultation_exchange` `requests` |
| The attack mix a callback trigger compares with (`lastAttackMixBySeat`) | Not recorded. It only decides whether a commander is consulted, and the consultations themselves are recorded |

Also check every module-level `let` and `Map` in `src/main/` that holds match state, because frames can't show those. Check these by name: `activeTacticalBattle`, the callback stash, the transport baseline, `stagedPicks`, `pendingMeleeIntercept` (rebuilt by resolving the turn's first part), `spentMissiles` and `turnDifferences` (both feed statistics), `destroyedBattleParents`, and the model capability and credit limits that shape a request. Several have a saved copy in `game_config`, which the input holds. Confirm that the saved copy is current when the input is read.

Check each `Date.now()` limit in `src/main/` too. One that can cut a calculation short makes a result depend on the machine's speed, and a recording can't reproduce that. Start with the tool loop and the march preview.

**If you find an input that isn't recorded and affects an outcome:** add it to the `resolution_input` context or payload with a test, if that's a small, read-only change. Otherwise list it under Known Gaps in that section, and report it. Log either choice as a decision.

### The Match Guide

Create `doc/reference-matches.md` and add it to the index table in `doc/README.md`. Write it for the user, not for an agent. Check every control name in `doc/ux/new-game-dialog.md` and `doc/how-to-play.md`. Include:

1. **Before you start.** Use the 3.10.3 build. Set `AGENT_WARS_RECORD_FULL_DETAIL=1` in `.env`, and make sure `AGENT_WARS_DISABLE_RECORDER` is unset. Set the flag before starting the match, and keep it on every time the match is resumed. Choose a nickname you're happy to have in a repository, since the recording stores it. Expect larger saves, a pause when the recording is written, and real model costs. The flag goes in the `.env` file in the game's working directory, which the README's See the Prompts section explains for each system. The coverage command runs from a copy of this repository after `npm install` and `npm run build:main`, not from the packaged game.
2. **Three matches.** For each: the map, sides, options, and which mechanics to aim for.
   - Global, you and two or more commanders. Aim for sealift, airlift, missiles, and a battle you fight.
   - Western Europe, you and two or more commanders. Aim for air strikes on a city, an airport, and a seaport, plus fortifications and mercenaries.
   - Eastern Asia, Observe only, three or more commanders, with AI-only battles on. This is the only setup that gives AI-only battles from the first turn. Keep AI-to-AI messages and agreements on.
   - A turn limit is available only under the victory rule Most city hexes at turn limit, and 20 is the smallest (`TURN_LIMIT_OPTIONS`). End match is the other way to finish. In the Observe match, set Beat limit to 20 to keep the recording small.
   - Use the smallest turn limit that leaves room for the list, and turn on the origin, terrain, weather, and tech bonuses in at least one match, so their rules are recorded too.
3. **Finish the match.** A recording is written only when the match ends. Say where the file is.
4. **Check it.** The `recording:coverage` command, what a rejection means, and what to do about a missing mechanic.
5. **Where the files go.** `agent-wars-godot/reference/recordings/`.

### Verify

Run the link check on the changed documents. Confirm that each symbol named in the audit table exists in `src/`. If you changed code, run its tests and the standard checks.

---

## Phase 9: Prepare Version 3.10.3

Follow Before the Build in `doc/releasing.md`. Commit 66ad96a shows the same work for 3.10.2. Don't publish, tag, or start a workflow.

### Steps

1. Run `npm version 3.10.3 --no-git-tag-version`.
2. Create `doc/release-notes/v3.10.3.md` from the 3.10.2 notes. What's in 3.10.3 covers the full-detail recording flag, the coverage command, and the H3 export, and says plainly that game rules and commander prompts are the same as 3.10.2. Follow the folding rules for earlier releases exactly: the 3.10.2 block goes on top, and the fourth block moves into More releases.
3. Update the version statements: the executable names, Status version, and release list in `README.md`; the shipping version and release paragraphs in `doc/README.md`; and the placeholder in `.github/ISSUE_TEMPLATE/bug_report.yml`. Keep every earlier summary.
4. Leave the test count in `README.md` for the final review stage, which runs the full suite. Say so in your report.
5. Confirm that no prompt changed: `git diff main --stat -- src/main/briefing src/main/openRouter/promptSpec` is empty. Read the diff of `src/main/openRouter/`, and confirm that it changes recording only, not the text or settings sent to a model.
6. Confirm that no dependency was added, so the notices file needs no change. Run `npm run notices:check`.

### Verify

Run the link check on the changed Markdown files. Check that the new notes are under 125,000 characters and that their `<details>` tags balance. Search for `3.10.2`, and confirm that every remaining mention is historical.

---

## Phase 10: Update `agent-wars-godot`

Work in `F:\Projects\Personal\agent-wars-godot`. Read its `AGENTS.md` first. Leave everything uncommitted and unstaged. Don't touch `agent-wars-godot.code-workspace`.

### Steps

1. **Golden files.** Run `npm run golden:h3` again into `reference/h3/`, so the manifest shows 3.10.3.
2. **Create `reference/README.md`.** Describe the line format, how errors are recorded, the manifest, the command that regenerates the files, and where recordings go. Advise comparing coordinates with a small tolerance, and cells and arrays exactly. Say that no recordings exist yet. Link to `doc/match-recording.md` and `doc/reference-matches.md` in this repository at tag `v3.10.3`.
3. **Move the pin.** Change the frozen reference from `v3.10.2` to `v3.10.3` wherever a document states which version is the authority or links to it. Search for `3.10.2`. Known places: `AGENTS.md`, `README.md`, `doc/README.md`, `doc/devleopment-plan-godot-v2.md`, `doc/combat-rules-v4.md`, `doc/game-vision-v3.md`, and `doc/ux-specification.md`. Where it helps, say that 3.10.3 has the same rules and prompts as 3.10.2 and adds full-detail recording.
4. **Milestone G0.1.** In the development plan, correct the pin, note that the leftover plan was already moved, and state what's done and what remains: the user still has to play the matches. Don't mark the milestone complete.
5. **Recorded turns.** In `doc/architecture-v1.md`, update the description of a recorded turn to name the actual events and the opt-in flag.

### Verify

- Run this repository's link checker on the changed Markdown files there.
- `git diff --stat` there shows only the intended documents, and `git status --short` shows the workspace change exactly as it was before.
- Links to tag `v3.10.3` won't work until the user publishes the release. Put that in your report.

---

## Final Acceptance

- [ ] With the flag off, a match records the same events as before, apart from the `fullDetail` field.
- [ ] With the flag on, each turn and battle beat has its input, draws, views, and exchanges.
- [ ] No API key appears in any payload.
- [ ] Exporting a match and checking its coverage never hold the whole decoded history in memory.
- [ ] The coverage command rejects a recording made without full detail.
- [ ] The golden files cover exactly the h3-js functions `src/` imports, and regenerate identically.
- [ ] The audit table covers every input, with gaps stated.
- [ ] Version 3.10.3 is prepared, not published.
- [ ] `agent-wars-godot` has only uncommitted, unstaged edits to the listed files.

## Left for the User

1. Publish and tag 3.10.3.
2. Play the three reference matches with `doc/reference-matches.md`.
3. Run `recording:coverage` on them, and copy the files to `agent-wars-godot/reference/recordings/`.
4. Review and commit the changes in `agent-wars-godot`.
