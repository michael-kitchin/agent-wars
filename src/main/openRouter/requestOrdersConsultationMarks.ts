/**
 * Stores that a consultation finished from the model's point of view.
 *
 * Purpose: The last-consultation turn, loss events, the strategy note, and the broadcast stay together.
 * When to use: A finished consult and a consult that stopped on the tool-round budget.
 * Expected outcome: The seat's last consultation turn is this turn. A tactical note uses the battle id.
 * Exceptions: Propagates database errors from the note write.
 */

import type { TacticalBattleSnapshot } from '../../shared/tacticalBattleTypes';
import type { AiSeatId } from '../../shared/seatIds';
import {
  clearAiLossEventsSinceConsultation,
  setAiLastConsultationTurn,
  upsertTurnStrategyNote,
} from '../gameDb';
import { gameDbOps } from '../gameDb/dbConnection';
import { markSideMessagesSeen } from '../gameDb/sideMessageStore';
import { upsertCommanderPropaganda } from '../gameDb/commanderPropagandaStore';
import { cleanPropagandaText } from '../../shared/commanderPropaganda';
import { readMatchId } from '../gameDb/gameConfigKv';
import { logDebug, logError, logTrace } from '../logger';
import { getMatchGeneration } from '../matchGeneration';
import { recordCommanderPropaganda, recordCommanderStrategy, stepForConsult } from '../recorder/matchRecordingEvents';
import type { ConsultTelemetry, ConsultTelemetryOutcome } from './consultTelemetry';
import type { RequestOrdersError } from './requestOrdersFlowTypes';

/**
 * Records a failed, cancelled, or wall-clock consult and returns the failure.
 *
 * Purpose: The flow's failure returns share one outcome mapping.
 * When to use: A loop failure, a cancel, a parse failure, and the outer catch.
 * Expected outcome: The summary outcome matches the error text. `fail` builds the returned error.
 * Exceptions: None. `fail` does not throw.
 */
export function settleConsultFailure(
  telemetry: ConsultTelemetry,
  error: string,
  wallClockError: string,
  fail: (error: string) => RequestOrdersError
): RequestOrdersError {
  const outcome: ConsultTelemetryOutcome = error === 'Cancelled'
    ? 'cancelled'
    : error === wallClockError
      ? 'wallClock'
      : 'failed';
  logDebug('requestOrdersConsultationMarks settleConsultFailure', { outcome, error });
  telemetry.setOutcome(outcome, error);
  return fail(error);
}

/**
 * Reports whether a consult still belongs to the open match.
 *
 * Purpose: New and Load replace the database while a model call can still finish. Stopping the model does not.
 * When to use: Before writing a consultation or strategy row at the end of a model call.
 * Expected outcome: True when the generation is unchanged and the match id is unchanged. Also true when this match had no id yet and the generation is unchanged, so creating the id does not drop the consult. False after New or Load moves the generation, including when the loaded file still has this match's id.
 * Exceptions: None. A failed read is logged and returns false. False skips the consultation event in a consult's finally, and inside `markSuccessfulConsultation` it skips only the seen-mark and the strategy event. The turn stamp, the loss clear, the strategy note, and orders already applied still stand.
 */
export function consultStillOnOpenMatch(matchIdAtStart: string | null, generationAtStart: number): boolean {
  try {
    const sameId = readMatchId(gameDbOps) === matchIdAtStart;
    const sameGeneration = getMatchGeneration() === generationAtStart;
    const stillOpen = sameGeneration && (sameId || matchIdAtStart === null);
    logTrace('requestOrdersConsultationMarks consultStillOnOpenMatch', { sameId, sameGeneration, stillOpen });
    return stillOpen;
  } catch (err) {
    logError('requestOrdersConsultationMarks consultStillOnOpenMatch failed', { err });
    return false;
  }
}

/**
 * Marks one consultation complete for this seat.
 *
 * Purpose: Event-driven consultation and the strategy note need the same turn stamp.
 * When to use: After a parsed envelope, and when the tool budget ends the consult.
 * Expected outcome: Strategic notes use an empty battle id. Tactical notes use the battle's turn. The strategy event and the broadcast are skipped when New or Load has replaced this consult's match. A blank broadcast stores nothing.
 * Exceptions: Propagates database errors.
 */
