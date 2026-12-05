/**
 * Per-consultation setup objects that `requestOrdersFlow` builds before the tool loop.
 *
 * Purpose: Keeps the coordinate formatter, the lazy pathfinding session, and the JSON envelope gates apart from the
 * orchestration code, so `requestOrdersFlow` reads as the consult's steps.
 * When to use: Once per `requestOrdersFlow` call, after the plan state and coordinate map exist.
 * Expected outcome: Plain objects and closures scoped to one consultation. Nothing here calls the model or writes the database.
 * Exceptions: None.
 */

import { cellToLatLng } from 'h3-js';
import { isMissileUnitType } from '../../shared/missileRules';
import type { AiSeatId } from '../../shared/seatIds';
import type { GameStateSnapshot } from '../gameDb';
import type { CoordinateContext } from '../briefing/map/coordinateContext';
import { h3ToCode } from '../briefing/map/hexCodeTranslator';
import { createPathfindingSession } from '../tools/pathfinding';
import type { EnvelopeGates } from './promptSpec/envelopeContract';
import type { ToolFlags } from './openRouterToolGroups';
import { sideAgreementsEnabled } from './sideAgreementGate';
import type { AiPathfindingSessionMetrics } from './requestOrdersFlowSupport';

/**
 * The coordinate lookups and cell formatter one consultation shares with its prompt and tools.
 *
 * Purpose: The prompt builder and the tool loop must name cells the same way.
 * When to use: The `coordMap` argument of `buildConsultPromptParts`, and the strategic briefing's hex labels.
 * Expected outcome: `format` returns the consult's hex code, or a lat/lng label when the cell has no code.
 * Exceptions: None.
 */
export interface ConsultCoordMap {
  /**
   * Hex centers for every cell in the plan state.
   *
   * Contract: The map `buildLatLngCoordinateMap` built for this consultation.
   * When to use: Lat/lng fallbacks and lookups by cell.
   * Expected outcome: The same map instance the caller passed in.
   * Exceptions: None.
   */
  readonly latLngByH3: Map<string, [number, number]>;
  /**
   * Resolves a lat/lng pair to its cell.
   *
   * Contract: The resolver `buildLatLngCoordinateMap` built for this consultation.
   * When to use: Turning model coordinates back into cells.
   * Expected outcome: The cell id, or undefined when no cell matches.
   * Exceptions: None.
   */
  readonly resolveToH3: (lat: number, lng: number) => string | undefined;
  /**
   * Formats a cell for the prompt.
   *
   * Contract: Uses the consult's coordinate context first, then the stored center, then the cell's own center.
   * When to use: Every cell label the model reads.
   * Expected outcome: A hex code, or a formatted lat/lng when the code lookup throws.
   * Exceptions: None; a failed code lookup falls back to lat/lng.
   */
  readonly format: (h3: string) => string;
}

/**
 * Builds the coordinate map one consultation passes to its prompt builder.
 *
 * Purpose: One fallback order for cell labels: hex code, then stored center, then the cell's computed center.
 * When to use: After `buildLatLngCoordinateMap` and the coordinate registries are ready.
 * Expected outcome: A `ConsultCoordMap` whose `format` never throws.
 * Exceptions: None.
 */
export function buildConsultCoordMap(
  latLngByH3: Map<string, [number, number]>,
  resolveToH3: (lat: number, lng: number) => string | undefined,
  coordinateContext: CoordinateContext,
  formatLatLng: (ll: [number, number]) => string
): ConsultCoordMap {
  return {
    latLngByH3,
    resolveToH3,
    format: (h3: string) => {
      try {
        return h3ToCode(h3, coordinateContext);
      } catch {
        const ll = latLngByH3.get(h3);
        if (ll) return formatLatLng(ll);
        const [lat, lng] = cellToLatLng(h3);
        return formatLatLng([lat, lng]);
      }
    },
  };
}

