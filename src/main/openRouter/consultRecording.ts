/**
 * Writes down one finished consultation.
 *
 * Purpose: The orders flow and the talk call end the same way: build the summary, log it, check the match is still the one the consult started on, and record. One function keeps the two in step.
 * When to use: The `finally` of a consultation, once its telemetry has its outcome.
 * Expected outcome: A `consultation` event, followed by a `consultation_exchange` event when full detail kept requests. Nothing when New or Load replaced the match.
 * Exceptions: None. Recording failures are logged and swallowed by the recorder.
 */

import { logDebug } from '../logger';
import { recordConsultation, recordConsultationExchange } from '../recorder/matchRecordingEvents';
import type { StepKey } from '../../shared/matchRecording';
import type { ConsultExchangeLog } from './consultExchangeLog';
import { logConsultTelemetrySummary, type ConsultTelemetry } from './consultTelemetry';
import { consultStillOnOpenMatch } from './requestOrdersConsultationMarks';

/**
 * What one finished consultation needs to be recorded.
 *
 * Purpose: One parameter object, so the call stays short.
 * When to use: The argument of `recordFinishedConsultation`.
 * Expected outcome: Fields as documented on each member.
 * Exceptions: None.
 */
export interface FinishedConsultation {
  /**
   * The consultation's telemetry.
   *
   * Contract: Its outcome is already set.
   * When to use: Building the summary.
   * Expected outcome: One summary is built and logged.
   * Exceptions: None.
   */
  readonly telemetry: ConsultTelemetry;
  /**
   * The exchange log, or null when full detail is off.
   *
   * Contract: Created before the consult changed state.
   * When to use: Writing `consultation_exchange`.
   * Expected outcome: Written only when it holds at least one request.
   * Exceptions: None.
   */
  readonly exchangeLog: ConsultExchangeLog | null;
  /**
   * The match id when the consult started.
   *
   * Contract: Null when the match had none yet.
   * When to use: The same-match check.
   * Expected outcome: Passed to `consultStillOnOpenMatch`.
   * Exceptions: None.
   */
  readonly matchIdAtStart: string | null;
  /**
   * The match generation when the consult started.
   *
   * Contract: From `getMatchGeneration`.
   * When to use: The same-match check.
   * Expected outcome: Passed to `consultStillOnOpenMatch`.
   * Exceptions: None.
   */
  readonly generationAtStart: number;
  /**
   * The step the consultation belongs to.
   *
   * Contract: From `stepForConsult`.
   * When to use: Both events.
   * Expected outcome: The step columns.
   * Exceptions: None.
   */
  readonly step: StepKey;
  /**
   * Which stage ran.
   *
   * Contract: `orders` or `talk`.
   * When to use: Both events.
   * Expected outcome: The `stage` field.
   * Exceptions: None.
   */
  readonly stage: 'orders' | 'talk';
}

/**
 * Logs and records a finished consultation.
 *
 * Purpose: See the module comment.
 * When to use: A `finally` block.
 * Expected outcome: See the module comment.
 * Exceptions: None.
 */
export function recordFinishedConsultation(args: FinishedConsultation): void {
  const summary = args.telemetry.summary();
  logDebug('consultRecording recordFinishedConsultation', { stage: args.stage, seatId: summary.seatId, hasExchangeLog: args.exchangeLog !== null });
  logConsultTelemetrySummary(summary);
  if (!consultStillOnOpenMatch(args.matchIdAtStart, args.generationAtStart)) return;
  recordConsultation({ step: args.step, stage: args.stage, summary });
  if (args.exchangeLog) {
    recordConsultationExchange({
      step: args.step,
      stage: args.stage,
      seatId: summary.seatId,
      modelId: summary.modelId,
      exchangeLog: args.exchangeLog,
    });
  }
}
