/**
 * Parsing the `propaganda` field of an orders reply.
 *
 * Purpose: A broadcast is read leniently, so a missing or malformed value never costs a commander its orders.
 * When to use: `npm run build:main`, then `node dist/main/openRouter/orderResponsePropaganda.test.js`.
 * Expected outcome: A string is trimmed. A missing or non-string value is the empty string. Orders still parse.
 * Exceptions: None.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameStateSnapshot } from '../gameDb';
import { ensureStrategicCoordinateRegistryInitialized } from '../briefing/map/hexCoordinates';
import { buildLatLngCoordinateMap } from '../mapData';
import { parseOrdersResponse } from './orderResponseParsing';

/**
 * A minimal snapshot with one land hex, enough for the parser's coordinate helpers.
 *
 * Purpose: The tests here care about the envelope fields, not the board.
 * When to use: `parseFixture` below.
 * Expected outcome: A snapshot the parser accepts.
 * Exceptions: None.
 */
const minimalState = {
  hexes: [{ h3Index: '891f1d48b9fffff', terrain: 'land', terrainKind: 'plains' }],
  units: [],
  phase: 'planning',
  turnNumber: 1,
  pendingOrders: [],
} as unknown as GameStateSnapshot;

/**
 * Parses one reply the way the strategic flow does.
 *
 * Purpose: Keeps the coordinate setup out of each case.
 * When to use: Every test in this file.
 * Expected outcome: The parsed reply, or null when it cannot be parsed.
 * Exceptions: None.
 */
function parseFixture(content: string) {
  ensureStrategicCoordinateRegistryInitialized();
  const { latLngByH3, resolveToH3 } = buildLatLngCoordinateMap(minimalState.hexes.map((h) => h.h3Index));
  return parseOrdersResponse(content, resolveToH3, minimalState, latLngByH3, false, { mode: 'strategic' });
}

test('a propaganda string is trimmed', () => {
  const parsed = parseFixture('{"strategy":"s","propaganda":"  We stand firm.  ","orders":[]}');
  assert.equal(parsed?.propaganda, 'We stand firm.');
});

test('a reply with no propaganda parses with an empty broadcast and keeps its orders', () => {
  const parsed = parseFixture('{"strategy":"hold","orders":[],"callbacks":[]}');
  assert.ok(parsed);
  assert.equal(parsed.propaganda, '');
  assert.equal(parsed.strategy, 'hold');
});

test('a non-string propaganda value parses as an empty broadcast', () => {
  const parsed = parseFixture('{"strategy":"s","propaganda":42,"orders":[]}');
  assert.ok(parsed);
  assert.equal(parsed.propaganda, '');
});
