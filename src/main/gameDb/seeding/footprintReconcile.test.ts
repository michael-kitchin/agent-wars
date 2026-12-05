import assert from 'node:assert/strict';
import { test } from 'node:test';
import { latLngToCell } from 'h3-js';
import type { NewGameSeatInput } from '../../../shared/ipc/ordersTypes';
import { loadedHexRole, loadedStrategicFootprint, setLoadedStrategicFootprint } from '../../../shared/loadedStrategicFootprint';
import { closeGameDatabaseForTests, dbGetAll, dbGetOne, dbRun, openExistingGameDatabaseAt } from '../../gameDb';
import { listGameMaps } from '../../gameMap/listGameMaps';
import { withSeatedTempGameDb } from '../../testSupport/withSeatedTempGameDb';
import { getDbHandle } from '../dbConnection';
import { reconcileSavedHexesWithFootprint } from './footprintReconcile';

/**
 * A two-seat roster on the Caribbean map.
 *
 * Purpose: The Caribbean pack is one of the maps a regenerated pack changed, and it has two side groups to seat.
 * When to use: Before starting the match in each test.
 * Expected outcome: Seats for a human and one AI, or null when the pack is not listed.
 * Exceptions: None.
 */
function caribbeanSeats(): NewGameSeatInput[] | null {
  const map = listGameMaps().find((entry) => entry.id === 'caribbean' && entry.sideGroups.length >= 2);
  if (!map) return null;
  return [
    { kind: 'human', sideGroupId: map.sideGroups[0]!.id },
    { kind: 'ai', sideGroupId: map.sideGroups[1]!.id },
  ];
}

/**
 * Reads one stored hex row.
 *
 * Purpose: Assertions compare the terrain written for a re-added hex with the row new-match seeding wrote.
 * When to use: Before and after reconciliation.
 * Expected outcome: The row, or undefined when the hex has none.
 * Exceptions: None.
 */
function hexRow(h3Index: string): Record<string, unknown> | undefined {
  return dbGetOne('SELECT h3_index, terrain, terrain_kind, map_role FROM hexes WHERE h3_index = ?', [h3Index]);
}

/**
 * Counts the rows that name one strategic hex across the per-hex tables.
 *
 * Purpose: A removed hex must leave no control, infrastructure, or intel rows behind.
 * When to use: After reconciliation removes a hex.
 * Expected outcome: The total row count in those tables for the hex.
 * Exceptions: None.
 */
function perHexRowCount(h3Index: string): number {
  return ['res_s_control', 'res_s_infrastructure', 'player_hex_intel'].reduce(
    (total, table) => total + (dbGetOne<{ c: number }>(`SELECT COUNT(*) AS c FROM ${table} WHERE h3_index = ?`, [h3Index])?.c ?? 0),
    0
  );
}

/**
 * Makes the open match look like a save made on an older pack.
 *
 * Purpose: An older pack lacked hexes the current map has and had hexes it dropped.
 * When to use: Inside a seeded Caribbean match.
 * Expected outcome: One empty map hex loses its rows, and two off-map sea hexes are added, the second with a unit moved onto it.
 * Exceptions: Fails the test when the match has no empty hex or no unit.
 */
function makeSaveDisagreeWithMap(): { missing: string; missingRow: Record<string, unknown>; dropped: string; occupied: string } {
  const missing = dbGetOne<{ h3_index: string }>(
    `SELECT h.h3_index FROM hexes h
     WHERE NOT EXISTS (SELECT 1 FROM units u WHERE u.h3_index = h.h3_index)
     ORDER BY h.h3_index LIMIT 1`
  )?.h3_index;
  assert.ok(missing, 'expected an empty hex');
  const missingRow = hexRow(missing!)!;
  for (const table of ['res_s_control', 'res_s_infrastructure', 'player_hex_intel', 'hexes']) {
    dbRun(`DELETE FROM ${table} WHERE h3_index = ?`, [missing]);
  }
  const dropped = latLngToCell(0, 0, 3);
  const occupied = latLngToCell(0, 2, 3);
  for (const h3Index of [dropped, occupied]) {
    dbRun("INSERT INTO hexes (h3_index, terrain, terrain_kind, map_role) VALUES (?, 'water', 'water', 'sea')", [h3Index]);
    dbRun('INSERT INTO res_s_control (h3_index, controller_player_id) VALUES (?, NULL)', [h3Index]);
    dbRun('INSERT INTO res_s_infrastructure (h3_index) VALUES (?)', [h3Index]);
    dbRun("INSERT INTO player_hex_intel (player_id, h3_index, seen_state) VALUES ('human', ?, 'stale')", [h3Index]);
  }
  const unit = dbGetOne<{ id: string }>('SELECT id FROM units ORDER BY id LIMIT 1')?.id;
  assert.ok(unit, 'expected a unit');
  dbRun('UPDATE units SET h3_index = ? WHERE id = ?', [occupied, unit]);
  return { missing: missing!, missingRow, dropped, occupied };
}

