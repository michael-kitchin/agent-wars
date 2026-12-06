/**
 * The return phase of a sea operation: sail home and unload.
 *
 * Purpose: Holds the return rules apart from the other phases so `seaOperationAdvance.ts` stays under the file size limit.
 * When to use: `advanceSeaOperation` for an operation in its return phase.
 * Expected outcome: A step that keeps ships sailing home, or ends the operation once they have unloaded.
 * Exceptions: None. This file does not import `seaOperationAdvance.ts`, which imports it.
 */

import type { Operation } from '../../shared/operationTypes';
import { watchSail } from './seaOperationStall';
import { continueOperation, ended } from './seaOperationStepHelpers';
import type { OperationAction, OperationFacts, OperationStep } from './operationStepTypes';

/**
 * Unloads ships that have reached the return port and keeps the others sailing home.
 *
 * Purpose: Cargo defends at the port and then leaves the operation with the ship.
 * When to use: Return, when at least one ship remains.
 * Expected outcome: Unload then defend for each cargo unit, then defend for the ship. Other ships with no order march home.
 * Exceptions: None.
 */
function unloadAtHome(operation: Operation, facts: OperationFacts, unitIds: readonly string[], carrierIds: readonly string[]): { readonly actions: readonly OperationAction[]; readonly unitIds: readonly string[]; readonly carrierIds: readonly string[] } {
  const actions: OperationAction[] = [];
  const departed = new Set<string>();
  const droppedCargo = new Set<string>();
  for (const shipId of carrierIds) {
    if (facts.unitHexById.get(shipId) !== operation.musterH3) continue;
    const cargo = unitIds.filter((unitId) => facts.carrierByCargoId.get(unitId) === shipId);
    for (const unitId of cargo) {
      actions.push({ kind: 'unload', unitId });
      actions.push({ kind: 'defend', unitId, atH3: operation.musterH3 });
      droppedCargo.add(unitId);
    }
    actions.push({ kind: 'defend', unitId: shipId, atH3: operation.musterH3 });
    departed.add(shipId);
  }
  const stillSailing = carrierIds.filter((shipId) => !departed.has(shipId));
  for (const shipId of stillSailing) {
    if (!facts.storedOrderById.has(shipId)) actions.push({ kind: 'march', unitId: shipId, toH3: operation.musterH3 });
  }
  return {
    actions,
    unitIds: unitIds.filter((unitId) => !droppedCargo.has(unitId)),
    carrierIds: stillSailing,
  };
}

/**
 * Orders for ships that cannot sail home.
 *
 * Purpose: A stalled return frees its troops where unloading is legal. Otherwise they stay aboard for the commander, because the engine's sea search skips a ship that carries cargo.
 * When to use: `advanceReturn`, when the ships have stalled.
 * Expected outcome: For each ship in order: a cancel when its hex is unknown. Otherwise, when `unloadLegalAt` allows its hex, an unload and then a defend at that hex for each cargo unit, and always a defend for the ship at its hex, which replaces the march home that kept failing.
 * Exceptions: None.
 */
function stuckReturnActions(args: {
  readonly facts: OperationFacts;
  readonly unitIds: readonly string[];
  readonly carrierIds: readonly string[];
}): readonly OperationAction[] {
  const actions: OperationAction[] = [];
  for (const shipId of args.carrierIds) {
    const hex = args.facts.unitHexById.get(shipId);
    if (hex === undefined) {
      actions.push({ kind: 'cancelOrder', unitId: shipId });
      continue;
    }
    if (args.facts.unloadLegalAt(hex)) {
      const cargo = args.unitIds.filter((unitId) => args.facts.carrierByCargoId.get(unitId) === shipId);
      for (const unitId of cargo) {
        actions.push({ kind: 'unload', unitId });
        actions.push({ kind: 'defend', unitId, atH3: hex });
      }
    }
    actions.push({ kind: 'defend', unitId: shipId, atH3: hex });
  }
  return actions;
}

/**
 * Advances a return: sail home and unload, or give up when the ships cannot move.
 *
 * Purpose: A voyage home continues while any ship remains, including one that still has cargo aboard. Ships that stand on the same hexes for `SEA_SAIL_STALL_TURNS` end the operation, and each ship unloads its cargo where it stands when that hex allows it.
 * When to use: `operation.phase` is `return`.
 * Expected outcome: `abandoned` once every remaining ship has unloaded (`return-home`), or when the ships have stalled (`return-stalled`). `lost` when no ship is left to come home. Otherwise `running`, with `sailWatch` stored. Cargo stays aboard a stalled ship on a hex where unloading is not legal, for the commander.
 * Exceptions: None.
 */
export function advanceReturn(operation: Operation, facts: OperationFacts, unitIds: readonly string[], carrierIds: readonly string[], releasedIds: readonly string[]): OperationStep {
  if (carrierIds.length === 0) return ended('lost', 'return-lost', [], releasedIds);
  const unloaded = unloadAtHome(operation, facts, unitIds, carrierIds);
  if (unloaded.carrierIds.length === 0) return ended('abandoned', 'return-home', unloaded.actions, releasedIds);
  const arrivedThisTick = unloaded.carrierIds.length < carrierIds.length;
  const sail = arrivedThisTick ? null : watchSail({ operation, facts, carrierIds: unloaded.carrierIds });
  if (sail !== null && sail.stalled) {
    return ended('abandoned', 'return-stalled', stuckReturnActions({ facts, unitIds: unloaded.unitIds, carrierIds: unloaded.carrierIds }), releasedIds);
  }
  return {
    next: continueOperation(operation, {
      unitIds: unloaded.unitIds,
      carrierIds: unloaded.carrierIds,
      phase: 'return',
      phaseTurn: operation.phaseTurn,
      sailWatch: sail?.watch ?? null,
    }),
    actions: unloaded.actions,
    releasedIds,
    outcome: 'running',
    reason: 'return-sail',
  };
}
