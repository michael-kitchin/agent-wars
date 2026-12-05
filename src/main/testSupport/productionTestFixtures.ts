/**
 * Shared setup for the production tests.
 *
 * Purpose: The build queue tests and the control and production tests start the same temporary match and look for the same buildable hex.
 * When to use: Import from a test that needs a match with a buildable human-controlled hex.
 * Expected outcome: A temporary match, and the id of a hex the human side can build on.
 * Exceptions: None. Nothing here keeps a database open after its callback returns.
 */

import { getGameState, setStrategicInfrastructureForHex } from '../gameDb';
import { getHexBuildQueue } from '../gameActions';
import { withTempGameDb } from './withTempGameDb';

/**
 * Runs a case on a fresh temporary match.
 *
 * Purpose: Production tests need a seeded world they can change freely.
 * When to use: Wrap the body of each production test.
 * Expected outcome: The case runs inside the match, and the match is closed afterward.
 * Exceptions: Propagates a case error after cleanup.
 */
export function withTempDb(runCase: () => void): void {
  withTempGameDb('aw-gameactions-prod-', runCase);
}

/**
 * Finds a hex the human side can build on.
 *
 * Purpose: Keeps production tests independent of any seeded H3 id.
 * When to use: Inside a `withTempDb` case, before queueing units.
 * Expected outcome: The id of a human-controlled hex with a visible build section and at least one buildable unit type. A controlled hex is given minimal infrastructure when none qualifies.
 * Exceptions: Throws when the seeded world has no human-controlled hex.
 */
export function findBuildableHumanControlledHex(): string {
  const state = getGameState();
  for (const hx of state.hexes) {
    const queue = getHexBuildQueue(hx.h3Index, 'human');
    if (queue.controllerPlayerId === 'human' && queue.buildSectionVisible && queue.availableUnitTypes.length > 0) {
      return hx.h3Index;
    }
  }
  // Stabilize production contract tests by provisioning one controlled hex with minimal infrastructure.
  const fallbackHex = state.hexes.find((hx) => getHexBuildQueue(hx.h3Index, 'human').controllerPlayerId === 'human');
  if (fallbackHex) {
    setStrategicInfrastructureForHex(fallbackHex.h3Index, { urbanHexCount: 1, airportCount: 0, seaportCount: 0 });
    const queue = getHexBuildQueue(fallbackHex.h3Index, 'human');
    if (queue.buildSectionVisible && queue.availableUnitTypes.length > 0) {
      return fallbackHex.h3Index;
    }
  }
  throw new Error('Expected at least one buildable human-controlled hex in seeded world.');
}
