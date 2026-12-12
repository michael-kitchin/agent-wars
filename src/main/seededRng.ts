import { trackRandomSource, type RandomDrawPurpose } from './randomDrawCapture';

/**
 * Options that say what a seeded generator is for and where it starts.
 *
 * Purpose: Lets recordings label each stream and skip draws a caller replays.
 * When to use: Passed as the second argument of `createSeededRng`.
 * Expected outcome: Defaults give a combat generator that starts at its first value.
 * Exceptions: None.
 */
export interface SeededRngOptions {
  /**
   * What the generator decides.
   *
   * Contract: Defaults to `combat`.
   * When to use: Any generator that is not a combat generator.
   * Expected outcome: The label stored with recorded draws.
   * Exceptions: None.
   */
  readonly purpose?: RandomDrawPurpose;
  /**
   * Values to burn before the first one returned.
   *
   * Contract: A non-negative integer; defaults to 0. Burned values are not recorded.
   * When to use: Resuming a stream partway through, as a paused melee does.
   * Expected outcome: The next call returns the value that follows the burned ones.
   * Exceptions: None.
   */
  readonly skippedDraws?: number;
}

/**
 * Creates a deterministic generator (mulberry32) that returns floats in `[0, 1)`.
 *
 * Purpose: One seeded source for combat, placement, and other repeatable match rolls, so a recording can capture them all in one place.
 * When to use: Wherever a match result must repeat from a stored seed.
 * Expected outcome: The same seed gives the same sequence. Draws are logged when a capture is active.
 * Exceptions: None.
 */
export function createSeededRng(seed: number, options: SeededRngOptions = {}): () => number {
  let state = seed >>> 0;
  const raw = function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t = (t ^ (t + Math.imul(t ^ (t >>> 7), t | 61))) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
  const skippedDraws = options.skippedDraws ?? 0;
  for (let i = 0; i < skippedDraws; i += 1) raw();
  return trackRandomSource({ purpose: options.purpose ?? 'combat', seed: seed >>> 0, skippedDraws }, raw);
}

/**
 * Wraps `Math.random` so its draws are recorded like seeded ones.
 *
 * Purpose: Match choices that use unseeded randomness still appear in a recording.
 * When to use: Where a match rule needs `Math.random`; not for retry delays.
 * Expected outcome: Returns floats in `[0, 1)`; the stream has a null seed.
 * Exceptions: None.
 */
export function createUnseededRandom(purpose: RandomDrawPurpose): () => number {
  return trackRandomSource({ purpose, seed: null, skippedDraws: 0 }, Math.random);
}
