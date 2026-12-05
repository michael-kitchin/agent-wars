/**
 * Text cleanup for the model's JSON envelope before it is parsed.
 *
 * Purpose: Keeps character-level scanning (comment stripping, balanced-brace extraction) apart from envelope normalization.
 * When to use: `parseOrdersResponse`, while choosing and cleaning the substring it hands to `JSON.parse`.
 * Expected outcome: Pure string functions; nothing here parses JSON or reads game state.
 * Exceptions: None.
 */

/**
 * Removes line comments and block comments from JSON-like text, leaving string contents alone.
 *
 * Purpose: Models sometimes annotate their JSON envelope with comments, which `JSON.parse` rejects.
 * When to use: Before `JSON.parse` on a candidate envelope in `parseOrdersResponse`.
 * Expected outcome: The same text without comments. A line comment keeps its newline. Double- and single-quoted strings, with their escapes, are copied unchanged.
 * Exceptions: None.
 */
export function stripJsonLikeComments(s: string): string {
  let out = '';
  let i = 0;
  const n = s.length;
  let inDouble = false;
  let inSingle = false;
  let escape = false;
  let inLineComment = false;
  let inBlockComment = false;

  while (i < n) {
    const c = s[i];
    const next = i + 1 < n ? s[i + 1] : '';

    if (inLineComment) {
      if (c === '\n') {
        inLineComment = false;
        out += c;
      }
      i++;
      continue;
    }
    if (inBlockComment) {
      if (c === '*' && next === '/') {
        inBlockComment = false;
        i += 2;
        continue;
      }
      i++;
      continue;
    }
    if (escape) {
      out += c;
      escape = false;
      i++;
      continue;
    }
    if (inDouble) {
      if (c === '\\') {
        out += c;
        escape = true;
        i++;
        continue;
      }
      if (c === '"') {
        inDouble = false;
        out += c;
        i++;
        continue;
      }
      out += c;
      i++;
      continue;
    }
    if (inSingle) {
      if (c === '\\') {
        out += c;
        escape = true;
        i++;
        continue;
      }
      if (c === "'") {
        inSingle = false;
        out += c;
        i++;
        continue;
      }
      out += c;
      i++;
      continue;
    }

    if (c === '"') {
      inDouble = true;
      out += c;
      i++;
      continue;
    }
    if (c === "'") {
      inSingle = true;
      out += c;
      i++;
      continue;
    }
    if (c === '/' && next === '/') {
      inLineComment = true;
      i += 2;
      continue;
    }
    if (c === '/' && next === '*') {
      inBlockComment = true;
      i += 2;
      continue;
    }

    out += c;
    i++;
  }
  return out;
}

/**
 * Extracts the first top-level `{ ... }` span from `s` starting at `startIndex`, respecting JSON string escapes so `}` inside strings does not end the object early.
 *
 * Purpose: LLM replies often include prose or trailing text; a greedy `\{[\s\S]*\}` slice can pull extra characters and break `JSON.parse`, or stop trying other candidates too early.
 * When to use: As the preferred substring for `JSON.parse` in `parseOrdersResponse` before falling back to the legacy greedy match.
 * Expected outcome: Returns a balanced brace object substring, or `null` if no complete object is found.
 * Exceptions: None; treats `"` strings per JSON (single-quoted strings are not skipped).
 */
export function extractBalancedJsonObjectFrom(s: string, startIndex: number): string | null {
  const start = s.indexOf('{', startIndex);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i]!;
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (c === '\\') {
        escape = true;
        continue;
      }
      if (c === '"') {
        inString = false;
        continue;
      }
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === '{') depth += 1;
    else if (c === '}') {
      depth -= 1;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}
