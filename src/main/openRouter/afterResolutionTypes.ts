/**
 * The deps and result shapes of the post-resolution and post-beat consults.
 *
 * Purpose: Keeps the injection and return contracts of `afterResolution` and `afterTacticalBeatResolution` apart from the consult code.
 * When to use: Anywhere that needs to name what those consults take or return.
 * Expected outcome: Types only; nothing here runs.
 * Exceptions: None.
 */

import type { CommanderAbsenceReason } from '../../shared/commanderStatus';
import type { AiSeatId } from '../../shared/seatIds';
import type { RequestAiOrdersResult } from '../../shared/ipcTypes';
import type { TacticalOpponentPlanPayload } from '../../shared/ipc/consultationPushTypes';
import type { TacticalBattleSnapshot } from '../../shared/tacticalBattleTypes';
import type { GameStateSnapshot } from '../gameDb';
import type { TalkRound } from './talk/talkRound';

/**
 * What a post-resolution consult needs from the process that calls the model.
 *
 * Purpose: `afterResolution` stays free of the OpenRouter client. The runner injects the call.
 * When to use: `runEventDrivenAfterResolutionConsultation`.
 * Expected outcome: A model id, a tool list, a key check, and one order request for the seat being consulted.
 * Exceptions: `requestOrders` may reject. This module logs that and returns `consulted: false`.
 */
export interface AfterResolutionDeps {
    /**
   * The model this seat's consult should call.
   *
   * Contract: A blank or missing id skips the consult.
   * When to use: Passed through to `requestOrders`.
   * Expected outcome: The stored model for the seat, or the fallback when that seat has no commander row.
   * Exceptions: None.
   */
modelId: string;
    /**
   * Tool names the consult may call.
   *
   * Contract: The names enabled for this Ready.
   * When to use: The `requestOrders` options.
   * Expected outcome: The consult uses this list.
   * Exceptions: None.
   */
enabledToolNames: string[];
    /**
   * Whether an API key is configured.
   *
   * Contract: False skips the consult without a network call.
   * When to use: Before `requestOrders`.
   * Expected outcome: `consulted: false` when this returns false.
   * Exceptions: None.
   */
hasKey: () => boolean;
    /**
   * Asks the model for this seat's orders.
   *
   * Contract: `options.seatId` is the seat `afterResolution` was given. `usePrecomputation` is required here.
   * When to use: After the loss and subscription checks decide a consult should run.
   * Expected outcome: That seat's order result. A rejection is logged and the consult reports `consulted: false`.
   * Exceptions: May reject.
   */
requestOrders: (
    state: GameStateSnapshot,
    modelId: string,
    options: { seatId: AiSeatId; enabledToolNames: string[]; usePrecomputation: boolean; signal?: AbortSignal }
  ) => Promise<RequestAiOrdersResult>;
  /**
   * Aborts this consult when the player stops opponent planning or the waiter gives up.
   *
   * Contract: When aborted, or when `requestOrders` returns `Cancelled`, pending orders are left as they were.
   * When to use: The post-resolution runner passes the attempt signal.
   * Expected outcome: A cancel returns `{ consulted: false }` without `clearAiPendingOrders`.
   * Exceptions: None.
   */
  signal?: AbortSignal;
  /**
   * The wave's talk round.
   *
   * Contract: Optional. Absent means this consult does not wait on a round.
   * When to use: The post-resolution runner passes the round from the consult request.
   * Expected outcome: The seat talks when the policy consults, and abstains otherwise, before orders.
   * Exceptions: None.
   */
  readonly talkRound?: TalkRound | null;
}

/**
 * What a strategic post-resolution consult returns to Ready.
 *
 * Purpose: The runner copies strategy, message, tool counts, and cost onto the IPC result.
 * When to use: The return of `afterResolution`.
 * Expected outcome: `consulted` is false when the consult did not run. The other fields are set only when the model returned them.
 * Exceptions: None.
 */
