/**
 * Typed element lookups for the renderer.
 *
 * Purpose: Casting a `getElementById` result to an element type is never checked, so a markup change could hand a caller a `div` where it expects a `select`. This lookup checks the type instead.
 * When to use: Wherever renderer code needs an element of a known kind by id.
 * Expected outcome: The element when it exists and is of the asked kind, otherwise null.
 * Exceptions: None.
 */

/**
 * Finds an element by id and checks its kind.
 *
 * Purpose: One lookup that never returns an element of the wrong type.
 * When to use: In place of a type cast on the result of `document.getElementById`. Pass the element class, for example `HTMLSelectElement`.
 * Expected outcome: The element when `document` has one with that id and it is an instance of `type`. Null when the id is missing, and also null when the element is a different kind, so a markup change shows up as a missing control and not as a wrong-typed one.
 * Exceptions: None.
 */
export function typedElementById<Kind extends HTMLElement>(
  id: string,
  type: { new (): Kind; prototype: Kind }
): Kind | null {
  const element = document.getElementById(id);
  return element instanceof type ? element : null;
}
