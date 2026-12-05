/**
 * Shared mapping from successful strategic `ready` / `resolveMeleeIntercept` results into renderer IPC payloads.
 *
 * Purpose: Keeps combat-resolution field mirroring in one place so `handleGameReady` and `handleResolveMeleeIntercept`
 * cannot drift when `ReadyResult` evolves.
 * When to use: From strategic Ready and from melee-intercept resolve when building success responses after `deps.ready` or `resolveMeleeIntercept`.
 * Expected outcome: Identical field wiring as the previous inline spreads; no DB or game-rule side effects.
 * Exceptions: None; callers must only pass successful resolution objects.
 */

import { AI_SEAT_IDS, isAiSeatId, isNeutralOwnerId, type AiSeatId } from '../../shared/seatIds';
import { activeAiSeatIds } from '../../shared/seatRoster';
import { commanderModelId, getGameStateForPlayer, getSeatRoster, type GameStateSnapshot } from '../gameDb';
import { logDebug, logError, logTrace } from '../logger';
import { afterResolution, afterTacticalBeatResolution } from '../openRouter/afterResolution';
import type { AfterResolutionResult, AfterTacticalBeatResolutionResult } from '../openRouter/afterResolutionTypes';
import type { StrategicConsultArgs, TacticalBeatConsultArgs } from './postResolutionConsultTypes';
import { launchCommanderConsult, openCommanderTalkRound, waitForSeatsSettled, type CommanderConsultRunner } from '../openRouter/commanderPool';
import { emptyConsultOutcome } from '../openRouter/commanderPoolSupport';
import type {
  ReadyResult,
  RangedAttackOrder,
} from '../../shared/ipcTypes';
import type { TacticalBattleSnapshot } from '../../shared/tacticalBattleTypes';
import type { TacticalPostBeatConsultFields, TacticalPostBeatConsultMergeSource } from '../../shared/ipc/consultationPushTypes';

/**
 * Spreads an optional `aiStrategy` IPC field when the trimmed text is non-empty.
 *
 * Purpose: One omit-empty rule so Ready, melee-resolve, and tactical post-beat payloads cannot drift.
 * When to use: Mapping consultation strategy onto renderer-facing IPC.
 * Expected outcome: Empty or whitespace values are omitted entirely.
 * Exceptions: None.
 */
function optionalConsultToastFields(strategy?: string): { aiStrategy?: string } {
  const strat = strategy?.trim() ?? '';
  return {
    ...(strat ? { aiStrategy: strat } : {}),
  };
}

/**
 * Maps runner merge source plus `battleId` into the renderer-facing tactical post-beat consultation IPC fields.
 *
 * Purpose: Single attach/`tacticalOpponentPlan`/`aiStrategy`/`toolInvocationCounts` wiring for `commitHumanTacticalDraftOrders` so `main.ts` and `runEventDrivenAfterTacticalBeatConsultation` cannot drift.
 * When to use: After `runEventDrivenAfterTacticalBeatConsultation` resolves, or whenever converting an `afterTacticalBeatResolution`-shaped merge source into `TacticalPostBeatConsultFields`.
 * Expected outcome: `kind` and `battleId` always set; strategy from the merge source is exposed as `aiStrategy` when present.
 * Exceptions: None; pure data transform.
 */
export function toTacticalPostBeatConsultFields(
  battleId: string,
  post: TacticalPostBeatConsultMergeSource
): TacticalPostBeatConsultFields {
  const attach = post.attachTacticalOpponentPlanToIpc === true;
  const strategyText = post.aiStrategy ?? post.strategy;
  logDebug('ipc toTacticalPostBeatConsultFields', {
    battleId,
    attachTacticalOpponentPlanToIpc: attach,
    hasStrategy: Boolean(strategyText?.trim()),
    hasToolInvocationCounts: Boolean(post.toolInvocationCounts),
    cost: typeof post.cost === 'number' && Number.isFinite(post.cost) ? post.cost : undefined,
  });
  return {
    kind: 'tactical',
    battleId,
    attachTacticalOpponentPlanToIpc: attach,
    ...(attach ? { tacticalOpponentPlan: post.tacticalOpponentPlan ?? null } : {}),
    ...optionalConsultToastFields(strategyText),
    ...(post.toolInvocationCounts ? { toolInvocationCounts: post.toolInvocationCounts } : {}),
    ...(typeof post.cost === 'number' && Number.isFinite(post.cost) ? { cost: post.cost } : {}),
  };
}