export interface AfterResolutionResult {
    /**
   * Whether the model call finished and stored orders.
   *
   * Contract: False when the consult was skipped, cancelled, or failed.
   * When to use: Ready's consulted flag for this seat.
   * Expected outcome: True only after a successful `requestOrders`.
   * Exceptions: None.
   */
consulted: boolean;
    /**
   * The strategy prose the model returned.
   *
   * Contract: Omitted when the model returned none.
   * When to use: The Ready result and the strategy toast.
   * Expected outcome: The model's strategy text, or absent.
   * Exceptions: None.
   */
strategy?: string;
    /**
   * The broadcast to the commander's own people that the model returned.
   *
   * Contract: Omitted when the model returned none.
   * When to use: The pool dispatch, which carries the broadcast to the message dialog.
   * Expected outcome: The model's propaganda text, or absent.
   * Exceptions: None.
   */
propaganda?: string;
  /**
   * How many times each tool group ran during the consult.
   *
   * Contract: Omitted when the model result has no counts. Present on a failed or cancelled consult when tools had already run.
   * When to use: The post-resolution runner copies this onto the pool outcome.
   * Expected outcome: The counts `requestOrders` returned.
   * Exceptions: None.
   */
toolInvocationCounts?: Record<string, number>;
    /**
   * Dollar cost of the successful post-resolution consultation, when the model call reported one.
   *
   * Contract: Optional non-negative dollar amount; set only when the consultation succeeded and reported a cost.
   * When to use: Copy onto the Ready result or the deferred consult push so the match readout can add it.
   * Expected outcome: A finite number when `requestOrders` returned one; omitted otherwise. Never `NaN`.
   * Exceptions: None.
   */
cost?: number;
  /**
   * Why this consult did not call the model, when the skip has a player-facing reason.
   *
   * Contract: Omitted when the consult ran, and when a cancel should leave the tab disabled. `consult_failed` covers a missing model or key, a failed request, and an exception.
   * When to use: The post-resolution runner copies this onto the pool outcome.
   * Expected outcome: A `CommanderAbsenceReason`, or absent.
   * Exceptions: None.
   */
  absenceReason?: CommanderAbsenceReason;
}

/**
 * What a post-beat consult needs from the process that calls the model.

 * Purpose: Same injection surface as strategic `afterResolution`, but `requestOrders` may pass `tacticalAiBattle`.
 * When to use: `runEventDrivenAfterTacticalBeatConsultation` from the tactical commit IPC path.
 * Expected outcome: Successful tactical consultations return `tacticalOpponentPlan` for the renderer buffer; the LLM runs when tactical mandatory rules or subscription events fire, or when the opponent had no beat-time unit actions (strategic-style cadence plus idle-opponent parity).
 * Exceptions: None.
 */
export interface AfterTacticalBeatResolutionDeps {
  /**
   * OpenRouter (or adapter) model id used for the tactical consultation call.
   *
   * Contract: Non-empty model identifier understood by the shared `requestOrders` path.
   * When to use: Passed through to `requestOrders` alongside tactical battle context.
   * Expected outcome: Same model selection semantics as strategic after-resolution flows.
   * Exceptions: None at this boundary; invalid ids fail inside `requestOrders`.
   */
  modelId: string;
  /**
   * Tool names enabled for the tactical consultation request.
   *
   * Contract: Subset of tools the engine allows for tactical AI planning in this build.
   * When to use: Mirroring the tool allowlist used for strategic orders when reusing `requestOrders`.
   * Expected outcome: `buildToolDefinitions` receives a consistent list for the tactical prompt.
   * Exceptions: None.
   */
  enabledToolNames: string[];
  /**
   * Predicate indicating whether an API key is available for outbound LLM calls.
   *
   * Contract: When false, consultation must skip network without throwing from this module.
   * When to use: Gate optional LLM invocation after mandatory tactical rules run.
   * Expected outcome: Caller observes `consulted: false` when key is missing.
   * Exceptions: None.
   */
  hasKey: () => boolean;
  /**
   * Shared AI order request entry point reused with tactical options.
   *
   * Contract: Must accept `tacticalAiBattle` in `options` when provided and return the same `RequestAiOrdersResult` shape as strategic callers.
   * When to use: Injected to avoid a circular dependency on the concrete OpenRouter client.
   * Expected outcome: Buffered tactical rows when the model returns a valid tactical plan payload.
   * Exceptions: Propagates only when the adapter surfaces structured failures; otherwise swallowed by caller policy.
   */
  requestOrders: (
    state: GameStateSnapshot,
    modelId: string,
    options: {
      seatId: AiSeatId;
      enabledToolNames: string[];
      usePrecomputation?: boolean;
      tacticalAiBattle?: TacticalBattleSnapshot;
      signal?: AbortSignal;
    }
  ) => Promise<RequestAiOrdersResult>;
  /**
   * Aborts this post-beat consult when the player stops tactical planning or the waiter gives up.
   *
   * Contract: A cancel does not clear strategic pending orders and does not attach a tactical plan.
   * When to use: The post-beat runner passes the attempt signal.
   * Expected outcome: `{ consulted: false, attachTacticalOpponentPlanToIpc: false }`.
   * Exceptions: None.
   */
  signal?: AbortSignal;
  /**
   * The wave's talk round.
   *
   * Contract: Optional. Absent means this beat does not wait on a round.
   * When to use: The post-beat runner passes the round from the consult request.
   * Expected outcome: The seat talks when the policy consults, and abstains otherwise, before orders.
   * Exceptions: None.
   */
  readonly talkRound?: TalkRound | null;
}

