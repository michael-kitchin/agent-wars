/**
 * Notices a sea operation whose ships stand still.
 *
 * Purpose: A transit or a return whose ships cannot move must not hold its slot until a long timeout.
 * When to use: `advanceTransit` and `advanceReturn`, once per planning turn, with the ships still sailing.
 * Expected outcome: The watch to store and whether the ships have stood still for `SEA_SAIL_STALL_TURNS`.
 * Exceptions: None. This file is pure: it reads the facts it is given.
 */

import { compareCodeUnits } from '../../shared/codeUnitOrder';
import type { Operation, SailWatch } from '../../shared/operationTypes';
import { logTrace } from '../logger';
import { SEA_SAIL_STALL_TURNS } from './operationRules';
import type { OperationFacts } from './operationStepTypes';

/**
 * One string naming every ship and the hex it stands on.
 *
 * Purpose: Two ticks with the same string mean no ship moved.
 * When to use: `watchSail`.
 * Expected outcome: `<id>@<hex>` for each ship, sorted, joined with a comma. A ship with no hex gets an empty hex.
 * Exceptions: None.
 */
export function shipHexKey(carrierIds: readonly string[], unitHexById: ReadonlyMap<string, string>): string {
  return carrierIds.map((shipId) => `${shipId}@${unitHexById.get(shipId) ?? ''}`).sort(compareCodeUnits).join(',');
}

/**
 * Updates the sail watch and says whether the ships have stalled.
 *
 * Purpose: Ships first seen on turn T and still on the same hexes on turn T plus `SEA_SAIL_STALL_TURNS` are stalled.
 * When to use: Each tick of a transit or a return that has not landed or arrived.
 * Expected outcome: The stored watch when the ships have not moved, otherwise a new watch that starts this turn, and `stalled` once the stall turns have passed.
 * Exceptions: None.
 */
export function watchSail(args: {
  readonly operation: Operation;
  readonly facts: OperationFacts;
  readonly carrierIds: readonly string[];
}): { readonly watch: SailWatch; readonly stalled: boolean } {
  const key = shipHexKey(args.carrierIds, args.facts.unitHexById);
  const prior = args.operation.sailWatch;
  const watch = prior !== undefined && prior.shipHexKey === key ? prior : { shipHexKey: key, sinceTurn: args.facts.turnNumber };
  const stalled = args.facts.turnNumber - watch.sinceTurn >= SEA_SAIL_STALL_TURNS;
  logTrace('seaOperationStall watchSail', { id: args.operation.id, key, sinceTurn: watch.sinceTurn, stalled });
  return { watch, stalled };
}