test('reconciliation adds map hexes a save lacks and removes empty off-map hexes', (t) => {
  const seats = caribbeanSeats();
  if (!seats) {
    t.skip('the Caribbean pack is not listed');
    return;
  }
  withSeatedTempGameDb('aw-footprint-reconcile-', { gameMapId: 'caribbean', seats }, () => {
    const { missing, missingRow, dropped, occupied } = makeSaveDisagreeWithMap();
    const result = reconcileSavedHexesWithFootprint();
    assert.deepEqual(result, { added: [missing], removed: [dropped], keptWithUnits: [occupied], relabeled: [] });
    assert.deepEqual(hexRow(missing), missingRow);
    assert.equal(hexRow(dropped), undefined);
    assert.equal(perHexRowCount(dropped), 0);
    assert.ok(hexRow(occupied), 'a hex with a unit stays');
    assert.deepEqual(reconcileSavedHexesWithFootprint(), { added: [], removed: [], keptWithUnits: [occupied], relabeled: [] });
  });
});

test('opening a saved match matches its hexes to the loaded map', (t) => {
  const seats = caribbeanSeats();
  if (!seats) {
    t.skip('the Caribbean pack is not listed');
    return;
  }
  withSeatedTempGameDb('aw-footprint-reopen-', { gameMapId: 'caribbean', seats }, () => {
    const { missing, dropped, occupied } = makeSaveDisagreeWithMap();
    const filePath = getDbHandle()!.name;
    closeGameDatabaseForTests();
    openExistingGameDatabaseAt(filePath);
    const stored = new Set(dbGetAll<{ h3_index: string }>('SELECT h3_index FROM hexes').map((row) => row.h3_index));
    const footprint = loadedStrategicFootprint() ?? [];
    assert.ok(footprint.length > 0, 'expected the Caribbean footprint to be loaded');
    assert.ok(stored.has(missing));
    assert.ok(!stored.has(dropped));
    assert.ok(stored.has(occupied));
    assert.deepEqual([...stored].filter((h3Index) => h3Index !== occupied).sort(), [...footprint].sort());
  });
});

test('reconciliation relabels a saved naval passage hex and leaves other hexes alone', (t) => {
  const seats = caribbeanSeats();
  if (!seats) {
    t.skip('the Caribbean pack is not listed');
    return;
  }
  withSeatedTempGameDb('aw-footprint-passage-', { gameMapId: 'caribbean', seats }, () => {
    const footprint = [...(loadedStrategicFootprint() ?? [])];
    const roles = new Map(footprint.map((h3Index) => [h3Index, loadedHexRole(h3Index) ?? 'sea']));
    const landHex = dbGetOne<{ h3_index: string }>(
      "SELECT h3_index FROM hexes WHERE terrain = 'land' ORDER BY h3_index LIMIT 1"
    )?.h3_index;
    assert.ok(landHex, 'expected a land hex');
    try {
      setLoadedStrategicFootprint(footprint, roles, new Set([landHex!]));
      const result = reconcileSavedHexesWithFootprint();
      assert.deepEqual(result.relabeled, [landHex]);
      assert.equal(hexRow(landHex!)?.terrain, 'coastal');
      assert.equal(hexRow(landHex!)?.terrain_kind, 'coastal');
      assert.deepEqual(reconcileSavedHexesWithFootprint().relabeled, []);
    } finally {
      setLoadedStrategicFootprint(footprint, roles);
    }
  });
});

test('reconciliation never lowers a saved coastal passage hex to water', (t) => {
  const seats = caribbeanSeats();
  if (!seats) {
    t.skip('the Caribbean pack is not listed');
    return;
  }
  withSeatedTempGameDb('aw-footprint-passage-raise-only-', { gameMapId: 'caribbean', seats }, () => {
    const footprint = [...(loadedStrategicFootprint() ?? [])];
    const roles = new Map(footprint.map((h3Index) => [h3Index, loadedHexRole(h3Index) ?? 'sea']));
    const seaHex = dbGetOne<{ h3_index: string }>(
      "SELECT h3_index FROM hexes WHERE terrain = 'water' AND terrain_kind = 'water' ORDER BY h3_index LIMIT 1"
    )?.h3_index;
    assert.ok(seaHex, 'expected a water hex');
    dbRun("UPDATE hexes SET terrain = 'coastal', terrain_kind = 'coastal' WHERE h3_index = ?", [seaHex]);
    try {
      setLoadedStrategicFootprint(footprint, roles, new Set([seaHex!]));
      assert.deepEqual(reconcileSavedHexesWithFootprint().relabeled, []);
      assert.equal(hexRow(seaHex!)?.terrain, 'coastal');
      assert.equal(hexRow(seaHex!)?.terrain_kind, 'coastal');
    } finally {
      setLoadedStrategicFootprint(footprint, roles);
    }
  });
});
