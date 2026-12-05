import { isLandUnitType } from '../../shared/landUnitType';
/**
 * After-resolution callback evaluation and conditional consultation.
 * Runs when event-driven mode is on: evaluates mandatory overrides and subscription events,
 * and consults when those fire, when the opponent had no resolution-time unit actions, or when the human had observable resolution outcomes.
 * Call synchronously after ready() returns so pending orders are set before the next Ready.
 */

import { isLikelyAbortError } from '../../shared/abortError';
import { isAiSeatId, isNeutralOwnerId, type AiSeatId } from '../../shared/seatIds';
import { logDebug, logError, logTrace } from '../logger';
import type { GameStateSnapshot } from '../gameDb';
import {
  dbGetOne,
  getAiLastConsultationTurn,
  setAiLastConsultationTurn,
  getCombatSinceConsultation,
  consumeFogNewContactsForPlayer,
  addCombatSinceConsultation,
  clearCombatSinceConsultation,
  clearAiPendingOrders,
} from '../gameDb';
import { storeConsultedPlan } from './holdAutomaticFireAgainstStoredPlan';
import { getSubscriptions } from '../callbackSubscriptions';
import {
  evaluateMandatoryOverrides,
  evaluateSubscriptionEvents,
  evaluateTacticalMandatoryOverrides,
  type MandatoryOverrideResult,
  type ResolutionContext,
} from '../callbackEvaluation';
import { readCampaignObjectives } from '../gameDb/campaignObjectiveMemory';
import { operationUnitIdsForSeat, readOperationEventTurn } from '../gameDb/operationMemory';
import { postureSettingsForSeat } from '../gameDb/postureMemory';
import { campaignAssaultMinUnitsFor, campaignAssaultReady } from './campaignRules';
import { computeGridDistanceWithPathFallbackPure } from '../../shared/h3GridRangePure';
import { getToolFlags } from './openRouterToolGroups';
import { countUnreadPromptMessages } from './talk/talkPromptInput';
import { abstainAndAwaitTalkRound, speakAndAwaitTalkRound } from './talk/talkRound';
import type { RequestAiOrdersResult, TacticalCommitResolutionPlayback } from '../../shared/ipcTypes';
import { tacticalOpponentPlanFromRequestOrdersSuccess } from '../../shared/ipc/tacticalOpponentPlanMerge';
import type { TacticalBattleSnapshot } from '../../shared/tacticalBattleTypes';
import { getTacticalAnnihilationOutcome, getTwoPartyAnnihilationOutcome } from '../../shared/tacticalAnnihilation';
import {
  computePostResolutionConsultTriggers,
  enemyHadStrategicResolutionObservableActions,
  enemyHadTacticalBeatResolutionActions,
  seatHadStrategicResolutionUnitActions,
  seatHadTacticalBeatResolutionActions,
  type ReadyResultWithParticipants,
} from './consultationPolicy';
import { buildTacticalBeatResolutionReadyParticipants } from './tacticalBeatConsultParticipants';
import type {
  AfterResolutionDeps,
  AfterResolutionResult,
  AfterTacticalBeatResolutionDeps,
  AfterTacticalBeatResolutionResult,
} from './afterResolutionTypes';

/**
 * Copies tool counts off a model result that did not store a plan.
 *
 * Purpose: A failed or cancelled consult can still have used tools, and the pool total includes them.
 * When to use: The cancel and failure returns of the post-resolution and post-beat consults.
 * Expected outcome: `{ toolInvocationCounts }` when the result has a map; otherwise an empty object.
 * Exceptions: None.
 */
function reportedToolCounts(
  result: RequestAiOrdersResult
): { toolInvocationCounts?: Record<string, number> } {
  logTrace('afterResolution reportedToolCounts', { hasCounts: result.toolInvocationCounts != null });
  if (!result.toolInvocationCounts) return {};
  return { toolInvocationCounts: result.toolInvocationCounts };
}

