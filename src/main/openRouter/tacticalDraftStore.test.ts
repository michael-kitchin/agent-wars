/**
 * Contracts for the stored tactical drafts.
 * Run with: node dist/main/openRouter/tacticalDraftStore.test.js
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TacticalOpponentPlanPayload } from '../../shared/ipc/consultationPushTypes';
import { tacticalDraftKey } from './commanderPoolSupport';
import { listTacticalDrafts, tacticalDrafts, takeTacticalDraft } from './tacticalDraftStore';

/**
 * A plan with no orders.
 *
 * Purpose: The store treats a plan as opaque, so an empty one is enough.
 * When to use: Filling the store in a case.
 * Expected outcome: A plan value.
 * Exceptions: None.
 */
function emptyPlan(): TacticalOpponentPlanPayload {
  return {} as TacticalOpponentPlanPayload;
}

test('listing keeps a draft, taking removes it, and another battle is not listed', () => {
  tacticalDrafts.clear();
  tacticalDrafts.set(tacticalDraftKey('opponent', 'b1'), emptyPlan());
  tacticalDrafts.set(tacticalDraftKey('opponent2', 'b1'), emptyPlan());
  tacticalDrafts.set(tacticalDraftKey('opponent', 'b2'), emptyPlan());
  assert.deepEqual(listTacticalDrafts('b1').map((entry) => entry.seatId), ['opponent', 'opponent2']);
  assert.equal(listTacticalDrafts('b1').length, 2);
  assert.ok(takeTacticalDraft('opponent', 'b1'));
  assert.equal(takeTacticalDraft('opponent', 'b1'), null);
  assert.deepEqual(listTacticalDrafts('b1').map((entry) => entry.seatId), ['opponent2']);
  assert.deepEqual(listTacticalDrafts('b2').map((entry) => entry.seatId), ['opponent']);
  tacticalDrafts.clear();
});