/**
 * Subset of `ReadyResult` fields copied verbatim into completed-turn IPC payloads.
 *
 * Purpose: Documents the exact mirror surface shared by Ready and melee-resolve handlers.
 * When to use: As the argument type for `pickReadyResolutionIpcMirrorFields`.
 * Expected outcome: Structural typing against `ReadyResult` without optional success/meta fields.
 * Exceptions: None.
 */
export type ReadyResolutionIpcMirrorSource = Pick<
  ReadyResult,
  | 'combatHexes'
  | 'removedUnitIds'
  | 'casualtyHexes'
  | 'removedUnits'
  | 'rangedCombatHexes'
  | 'rangedCasualtyHexes'
  | 'rangedRemovedUnits'
  | 'rangedResolutionShotLines'
  | 'airStrikeHexes'
  | 'airStrikeCasualtyHexes'
  | 'airStrikeRemovedUnits'
  | 'missileLaunches'
  | 'sightCues'
  | 'missileStrikeRemovedUnits'
  | 'airStrikeMoves'
  | 'airDropMoves'
  | 'airStrikeAttemptCount'
  | 'airStrikeSuccessfulCount'
  | 'airStrikeFailedCount'
  | 'airStrikeAttackerLossCount'
  | 'baseInvalidAirLossCount'
  | 'infrastructureDestroyedEvents'
  | 'resolvedFerryMoves'
  | 'meleeCombatHexes'
  | 'meleeCasualtyHexes'
  | 'meleeRemovedUnits'
  | 'kills'
  | 'killsByDirectFire'
  | 'killsByReturnFire'
  | 'deployedUnitsByType'
  | 'humanDeploymentCapReachedUnitTypes'
  | 'humanFortificationsBuilt'
  | 'humanCreditsAdded'
  | 'humanNewlyPausedQueues'
  | 'humanMercenariesHired'
  | 'humanUnitsDeserted'
  | 'humanHireOrdersUnfilled'
  | 'fortificationReports'
  | 'deploymentCapReachedUnitTypesBySeat'
  | 'humanHexesLostCount'
  | 'controlTransitions'
  | 'controlLossLightningHexes'
  | 'killLabelUnits'
  | 'airStrikeDiceRolls'
  | 'rangedDiceRolls'
  | 'meleeDiceRolls'
  | 'knockouts'
>;

/**
 * Copies combat and resolution outcome fields from a game-action result into the IPC-ready object shape.
 *
 * Purpose: Single implementation of the large repeated spread in Ready IPC handlers.
 * When to use: After a successful `ready()` or `resolveMeleeIntercept()` when emitting the standard completion payload.
 * Expected outcome: Plain object suitable for spreading into `ReadyResultMinimal`.
 * Exceptions: None.
 */