/**
 * A lazily created pathfinding session and the counters that track its reuse.
 *
 * Purpose: The tool loop and the apply step share one session per consultation.
 * When to use: The return of `createConsultPathfindingSessionAccessor`.
 * Expected outcome: The first `getOrCreate` call creates the session; later calls reuse it.
 * Exceptions: None.
 */
export interface ConsultPathfindingSessionAccessor {
  /**
   * Returns this consultation's pathfinding session, creating it on first use.
   *
   * Contract: Counts a creation or a reuse in `metrics` on every call.
   * When to use: Tool calls that plan routes and standing-order expansion.
   * Expected outcome: The same session object on every call after the first.
   * Exceptions: None.
   */
  readonly getOrCreate: () => ReturnType<typeof createPathfindingSession>;
  /**
   * Session counters for this consultation.
   *
   * Contract: Mutated in place by `getOrCreate` and by the tool loop's route and distance counters.
   * When to use: The tool loop and `finalizeRequestOrdersPathfindingMetrics`.
   * Expected outcome: Starts at zero for every field.
   * Exceptions: None.
   */
  readonly metrics: AiPathfindingSessionMetrics;
}

/**
 * Creates the lazy pathfinding session accessor for one consultation.
 *
 * Purpose: A consultation that never plans a route should not build the pathfinding maps.
 * When to use: Once per `requestOrdersFlow` call, with the plan state the validators use.
 * Expected outcome: An accessor whose session is built from `planState` on the first call.
 * Exceptions: None.
 */
export function createConsultPathfindingSessionAccessor(
  planState: GameStateSnapshot,
  latLngByH3: Map<string, [number, number]>,
  resolveToH3: (lat: number, lng: number) => string | undefined
): ConsultPathfindingSessionAccessor {
  let session: ReturnType<typeof createPathfindingSession> | null = null;
  const metrics: AiPathfindingSessionMetrics = {
    created: 0,
    reused: 0,
    planRouteToolCalls: 0,
    checkDistanceToolCalls: 0,
    totalToolCalls: 0,
  };
  const getOrCreate = (): ReturnType<typeof createPathfindingSession> => {
    if (session) {
      metrics.reused += 1;
      return session;
    }
    session = createPathfindingSession(planState, latLngByH3, resolveToH3);
    metrics.created += 1;
    return session;
  };
  return { getOrCreate, metrics };
}

/**
 * Builds the JSON envelope gates shared by the structured-output schema and the repair prompt.
 *
 * Purpose: The schema sent on schema-eligible rounds and the repair schema text must describe the same fields.
 * When to use: Building `requestSettings` and the repair exchange.
 * Expected outcome: Matches the system prompt's final JSON contract for this consultation.
 * Exceptions: None.
 */
export function buildConsultEnvelopeGates(
  planState: GameStateSnapshot,
  seatId: AiSeatId,
  flags: Pick<ToolFlags, 'memoryEnabled' | 'productionEnabled' | 'ordersEnabled'>,
  inBattle: boolean,
  coordinateContext: CoordinateContext,
  includeExitBattle: boolean
): EnvelopeGates {
  return {
    coordinateMode: coordinateContext.mode,
    includeAirActions: planState.units.some((u) => u.player === seatId && u.unitType === 'air'),
    includeNavalActions: planState.units.some((u) => u.player === seatId && u.unitType === 'naval'),
    includeMissileActions: !inBattle && planState.units.some((u) => u.player === seatId && isMissileUnitType(u.unitType)),
    includeMemoryUpdates: flags.memoryEnabled,
    includeProductionOrders: flags.productionEnabled,
    includeStandingOrderActions: flags.ordersEnabled && !inBattle,
    includeCampaignTarget: !inBattle && flags.ordersEnabled && planState.scenarioId === 'region_vs_region',
    includeOperations: !inBattle && flags.ordersEnabled,
    includePosture: !inBattle && flags.ordersEnabled,
    includeAgreementDecisions: sideAgreementsEnabled(coordinateContext.mode),
    includeExitBattle,
  };
}
