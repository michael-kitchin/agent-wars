/**
 * The check that a stored or requested point is a usable latitude and longitude.
 *
 * Purpose: Standing orders store march destinations and defend posts as `[lat, lng]`. A model reply can put text or other values there, and the route planner throws on anything that is not a pair of numbers.
 * When to use: Before storing a destination or post, and before routing to one read back from a save.
 * Expected outcome: One shared answer for what counts as a coordinate pair.
 * Exceptions: None.
 */

/**
 * Whether a value is a `[lat, lng]` pair of finite numbers.
 *
 * Purpose: Lets callers refuse or skip text, short arrays, and `NaN` before they reach the route planner or a nearest-hex lookup.
 * When to use: For any coordinate taken from a model reply or from stored order params.
 * Expected outcome: True only for an array whose first two entries are finite numbers. Extra entries are ignored.
 * Exceptions: None.
 */
export function isLatLngPair(value: unknown): value is [number, number] {
  return Array.isArray(value)
    && value.length >= 2
    && typeof value[0] === 'number'
    && typeof value[1] === 'number'
    && Number.isFinite(value[0])
    && Number.isFinite(value[1]);
}