/**
 * Whether this seat should be consulted because its assembly is complete.
 *
 * Purpose: The assault starts on the turn the force finishes gathering, instead of waiting for the next scheduled consult.
 * When to use: After `evaluateMandatoryOverrides` and before the consult trigger is computed. Pass whether standing orders are enabled for this consult.
 * Expected outcome: `{ type: 'campaign_ready' }` when orders are on, the match is region versus region, and enough ground units stand near the staging hex. Units assigned to a sea operation are not counted. Otherwise null. Orders off does not consult, because the phase only advances on an orders-enabled consult.
 * Exceptions: None. A missing row is null.
 */
export function campaignReadyOverride(
  state: GameStateSnapshot,
  seatId: AiSeatId,
  ordersEnabled: boolean
): Extract<MandatoryOverrideResult, { type: 'campaign_ready' }> | null {
  if (!ordersEnabled || state.scenarioId !== 'region_vs_region') {
    logTrace('afterResolution campaignReadyOverride', { seatId, ready: false, ordersEnabled, scenarioId: state.scenarioId ?? null });
    return null;
  }
  const campaign = readCampaignObjectives({ getOne: dbGetOne }).get(seatId) ?? null;
  if (!campaign) {
    logTrace('afterResolution campaignReadyOverride', { seatId, ready: false, stored: false });
    return null;
  }
  const inOperation = operationUnitIdsForSeat(seatId);
  const groundUnitHexes = state.units
    .filter(
      (unit) =>
        unit.player === seatId &&
        (isLandUnitType(unit.unitType)) &&
        !unit.embarkedOnCarrierUnitId &&
        !inOperation.has(unit.id)
    )
    .map((unit) => unit.h3Index);
  const ready = campaignAssaultReady({
    objective: campaign,
    groundUnitHexes,
    hopDistance: computeGridDistanceWithPathFallbackPure,
    assaultMinUnits: campaignAssaultMinUnitsFor(postureSettingsForSeat(seatId).campaignAssaultFactor),
  });
  logDebug('afterResolution campaignReadyOverride', { seatId, ready, phase: campaign.phase });
  return ready ? { type: 'campaign_ready' } : null;
}

/**
 * Whether this seat should be consulted because an operation changed or a menu was offered.
 *
 * Purpose: An event-driven commander is asked on the turn a phase changes, an operation ends, or a menu is first shown.
 * When to use: After `campaignReadyOverride`, with the same orders flag.
 * Expected outcome: `{ type: 'operation_update' }` when standing orders are on and the stored event turn equals `state.turnNumber`. Otherwise null.
 * Exceptions: None. A missing row is null.
 */
export function operationUpdateOverride(
  state: GameStateSnapshot,
  seatId: AiSeatId,
  ordersEnabled: boolean
): Extract<MandatoryOverrideResult, { type: 'operation_update' }> | null {
  const eventTurn = ordersEnabled ? readOperationEventTurn({ getOne: dbGetOne }, seatId) : null;
  const consult = ordersEnabled && eventTurn === state.turnNumber;
  logDebug('afterResolution operationUpdateOverride', { seatId, consult, ordersEnabled, eventTurn, turnNumber: state.turnNumber });
  return consult ? { type: 'operation_update' } : null;
}

/**
 * Consults one AI seat after a strategic turn and stores the orders it returns.
 *
 * Purpose: Event-driven mode plans the next turn from the resolution that just finished.
 * When to use: The post-resolution runner, once per active AI seat. `seatId` is required and selects that seat's losses, subscriptions, and stored orders.
 * Expected outcome: When consultation succeeds, pending orders for `seatId` are stored (including empty movement lists). `toolInvocationCounts` is returned whenever the model result includes them, including a failed or cancelled consult.
 * Exceptions: Does not throw. A model failure is logged and returns `consulted: false`.
 */
