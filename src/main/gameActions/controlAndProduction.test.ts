/**
 * Control of hexes and production after movement.
 *
 * Purpose: Pins who gains control of a hex after land, naval, and air movement, and what production does under unit caps and infrastructure limits.
 * When to use: `npm run build:main`, then `node dist/main/gameActions/controlAndProduction.test.js`.
 * Expected outcome: Prints a pass line, or throws on the first broken contract.
 * Exceptions: None. Each case runs in its own temporary match.
 */

import * as assert from 'assert';
import { cellToParent, gridDistance, gridPathCells } from 'h3-js';
import {
  dbRun,
  dbGetOne,
  getGameState,
  setStrategicInfrastructureForHex,
} from '../gameDb';
import {
  getHexBuildQueue,
  addHexBuildQueueEntry,
  updateHexBuildQueueEntry,
  ready,
  submitOrders,
} from '../gameActions';
import {
  collectTraversedHexesByPlayer,
  resolveStrategicControlAfterCombatAndMovement,
} from './controlAndProduction';
import { getMaxUnitsPerType } from '../productionCaps';
import { persistGameSize } from '../gameDb/gameSizeConfig';
import { findBuildableHumanControlledHex, withTempDb } from '../testSupport/productionTestFixtures';

/**
 * Finds any hex other than the one given.
 *
 * Purpose: A control test needs a second hex that is not the first one.
 * When to use: Inside a `withTempDb` case that needs two different hexes.
 * Expected outcome: The id of a map hex that differs from `excluded`.
 * Exceptions: Throws when the map has fewer than two hexes.
 */
function findAnyHexExcluding(excluded: string): string {
  const state = getGameState();
  const hit = state.hexes.find((hx) => hx.h3Index !== excluded);
  if (!hit) throw new Error('Expected at least two map hexes.');
  return hit.h3Index;
}

/**
 * Finds a water or coastal hex.
 *
 * Purpose: Naval control tests need a hex a ship can occupy.
 * When to use: Inside a `withTempDb` case, before moving a ship.
 * Expected outcome: The id of a water or coastal hex.
 * Exceptions: Throws when the map has no water or coastal hex.
 */
function findNavalPassableHex(): string {
  const state = getGameState();
  const hit = state.hexes.find((hx) => hx.terrain === 'water' || hx.terrain === 'coastal');
  if (!hit) throw new Error('Expected at least one naval-passable hex.');
  return hit.h3Index;
}

