/**
 * A defend post must be a coordinate pair on the map, and one the unit can walk to.
 *
 * Purpose: A model reply once stored a defend post as text, and the next standing-order pass threw inside the route planner, failing that commander's whole consult.
 * When to use: `npm run build:main`, then `node dist/main/tools/standingOrdersDefendHex.test.js`.
 * Expected outcome: Text, NaN, numbers given as text, or a single number is refused when assigned, while a null or omitted post defends the unit's own hex. A post on another land mass is refused with no row stored, and a neighbouring land hex is accepted. A ship's inland post is accepted, because the route planner sends a ship to the nearest coast, as the walk-back does. So is a land post when the ship already stands on the water nearest it. A text or numbers-as-text post already stored in a save is skipped without throwing: the unit is given no move, no route back is stored, and the briefing shows no post hex.
 * Exceptions: None. Each case closes its temporary match.
 */

import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { test } from 'node:test';
import { cellToLatLng, gridDisk, latLngToCell } from 'h3-js';
import { closeGameDatabaseForTests, dbGetOne, dbRun, getGameState, openGameDatabaseAtPathForTests, resetGameForNewMatch } from '../gameDb';
import { buildLatLngCoordinateMap } from '../mapData';
import { findLandHexOffUnitLandMass } from '../testSupport/landMassFixtures';
import { createPathfindingSession, executePlanRouteWithSession } from './pathfinding';
import { executeStandingOrderActionForPlayer, generateOrdersForStandingOrders, getInjectionText } from './standingOrders';

type LatLngPair = [number, number];

/**
 * Opens a fresh global match and hands the case its coordinate helpers and one opponent infantry unit.
 *
 * Purpose: Every case needs the same map lookups and a unit that may defend.
 * When to use: Each case.
 * Expected outcome: The case runs against an open match that is closed and deleted afterward.
 * Exceptions: Propagates a case error after cleanup.
 */