export function pickReadyResolutionIpcMirrorFields(source: ReadyResolutionIpcMirrorSource): ReadyResolutionIpcMirrorSource {
  logTrace('pickReadyResolutionIpcMirrorFields', {
    airStrikeDiceRollCount: source.airStrikeDiceRolls?.length ?? 0,
    rangedDiceRollCount: source.rangedDiceRolls?.length ?? 0,
    meleeDiceRollCount: source.meleeDiceRolls?.length ?? 0,
  });
  return {
    combatHexes: source.combatHexes,
    removedUnitIds: source.removedUnitIds,
    casualtyHexes: source.casualtyHexes,
    removedUnits: source.removedUnits,
    rangedCombatHexes: source.rangedCombatHexes,
    rangedCasualtyHexes: source.rangedCasualtyHexes,
    rangedRemovedUnits: source.rangedRemovedUnits,
    rangedResolutionShotLines: source.rangedResolutionShotLines,
    airStrikeHexes: source.airStrikeHexes,
    airStrikeCasualtyHexes: source.airStrikeCasualtyHexes,
    airStrikeRemovedUnits: source.airStrikeRemovedUnits,
    missileLaunches: source.missileLaunches,
    sightCues: source.sightCues,
    missileStrikeRemovedUnits: source.missileStrikeRemovedUnits,
    airStrikeMoves: source.airStrikeMoves,
    airDropMoves: source.airDropMoves,
    airStrikeAttemptCount: source.airStrikeAttemptCount,
    airStrikeSuccessfulCount: source.airStrikeSuccessfulCount,
    airStrikeFailedCount: source.airStrikeFailedCount,
    airStrikeAttackerLossCount: source.airStrikeAttackerLossCount,
    baseInvalidAirLossCount: source.baseInvalidAirLossCount,
    infrastructureDestroyedEvents: source.infrastructureDestroyedEvents,
    resolvedFerryMoves: source.resolvedFerryMoves,
    meleeCombatHexes: source.meleeCombatHexes,
    meleeCasualtyHexes: source.meleeCasualtyHexes,
    meleeRemovedUnits: source.meleeRemovedUnits,
    kills: source.kills,
    killsByDirectFire: source.killsByDirectFire,
    killsByReturnFire: source.killsByReturnFire,
    deployedUnitsByType: source.deployedUnitsByType,
    humanDeploymentCapReachedUnitTypes: source.humanDeploymentCapReachedUnitTypes,
    humanFortificationsBuilt: source.humanFortificationsBuilt,
    humanCreditsAdded: source.humanCreditsAdded,
    humanNewlyPausedQueues: source.humanNewlyPausedQueues,
    humanMercenariesHired: source.humanMercenariesHired,
    humanUnitsDeserted: source.humanUnitsDeserted,
    humanHireOrdersUnfilled: source.humanHireOrdersUnfilled,
    fortificationReports: source.fortificationReports,
    deploymentCapReachedUnitTypesBySeat: source.deploymentCapReachedUnitTypesBySeat,
    humanHexesLostCount: source.humanHexesLostCount,
    controlTransitions: source.controlTransitions,
    controlLossLightningHexes: source.controlLossLightningHexes,
    killLabelUnits: source.killLabelUnits,
    airStrikeDiceRolls: source.airStrikeDiceRolls,
    rangedDiceRolls: source.rangedDiceRolls,
    meleeDiceRolls: source.meleeDiceRolls,
    knockouts: source.knockouts,
  };
}

/**
 * Counts AI ranged orders by unit type (armor / naval / air) for IPC telemetry.
 *
 * Purpose: Deduplicates the loop used for both awaiting-melee and completed Ready responses.
 * When to use: From `handleGameReady` whenever `aiRangedOrders` should be summarized for the renderer.
 * Expected outcome: Undefined when no ranged orders map to those types; otherwise a small count record.
 * Exceptions: None.
 */
export function computeAiRangedByTypeCounts(
  state: GameStateSnapshot,
  aiRangedOrders: RangedAttackOrder[]
): { armor?: number; naval?: number; air?: number } | undefined {
  logTrace('computeAiRangedByTypeCounts', { rangedOrderCount: aiRangedOrders.length });
  const aiRangedByType: { armor?: number; naval?: number; air?: number } = {};
  for (const r of aiRangedOrders) {
    const u = state.units.find((unit) => unit.id === r.unitId);
    if (u && (u.unitType === 'armor' || u.unitType === 'naval' || u.unitType === 'air')) {
      aiRangedByType[u.unitType] = (aiRangedByType[u.unitType] ?? 0) + 1;
    }
  }
  return Object.keys(aiRangedByType).length > 0 ? aiRangedByType : undefined;
}

/**
 * Builds non-idle AI move segments (excluding no-op or same-hex orders) for IPC move previews.
 *
 * Purpose: Shared helper for the duplicated move list construction in `handleGameReady`.
 * When to use: When mapping planning `aiOrders` to `aiMoves` / `aiMoves` awaiting-melee payloads.
 * Expected outcome: Array of `{ unitId, fromH3Index, toH3Index }` for units that actually change hex.
 * Exceptions: None.
 */