/**
 * A hex that changes hands.
 *
 * Purpose: The previous owner's queue and build progress must not carry over to the new owner.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testControlTakeoverClearsQueueAndProgress(): void {
  withTempDb(() => {
    const targetHex = findBuildableHumanControlledHex();
    const add = addHexBuildQueueEntry(targetHex, 'human');
    assert.strictEqual(add.success, true);
    const queue = getHexBuildQueue(targetHex, 'human');
    assert.ok(queue.entries.length > 0, 'expected entry');
    const firstEntry = queue.entries[0]!;
    const update = updateHexBuildQueueEntry(targetHex, firstEntry.id, 'infantry', 1, 'human');
    assert.strictEqual(update.success, true);
    dbRun(
      `INSERT OR REPLACE INTO res_s_build_progress (h3_index, stored_points) VALUES (?, ?)`,
      [targetHex, 9]
    );

    const state = getGameState();
    const opponent = state.units.find((u) => u.player === 'opponent');
    assert.ok(opponent, 'expected opponent unit');
    const fallbackHex = findAnyHexExcluding(targetHex);
    dbRun('UPDATE units SET h3_index = ? WHERE player = ? AND h3_index = ?', [fallbackHex, 'human', targetHex]);
    dbRun('UPDATE units SET h3_index = ? WHERE id = ?', [targetHex, opponent!.id]);

    const result = ready();
    assert.strictEqual(result.success, true);
    const post = getHexBuildQueue(targetHex, 'human');
    assert.strictEqual(post.controllerPlayerId, 'opponent');
    assert.strictEqual(post.entries.length, 0);
    const progressRow = dbGetOne<{ stored_points: number }>(
      'SELECT stored_points FROM res_s_build_progress WHERE h3_index = ?',
      [targetHex]
    );
    assert.strictEqual(progressRow, undefined);
  });
}

/**
 * A land unit that crosses an empty hex.
 *
 * Purpose: Passing through a hex on the way to a destination captures it.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testTraversedIntermediateHexCapturesControl(): void {
  withTempDb(() => {
    const state = getGameState();
    const armor = state.units.find((u) => u.player === 'human' && u.unitType === 'armor');
    assert.ok(armor, 'expected a human armor unit');
    const destination = state.hexes.find((hx) => {
      if (hx.h3Index === armor!.h3Index || hx.terrain === 'water') return false;
      try {
        return gridDistance(armor!.h3Index, hx.h3Index) === 2;
      } catch {
        return false;
      }
    });
    assert.ok(destination, 'expected a reachable armor destination 2 hexes away');
    let path: string[] = [];
    try {
      path = gridPathCells(armor!.h3Index, destination!.h3Index);
    } catch {
      path = [];
    }
    assert.ok(path.length >= 3, 'expected path with an intermediate hex');
    const intermediateHex = path[1]!;
    assert.notStrictEqual(intermediateHex, destination!.h3Index);
    assert.notStrictEqual(intermediateHex, armor!.h3Index);

    // Put the intermediate hex under opponent control and empty, so traversal capture is observable.
    dbRun('UPDATE units SET h3_index = ? WHERE h3_index = ? AND id <> ?', [armor!.h3Index, intermediateHex, armor!.id]);
    dbRun('INSERT OR REPLACE INTO res_s_control (h3_index, controller_player_id) VALUES (?, ?)', [intermediateHex, 'opponent']);
    dbRun('DELETE FROM units WHERE player = ?', ['opponent']);

    const submit = submitOrders({
      movementOrders: [{ unitId: armor!.id, toH3Index: destination!.h3Index }],
    });
    assert.strictEqual(submit.success, true);
    const result = ready();
    assert.strictEqual(result.success, true);
    const postIntermediate = getHexBuildQueue(intermediateHex, 'human');
    assert.strictEqual(postIntermediate.controllerPlayerId, 'human');
  });
}

/**
 * A ship that ends its move on a hex.
 *
 * Purpose: Pins that sole naval occupation gives its side control of the hex.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testNavalOccupancyGrantsControl(): void {
  withTempDb(() => {
    const targetHex = findNavalPassableHex();
    dbRun('DELETE FROM units WHERE h3_index = ?', [targetHex]);
    dbRun('INSERT OR REPLACE INTO res_s_control (h3_index, controller_player_id) VALUES (?, ?)', [targetHex, 'opponent']);
    dbRun('INSERT INTO units (id, player, unit_type, h3_index) VALUES (?, ?, ?, ?)', [
      'human-naval-control-grant',
      'human',
      'naval',
      targetHex,
    ]);

    const transitions = resolveStrategicControlAfterCombatAndMovement();
    const post = getHexBuildQueue(targetHex, 'human');

    assert.strictEqual(post.controllerPlayerId, 'human');
    assert.ok(
      transitions.some((transition) => transition.h3Index === targetHex && transition.toControllerPlayerId === 'human'),
      'expected control transition to human from naval-only occupancy'
    );
  });
}

/**
 * Ships of different sides in one hex.
 *
 * Purpose: Pins who controls the hex when ships of two sides share it.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testNavalMixedOccupancyContestsControl(): void {
  withTempDb(() => {
    const targetHex = findNavalPassableHex();
    dbRun('DELETE FROM units WHERE h3_index = ?', [targetHex]);
    dbRun('INSERT OR REPLACE INTO res_s_control (h3_index, controller_player_id) VALUES (?, ?)', [targetHex, 'human']);
    dbRun('INSERT INTO units (id, player, unit_type, h3_index) VALUES (?, ?, ?, ?)', [
      'human-naval-control-contest',
      'human',
      'naval',
      targetHex,
    ]);
    dbRun('INSERT INTO units (id, player, unit_type, h3_index) VALUES (?, ?, ?, ?)', [
      'opponent-naval-control-contest',
      'opponent',
      'naval',
      targetHex,
    ]);

    const transitions = resolveStrategicControlAfterCombatAndMovement();
    const post = getHexBuildQueue(targetHex, 'human');

    assert.strictEqual(post.controllerPlayerId, 'human');
    assert.strictEqual(
      transitions.some((transition) => transition.h3Index === targetHex),
      false,
      'expected no control transition for contested naval occupancy'
    );
  });
}

/**
 * Land armor sharing a hex with enemy air.
 *
 * Purpose: Pins who controls the hex when land armor and an enemy aircraft share it.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testLandArmorPlusEnemyAirContestsControl(): void {
  withTempDb(() => {
    const state = getGameState();
    const landHex = state.hexes.find((hx) => hx.terrainKind !== 'water' && hx.terrain !== 'water');
    if (!landHex) throw new Error('Expected a land hex for armor/air co-occupancy test.');
    const targetHex = landHex.h3Index;
    dbRun('DELETE FROM units WHERE h3_index = ?', [targetHex]);
    dbRun('INSERT OR REPLACE INTO res_s_control (h3_index, controller_player_id) VALUES (?, ?)', [targetHex, 'opponent']);
    dbRun('INSERT INTO units (id, player, unit_type, h3_index) VALUES (?, ?, ?, ?)', [
      'human-armor-air-contest',
      'human',
      'armor',
      targetHex,
    ]);
    dbRun('INSERT INTO units (id, player, unit_type, h3_index) VALUES (?, ?, ?, ?)', [
      'opponent-air-air-contest',
      'opponent',
      'air',
      targetHex,
    ]);

    const transitions = resolveStrategicControlAfterCombatAndMovement();
    const post = getHexBuildQueue(targetHex, 'human');

    assert.strictEqual(post.controllerPlayerId, 'opponent');
    assert.strictEqual(
      transitions.some((transition) => transition.h3Index === targetHex),
      false,
      'expected no control transition when land and enemy air co-occupy the same hex'
    );
  });
}

/**
 * A ship that crosses a sea hex.
 *
 * Purpose: Passing through a sea hex on the way to a destination captures it.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testNavalTraversedIntermediateHexCapturesControl(): void {
  withTempDb(() => {
    const state = getGameState();
    const naval = state.units.find((u) => {
      if (u.player !== 'human' || u.unitType !== 'naval') return false;
      const originHex = state.hexes.find((hex) => hex.h3Index === u.h3Index);
      return originHex?.terrain === 'water' || originHex?.terrain === 'coastal';
    });
    assert.ok(naval, 'expected a human naval unit on water/coastal');
    const destination = state.hexes.find((hx) => {
      if (hx.h3Index === naval!.h3Index) return false;
      if (!(hx.terrain === 'water' || hx.terrain === 'coastal')) return false;
      try {
        return gridDistance(naval!.h3Index, hx.h3Index) === 2;
      } catch {
        return false;
      }
    });
    assert.ok(destination, 'expected a naval-passable destination 2 hexes away');
    let path: string[] = [];
    try {
      path = gridPathCells(naval!.h3Index, destination!.h3Index);
    } catch {
      path = [];
    }
    assert.ok(path.length >= 3, 'expected path with an intermediate hex');
    const intermediateHex = path[1]!;
    assert.notStrictEqual(intermediateHex, destination!.h3Index);
    assert.notStrictEqual(intermediateHex, naval!.h3Index);

    dbRun('UPDATE units SET h3_index = ? WHERE h3_index = ? AND id <> ?', [naval!.h3Index, intermediateHex, naval!.id]);
    dbRun('INSERT OR REPLACE INTO res_s_control (h3_index, controller_player_id) VALUES (?, ?)', [intermediateHex, 'opponent']);

    const traversed = collectTraversedHexesByPlayer(
      [{ unitId: naval!.id, toH3Index: destination!.h3Index }],
      [{ id: naval!.id, player: naval!.player, h3Index: naval!.h3Index, unitType: naval!.unitType }]
    );
    const transitions = resolveStrategicControlAfterCombatAndMovement(traversed);
    const postIntermediate = getHexBuildQueue(intermediateHex, 'human');

    assert.strictEqual(postIntermediate.controllerPlayerId, 'human');
    assert.ok(
      transitions.some(
        (transition) =>
          transition.h3Index === intermediateHex &&
          transition.fromControllerPlayerId === 'opponent' &&
          transition.toControllerPlayerId === 'human'
      ),
      'expected intermediate traversal control transition from opponent to human for naval movement'
    );
  });
}

/**
 * Production with the first queued unit type at its cap.
 *
 * Purpose: A capped first entry blocks production for that hex.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testProductionBlocksWhenFirstEnqueuedUnitTypeAtCap(): void {
  withTempDb(() => {
    const targetHex = findBuildableHumanControlledHex();
    const add = addHexBuildQueueEntry(targetHex, 'human');
    assert.strictEqual(add.success, true);
    const queue = getHexBuildQueue(targetHex, 'human');
    const entry = queue.entries[0]!;
    const forceInfantry = updateHexBuildQueueEntry(targetHex, entry.id, 'infantry', 1, 'human');
    assert.strictEqual(forceInfantry.success, true);

    dbRun("DELETE FROM units WHERE player = 'human' AND unit_type = 'infantry'");
    const infantryCap = getMaxUnitsPerType('small').infantry;
    for (let i = 0; i < infantryCap; i++) {
      dbRun(
        `INSERT INTO units (id, player, unit_type, h3_index)
         VALUES (?, 'human', 'infantry', ?)`,
        [`human-infantry-cap-${i}`, targetHex]
      );
    }
    dbRun(
      `INSERT OR REPLACE INTO res_s_build_progress (h3_index, stored_points)
       VALUES (?, 9)`,
      [targetHex]
    );

    const result = ready();
    assert.strictEqual(result.success, true);
    assert.ok(result.humanDeploymentCapReachedUnitTypes?.includes('infantry'));
    const infantryAfter = dbGetOne<{ c: number }>(
      "SELECT COUNT(*) AS c FROM units WHERE player = 'human' AND unit_type = 'infantry'"
    )?.c ?? 0;
    assert.strictEqual(infantryAfter, infantryCap);
    const queueAfter = getHexBuildQueue(targetHex, 'human');
    assert.strictEqual(queueAfter.entries.length, 1);
    assert.strictEqual(queueAfter.entries[0]?.unitType, 'infantry');
    assert.strictEqual(queueAfter.entries[0]?.count, 1);
    const progressAfter = dbGetOne<{ stored_points: number }>(
      'SELECT stored_points FROM res_s_build_progress WHERE h3_index = ?',
      [targetHex]
    )?.stored_points ?? 0;
    assert.strictEqual(progressAfter, 0, 'a queue blocked by the cap keeps no points');
  });
}

/**
 * Production past the small-game unit cap.
 *
 * Purpose: Pins that a medium game lets production go past the small-game cap, and that produced units record their birth hex.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testProductionSpawnsPastSmallCapWhenMedium(): void {
  withTempDb(() => {
    persistGameSize({ run: dbRun, hasDb: () => true }, 'medium');
    const targetHex = findBuildableHumanControlledHex();
    const add = addHexBuildQueueEntry(targetHex, 'human');
    assert.strictEqual(add.success, true);
    const queue = getHexBuildQueue(targetHex, 'human');
    const entry = queue.entries[0]!;
    const forceInfantry = updateHexBuildQueueEntry(targetHex, entry.id, 'infantry', 1, 'human');
    assert.strictEqual(forceInfantry.success, true);

    dbRun("DELETE FROM units WHERE player = 'human' AND unit_type = 'infantry'");
    const smallCap = getMaxUnitsPerType('small').infantry;
    for (let i = 0; i < smallCap; i++) {
      dbRun(
        `INSERT INTO units (id, player, unit_type, h3_index)
         VALUES (?, 'human', 'infantry', ?)`,
        [`human-infantry-medium-under-${i}`, targetHex]
      );
    }
    dbRun(
      `INSERT OR REPLACE INTO res_s_build_progress (h3_index, stored_points)
       VALUES (?, 20)`,
      [targetHex]
    );

    const underResult = ready();
    assert.strictEqual(underResult.success, true);
    assert.ok(!underResult.humanDeploymentCapReachedUnitTypes?.includes('infantry'));
    const infantryAfterUnder = dbGetOne<{ c: number }>(
      "SELECT COUNT(*) AS c FROM units WHERE player = 'human' AND unit_type = 'infantry'"
    )?.c ?? 0;
    assert.strictEqual(infantryAfterUnder, smallCap + 1);
    const unitsAfterSpawn = getGameState().units;
    const legacyUnit = unitsAfterSpawn.find((u) => u.id === 'human-infantry-medium-under-0');
    assert.strictEqual(legacyUnit?.origin, undefined, 'rows inserted without birth columns carry no origin');
    const spawned = unitsAfterSpawn.find(
      (u) => u.player === 'human' && u.unitType === 'infantry' && !u.id.startsWith('human-infantry-medium-under-')
    );
    assert.strictEqual(spawned?.origin?.birthH3Index, targetHex, 'produced unit is born in the producing hex');
    const birthCell = spawned?.origin?.birthTacticalH3Index;
    if (birthCell) assert.strictEqual(cellToParent(birthCell, 1), targetHex, 'birth cell lies inside the producing hex');

    dbRun("DELETE FROM units WHERE player = 'human' AND unit_type = 'infantry'");
    const mediumCap = getMaxUnitsPerType('medium').infantry;
    for (let i = 0; i < mediumCap; i++) {
      dbRun(
        `INSERT INTO units (id, player, unit_type, h3_index)
         VALUES (?, 'human', 'infantry', ?)`,
        [`human-infantry-medium-at-${i}`, targetHex]
      );
    }
    dbRun(
      `INSERT OR REPLACE INTO res_s_build_progress (h3_index, stored_points)
       VALUES (?, 9)`,
      [targetHex]
    );
    const queued = getHexBuildQueue(targetHex, 'human');
    if (queued.entries.length === 0) {
      const addAgain = addHexBuildQueueEntry(targetHex, 'human');
      assert.strictEqual(addAgain.success, true);
      const againEntry = getHexBuildQueue(targetHex, 'human').entries[0]!;
      assert.strictEqual(updateHexBuildQueueEntry(targetHex, againEntry.id, 'infantry', 1, 'human').success, true);
    }

    const blocked = ready();
    assert.strictEqual(blocked.success, true);
    assert.ok(blocked.humanDeploymentCapReachedUnitTypes?.includes('infantry'));
    const infantryAfterBlock = dbGetOne<{ c: number }>(
      "SELECT COUNT(*) AS c FROM units WHERE player = 'human' AND unit_type = 'infantry'"
    )?.c ?? 0;
    assert.strictEqual(infantryAfterBlock, mediumCap);
    const progressAfter = dbGetOne<{ stored_points: number }>(
      'SELECT stored_points FROM res_s_build_progress WHERE h3_index = ?',
      [targetHex]
    )?.stored_points ?? 0;
    assert.strictEqual(progressAfter, 0, 'a queue blocked by the medium cap keeps no points');
  });
}

/**
 * Building aircraft.
 *
 * Purpose: An air unit can be queued only on a hex with an airport.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testAirBuildRequiresAirportInfrastructure(): void {
  withTempDb(() => {
    const targetHex = findBuildableHumanControlledHex();
    setStrategicInfrastructureForHex(targetHex, { urbanHexCount: 4, airportCount: 1, seaportCount: 0 });
    const queueWithoutUrban = getHexBuildQueue(targetHex, 'human');
    assert.ok(
      !queueWithoutUrban.availableUnitTypes.includes('air'),
      'expected air unit type to be unavailable without minimum urban production capacity'
    );

    setStrategicInfrastructureForHex(targetHex, { urbanHexCount: 5, airportCount: 0, seaportCount: 0 });
    const queueWithoutAirport = getHexBuildQueue(targetHex, 'human');
    assert.ok(
      !queueWithoutAirport.availableUnitTypes.includes('air'),
      'expected air unit type to be unavailable without an airport'
    );

    const add = addHexBuildQueueEntry(targetHex, 'human');
    assert.strictEqual(add.success, true);
    const entry = getHexBuildQueue(targetHex, 'human').entries[0]!;
    const forceAirWithoutAirport = updateHexBuildQueueEntry(targetHex, entry.id, 'air', entry.count, 'human');
    assert.strictEqual(forceAirWithoutAirport.success, false);

    setStrategicInfrastructureForHex(targetHex, { urbanHexCount: 5, airportCount: 1, seaportCount: 0 });
    const queueWithAirport = getHexBuildQueue(targetHex, 'human');
    assert.ok(
      queueWithAirport.availableUnitTypes.includes('air'),
      'expected air unit type to be available with an airport'
    );
    const forceAirWithAirport = updateHexBuildQueueEntry(targetHex, entry.id, 'air', entry.count, 'human');
    assert.strictEqual(forceAirWithAirport.success, true);
  });
}

/**
 * Building ships.
 *
 * Purpose: A naval unit can be queued only on a hex with a seaport and urban infrastructure.
 * When to use: Called from `run` at the end of this file.
 * Expected outcome: Returns when every assertion holds.
 * Exceptions: Throws an `AssertionError` when the contract breaks.
 */