export async function afterResolution(
  state: GameStateSnapshot,
  resolutionResult: ReadyResultWithParticipants,
  deps: AfterResolutionDeps,
  seatId: AiSeatId
): Promise<AfterResolutionResult> {
  if (!resolutionResult.success || !deps.modelId?.trim() || !deps.hasKey()) {
    logDebug('afterResolution: skip (no success, no model, or no key)');
    return { consulted: false, absenceReason: 'consult_failed' };
  }

  const opponentCombatants = [...(resolutionResult.combatParticipantUnitIdsBySeat?.[seatId] ?? [])];
  const removedUnitIds = resolutionResult.removedUnitIds ?? [];
  const removedOpponentUnitIds = [...(resolutionResult.removedUnitIdsBySeat?.[seatId] ?? [])];

  const combatSince = getCombatSinceConsultation(seatId);
  const lastConsultationTurn = getAiLastConsultationTurn(seatId);

  const mandatoryFired = evaluateMandatoryOverrides(
    seatId,
    state,
    lastConsultationTurn,
    combatSince,
    opponentCombatants,
    removedOpponentUnitIds,
    consumeFogNewContactsForPlayer(seatId)
  );
  const ordersEnabled = getToolFlags(deps.enabledToolNames).ordersEnabled;
  const campaignReady = campaignReadyOverride(state, seatId, ordersEnabled);
  if (campaignReady) mandatoryFired.push(campaignReady);
  const operationUpdate = operationUpdateOverride(state, seatId, ordersEnabled);
  if (operationUpdate) mandatoryFired.push(operationUpdate);

  addCombatSinceConsultation(seatId, opponentCombatants);

  const ctx: ResolutionContext = {
    opponentCombatParticipantUnitIds: opponentCombatants,
    removedUnitIds,
    removedOpponentUnitIds,
    infrastructureDestroyedEvents: resolutionResult.infrastructureDestroyedEvents,
  };
  const subscriptions = getSubscriptions(seatId);
  const subscriptionFired = evaluateSubscriptionEvents(seatId, state, subscriptions, ctx);

  const opponentHadUnitActions = seatHadStrategicResolutionUnitActions(resolutionResult, seatId);
  const consultBecauseOpponentIdle = !opponentHadUnitActions;
  const humanHadObservableActions = enemyHadStrategicResolutionObservableActions(resolutionResult, state, seatId);
  const { shouldConsult: policyShouldConsult, policyOnlyConsult } = computePostResolutionConsultTriggers({
    mandatoryCount: mandatoryFired.length,
    subscriptionCount: subscriptionFired.length,
    seatIdle: consultBecauseOpponentIdle,
    enemyObservable: humanHadObservableActions,
  });

  if (policyShouldConsult && policyOnlyConsult) {
    logDebug('afterResolution: invoking LLM from post-resolution policy', {
      turnNumber: state.turnNumber,
      opponentIdle: consultBecauseOpponentIdle,
      humanObservableResolution: humanHadObservableActions,
    });
  }
  if (policyShouldConsult) {
    await speakAndAwaitTalkRound(deps.talkRound, seatId, deps.signal ?? new AbortController().signal);
  } else {
    await abstainAndAwaitTalkRound(deps.talkRound, seatId);
  }
  const unreadMessageCount = countUnreadPromptMessages(seatId);
  const shouldConsult = policyShouldConsult || unreadMessageCount > 0;
  if (!policyShouldConsult && unreadMessageCount > 0) {
    logDebug('afterResolution: consulting because a message is unread', { turnNumber: state.turnNumber, seatId, unreadMessageCount });
  }

  if (shouldConsult) {
    try {
      const result = await deps.requestOrders(state, deps.modelId, {
        seatId,
        enabledToolNames: deps.enabledToolNames,
        usePrecomputation: true,
        signal: deps.signal,
      });
      if (deps.signal?.aborted || ('error' in result && result.error === 'Cancelled')) {
        logDebug('afterResolution: consultation cancelled', { turnNumber: state.turnNumber });
        return { consulted: false, ...reportedToolCounts(result) };
      }
      if (result.success === true) {
        if (result.absenceReason) {
          logDebug('afterResolution: requestOrders reported an absence', {
            turnNumber: state.turnNumber,
            seatId,
            absenceReason: result.absenceReason,
          });
          return { consulted: false, absenceReason: result.absenceReason };
        }
        storeConsultedPlan(seatId, {
          movementOrders: result.orders,
          rangedOrders: result.rangedAttacks ?? [],
          airStrikeOrders: result.airStrikes ?? [],
          ferryOrders: result.ferryOrders ?? [],
          airDropOrders: result.airDropOrders ?? [],
          embarkOrders: result.embarkOrders ?? [],
          missileLaunchOrders: result.missileLaunches ?? [],
        });
        setAiLastConsultationTurn(seatId, state.turnNumber);
        clearCombatSinceConsultation(seatId);
        logDebug('afterResolution: consultation completed, pending orders stored', {
          turnNumber: state.turnNumber,
          movementCount: result.orders.length,
          hasToolInvocationCounts: Boolean(result.toolInvocationCounts),
          cost: typeof result.cost === 'number' && Number.isFinite(result.cost) ? result.cost : undefined,
        });
        return {
          consulted: true,
          strategy: result.strategy,
          propaganda: result.propaganda,
          toolInvocationCounts: result.toolInvocationCounts,
          ...(typeof result.cost === 'number' && Number.isFinite(result.cost) ? { cost: result.cost } : {}),
        };
      }
      logDebug('afterResolution: requestOrders failed', {
        error: result.error,
        hasToolInvocationCounts: result.toolInvocationCounts != null,
      });
      clearAiPendingOrders(seatId);
      return { consulted: false, absenceReason: 'consult_failed', ...reportedToolCounts(result) };
    } catch (err) {
      if (deps.signal?.aborted || isLikelyAbortError(err)) {
        logDebug('afterResolution: consultation cancelled', { turnNumber: state.turnNumber });
        return { consulted: false };
      }
      logError('afterResolution: requestOrders exception', err);
      clearAiPendingOrders(seatId);
      return { consulted: false, absenceReason: 'consult_failed' };
    }
  } else {
    clearAiPendingOrders(seatId);
    logDebug('afterResolution: skipping LLM (no callback events; opponent had resolution actions; human had no observable resolution actions)', {
      turnNumber: state.turnNumber,
      opponentHadUnitActions,
      humanHadObservableActions,
    });
    return { consulted: false, absenceReason: 'no_new_consult' };
  }
}

