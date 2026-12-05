/**
 * The argument shapes of the post-resolution consult runners.
 *
 * Purpose: Keeps what Ready, melee resolve, and the tactical commit hand the consult runners apart from the runner code.
 * When to use: Building or storing arguments for `runEventDrivenAfterResolutionConsultation` or `runEventDrivenAfterTacticalBeatConsultation`.
 * Expected outcome: Types only; nothing here runs.
 * Exceptions: None.
 */

import type { AiSeatId } from '../../shared/seatIds';
import type { GameStateSnapshot } from '../gameDb';
import type {
  ReadyResult,
  RequestAiOrdersResult,
  TacticalCommitResolutionPlayback,
} from '../../shared/ipcTypes';
import type { TacticalBattleSnapshot } from '../../shared/tacticalBattleTypes';

/**
 * Fields shared by a strategic Ready consult and a tactical beat consult.
 *
 * Purpose: The two runners wait, log, and call a model the same way. Each runner adds its own resolution payload.
 * When to use: The base of `StrategicConsultArgs` and `TacticalBeatConsultArgs`.
 * Expected outcome: Enough to decide whether to consult, which model to fall back to, and how long to wait.
 * Exceptions: None.
 */
export interface PostResolutionConsultArgs {
  /**
   * Whether this match consults after resolution.
   *
   * Contract: False skips the runner and returns an empty result.
   * When to use: The Events choice from the Ready or commit payload.
   * Expected outcome: The runner returns immediately when this is false.
   * Exceptions: None.
   */
  readonly useEventDrivenConsultation: boolean;
  /**
   * Whether Run is on for this consult.
   *
   * Contract: False skips the runner even when consultation is enabled.
   * When to use: The Run choice from the same payload.
   * Expected outcome: The runner returns immediately when this is false.
   * Exceptions: None.
   */
  readonly aiPlanningRunEnabled: boolean;
  /**
   * The model used when a seat has no commander row.
   *
   * Contract: A stored commander model always wins, including a stored empty string. This value is only the fallback `modelIdForSeat` uses when `commanderModelId` returns null.
   * When to use: Built by `fallbackConsultModelId`.
   * Expected outcome: A string. `''` means a seat with no model of its own is not called.
   * Exceptions: None.
   */
  readonly modelId: string;
  /**
   * Tool names the consult may call.
   *
   * Contract: The names enabled for this Ready or commit.
   * When to use: Passed through to `requestOrders`.
   * Expected outcome: The consult uses this list and no other tools.
   * Exceptions: None.
   */
  readonly enabledToolNames: string[];
  /**
   * Whether an API key is configured.
   *
   * Contract: A function, not a boolean captured earlier.
   * When to use: The consult reads it when it is about to call the model.
   * Expected outcome: True when a key is present at call time.
   * Exceptions: None.
   */
  readonly hasKey: () => boolean;
  /**
   * How long the pool waits for the seats it started.
   *
   * Contract: Milliseconds. Strategic Ready and melee use their own constants.
   * When to use: The pool runner's wait.
   * Expected outcome: A seat that is still planning when this elapses is settled as a timeout.
   * Exceptions: None.
   */
  readonly timeoutMs: number;
  /**
   * The message logged when a seat's consult throws.
   *
   * Contract: Names the handler that started the consult.
   * When to use: The `catch` in the runner.
   * Expected outcome: `logError` records this text with the thrown value. The runner does not rethrow.
   * Exceptions: None.
   */
  readonly errorLogMessage: string;
}

/**
 * Arguments for the strategic post-resolution consult.
 *
 * Purpose: Ready and melee resolve share one runner, and the deferred-playback mutex stores this same object until notify replays it.
 * When to use: `runEventDrivenAfterResolutionConsultation`, `setPendingStrategicReadyConsult`, and `setPendingMeleeResolveConsult`.
 * Expected outcome: The runner can finish the consult without reading the turn again.
 * Exceptions: None.
 */
export interface StrategicConsultArgs extends PostResolutionConsultArgs {
  /**
   * Whether the turn resolution succeeded.
   *
   * Contract: False skips the consult.
   * When to use: `readyResult.success` or `resolveResult.success`.
   * Expected outcome: A failed resolution does not call the model.
   * Exceptions: None.
   */
  readonly resolutionSuccess: boolean;
  /**
   * The finished strategic resolution.
   *
   * Contract: The object `afterResolution` reads. Callers pass it only after success.
   * When to use: The runner and the deferred replay.
   * Expected outcome: Loss and order fields match the turn that just resolved.
   * Exceptions: None.
   */
  readonly resolution: ReadyResult;
  /**
   * Starts one strategic order request for a seat.
   *
   * Contract: No tactical battle argument. The seat and the tool list travel in `options`.
   * When to use: The runner, after it has built that seat's state.
   * Expected outcome: The order result for that seat, or a rejection the runner logs.
   * Exceptions: May reject. The runner catches that rejection.
   */
  readonly requestOrders: (
    state: GameStateSnapshot,
    modelId: string,
    options: { seatId: AiSeatId; enabledToolNames: string[]; usePrecomputation?: boolean; signal?: AbortSignal }
  ) => Promise<RequestAiOrdersResult>;
}

/**
 * Arguments for the consult after one tactical beat.
 *
 * Purpose: The tactical commit handler stores this object while playback runs, and notify passes it to the tactical runner.
 * When to use: `runEventDrivenAfterTacticalBeatConsultation` and `setPendingTacticalBeatConsult`.
 * Expected outcome: The runner can re-plan the opposing seat without rebuilding the battle snapshot.
 * Exceptions: None.
 */
export interface TacticalBeatConsultArgs extends PostResolutionConsultArgs {
  /**
   * The battle the beat just resolved.
   *
   * Contract: Includes the opposing party and the battle id the runner logs.
   * When to use: Choosing the seat and passing the battle into the pool.
   * Expected outcome: A neutral opposing party skips the consult.
   * Exceptions: None.
   */
  readonly tacticalBattle: TacticalBattleSnapshot;
  /**
   * The playback the renderer is showing for this beat.
   *
   * Contract: The commit result's playback payload, stored unchanged until notify.
   * When to use: The tactical runner's call to `afterTacticalBeatResolution`.
   * Expected outcome: The consult sees the same playback the player is watching.
   * Exceptions: None.
   */
  readonly tacticalResolutionPlayback: TacticalCommitResolutionPlayback;
  /**
   * Starts one order request that may include the tactical battle.
   *
   * Contract: `tacticalAiBattle` is optional. Strategic Ready's order function does not have this field, so the two request types stay separate.
   * When to use: The tactical runner, after it has built that seat's state.
   * Expected outcome: The order result for that seat, or a rejection the runner logs.
   * Exceptions: May reject. The runner catches that rejection.
   */
  readonly requestOrders: (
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
}
