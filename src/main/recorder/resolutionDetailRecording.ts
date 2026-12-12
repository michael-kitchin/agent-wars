/**
 * Full-detail recording of one resolution: the state before it and the draws it made.
 *
 * Purpose: A frame is taken at the start of a step, but orders, standing orders, and queued edits change the state later in the turn. A replay needs the state just before the work and every random draw during it.
 * When to use: Around the one call that resolves a turn, a melee decision, a battle start, a beat, or a battle exit, and at new-match and agreement-limit draws.
 * Expected outcome: With `AGENT_WARS_RECORD_FULL_DETAIL` off, the work runs untouched. With it on, a successful run writes `resolution_input` then `random_draws`, both with visibility `engine`.
 * Exceptions: Errors thrown by the work reach the caller unchanged. Failures in recording are logged and swallowed.
 */

import { gameDbOps, hasDbHandle } from '../gameDb/dbConnection';
import { logDebug, logError } from '../logger';
import { captureRandomDraws, isCapturingRandomDraws, type RandomDrawLog } from '../randomDrawCapture';
import { listStrategicPreviousHexes } from '../strategicUnitPreviousHex';
import { stepKeyText, type StepKey } from '../../shared/matchRecording';
import { isFullDetailRequested } from './fullDetailFlag';
import { buildFullStatePayload } from './matchFrameCapture';
import { isRecorderEnabled, recordMatchEvent } from './matchRecorder';

/**
 * What a recorded resolution was.
 *
 * Purpose: Names the kind of work so a reader knows which rule produced the draws.
 * When to use: `ResolutionDetailRequest.kind` and the payloads.
 * Expected outcome: One of the fixed kinds.
 * Exceptions: None.
 */
export type ResolutionKind =
  | 'orderGathering'
  | 'strategicTurn'
  | 'meleeDecision'
  | 'battleStart'
  | 'tacticalBeat'
  | 'battleExit'
  | 'newGame'
  | 'agreementLimits';

/**
 * What a kind writes.
 *
 * Purpose: The rules per kind live here, not at each call site.
 * When to use: `KIND_RULES`.
 * Expected outcome: Whether the kind stores the state before it, and whether it stores draws only when one was made.
 * Exceptions: None.
 */
interface KindRule {
  /**
   * Whether to store the state before the work.
   *
   * Contract: False for kinds whose prior state belongs to another match or is not needed.
   * When to use: Deciding whether to write `resolution_input`.
   * Expected outcome: A `resolution_input` event when true.
   * Exceptions: None.
   */
  readonly storesInput: boolean;
  /**
   * Whether to skip `random_draws` when nothing was drawn.
   *
   * Contract: True only for kinds that usually draw nothing.
   * When to use: Deciding whether to write `random_draws`.
   * Expected outcome: No event for an empty log when true.
   * Exceptions: None.
   */
  readonly skipsEmptyDraws: boolean;
}

/**
 * The writing rule of each kind.
 *
 * Purpose: A new match writes only draws, because the state before it belongs to the previous match and a reset clears the records. Agreement limits write draws only when a draw was made. Order gathering writes an input only and is not run through the wrapper.
 * When to use: `runWithResolutionDetail`.
 * Expected outcome: One entry per `ResolutionKind`.
 * Exceptions: None.
 */
const KIND_RULES: Readonly<Record<ResolutionKind, KindRule>> = {
  orderGathering: { storesInput: true, skipsEmptyDraws: false },
  strategicTurn: { storesInput: true, skipsEmptyDraws: false },
  meleeDecision: { storesInput: true, skipsEmptyDraws: false },
  battleStart: { storesInput: true, skipsEmptyDraws: false },
  tacticalBeat: { storesInput: true, skipsEmptyDraws: false },
  battleExit: { storesInput: true, skipsEmptyDraws: false },
  newGame: { storesInput: false, skipsEmptyDraws: false },
  agreementLimits: { storesInput: false, skipsEmptyDraws: true },
};

/**
 * One piece of work to record.
 *
 * Contract: `work` is synchronous.
 * When to use: `runWithResolutionDetail`.
 * Expected outcome: The work's result, with events written when the work succeeded.
 * Exceptions: None.
 */
export interface ResolutionDetailRequest<T> {
  /**
   * What kind of resolution this is.
   *
   * Contract: A `ResolutionKind`.
   * When to use: Choosing the rule and labelling the payloads.
   * Expected outcome: The `kind` field of the events.
   * Exceptions: None.
   */
  readonly kind: ResolutionKind;
  /**
   * The step the events belong to.
   *
   * Contract: Null means the step is unknown, and nothing is recorded.
   * When to use: Captured before the work, as the work may advance the step.
   * Expected outcome: The step columns of the events.
   * Exceptions: None.
   */
  readonly step: StepKey | null;
  /**
   * Facts about the call that the tables do not hold.
   *
   * Contract: Omitted, or a JSON-safe value.
   * When to use: A melee decision, a battle start, or a beat.
   * Expected outcome: Stored as `context` of the input, or null.
   * Exceptions: None.
   */
  readonly context?: unknown;
  /**
   * The seat the draws belong to, for kinds that are per seat.
   *
   * Contract: Omitted or null for other kinds.
   * When to use: Agreement limits.
   * Expected outcome: Stored as `seatId` of `random_draws`.
   * Exceptions: None.
   */
  readonly seatId?: string | null;
  /**
   * Whether the work counts as done, so its events are kept.
   *
   * Contract: Called once with the result.
   * When to use: A turn that failed leaves no events.
   * Expected outcome: Events are written only when this returns true.
   * Exceptions: None.
   */
  readonly succeeded: (result: T) => boolean;
  /**
   * The work itself.
   *
   * Contract: Synchronous. An `await` inside would let other draws in.
   * When to use: Always.
   * Expected outcome: Its result is returned to the caller.
   * Exceptions: Whatever it throws reaches the caller.
   */
  readonly work: () => T;
}