export function buildDistinctAiMovesFromPlanningOrders(
  state: GameStateSnapshot,
  aiOrders: { unitId: string; toH3Index: string }[]
): { unitId: string; fromH3Index: string; toH3Index: string }[] {
  logTrace('buildDistinctAiMovesFromPlanningOrders', { orderCount: aiOrders.length });
  if (aiOrders.length === 0) return [];
  return aiOrders
    .map((o) => {
      const from = state.units.find((u) => u.id === o.unitId)?.h3Index;
      if (!from || from === o.toH3Index) return null;
      return { unitId: o.unitId, fromH3Index: from, toH3Index: o.toH3Index };
    })
    .filter((m): m is { unitId: string; fromH3Index: string; toH3Index: string } => m !== null);
}

/**
 * Optional post-turn AI consultation (event-driven mode), with the same timeout and logging policy as Ready IPC.
 *
 * Purpose: Consolidates the duplicated `Promise.race` + `afterResolution` try/catch in Ready vs melee-resolve handlers.
 * When to use: When `useEventDrivenConsultation && resolution.success && aiPlanningRunEnabled` after a finished turn.
 * Expected outcome: Partial strategy/tool-count updates, or empty object on skip/timeout/failure (errors logged).
 * Contract: Callers **must** either await this inline before resolving IPC when deferral does not apply **or** arm
 * `setPendingStrategicReadyConsult` / `setPendingMeleeResolveConsult` when playback deferral is active; notify completes
 * the mutex (`game:notifyResolutionPlaybackComplete`). Tactical beat consult uses `setPendingTacticalBeatConsult` likewise.
 * Exceptions: Does not throw; failures are logged at error and swallowed.
 */
export async function runEventDrivenAfterResolutionConsultation(
  args: StrategicConsultArgs
): Promise<{ aiStrategy?: string; toolInvocationCounts?: Record<string, number>; cost?: number }> {
  if (!args.useEventDrivenConsultation || !args.resolutionSuccess || !args.aiPlanningRunEnabled) {
    return {};
  }
  const seatIds = activeAiSeatIds(getSeatRoster());
  logDebug('runEventDrivenAfterResolutionConsultation', { timeoutMs: args.timeoutMs, seatCount: seatIds.length });
  const results = new Map<AiSeatId, AfterResolutionResult>();
  await consultSeatsThroughPool(seatIds, 'strategic', null, args.timeoutMs, async (request) => {
    const modelId = modelIdForSeat(request.seatId, args.modelId);
    if (!modelId) return emptyConsultOutcome({ absenceReason: 'consult_failed' });
    try {
      const state = getGameStateForPlayer(request.seatId, { maskUnexploredTerrain: false });
      const result = await afterResolution(
        state,
        args.resolution,
        {
          modelId,
          enabledToolNames: args.enabledToolNames,
          hasKey: args.hasKey,
          signal: request.signal,
          talkRound: request.talkRound,
          requestOrders: (orderState, orderModelId, options) =>
            args.requestOrders(orderState, orderModelId, { ...options, signal: request.signal }),
        },
        request.seatId
      );
      results.set(request.seatId, result);
      return emptyConsultOutcome({
        costUsd: finiteCost(result.cost),
        strategy: result.strategy ?? null,
        propaganda: result.propaganda ?? null,
        modelId,
        absenceReason: result.consulted ? null : (result.absenceReason ?? null),
        ...(result.toolInvocationCounts ? { toolInvocationCounts: result.toolInvocationCounts } : {}),
      });
    } catch (err) {
      logError(args.errorLogMessage, err);
      return emptyConsultOutcome({ errorMessage: err instanceof Error ? err.message : String(err) });
    }
  });
  return strategicConsultFields(results);
}

/**
 * Post–tactical-beat event-driven consultation with the same timeout envelope as strategic Ready follow-up.
 *
 * Purpose: Lets the opponent LLM re-plan inside an active tactical session when callbacks or tactical mandatory rules fire.
 * When to use: After tactical beat resolution succeeds: from Electron `game:commitHumanTacticalDraftOrders` (handler awaits this helper before resolving the invoke, mirroring strategic “resolution then consult” ordering) or from tests that call this helper directly.
 * Expected outcome: Optional `tacticalOpponentPlan` (and `attachTacticalOpponentPlanToIpc`) when evaluation invoked the LLM; otherwise an empty merge and the pool keeps the plan it already stored.
 * Exceptions: Does not throw; failures are logged at error and swallowed.
 */
