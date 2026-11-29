/**
 * The stored agreement choices of a match.
 *
 * Purpose: One `game_config` row holds how freely each kind of agreement may be used, so it travels with saves.
 * When to use: Starting a match, changing its options, and building the snapshot or the limits in force.
 * Expected outcome: Reads and writes of `side_agreement_options` only.
 * Exceptions: Propagates a SQLite error.
 */

import {
  UNLIMITED_SIDE_AGREEMENT_OPTIONS,
  SIDE_AGREEMENT_OPTIONS_CONFIG_KEY,
  sideAgreementOptionsFromStored,
  sideAgreementOptionsToStored,
  type SideAgreementOptions,
} from '../../shared/sideAgreementOptions';
import { logDebug, logTrace } from '../logger';
import type { GameConfigKvDbOps } from './gameConfigKv';
import { selectGameConfigValue, upsertGameConfigValue } from './gameConfigRows';

/**
 * Reads the agreement choices of the current match.
 *
 * Purpose: An older save has no row and keeps agreements open to every side.
 * When to use: The game-state snapshot, the options write, and the limits reader.
 * Expected outcome: The stored choices. A closed database, a missing row, or a damaged row reads as Unlimited for every kind.
 * Exceptions: Propagates a SQLite error.
 */
export function readSideAgreementOptions(ops: GameConfigKvDbOps): SideAgreementOptions {
  logTrace('sideAgreementOptionsConfig readSideAgreementOptions');
  if (ops.hasDb && !ops.hasDb()) return UNLIMITED_SIDE_AGREEMENT_OPTIONS;
  const options = sideAgreementOptionsFromStored(selectGameConfigValue(ops, SIDE_AGREEMENT_OPTIONS_CONFIG_KEY));
  logTrace('sideAgreementOptionsConfig readSideAgreementOptions result', { ...options });
  return options;
}

/**
 * Stores the agreement choices of the current match.
 *
 * Purpose: A new game and an in-match change write the same row.
 * When to use: Inside the caller's transaction.
 * Expected outcome: `side_agreement_options` holds the five choices.
 * Exceptions: Propagates a SQLite error.
 */
export function persistSideAgreementOptions(ops: Pick<GameConfigKvDbOps, 'run'>, options: SideAgreementOptions): void {
  logDebug('sideAgreementOptionsConfig persistSideAgreementOptions', { ...options });
  upsertGameConfigValue(ops, SIDE_AGREEMENT_OPTIONS_CONFIG_KEY, sideAgreementOptionsToStored(options));
}