/**
 * The state before a resolution, read but not yet written.
 *
 * Purpose: Order gathering must read before it awaits and write after the turn succeeds.
 * When to use: `captureResolutionInput` returns it and `recordResolutionInput` writes it.
 * Expected outcome: The step and the payload of one `resolution_input` event.
 * Exceptions: None.
 */
export interface CapturedResolutionInput {
  /**
   * The step to write the event at.
   *
   * Contract: Never null.
   * When to use: `recordResolutionInput`.
   * Expected outcome: The step columns.
   * Exceptions: None.
   */
  readonly step: StepKey;
  /**
   * The event payload.
   *
   * Contract: `{ kind, context, tables, strategicPreviousHexes }`.
   * When to use: `recordResolutionInput`.
   * Expected outcome: The stored payload.
   * Exceptions: None.
   */
  readonly payload: unknown;
}

/**
 * Reports whether full-detail events should be written now.
 *
 * Purpose: One check for the flag, the recorder switch, and a known step.
 * When to use: The first line of each exported function here.
 * Expected outcome: True only when detail is on and a step is known.
 * Exceptions: None.
 */
function detailActive(step: StepKey | null): step is StepKey {
  return step !== null && isFullDetailRequested() && isRecorderEnabled();
}

/**
 * Reads the state now and writes nothing.
 *
 * Purpose: Lets a caller read before an `await` and write later.
 * When to use: Before work that changes the state, when the write must wait for success.
 * Expected outcome: The input, or null when detail is off, the step is null, there is no database, or the read failed.
 * Exceptions: None. A failed read is logged and returns null.
 */
export function captureResolutionInput(
  kind: ResolutionKind,
  step: StepKey | null,
  context?: unknown
): CapturedResolutionInput | null {
  logDebug('resolutionDetailRecording captureResolutionInput', { kind, step: step ? stepKeyText(step) : null });
  if (!detailActive(step) || !hasDbHandle()) return null;
  try {
    const tables = buildFullStatePayload(gameDbOps).tables;
    return {
      step,
      payload: { kind, context: context ?? null, tables, strategicPreviousHexes: listStrategicPreviousHexes() },
    };
  } catch (err) {
    logError('resolutionDetailRecording captureResolutionInput failed', { kind, err });
    return null;
  }
}

/**
 * Writes an input that `captureResolutionInput` returned.
 *
 * Purpose: Pairs with the capture, once the work is known to have succeeded.
 * When to use: After the success check.
 * Expected outcome: One `resolution_input` event with visibility `engine`, or nothing for null.
 * Exceptions: None.
 */
export function recordResolutionInput(input: CapturedResolutionInput | null): void {
  if (input === null) return;
  logDebug('resolutionDetailRecording recordResolutionInput', { step: stepKeyText(input.step) });
  recordMatchEvent({ type: 'resolution_input', step: input.step, visibility: 'engine', payload: input.payload });
}

/**
 * Writes the `random_draws` event for one kind.
 *
 * Purpose: Draws are written even when empty, because an empty list is a fact the port checks. Kinds that usually draw nothing skip an empty log.
 * When to use: After the input, when the work succeeded.
 * Expected outcome: One event, or none for a skipped empty log.
 * Exceptions: None.
 */
function recordRandomDraws(
  request: Pick<ResolutionDetailRequest<unknown>, 'kind' | 'seatId'>,
  step: StepKey,
  log: RandomDrawLog
): void {
  if (KIND_RULES[request.kind].skipsEmptyDraws && log.draws.length === 0) return;
  logDebug('resolutionDetailRecording recordRandomDraws', {
    kind: request.kind,
    step: stepKeyText(step),
    draws: log.draws.length,
  });
  recordMatchEvent({
    type: 'random_draws',
    step,
    visibility: 'engine',
    payload: { kind: request.kind, seatId: request.seatId ?? null, streams: log.streams, draws: log.draws },
  });
}

/**
 * Runs the work and, in full detail, records the state before it and the draws it made.
 *
 * Purpose: One wrapper gives every resolution the same two events.
 * When to use: Around exactly one synchronous resolution call.
 * Expected outcome: The work's result. Nothing is written when detail is off, the step is null, there is no database, `succeeded` is false, or the call is nested inside another captured call.
 * Exceptions: Rethrows what the work throws, and writes nothing then.
 */
export function runWithResolutionDetail<T>(request: ResolutionDetailRequest<T>): T {
  const rule = KIND_RULES[request.kind];
  const { step } = request;
  if (!detailActive(step) || isCapturingRandomDraws() || (rule.storesInput && !hasDbHandle())) return request.work();
  const input = rule.storesInput ? captureResolutionInput(request.kind, step, request.context) : null;
  const { result, log } = captureRandomDraws(request.work);
  try {
    if (!request.succeeded(result)) return result;
    recordResolutionInput(input);
    recordRandomDraws(request, step, log);
  } catch (err) {
    logError('resolutionDetailRecording runWithResolutionDetail failed', { kind: request.kind, err });
  }
  return result;
}