export async function runEventDrivenAfterTacticalBeatConsultation(
  args: TacticalBeatConsultArgs
): Promise<TacticalPostBeatConsultMergeSource> {
  if (!args.useEventDrivenConsultation || !args.aiPlanningRunEnabled) {
    return {};
  }
  if (args.tacticalBattle.aiOnlyEndReason != null) {
    logDebug('runEventDrivenAfterTacticalBeatConsultation: skip ended AI-only battle', {
      battleId: args.tacticalBattle.battleId,
      aiOnlyEndReason: args.tacticalBattle.aiOnlyEndReason,
    });
    return {};
  }
  const opposingParty = args.tacticalBattle.opposingPartyId;
  if (opposingParty !== undefined && isNeutralOwnerId(opposingParty)) {
    logDebug('runEventDrivenAfterTacticalBeatConsultation: skip neutral party', {
      battleId: args.tacticalBattle.battleId,
    });
    return {};
  }
  const leadParty = args.tacticalBattle.leadPartyId;
  const seatIds: AiSeatId[] = leadParty != null && isAiSeatId(leadParty) && opposingParty !== undefined && isAiSeatId(opposingParty)
    ? [leadParty, opposingParty]
    : opposingParty !== undefined && isAiSeatId(opposingParty)
      ? [opposingParty]
      : activeAiSeatIds(getSeatRoster()).slice(0, 1);
  const seatId = seatIds[0];
  if (seatId === undefined) return {};
  logDebug('runEventDrivenAfterTacticalBeatConsultation', { timeoutMs: args.timeoutMs, seatIds });
  let post: AfterTacticalBeatResolutionResult | undefined;
  await consultSeatsThroughPool(seatIds, 'tactical', args.tacticalBattle, args.timeoutMs, async (request) => {
    const modelId = modelIdForSeat(request.seatId, args.modelId);
    if (!modelId) return emptyConsultOutcome({ absenceReason: 'consult_failed' });
    try {
      const state = getGameStateForPlayer(request.seatId, { maskUnexploredTerrain: false });
      const result = await afterTacticalBeatResolution(
        state,
        args.tacticalBattle,
        args.tacticalResolutionPlayback,
        {
          modelId,
          enabledToolNames: args.enabledToolNames,
          hasKey: args.hasKey,
          signal: request.signal,
          talkRound: request.talkRound,
          requestOrders: (orderState, orderModelId, options) =>
            args.requestOrders(orderState, orderModelId, { ...options, signal: request.signal }),
        },
        request.seatId
      );
      post = result;
      const toolCounts = result.toolInvocationCounts ? { toolInvocationCounts: result.toolInvocationCounts } : {};
      if (!result.tacticalOpponentPlan) {
        return emptyConsultOutcome({
          costUsd: finiteCost(result.cost),
          modelId,
          strategy: result.strategy ?? null,
          propaganda: result.propaganda ?? null,
          absenceReason: result.consulted ? null : (result.absenceReason ?? null),
          ...toolCounts,
        });
      }
      return emptyConsultOutcome({
        finished: true,
        tacticalPlan: result.tacticalOpponentPlan,
        costUsd: finiteCost(result.cost),
        modelId,
        strategy: result.strategy ?? null,
        propaganda: result.propaganda ?? null,
        absenceReason: null,
        ...toolCounts,
      });
    } catch (err) {
      logError(args.errorLogMessage, err);
      return emptyConsultOutcome({ errorMessage: err instanceof Error ? err.message : String(err) });
    }
  });
  if (!post) return {};
  return {
    attachTacticalOpponentPlanToIpc: post.attachTacticalOpponentPlanToIpc,
    tacticalOpponentPlan: post.tacticalOpponentPlan,
    strategy: post.strategy,
    toolInvocationCounts: post.toolInvocationCounts,
    ...(typeof post.cost === 'number' && Number.isFinite(post.cost) ? { cost: post.cost } : {}),
  };
}

/**
 * The model a consult uses when a seat has no commander row.
 *
 * Purpose: Ready, melee resolve, and tactical commit were each reading the first AI seat's stored model the same way.
 * When to use: Before building `StrategicConsultArgs` or `TacticalBeatConsultArgs`. Pass `getSelectedModel` itself, not its result.
 * Expected outcome: The first AI seat's stored model when `commanderModelId` returns a string, including `''`. The app-wide selection only when it returns null. `modelIdForSeat` still prefers each seat's own model.
 * Exceptions: None.
 */
