/**
 * Build queue and keep-building behavior.
 *
 * Purpose: Pins the queue mutations, the batch template, the planning-edit rule, and keep building.
 * When to use: `npm run build:main`, then `node dist/main/gameActions/buildQueue.test.js`.
 * Expected outcome: Prints a pass line, or throws on the first broken contract.
 * Exceptions: None. Each case runs in its own temporary match.
 */

import * as assert from 'assert';
import {
  dbRun,
  dbGetOne,
  dbGetAll,
  getGameState,
  getKeepBuildingForHex,
  replaceBuildQueueForHex,
  setBuildProgressPointsForHex,
  setKeepBuildingForHex,
  setStrategicInfrastructureForHex,
} from '../gameDb';
import {
  getHexBuildQueue,
  addHexBuildQueueEntry,
  updateHexBuildQueueEntry,
  removeHexBuildQueueEntry,
  applyBuildQueueTemplateToHexes,
  setHexesKeepBuilding,
} from '../gameActions';
import { pruneBuildQueueForInfrastructureState } from './airStrikeResolution';
import {
  processProductionAfterControlResolution,
} from './controlAndProduction';
import { getMaxUnitsPerType } from '../productionCaps';
import { insertUnitRow } from '../gameDb/unitInsert';
import { parseStrategicUnitId } from '../../shared/unitIds';
import { findBuildableHumanControlledHex, withTempDb } from '../testSupport/productionTestFixtures';

/**
 * Finds two distinct human-controlled hexes for multi-hex production contracts.
 *
 * Purpose: Keeps batch queue tests independent of any particular seeded H3 ids.
 * When to use: Tests that require different infrastructure eligibility on sibling human hexes.
 * Expected outcome: Two controlled hex ids from the temporary game database.
 * Exceptions: Throws when the seeded scenario does not provide two human-controlled hexes.
 */
function findTwoHumanControlledHexes(): [string, string] {
  const controlled = getGameState().hexes
    .map((hex) => hex.h3Index)
    .filter((h3Index) => getHexBuildQueue(h3Index, 'human').controlledByRequester);
  if (controlled.length < 2) throw new Error('Expected at least two human-controlled hexes.');
  return [controlled[0]!, controlled[1]!];
}

