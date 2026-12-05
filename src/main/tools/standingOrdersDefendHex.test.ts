/**
 * A defend post must be a coordinate pair on the map.
 *
 * Purpose: A model reply once stored a defend post as text, and the next standing-order pass threw inside the route planner, failing that commander's whole consult.
 * When to use: `npm run build:main`, then `node dist/main/tools/standingOrdersDefendHex.test.js`.
 * Expected outcome: Text, NaN, numbers given as text, or a single number is refused when assigned. A text post already stored in a save is skipped without throwing, and the unit is given no move.
 * Exceptions: None. Each case closes its temporary match.
 */

import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { test } from 'node:test';
import { cellToLatLng, latLngToCell } from 'h3-js';
import { closeGameDatabaseForTests, dbGetOne, dbRun, getGameState, openGameDatabaseAtPathForTests, resetGameForNewMatch } from '../gameDb';
import { buildLatLngCoordinateMap } from '../mapData';
import { executeStandingOrderActionForPlayer, generateOrdersForStandingOrders } from './standingOrders';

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

test('a defend post on the unit, or omitted, is still accepted', () => {
  withMatch(({ unitId, unitH3, latLngByH3, resolveToH3 }) => {
    for (const order of [{ type: 'defend', defendHex: cellToLatLng(unitH3) }, { type: 'defend' }]) {
      const result = executeStandingOrderActionForPlayer('opponent', 'assign_order', { unitId, order }, getGameState(), latLngByH3, resolveToH3);
      assert.notEqual(result.status, 'error', JSON.stringify(result));
      assert.equal(storedOrderType(unitId), 'defend');
    }
  });
});

test('a defend post already stored as text is skipped without throwing', () => {
  withMatch(({ unitId, unitH3 }) => {
    const state = getGameState();
    // The game's own resolver snaps any input, even NaN, to the nearest hex, so text reaches the route planner.
    const { latLngByH3, resolveToH3 } = buildLatLngCoordinateMap(state.hexes.map((hex) => hex.h3Index));
    dbRun(
      `INSERT OR REPLACE INTO standing_orders (player_id, unit_id, order_type, params, computed_route, status, created_turn, origin_hex)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ['opponent', unitId, 'defend', JSON.stringify({ type: 'defend', defendHex: 'KM' }), null, 'en_route', state.turnNumber, JSON.stringify(cellToLatLng(unitH3))]
    );
    const generated = generateOrdersForStandingOrders('opponent', getGameState(), latLngByH3, resolveToH3);
    assert.equal(generated.movementOrders.some((order) => order.unitId === unitId), false);
  });
});