export function fallbackConsultModelId(getSelectedModel: () => string): string {
  const stored = commanderModelId(AI_SEAT_IDS[0]);
  const modelId = stored === null ? getSelectedModel() : stored;
  logTrace('readyIpcResolutionMapping fallbackConsultModelId', { hasStoredModel: stored !== null });
  return modelId;
}

/**
 * The model a seat consult should call.
 *
 * Purpose: A stored model wins. A missing roster row keeps the caller's fallback.
 * When to use: Inside a pool runner.
 * Expected outcome: A non-blank model id, or `''` when this seat must not be called.
 * Exceptions: None.
 */
function modelIdForSeat(seatId: AiSeatId, fallback: string): string {
  const stored = commanderModelId(seatId);
  const modelId = stored && stored.trim() ? stored : stored === null ? fallback.trim() : '';
  logTrace('readyIpcResolutionMapping modelIdForSeat', { seatId, hasModel: modelId.length > 0 });
  return modelId;
}

/**
 * A finite dollar amount, or zero.
 *
 * Purpose: The pool records only a real cost.
 * When to use: Copying a consult result onto the outcome.
 * Expected outcome: The number when it is finite. Otherwise zero.
 * Exceptions: None.
 */
function finiteCost(cost: number | undefined): number {
  return typeof cost === 'number' && Number.isFinite(cost) ? cost : 0;
}

/**
 * Starts every listed seat before waiting for any of them.
 *
 * Purpose: The pool's own timers are the deadline. This wait does not start a second, shorter race.
 * When to use: Post-resolution and post-beat consults.
 * Expected outcome: Resolves when each launched seat has left `planning`, or when `timeoutMs` elapses. The first seat that launches starts the tool-count total at zero.
 * Exceptions: Does not throw. A seat that cannot launch is omitted from the wait.
 */
async function consultSeatsThroughPool(
  seatIds: readonly AiSeatId[],
  theater: 'strategic' | 'tactical',
  battle: TacticalBattleSnapshot | null,
  timeoutMs: number,
  runner: CommanderConsultRunner
): Promise<void> {
  const launched: AiSeatId[] = [];
  let openToolCountWave = true;
  const talkRound = openCommanderTalkRound(seatIds, theater, battle);
  for (const seatId of seatIds) {
    if (launchCommanderConsult(seatId, theater, battle, runner, openToolCountWave, talkRound)) {
      openToolCountWave = false;
      launched.push(seatId);
    }
  }
  logDebug('readyIpcResolutionMapping consultSeatsThroughPool', { theater, launchedCount: launched.length, timeoutMs });
  if (launched.length === 0) return;
  await waitForSeatsSettled(launched, timeoutMs);
}

/**
 * Toast fields from the first seat that consulted, plus the sum of reported costs.
 *
 * Purpose: The Ready result still carries the first seat's strategy for callers that read the IPC payload. The message dialog reads the pool.
 * When to use: After every post-resolution runner has stored its result.
 * Expected outcome: Omitted prose stays omitted. Cost is present only when at least one consult reported a finite cost.
 * Exceptions: None.
 */
function strategicConsultFields(
  results: ReadonlyMap<AiSeatId, AfterResolutionResult>
): { aiStrategy?: string; toolInvocationCounts?: Record<string, number>; cost?: number } {
  let first: AfterResolutionResult | undefined;
  let cost = 0;
  let sawCost = false;
  for (const seatId of AI_SEAT_IDS) {
    const result = results.get(seatId);
    if (!result) continue;
    if (!first && result.consulted) first = result;
    if (typeof result.cost === 'number' && Number.isFinite(result.cost)) {
      cost += result.cost;
      sawCost = true;
    }
  }
  logTrace('readyIpcResolutionMapping strategicConsultFields', { consulted: Boolean(first), sawCost });
  if (!first) return sawCost ? { cost } : {};
  return {
    ...optionalConsultToastFields(first.strategy),
    ...(first.toolInvocationCounts ? { toolInvocationCounts: first.toolInvocationCounts } : {}),
    ...(sawCost ? { cost } : {}),
  };
}
