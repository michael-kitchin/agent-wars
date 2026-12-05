/**
 * The input shapes of `applyParsedRequestOrders`.
 *
 * Purpose: Keeps the apply step's argument contract apart from the validation and merge code.
 * When to use: Building the arguments for `applyParsedRequestOrders` in `requestOrdersFlow`.
 * Expected outcome: Types only; nothing here runs.
 * Exceptions: None.
 */

import type { TacticalBattleSnapshot } from '../../shared/tacticalBattleTypes';
import type { GameStateSnapshot } from '../gameDb';
import type { AiSeatId } from '../../shared/seatIds';
import type { OperationCandidate } from '../../shared/operationTypes';
import type { createPathfindingSession } from '../tools/pathfinding';
import type { RequestOrdersFlowDeps } from './requestOrdersFlowDepsTypes';
import type { parseOrdersResponse } from './orderResponseParsing';
import type { RequestOrdersUsageTotals } from './requestOrdersToolLoop';

/**
 * Parsed envelope accepted by `parseOrdersResponse`.
 *
 * Purpose: Avoid repeating the parser's inline return type at the apply boundary.
 * When to use: Argument to `applyParsedRequestOrders`.
 * Expected outcome: Same shape as a non-null `parseOrdersResponse` result.
 * Exceptions: None.
 */
export type ParsedRequestOrders = NonNullable<ReturnType<typeof parseOrdersResponse>>;

/**
 * Inputs for validating and merging a parsed envelope into a success result.
 *
 * Purpose: One object so apply cannot be called with a mismatched snapshot and validator pair.
 * When to use: Built in `requestOrdersFlow` after a successful parse.
 * Expected outcome: Same drops and merges as the previous inline block.
 * Exceptions: None.
 */