/**
 * What a post-beat consult returns to the tactical commit.

 * Purpose: Returns buffered opponent tactical rows when event-driven consultation fires after a tactical beat.
 * When to use: Consumed by `game:commitHumanTacticalDraftOrders` IPC (main awaits consultation, then merges fields onto the invoke result for the renderer).
 * Expected outcome: `tacticalOpponentPlan` when the model returned a valid plan; `attachTacticalOpponentPlanToIpc` tells main whether to merge any plan field at all.
 * Exceptions: None.
 */
export interface AfterTacticalBeatResolutionResult {
  /**
   * Whether an LLM-backed tactical consultation was attempted and completed successfully.
   *
   * Contract: True only when the optional model call ran to completion without being skipped for missing key or policy.
   * When to use: Renderer and IPC layers decide whether to trust `tacticalOpponentPlan` as fresh.
   * Expected outcome: False when skipped, failed softly, or keyless short-circuit after mandatory work.
   * Exceptions: None.
   */
  consulted: boolean;
  /**
   * Opponent tactical plan rows for renderer buffering when consultation succeeded.
   *
   * Contract: When present, payload is validated tactical-only opponent rows for the commander pool.
   * When to use: After `afterTacticalBeatResolution` returns with a model-produced plan.
   * Expected outcome: Undefined when not consulted or model returned no tactical plan.
   * Exceptions: None.
   */
  tacticalOpponentPlan?: TacticalOpponentPlanPayload;
  /**
   * Optional short natural-language strategy summary from the tactical consultation.
   *
   * Contract: Opaque diagnostic text for logs or UI; not authoritative for game rules.
   * When to use: When the adapter exposes strategy text alongside tool results.
   * Expected outcome: Undefined when the model did not emit strategy content.
   * Exceptions: None.
   */
  strategy?: string;
  /**
   * Optional broadcast to the commander's own people from the tactical consultation.
   *
   * Contract: Opaque text for the message dialog; not authoritative for game rules.
   * When to use: The pool dispatch, which carries the broadcast to the message dialog.
   * Expected outcome: Undefined when the model did not emit a broadcast.
   * Exceptions: None.
   */
  propaganda?: string;
  /**
   * Tool invocation counts for the tactical consultation pass, when collected.
   *
   * Contract: Omitted when the model result has no counts. Present on a failed or cancelled consult when tools had already run.
   * When to use: The post-beat runner copies this onto the pool outcome.
   * Expected outcome: The counts `requestOrders` returned.
   * Exceptions: None.
   */
  toolInvocationCounts?: Record<string, number>;
  /**
   * Dollar cost of the successful tactical post-beat consultation, when the model call reported one.
   *
   * Contract: Optional non-negative dollar amount; set only when the consultation succeeded and reported a cost.
   * When to use: Copy onto the tactical consult merge so the match readout can add it once.
   * Expected outcome: A finite number when `requestOrders` returned one; omitted otherwise. Never `NaN`.
   * Exceptions: None.
   */
  cost?: number;
  /**
   * When true, the tactical commit result includes `tacticalOpponentPlan` so the screen can start another battle consult when that plan is empty.
   *
   * Contract: True only after mandatory/subscription evaluation decided to invoke `requestOrders` (including failed or empty model responses); false when the beat was skipped before any LLM call (same idea as strategic omitting draft updates when no consultation ran).
   * When to use: `runEventDrivenAfterTacticalBeatConsultation` and `main` merge logic branch on this instead of always sending a plan field.
   * Expected outcome: False leaves the pool's stored plan alone when no consultation ran. True with no plan means this beat stored nothing new.
   * Exceptions: None.
   */
  attachTacticalOpponentPlanToIpc?: boolean;
  /**
   * Why this beat did not call the model, when the skip has a player-facing reason.
   *
   * Contract: Omitted for a cancel and for a neutral party. `no_units_in_battle` is the annihilation skip. `no_new_consult` is a beat that did not require a new plan.
   * When to use: The post-beat runner copies this onto the pool outcome.
   * Expected outcome: A `CommanderAbsenceReason`, or absent.
   * Exceptions: None.
   */
  absenceReason?: CommanderAbsenceReason;
}