/**
 * Adding, updating, and removing a build queue entry.
 *
 * Purpose: Pins the contract of the three queue mutations on one hex.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testBuildQueueMutationContracts(): void {
  withTempDb(() => {
    const h3 = findBuildableHumanControlledHex();
    const add = addHexBuildQueueEntry(h3, 'human');
    assert.strictEqual(add.success, true);
    const queueAfterAdd = getHexBuildQueue(h3, 'human');
    assert.strictEqual(queueAfterAdd.entries.length, 1);
    const entry = queueAfterAdd.entries[0]!;
    const updateBad = updateHexBuildQueueEntry(h3, entry.id, entry.unitType, 0, 'human');
    assert.strictEqual(updateBad.success, false);
    const updateGood = updateHexBuildQueueEntry(h3, entry.id, entry.unitType, 2, 'human');
    assert.strictEqual(updateGood.success, true);
    const queueAfterUpdate = getHexBuildQueue(h3, 'human');
    assert.strictEqual(queueAfterUpdate.entries[0]?.count, 2);
    // Immediate persistence contract: queue reads reflect changes right away.
    const queueAfterReread = getHexBuildQueue(h3, 'human');
    assert.strictEqual(queueAfterReread.entries[0]?.count, 2);
    const remove = removeHexBuildQueueEntry(h3, entry.id, 'human');
    assert.strictEqual(remove.success, true);
    const queueAfterRemove = getHexBuildQueue(h3, 'human');
    assert.strictEqual(queueAfterRemove.entries.length, 0);
  });
}

/**
 * Changing an entry's unit type after its count was edited.
 *
 * Purpose: The count the player typed must survive a later type change.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testTypeChangeAfterCountEditKeepsCount(): void {
  withTempDb(() => {
    const h3 = findBuildableHumanControlledHex();
    const add = addHexBuildQueueEntry(h3, 'human');
    assert.strictEqual(add.success, true);
    const queue = getHexBuildQueue(h3, 'human');
    const entry = queue.entries[0]!;
    const updatedCount = updateHexBuildQueueEntry(h3, entry.id, entry.unitType, 23, 'human');
    assert.strictEqual(updatedCount.success, true);
    const refreshed = getHexBuildQueue(h3, 'human');
    const refreshedEntry = refreshed.entries[0]!;
    const targetType = refreshed.availableUnitTypes.find((t) => t !== refreshedEntry.unitType) ?? refreshedEntry.unitType;
    const updatedType = updateHexBuildQueueEntry(h3, refreshedEntry.id, targetType, refreshedEntry.count, 'human');
    assert.strictEqual(updatedType.success, true);
    const after = getHexBuildQueue(h3, 'human');
    assert.strictEqual(after.entries[0]?.count, 23);
  });
}

/**
 * Applying one queue template to several hexes.
 *
 * Purpose: Pins which hexes a template reaches, which it skips, and which fail, and that stored build points are preserved.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testBatchBuildQueueTemplateContracts(): void {
  withTempDb(() => {
    const [coastalHex, inlandHex] = findTwoHumanControlledHexes();
    setStrategicInfrastructureForHex(coastalHex, { urbanHexCount: 10, airportCount: 0, seaportCount: 1 });
    setStrategicInfrastructureForHex(inlandHex, { urbanHexCount: 10, airportCount: 0, seaportCount: 0 });

    const apply = applyBuildQueueTemplateToHexes(
      [coastalHex, inlandHex, 'invalid-h3-index'],
      [
        { unitType: 'naval', count: 1 },
        { unitType: 'infantry', count: 120 },
      ],
      'human'
    );
    assert.strictEqual(apply.success, false);
    assert.deepStrictEqual(apply.applied, [coastalHex, inlandHex]);
    assert.ok(apply.skipped.some((row) => row.h3Index === inlandHex && row.unitType === 'naval'));
    assert.ok(apply.failed.some((row) => row.h3Index === 'invalid-h3-index'));
    assert.deepStrictEqual(
      getHexBuildQueue(coastalHex, 'human').entries.map((entry) => [entry.unitType, entry.count]),
      [
        ['naval', 1],
        ['infantry', 99],
      ]
    );
    assert.deepStrictEqual(
      getHexBuildQueue(inlandHex, 'human').entries.map((entry) => [entry.unitType, entry.count]),
      [['infantry', 99]]
    );

    setBuildProgressPointsForHex(coastalHex, 17);
    const preservePoints = applyBuildQueueTemplateToHexes(
      [coastalHex],
      [{ unitType: 'infantry', count: 2 }],
      'human'
    );
    assert.strictEqual(preservePoints.success, true);
    assert.strictEqual(getHexBuildQueue(coastalHex, 'human').storedPoints, 17);
    assert.deepStrictEqual(
      getHexBuildQueue(coastalHex, 'human').entries.map((entry) => [entry.unitType, entry.count]),
      [['infantry', 2]]
    );

    const empty = applyBuildQueueTemplateToHexes([], [], 'human');
    assert.strictEqual(empty.success, false);
    assert.match(empty.reason ?? '', /at least one/i);
  });
}

/**
 * Queue edits during planning.
 *
 * Purpose: Editing a queue must not spawn units or advance the turn before the player presses Ready.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testNoProductionBeforeReadyDuringPlanningEdits(): void {
  withTempDb(() => {
    const h3 = findBuildableHumanControlledHex();
    const unitsBefore = getGameState().units.length;
    const turnBefore = getGameState().turnNumber;
    const add = addHexBuildQueueEntry(h3, 'human');
    assert.strictEqual(add.success, true);
    const queue = getHexBuildQueue(h3, 'human');
    const entry = queue.entries[0]!;
    const update = updateHexBuildQueueEntry(h3, entry.id, entry.unitType, 4, 'human');
    assert.strictEqual(update.success, true);
    const unitsAfterEdits = getGameState().units.length;
    const turnAfterEdits = getGameState().turnNumber;
    assert.strictEqual(unitsAfterEdits, unitsBefore);
    assert.strictEqual(turnAfterEdits, turnBefore);
  });
}

/**
 * The keep-building setting on a hex.
 *
 * Purpose: Pins arming keep building, the unit type it repeats, and how queue edits and stored points affect it.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testKeepBuildingMutationContracts(): void {
  withTempDb(() => {
    const h3 = findBuildableHumanControlledHex();
    const add = addHexBuildQueueEntry(h3, 'human');
    assert.strictEqual(add.success, true);
    const entry = getHexBuildQueue(h3, 'human').entries[0]!;
    assert.strictEqual(updateHexBuildQueueEntry(h3, entry.id, 'infantry', 3, 'human').success, true);

    const armed = setHexesKeepBuilding([h3], true, 'human');
    assert.strictEqual(armed.success, true);
    const afterArm = getHexBuildQueue(h3, 'human');
    assert.strictEqual(afterArm.keepBuilding, true);
    assert.strictEqual(afterArm.keepBuildingUnitType, 'infantry');
    assert.strictEqual(afterArm.entries.length, 1);
    assert.strictEqual(afterArm.entries[0]?.count, 3);

    setBuildProgressPointsForHex(h3, 11);
    const afterPoints = getHexBuildQueue(h3, 'human');
    assert.strictEqual(afterPoints.storedPoints, 11);
    assert.strictEqual(afterPoints.keepBuilding, true);
    assert.strictEqual(afterPoints.keepBuildingUnitType, 'infantry');

    assert.strictEqual(updateHexBuildQueueEntry(h3, entry.id, 'armor', 3, 'human').success, true);
    assert.strictEqual(getHexBuildQueue(h3, 'human').keepBuildingUnitType, 'armor');

    assert.strictEqual(removeHexBuildQueueEntry(h3, entry.id, 'human').success, true);
    const afterEmptyWhileArmed = getHexBuildQueue(h3, 'human');
    assert.strictEqual(afterEmptyWhileArmed.entries.length, 0);
    assert.strictEqual(afterEmptyWhileArmed.keepBuilding, false);
    assert.strictEqual(afterEmptyWhileArmed.keepBuildingUnitType, null);
    assert.strictEqual(setHexesKeepBuilding([h3], true, 'human').success, false);
  });
}

/**
 * A unit row inserted by production.
 *
 * Purpose: The row records the turn the unit was formed.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testInsertUnitRowStoresFormedTurn(): void {
  withTempDb(() => {
    const h3 = findBuildableHumanControlledHex();
    insertUnitRow(dbRun, {
      id: 'h1-i99',
      player: 'human',
      unitType: 'infantry',
      displayOrder: 99,
      h3Index: h3,
      origin: null,
      formedTurn: 4,
    });
    assert.strictEqual(
      dbGetOne<{ formedTurn: number }>('SELECT formed_turn AS formedTurn FROM units WHERE id = ?', ['h1-i99'])
        ?.formedTurn,
      4
    );
  });
}

/**
 * Keep building within one turn.
 *
 * Purpose: Spare credit refills the queue in the same turn and leaves the right residue.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testKeepBuildingSameTurnRefill(): void {
  withTempDb(() => {
    const h3 = findBuildableHumanControlledHex();

    // Owner example: $40, 1 infantry queued, Keep building → 2 deployed, 1 residue.
    setStrategicInfrastructureForHex(h3, { urbanHexCount: 40, airportCount: 0, seaportCount: 0 });
    replaceBuildQueueForHex(h3, [{ unitType: 'infantry', remainingCount: 1 }]);
    setKeepBuildingForHex(h3, true, 'infantry');
    setBuildProgressPointsForHex(h3, 0);
    dbRun("DELETE FROM units WHERE player = 'human' AND unit_type = 'infantry'");
    const infantryBefore =
      dbGetOne<{ c: number }>(
        "SELECT COUNT(*) AS c FROM units WHERE player = 'human' AND unit_type = 'infantry'"
      )?.c ?? 0;

    processProductionAfterControlResolution();
    const infantryAfter =
      dbGetOne<{ c: number }>(
        "SELECT COUNT(*) AS c FROM units WHERE player = 'human' AND unit_type = 'infantry'"
      )?.c ?? 0;
    assert.strictEqual(infantryAfter - infantryBefore, 2);
    const planningTurn =
      dbGetOne<{ turnNumber: number }>('SELECT turn_number AS turnNumber FROM turn_state WHERE id = 1')?.turnNumber ?? 1;
    const formedTurns = dbGetAll<{ formedTurn: number }>(
      "SELECT formed_turn AS formedTurn FROM units WHERE player = 'human' AND unit_type = 'infantry'"
    );
    assert.ok(formedTurns.length > 0);
    assert.ok(formedTurns.every((row) => row.formedTurn === planningTurn + 1));
    const producedInfantry = dbGetAll<{ id: string }>(
      "SELECT id FROM units WHERE player = 'human' AND unit_type = 'infantry'"
    );
    for (const row of producedInfantry) {
      const parsed = parseStrategicUnitId(row.id);
      assert.ok(parsed, `expected compact produced infantry id, got ${row.id}`);
      assert.strictEqual(parsed.player, 'human');
      assert.strictEqual(parsed.unitType, 'infantry');
    }
    const afterOwner = getHexBuildQueue(h3, 'human');
    assert.strictEqual(afterOwner.entries.length, 1);
    assert.strictEqual(afterOwner.entries[0]?.unitType, 'infantry');
    assert.strictEqual(afterOwner.entries[0]?.count, 1);
    assert.strictEqual(afterOwner.keepBuilding, true);
    assert.strictEqual(afterOwner.storedPoints, 0);

    // Empty start + Keep building + $40 → same 2 deployed + residue 1.
    replaceBuildQueueForHex(h3, []);
    setKeepBuildingForHex(h3, true, 'infantry');
    setBuildProgressPointsForHex(h3, 0);
    const infantryBeforeEmpty =
      dbGetOne<{ c: number }>(
        "SELECT COUNT(*) AS c FROM units WHERE player = 'human' AND unit_type = 'infantry'"
      )?.c ?? 0;
    processProductionAfterControlResolution();
    const infantryAfterEmpty =
      dbGetOne<{ c: number }>(
        "SELECT COUNT(*) AS c FROM units WHERE player = 'human' AND unit_type = 'infantry'"
      )?.c ?? 0;
    assert.strictEqual(infantryAfterEmpty - infantryBeforeEmpty, 2);
    const afterEmptyStart = getHexBuildQueue(h3, 'human');
    assert.strictEqual(afterEmptyStart.entries.length, 1);
    assert.strictEqual(afterEmptyStart.entries[0]?.count, 1);

    // Cap stall: refill inserts 2 armor; spend blocked; standing order remains.
    setStrategicInfrastructureForHex(h3, { urbanHexCount: 100, airportCount: 0, seaportCount: 0 });
    replaceBuildQueueForHex(h3, []);
    setKeepBuildingForHex(h3, true, 'armor');
    setBuildProgressPointsForHex(h3, 0);
    dbRun("DELETE FROM units WHERE player = 'human' AND unit_type = 'armor'");
    const armorCap = getMaxUnitsPerType('small').armor;
    for (let i = 0; i < armorCap; i++) {
      dbRun(
        `INSERT INTO units (id, player, unit_type, h3_index)
         VALUES (?, 'human', 'armor', ?)`,
        [`human-armor-cap-kb-${i}`, h3]
      );
    }
    assert.strictEqual(
      dbGetOne<{ formedTurn: number }>('SELECT formed_turn AS formedTurn FROM units WHERE id = ?', [
        'human-armor-cap-kb-0',
      ])?.formedTurn,
      1
    );
    processProductionAfterControlResolution();
    const armorPulse = getHexBuildQueue(h3, 'human');
    assert.strictEqual(armorPulse.entries.length, 1);
    assert.strictEqual(armorPulse.entries[0]?.unitType, 'armor');
    assert.strictEqual(armorPulse.entries[0]?.count, 2);
    assert.strictEqual(armorPulse.keepBuilding, true);
    assert.strictEqual(armorPulse.keepBuildingUnitType, 'armor');
    assert.strictEqual(armorPulse.storedPoints, 0);

    // Ineligible standing type at refill → clear Keep building; leave queue empty.
    setStrategicInfrastructureForHex(h3, { urbanHexCount: 40, airportCount: 0, seaportCount: 0 });
    replaceBuildQueueForHex(h3, []);
    setKeepBuildingForHex(h3, true, 'naval');
    setBuildProgressPointsForHex(h3, 0);
    processProductionAfterControlResolution();
    const afterIneligible = getHexBuildQueue(h3, 'human');
    assert.strictEqual(afterIneligible.entries.length, 0);
    assert.strictEqual(afterIneligible.keepBuilding, false);
    assert.strictEqual(afterIneligible.keepBuildingUnitType, null);

    // Finite queue without Keep building still stops when empty (no auto-refill).
    setStrategicInfrastructureForHex(h3, { urbanHexCount: 40, airportCount: 0, seaportCount: 0 });
    replaceBuildQueueForHex(h3, [{ unitType: 'infantry', remainingCount: 1 }]);
    setKeepBuildingForHex(h3, false, null);
    setBuildProgressPointsForHex(h3, 0);
    dbRun("DELETE FROM units WHERE player = 'human' AND unit_type = 'infantry'");
    const infantryBeforeFinite =
      dbGetOne<{ c: number }>(
        "SELECT COUNT(*) AS c FROM units WHERE player = 'human' AND unit_type = 'infantry'"
      )?.c ?? 0;
    processProductionAfterControlResolution();
    const infantryAfterFinite =
      dbGetOne<{ c: number }>(
        "SELECT COUNT(*) AS c FROM units WHERE player = 'human' AND unit_type = 'infantry'"
      )?.c ?? 0;
    assert.strictEqual(infantryAfterFinite - infantryBeforeFinite, 1);
    const afterFinite = getHexBuildQueue(h3, 'human');
    assert.strictEqual(afterFinite.entries.length, 0);
    assert.strictEqual(afterFinite.keepBuilding, false);
    assert.strictEqual(afterFinite.storedPoints, 20);
  });
}

/**
 * Pruning a queue after infrastructure is lost.
 *
 * Purpose: Pins what keep building keeps and clears when a queue is pruned.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testKeepBuildingPruneStandingOrderSync(): void {
  withTempDb(() => {
    const h3 = findBuildableHumanControlledHex();
    setStrategicInfrastructureForHex(h3, { urbanHexCount: 5, airportCount: 1, seaportCount: 0 });
    replaceBuildQueueForHex(h3, [
      { unitType: 'infantry', remainingCount: 1 },
      { unitType: 'air', remainingCount: 1 },
    ]);
    setKeepBuildingForHex(h3, true, 'air');

    setStrategicInfrastructureForHex(h3, { urbanHexCount: 5, airportCount: 0, seaportCount: 0 });
    pruneBuildQueueForInfrastructureState(h3);
    const afterPrune = getHexBuildQueue(h3, 'human');
    assert.deepStrictEqual(
      afterPrune.entries.map((entry) => entry.unitType),
      ['infantry']
    );
    assert.strictEqual(afterPrune.keepBuilding, true);
    assert.strictEqual(afterPrune.keepBuildingUnitType, 'infantry');

    replaceBuildQueueForHex(h3, []);
    setKeepBuildingForHex(h3, true, 'air');
    setStrategicInfrastructureForHex(h3, { urbanHexCount: 5, airportCount: 0, seaportCount: 0 });
    pruneBuildQueueForInfrastructureState(h3);
    const emptyGap = getKeepBuildingForHex(h3);
    assert.strictEqual(emptyGap.keepBuilding, false);
    assert.strictEqual(emptyGap.keepBuildingUnitType, null);
  });
}

/**
 * Runs every test in this file in order.
 *
 * Purpose: The file runs as a plain script, so one function calls each test.
 * When to use: Called once, at the end of this file.
 * Expected outcome: Prints a line when all tests pass.
 * Exceptions: Propagates the first failure.
 */
function run(): void {
  testBuildQueueMutationContracts();
  testTypeChangeAfterCountEditKeepsCount();
  testBatchBuildQueueTemplateContracts();
  testNoProductionBeforeReadyDuringPlanningEdits();
  testKeepBuildingMutationContracts();
  testInsertUnitRowStoresFormedTurn();
  testKeepBuildingSameTurnRefill();
  testKeepBuildingPruneStandingOrderSync();
  console.log('buildQueue.test.ts passed');
}

run();