export interface ApplyParsedRequestOrdersArgs {
  /**
   * Parsed envelope from the model (or repair).
   *
   * Contract: Non-null `parseOrdersResponse` result.
   * When to use: After parse/repair succeeded.
   * Expected outcome: Callbacks, movement, and optional tails are read from this object.
   * Exceptions: None.
   */
  readonly parsed: ParsedRequestOrders;
  /**
   * Whether standing-order tools are enabled.
   *
   * Contract: `flags.ordersEnabled` for this consultation.
   * When to use: Standing-order generation and invalid-standing cancel.
   * Expected outcome: False skips generation.
   * Exceptions: None.
   */
  readonly ordersEnabled: boolean;
  /**
   * Whether memory tools are enabled for this consultation.
   *
   * Contract: `flags.memoryEnabled`. False means envelope memory rows are not stored.
   * When to use: Before applying `memoryUpdates`.
   * Expected outcome: A strategic consult with the group on applies the rows. A present list while the group is off is one drop reason.
   * Exceptions: None.
   */
  readonly memoryEnabled: boolean;
  /**
   * Battle snapshot when this consultation is a tactical beat.
   *
   * Contract: Undefined on strategic turns.
   * When to use: Tactical validation and skip standing-order expansion.
   * Expected outcome: Strategic path runs when undefined.
   * Exceptions: None.
   */
  readonly tacticalBattle: TacticalBattleSnapshot | undefined;
  /**
   * Commander whose orders are being applied.
   *
   * Contract: An AI seat. Standing orders, ferries, callbacks, and validators use this seat.
   * When to use: Every successful parse.
   * Expected outcome: Another seat's unit is dropped.
   * Exceptions: None.
   */
  readonly seatId: AiSeatId;
  /**
   * World snapshot.
   *
   * Contract: Same `state` the orchestrator holds.
   * When to use: Standing-order generation and strategic ferry merge.
   * Expected outcome: Opponent standing orders mutate progress when generated.
   * Exceptions: None.
   */
  readonly state: GameStateSnapshot;
  /**
   * Plan snapshot used for validators.
   *
   * Contract: Battle plan state in tactical mode; world state otherwise.
   * When to use: Movement and ranged validators.
   * Expected outcome: Matches the prompt's plan state.
   * Exceptions: None.
   */
  readonly planState: GameStateSnapshot;
  /**
   * Hex centers.
   *
   * Contract: Same map as tool execution.
   * When to use: Standing-order generation and cancel_order.
   * Expected outcome: Round-trips with `resolveToH3`.
   * Exceptions: None.
   */
  readonly latLngByH3: Map<string, [number, number]>;
  /**
   * Lat/lng to H3 resolver.
   *
   * Contract: Same function as parse.
   * When to use: Standing-order generation.
   * Expected outcome: Destinations match briefing cells.
   * Exceptions: None.
   */
  readonly resolveToH3: (lat: number, lng: number) => string | undefined;
  /**
   * Rows the briefing listed, in letter order.
   * Contract: The Operation Options array for this consult. Empty when that table was absent.
   * When to use: Resolving a launch letter. Do not search again.
   * Expected outcome: Index 0 is option A.
   * Exceptions: None.
   */
  readonly offeredCandidates: readonly OperationCandidate[];
  /**
   * Lazy pathfinding session for standing-order expansion.
   *
   * Contract: Strategic only.
   * When to use: `generateOrdersForStandingOrders`.
   * Expected outcome: Session reuse is counted by the caller.
   * Exceptions: None.
   */
  readonly getOrCreateAiPlanningPathfindingSession: () => ReturnType<typeof createPathfindingSession>;
  /**
   * Display label for a unit id in drop reasons.
   *
   * Contract: Tactical sub-unit labels in battle; strategic display names otherwise.
   * When to use: Drop-reason strings.
   * Expected outcome: Human-readable ids.
   * Exceptions: None.
   */
  readonly aiOrderUnitLabel: (unitId: string) => string;
  /**
   * Strategic movement validator.
   *
   * Contract: Same `deps.validateAiOrder`.
   * When to use: Non-tactical movement rows.
   * Expected outcome: Invalid rows are dropped, not applied.
   * Exceptions: None.
   */
  readonly validateAiOrder: RequestOrdersFlowDeps['validateAiOrder'];
  /**
   * Ranged-attack validator.
   *
   * Contract: Same `deps.validateAiRangedOrder`.
   * When to use: Merged ranged rows.
   * Expected outcome: Invalid rows are dropped, not applied.
   * Exceptions: None.
   */
  readonly validateAiRangedOrder: RequestOrdersFlowDeps['validateAiRangedOrder'];
  /**
   * Per-group invocation counters, including the events key written here.
   *
   * Contract: Mutated in place.
   * When to use: Success result telemetry.
   * Expected outcome: `events` counts applied callback subscriptions.
   * Exceptions: None.
   */
  readonly toolInvocationCounts: Record<string, number>;
  /**
   * Cost and token totals for the success result.
   *
   * Contract: Already includes loop and repair usage.
   * When to use: Optional cost/token fields on the result.
   * Expected outcome: Zero totals become undefined on the result.
   * Exceptions: None.
   */
  readonly usage: RequestOrdersUsageTotals;
  /**
   * Consultation start time in epoch ms.
   *
   * Contract: Same value used by the tool loop.
   * When to use: `wallClockMs` on the result and the sidebar completion line.
   * Expected outcome: Elapsed ms from start to apply.
   * Exceptions: None.
   */
  readonly wallClockStart: number;
  /**
   * Sidebar log callback.
   *
   * Contract: Same callback as the orchestrator.
   * When to use: Completion summary line.
   * Expected outcome: Identical wording to the previous inline apply block.
   * Exceptions: None.
   */
  readonly onLog: ((line: string, isError?: boolean) => void) | undefined;
  /**
   * Records a successful consultation in persistence.
   *
   * Contract: Same helper the budget-exceeded path uses with nulls.
   * When to use: After validation, before returning success.
   * Expected outcome: Last-consultation turn and strategy note are written. A non-empty broadcast is stored and recorded when the consult is still on the open match.
   * Exceptions: None.
   */
  readonly markSuccessfulConsultation: (strategyText?: string | null, propagandaText?: string | null) => void;
}
