/**
 * Sail watch: when a transit's or a return's ships have stood still long enough to stall.
 * Run with: node dist/main/operations/seaOperationStall.test.js
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PORT, operation, facts, placed } from '../testSupport/seaOperationTestFixtures';
import { shipHexKey, watchSail } from './seaOperationStall';

/**
 * A transit operation with one ship, optionally with a stored watch.
 *
 * Purpose: Each case varies only the watch, the turn, and where the ship stands.
 * When to use: Every case below.
 * Expected outcome: A transit operation naming `ship-1`.
 * Exceptions: None.
 */
function transit(sailWatch?: { readonly shipHexKey: string; readonly sinceTurn: number }) {
  return operation({ phase: 'transit', unitIds: ['inf-a'], carrierIds: ['ship-1'], ...(sailWatch === undefined ? {} : { sailWatch }) });
}

test('the first sighting starts the watch', () => {
  const { unitHexById } = placed([], PORT, ['ship-1']);
  const result = watchSail({ operation: transit(), facts: facts({ turnNumber: 5, unitHexById }), carrierIds: ['ship-1'] });
  assert.deepEqual(result.watch, { shipHexKey: 'ship-1@port', sinceTurn: 5 });
  assert.equal(result.stalled, false);
});

test('ships on the same hexes stall after the stall turns', () => {
  const { unitHexById } = placed([], PORT, ['ship-1']);
  const stored = { shipHexKey: 'ship-1@port', sinceTurn: 5 };
  const early = watchSail({ operation: transit(stored), facts: facts({ turnNumber: 7, unitHexById }), carrierIds: ['ship-1'] });
  assert.equal(early.stalled, false);
  assert.deepEqual(early.watch, stored);
  const late = watchSail({ operation: transit(stored), facts: facts({ turnNumber: 8, unitHexById }), carrierIds: ['ship-1'] });
  assert.equal(late.stalled, true);
});

test('a ship that moved restarts the watch', () => {
  const { unitHexById } = placed([], 'sea-2', ['ship-1']);
  const result = watchSail({
    operation: transit({ shipHexKey: 'ship-1@port', sinceTurn: 5 }),
    facts: facts({ turnNumber: 9, unitHexById }),
    carrierIds: ['ship-1'],
  });
  assert.deepEqual(result.watch, { shipHexKey: 'ship-1@sea-2', sinceTurn: 9 });
  assert.equal(result.stalled, false);
});

test('the key sorts ships and names a missing hex as empty', () => {
  assert.equal(shipHexKey(['ship-b', 'ship-a'], new Map([['ship-a', 'x']])), 'ship-a@x,ship-b@');
});