export function markSuccessfulConsultation(args: {
  readonly seatId: AiSeatId;
  readonly turnNumber: number;
  readonly tacticalBattle: TacticalBattleSnapshot | undefined;
  readonly strategyText?: string | null;
  /**
   * The commander's broadcast for this step.
   *
   * Contract: Omit it, or pass null or blank, when the reply carried none.
   * When to use: The orders flow, with the parsed `propaganda` field.
   * Expected outcome: A non-empty broadcast is stored and recorded when this consult still belongs to the open match. A storage failure is logged and does not fail the consult.
   * Exceptions: None.
   */
  readonly propagandaText?: string | null;
  /**
   * The match id at the start of the consult.
   *
   * Contract: Omit it when the caller has no match id to compare.
   * When to use: The orders flow, which reads the id before the model call.
   * Expected outcome: The strategy is not recorded when a new match has replaced this one.
   * Exceptions: None.
   */
  readonly matchIdAtStart?: string | null;
  /**
   * The match generation at the start of the consult.
   *
   * Contract: Omit it when the caller is not comparing matches.
   * When to use: With `matchIdAtStart`. New and Load move the generation. Stopping the model does not.
   * Expected outcome: The strategy event is skipped only when this consult's match was replaced.
   * Exceptions: None.
   */
  readonly generationAtStart?: number;
  /**
   * Unread message ids this consult showed.
   *
   * Contract: The lines marked new in the Messages section. Omit it when the consult showed none.
   * When to use: The orders flow, with `shownMessageIds` from the Messages section.
   * Expected outcome: Those rows become seen when this consult still belongs to the open match. When `generationAtStart` is omitted, the ids are marked.
   * Exceptions: None.
   */
  readonly seenMessageIds?: readonly number[];
}): void {
  logDebug('requestOrdersConsultationMarks markSuccessfulConsultation', {
    seatId: args.seatId,
    turnNumber: args.turnNumber,
    tacticalBattleId: args.tacticalBattle?.battleId ?? null,
    seenMessageCount: args.seenMessageIds?.length ?? 0,
  });
  setAiLastConsultationTurn(args.seatId, args.turnNumber);
  clearAiLossEventsSinceConsultation(args.seatId);
  if (args.tacticalBattle) {
    upsertTurnStrategyNote(args.seatId, 'tactical', args.tacticalBattle.battleId, args.tacticalBattle.tacticalTurnNumber, {
      strategyText: args.strategyText,
    });
  } else {
    upsertTurnStrategyNote(args.seatId, 'strategic', '', args.turnNumber, {
      strategyText: args.strategyText,
    });
  }
  const stillThisMatch = args.generationAtStart === undefined
    || consultStillOnOpenMatch(args.matchIdAtStart ?? null, args.generationAtStart);
  if (stillThisMatch) {
    markSideMessagesSeen(gameDbOps, args.seenMessageIds ?? []);
    recordCommanderStrategy({
      step: stepForConsult(args.turnNumber, args.tacticalBattle),
      seatId: args.seatId,
      strategy: args.strategyText ?? '',
    });
    storeBroadcast(args);
  }
}

/**
 * Stores and records one consult's broadcast.
 *
 * Purpose: The broadcast is keyed by the consult's step, the strategic turn in both theaters, with the battle id and beat in a battle.
 * When to use: Inside `markSuccessfulConsultation`, only for a consult still on the open match.
 * Expected outcome: One row and one recording event for a non-empty broadcast. Nothing for a blank one.
 * Exceptions: None. A storage failure is logged by length and seat only, and the recording event is skipped.
 */
function storeBroadcast(args: {
  readonly seatId: AiSeatId;
  readonly turnNumber: number;
  readonly tacticalBattle: TacticalBattleSnapshot | undefined;
  readonly propagandaText?: string | null;
}): void {
  const body = cleanPropagandaText(args.propagandaText);
  if (body === '') return;
  try {
    upsertCommanderPropaganda(gameDbOps, {
      seatId: args.seatId,
      scope: args.tacticalBattle ? 'tactical' : 'strategic',
      turnNumber: args.turnNumber,
      battleId: args.tacticalBattle?.battleId ?? '',
      beatNumber: args.tacticalBattle?.tacticalTurnNumber ?? 0,
      body,
    });
  } catch (err) {
    logError('requestOrdersConsultationMarks storeBroadcast failed', { seatId: args.seatId, length: body.length, err });
    return;
  }
  recordCommanderPropaganda({ step: stepForConsult(args.turnNumber, args.tacticalBattle), seatId: args.seatId, propaganda: body });
}