function withMatch(
  runCase: (ctx: {
    readonly unitId: string;
    readonly unitH3: string;
    readonly latLngByH3: Map<string, LatLngPair>;
    readonly resolveToH3: (lat: number, lng: number) => string | undefined;
  }) => void
): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-defend-hex-'));
  try {
    openGameDatabaseAtPathForTests(path.join(dir, 't.sqlite'));
    resetGameForNewMatch();
    const state = getGameState();
    const unit = state.units.find((u) => u.player === 'opponent' && u.unitType === 'infantry');
    assert.ok(unit, 'expected an opponent infantry unit');
    const latLngByH3 = new Map(state.hexes.map((h) => [h.h3Index, cellToLatLng(h.h3Index) as LatLngPair]));
    const resolveToH3 = (lat: number, lng: number): string | undefined => {
      try {
        return latLngToCell(lat, lng, 1);
      } catch {
        return undefined;
      }
    };
    runCase({ unitId: unit.id, unitH3: unit.h3Index, latLngByH3, resolveToH3 });
  } finally {
    closeGameDatabaseForTests();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The stored standing order of one opponent unit, if any.
 *
 * Purpose: A refused assignment must leave no row behind.
 * When to use: After an assignment.
 * Expected outcome: The row's order type, or undefined.
 * Exceptions: None.
 */
function storedOrderType(unitId: string): string | undefined {
  return dbGetOne<{ order_type: string }>('SELECT order_type FROM standing_orders WHERE player_id = ? AND unit_id = ?', ['opponent', unitId])?.order_type;
}

test('a defend post that is not a pair of numbers is refused and stores nothing', () => {
  withMatch(({ unitId, latLngByH3, resolveToH3 }) => {
    for (const defendHex of ['KM', [Number.NaN, 0], ['12', '34'], [5]]) {
      const result = executeStandingOrderActionForPlayer(
        'opponent',
        'assign_order',
        { unitId, order: { type: 'defend', defendHex } },
        getGameState(),
        latLngByH3,
        resolveToH3
      );
      assert.equal(result.status, 'error', JSON.stringify({ defendHex, result }));
      assert.equal(storedOrderType(unitId), undefined);
    }
  });
});

test('a defend post on the unit, null, or omitted, is still accepted', () => {
  withMatch(({ unitId, unitH3, latLngByH3, resolveToH3 }) => {
    for (const order of [{ type: 'defend', defendHex: cellToLatLng(unitH3) }, { type: 'defend', defendHex: null }, { type: 'defend' }]) {
      const result = executeStandingOrderActionForPlayer('opponent', 'assign_order', { unitId, order }, getGameState(), latLngByH3, resolveToH3);
      assert.notEqual(result.status, 'error', JSON.stringify(result));
      assert.equal(storedOrderType(unitId), 'defend');
    }
  });
});

const OUT_OF_REACH_PREFIX = 'Defend post is out of reach for this unit: ';

test('a defend post on another land mass is refused and stores nothing', (t) => {
  withMatch(({ unitId, unitH3, latLngByH3, resolveToH3 }) => {
    const state = getGameState();
    const post = findLandHexOffUnitLandMass({ unitH3, hexes: state.hexes });
    if (post === undefined) {
      t.skip('no land hex on another land mass than the unit');
      return;
    }
    const result = executeStandingOrderActionForPlayer(
      'opponent',
      'assign_order',
      { unitId, order: { type: 'defend', defendHex: cellToLatLng(post) } },
      state,
      latLngByH3,
      resolveToH3
    );
    assert.equal(result.status, 'error', JSON.stringify(result));
    assert.ok(String(result.error).startsWith(OUT_OF_REACH_PREFIX), String(result.error));
    assert.equal(storedOrderType(unitId), undefined);
  });
});

test('a defend post the unit can walk to is still accepted', (t) => {
  withMatch(({ unitId, unitH3, latLngByH3, resolveToH3 }) => {
    const state = getGameState();
    const post = gridDisk(unitH3, 1).find(
      (h3) => h3 !== unitH3 && state.hexes.some((hex) => hex.h3Index === h3 && hex.terrain !== 'water')
    );
    if (post === undefined) {
      t.skip('no land neighbour for the defend post');
      return;
    }
    const result = executeStandingOrderActionForPlayer(
      'opponent',
      'assign_order',
      { unitId, order: { type: 'defend', defendHex: cellToLatLng(post) } },
      state,
      latLngByH3,
      resolveToH3
    );
    assert.notEqual(result.status, 'error', JSON.stringify(result));
    assert.equal(storedOrderType(unitId), 'defend');
  });
});

test("a ship's inland defend post is accepted, because the route planner sends it to the nearest coast", (t) => {
  withMatch(({ latLngByH3, resolveToH3 }) => {
    const state = getGameState();
    const ship = state.units.find((unit) => unit.player === 'opponent' && unit.unitType === 'naval');
    if (!ship) {
      t.skip('no opponent ship');
      return;
    }
    const dry = new Set(state.hexes.filter((hex) => hex.terrain !== 'water').map((hex) => hex.h3Index));
    const nearShip = new Set(gridDisk(ship.h3Index, 1));
    const post = [...dry]
      .filter((h3) => !nearShip.has(h3) && gridDisk(h3, 1).every((neighbour) => dry.has(neighbour)))
      .sort()[0];
    if (post === undefined) {
      t.skip('no inland hex at least two rings from the ship');
      return;
    }
    const result = executeStandingOrderActionForPlayer(
      'opponent',
      'assign_order',
      { unitId: ship.id, order: { type: 'defend', defendHex: cellToLatLng(post) } },
      state,
      latLngByH3,
      resolveToH3
    );
    assert.notEqual(result.status, 'error', JSON.stringify(result));
    assert.equal(storedOrderType(ship.id), 'defend');
  });
});

test("a ship's land post it is already as close to as it can get is accepted", (t) => {
  withMatch(({ latLngByH3, resolveToH3 }) => {
    const state = getGameState();
    const session = createPathfindingSession(state, latLngByH3, resolveToH3);
    const onMap = new Set(state.hexes.map((hex) => hex.h3Index));
    // The route planner sends a ship toward land to the nearest water, and reports an empty path when the ship is already there.
    // Any side's ship will do: assign_order checks every side the same way.
    const pair = state.units
      .filter((unit) => unit.unitType === 'naval')
      .flatMap((ship) => gridDisk(ship.h3Index, 3)
        .filter((h3) => h3 !== ship.h3Index && onMap.has(h3))
        .map((post) => ({ ship, post })))
      .find(({ ship, post }) => {
        const route = executePlanRouteWithSession(ship.id, latLngByH3.get(post)!, { avoidEnemies: false }, session);
        return route.status === 'ok' && route.path.length === 0;
      });
    if (pair === undefined) {
      t.skip('no ship already as close as it can get to a hex within three rings');
      return;
    }
    const result = executeStandingOrderActionForPlayer(
      pair.ship.player,
      'assign_order',
      { unitId: pair.ship.id, order: { type: 'defend', defendHex: latLngByH3.get(pair.post) } },
      state,
      latLngByH3,
      resolveToH3
    );
    assert.notEqual(result.status, 'error', JSON.stringify(result));
    const stored = dbGetOne<{ order_type: string }>(
      'SELECT order_type FROM standing_orders WHERE player_id = ? AND unit_id = ?',
      [pair.ship.player, pair.ship.id]
    );
    assert.equal(stored?.order_type, 'defend');
  });
});

test('a defend post already stored as text or numbers-as-text is skipped without throwing', () => {
  for (const defendHex of ['KM', ['12', '34']]) {
    withMatch(({ unitId, unitH3 }) => {
      const state = getGameState();
      // The game's own resolver snaps any input, even NaN, to the nearest hex, so text reaches the route planner.
      const { latLngByH3, resolveToH3 } = buildLatLngCoordinateMap(state.hexes.map((hex) => hex.h3Index));
      dbRun(
        `INSERT OR REPLACE INTO standing_orders (player_id, unit_id, order_type, params, computed_route, status, created_turn, origin_hex)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ['opponent', unitId, 'defend', JSON.stringify({ type: 'defend', defendHex }), null, 'en_route', state.turnNumber, JSON.stringify(cellToLatLng(unitH3))]
      );
      const generated = generateOrdersForStandingOrders('opponent', getGameState(), latLngByH3, resolveToH3);
      assert.equal(generated.movementOrders.some((order) => order.unitId === unitId), false, JSON.stringify(defendHex));
      const text = getInjectionText('opponent', getGameState());
      const stored = dbGetOne<{ status: string; computed_route: string | null }>(
        'SELECT status, computed_route FROM standing_orders WHERE player_id = ? AND unit_id = ?',
        ['opponent', unitId]
      );
      assert.equal(stored?.status, 'en_route', JSON.stringify(defendHex));
      assert.equal(JSON.parse(stored?.computed_route ?? '{}').nextMoveHex, undefined, JSON.stringify(defendHex));
      const row = text.split('\n').find((line) => line.includes(`| ${unitId} |`));
      assert.ok(row, `expected a standing-order row for ${unitId}`);
      const destination = row.split('|').slice(1, -1).map((cell) => cell.trim())[3];
      assert.equal(destination, '—', row);
    });
  }
});