function testNavalBuildRequiresSeaportAndUrbanInfrastructure(): void {
  withTempDb(() => {
    const targetHex = findBuildableHumanControlledHex();
    setStrategicInfrastructureForHex(targetHex, { urbanHexCount: 9, airportCount: 0, seaportCount: 1 });
    const queueWithoutUrban = getHexBuildQueue(targetHex, 'human');
    assert.ok(
      !queueWithoutUrban.availableUnitTypes.includes('naval'),
      'expected naval unit type to be unavailable without minimum urban production capacity'
    );

    setStrategicInfrastructureForHex(targetHex, { urbanHexCount: 1, airportCount: 0, seaportCount: 0 });
    const queueWithoutSeaport = getHexBuildQueue(targetHex, 'human');
    assert.ok(
      !queueWithoutSeaport.availableUnitTypes.includes('naval'),
      'expected naval unit type to be unavailable without a seaport'
    );

    setStrategicInfrastructureForHex(targetHex, { urbanHexCount: 10, airportCount: 0, seaportCount: 1 });
    const queueWithSeaport = getHexBuildQueue(targetHex, 'human');
    assert.ok(
      queueWithSeaport.availableUnitTypes.includes('naval'),
      'expected naval unit type to be available with seaport and minimum urban production capacity'
    );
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
  testControlTakeoverClearsQueueAndProgress();
  testTraversedIntermediateHexCapturesControl();
  testNavalOccupancyGrantsControl();
  testNavalMixedOccupancyContestsControl();
  testLandArmorPlusEnemyAirContestsControl();
  testNavalTraversedIntermediateHexCapturesControl();
  testProductionBlocksWhenFirstEnqueuedUnitTypeAtCap();
  testProductionSpawnsPastSmallCapWhenMedium();
  testAirBuildRequiresAirportInfrastructure();
  testNavalBuildRequiresSeaportAndUrbanInfrastructure();
  console.log('controlAndProduction.test.ts passed');
}

run();