/**
 * Event-driven tactical post-beat consultation: subscriptions + tactical-only mandatory rules, then optional LLM call.
 *
 * Purpose: Mirrors strategic `afterResolution` for tactical battles without writing strategic `setAiPendingOrders`.
 * When to use: After a successful `commitHumanTacticalDraftOrders` when the renderer sent event-driven flags. `requestedSeatId` is required and selects that seat's sub-units.
 * Expected outcome: Buffered `tacticalOpponentPlan` when subscriptions, tactical mandatory rules, idle-opponent policy, or observable human beat actions demand a consultation pass. Successful `requestOrders` results without a prebuilt `tacticalOpponentPlan` are normalized from `orders` arrays so tool counts and strategy still reach IPC. A failed or cancelled call still returns `toolInvocationCounts` when the model result includes them.
 * Exceptions: Swallows LLM failures after logging. Skip and failure paths leave strategic pending orders in place.
 * Annihilation: When `getTacticalAnnihilationOutcome(tacticalBattle.subUnits)` is non-null, skips immediately so no LLM runs while the renderer shows the tactical game-over modal.
 */
export async function afterTacticalBeatResolution(
  state: GameStateSnapshot,
  tacticalBattle: TacticalBattleSnapshot,
  playback: TacticalCommitResolutionPlayback,
  deps: AfterTacticalBeatResolutionDeps,
  requestedSeatId: AiSeatId
): Promise<AfterTacticalBeatResolutionResult> {
  if (tacticalBattle.leadPartyId != null && tacticalBattle.aiOnlyEndReason != null) {
    logDebug('afterTacticalBeatResolution: skip tactical LLM', {
      reason: 'skip_ai_only_end',
      turnNumber: state.turnNumber,
      battleId: tacticalBattle.battleId,
      aiOnlyEndReason: tacticalBattle.aiOnlyEndReason,
    });
    return { consulted: false, attachTacticalOpponentPlanToIpc: false };
  }
  if (!deps.modelId?.trim() || !deps.hasKey()) {
    logDebug('afterTacticalBeatResolution: skip tactical LLM', {
      reason: 'skip_no_model_or_key',
      turnNumber: state.turnNumber,
      battleId: tacticalBattle.battleId,
      hasModel: Boolean(deps.modelId?.trim()),
      hasKey: deps.hasKey(),
    });
    return { consulted: false, attachTacticalOpponentPlanToIpc: false, absenceReason: 'consult_failed' };
  }
  const rosterEnded = tacticalBattle.leadPartyId != null && tacticalBattle.opposingPartyId != null
    ? getTwoPartyAnnihilationOutcome(tacticalBattle.subUnits, tacticalBattle.leadPartyId, tacticalBattle.opposingPartyId) !== null
    : getTacticalAnnihilationOutcome(tacticalBattle.subUnits) !== null;
  if (rosterEnded) {
    logDebug('afterTacticalBeatResolution: skip tactical LLM', {
      reason: 'skip_annihilation_roster',
      turnNumber: state.turnNumber,
      battleId: tacticalBattle.battleId,
    });
    return { consulted: false, attachTacticalOpponentPlanToIpc: false, absenceReason: 'no_units_in_battle' };
  }
  if (tacticalBattle.opposingPartyId !== undefined && isNeutralOwnerId(tacticalBattle.opposingPartyId)) {
    logDebug('afterTacticalBeatResolution: skip tactical LLM', {
      reason: 'skip_neutral_party',
      turnNumber: state.turnNumber,
      battleId: tacticalBattle.battleId,
    });
    return { consulted: false, attachTacticalOpponentPlanToIpc: false };
  }
  const seatId = tacticalBattle.leadPartyId != null
    ? requestedSeatId
    : tacticalBattle.opposingPartyId !== undefined && isAiSeatId(tacticalBattle.opposingPartyId)
      ? tacticalBattle.opposingPartyId
      : requestedSeatId;
  if (
    tacticalBattle.leadPartyId != null
    && seatId !== tacticalBattle.leadPartyId
    && seatId !== tacticalBattle.opposingPartyId
  ) {
    logDebug('afterTacticalBeatResolution: skip tactical LLM', {
      reason: 'skip_seat_not_in_battle',
      turnNumber: state.turnNumber,
      battleId: tacticalBattle.battleId,
      seatId,
    });
    return { consulted: false, attachTacticalOpponentPlanToIpc: false };
  }
  const resolutionSlice = buildTacticalBeatResolutionReadyParticipants(playback, tacticalBattle, seatId);
  const removedUnitIds = resolutionSlice.removedUnitIds ?? [];
  const removedOpponentUnitIds = [...(resolutionSlice.removedUnitIdsBySeat?.[seatId] ?? [])];
  const opponentCombatants = [...(resolutionSlice.combatParticipantUnitIdsBySeat?.[seatId] ?? [])];
  const ctx: ResolutionContext = {
    opponentCombatParticipantUnitIds: opponentCombatants,
    removedUnitIds,
    removedOpponentUnitIds,
    infrastructureDestroyedEvents: resolutionSlice.infrastructureDestroyedEvents,
  };
  const mandatoryFired = evaluateTacticalMandatoryOverrides(ctx);
  const subscriptions = getSubscriptions(seatId);
  const subscriptionFired = evaluateSubscriptionEvents(seatId, state, subscriptions, ctx);
  const hadOpponentBeatActions = seatHadTacticalBeatResolutionActions(playback, tacticalBattle, seatId);
  const consultBecauseOpponentIdle = !hadOpponentBeatActions;
  const humanHadObservableBeatActions = enemyHadTacticalBeatResolutionActions(playback, tacticalBattle, seatId);
  const { shouldConsult: policyShouldConsult, policyOnlyConsult } = computePostResolutionConsultTriggers({
    mandatoryCount: mandatoryFired.length,
    subscriptionCount: subscriptionFired.length,
    seatIdle: consultBecauseOpponentIdle,
    enemyObservable: humanHadObservableBeatActions,
  });
  if (policyShouldConsult) {
    await speakAndAwaitTalkRound(deps.talkRound, seatId, deps.signal ?? new AbortController().signal);
  } else {
    await abstainAndAwaitTalkRound(deps.talkRound, seatId);
  }
  const unreadMessageCount = countUnreadPromptMessages(seatId);
  const shouldConsult = policyShouldConsult || unreadMessageCount > 0;
  if (!policyShouldConsult && unreadMessageCount > 0) {
    logDebug('afterTacticalBeatResolution: consulting because a message is unread', {
      turnNumber: state.turnNumber,
      battleId: tacticalBattle.battleId,
      seatId,
      unreadMessageCount,
    });
  }
  if (!shouldConsult) {
    logDebug('afterTacticalBeatResolution: skip tactical LLM', {
      reason: 'skip_should_consult_false',
      turnNumber: state.turnNumber,
      battleId: tacticalBattle.battleId,
      mandatoryCount: mandatoryFired.length,
      subscriptionCount: subscriptionFired.length,
      hadOpponentBeatActions,
      humanHadObservableBeatActions,
      opponentIdle: consultBecauseOpponentIdle,
    });
    return { consulted: false, attachTacticalOpponentPlanToIpc: false, absenceReason: 'no_new_consult' };
  }
  if (policyOnlyConsult) {
    logDebug('afterTacticalBeatResolution: invoking LLM from post-beat policy', {
      turnNumber: state.turnNumber,
      opponentIdle: consultBecauseOpponentIdle,
      humanObservableResolution: humanHadObservableBeatActions,
    });
  }
  try {
    const result = await deps.requestOrders(state, deps.modelId, {
      seatId,
      enabledToolNames: deps.enabledToolNames,
      usePrecomputation: false,
      tacticalAiBattle: tacticalBattle,
      signal: deps.signal,
    });
    if (deps.signal?.aborted || ('error' in result && result.error === 'Cancelled')) {
      logDebug('afterTacticalBeatResolution: consultation cancelled', { turnNumber: state.turnNumber });
      return { consulted: false, attachTacticalOpponentPlanToIpc: false, ...reportedToolCounts(result) };
    }
    if (result.success === true) {
      if (result.absenceReason) {
        logDebug('afterTacticalBeatResolution: requestOrders reported an absence', {
          turnNumber: state.turnNumber,
          battleId: tacticalBattle.battleId,
          absenceReason: result.absenceReason,
        });
        return { consulted: false, attachTacticalOpponentPlanToIpc: false, absenceReason: result.absenceReason };
      }
      const tacticalOpponentPlan =
        result.tacticalOpponentPlan ?? tacticalOpponentPlanFromRequestOrdersSuccess(result);
      setAiLastConsultationTurn(seatId, state.turnNumber);
      clearCombatSinceConsultation(seatId);
      logDebug('afterTacticalBeatResolution: tactical consultation completed', {
        movementCount: tacticalOpponentPlan.movementOrders.length,
        rangedCount: tacticalOpponentPlan.rangedAttacks.length,
        hasToolInvocationCounts: Boolean(result.toolInvocationCounts),
        cost: typeof result.cost === 'number' && Number.isFinite(result.cost) ? result.cost : undefined,
      });
      return {
        consulted: true,
        tacticalOpponentPlan,
        strategy: result.strategy,
        propaganda: result.propaganda,
        toolInvocationCounts: result.toolInvocationCounts,
        attachTacticalOpponentPlanToIpc: true,
        ...(typeof result.cost === 'number' && Number.isFinite(result.cost) ? { cost: result.cost } : {}),
      };
    }
    logDebug('afterTacticalBeatResolution: requestOrders failed', {
      success: result.success,
      hasToolInvocationCounts: result.toolInvocationCounts != null,
    });
    return {
      consulted: false,
      attachTacticalOpponentPlanToIpc: true,
      absenceReason: 'consult_failed',
      ...reportedToolCounts(result),
    };
  } catch (err) {
    if (deps.signal?.aborted || isLikelyAbortError(err)) {
      logDebug('afterTacticalBeatResolution: consultation cancelled', { turnNumber: state.turnNumber });
      return { consulted: false, attachTacticalOpponentPlanToIpc: false };
    }
    logError('afterTacticalBeatResolution: requestOrders exception', err);
    return { consulted: false, attachTacticalOpponentPlanToIpc: true, absenceReason: 'consult_failed' };
  }
}

export {
  seatHadStrategicResolutionUnitActions,
  enemyHadStrategicResolutionObservableActions,
  seatHadTacticalBeatResolutionActions,
  enemyHadTacticalBeatResolutionActions,
} from './consultationPolicy';
export type {
  ReadyResultWithParticipants,
  StrategicResolutionHumanActivitySlice,
  StrategicResolutionOpponentActivitySlice,
} from './consultationPolicy';
