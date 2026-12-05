/**
 * Text helpers shared by the briefing builders.
 *
 * Purpose: The strategic and tactical briefings format hex codes, unit references, and Markdown headings the same way.
 * When to use: Import from a briefing builder that formats positions, unit ids, or section headings.
 * Expected outcome: Pure string functions. None of them reads the match.
 * Exceptions: None.
 */

import { strategicCellAt, tacticalCellAt } from '../../shared/h3Resolutions';

import { LATLNG_DECIMAL_PLACES } from '../mapData';
import { logTrace } from '../logger';
import { h3ToCode } from './map/hexCodeTranslator';
import type { CoordinateContext } from './map/coordinateContext';

/**
 * Formats a map position as a hex code for briefing text.
 *
 * Purpose: The unit table and the hex intelligence block name places by hex code, so both share one conversion from latitude and longitude.
 * When to use: When a briefing line needs the hex code of a stored `[lat, lng]` pair.
 * Expected outcome: The hex code for the cell holding the point, at strategic or tactical resolution as `ctx.mode` says. When the conversion throws, the point itself with `LATLNG_DECIMAL_PLACES` decimals.
 * Exceptions: None. A conversion error is caught and the coordinate text is returned instead.
 */
export function formatPosStrategicHex(ll: [number, number], ctx: CoordinateContext): string {
  try {
    const h3 = ctx.mode === 'strategic' ? strategicCellAt(ll[0], ll[1]) : tacticalCellAt(ll[0], ll[1]);
    return h3ToCode(h3, ctx);
  } catch {
    return `[${ll[0].toFixed(LATLNG_DECIMAL_PLACES)}, ${ll[1].toFixed(LATLNG_DECIMAL_PLACES)}]`;
  }
}

/**
 * Formats a unit id for display in briefing text.
 *
 * Purpose: Every briefing line that names a unit goes through one function, so the display form can change in one place.
 * When to use: When a briefing line names a unit by id.
 * Expected outcome: The id unchanged. Strategic and tactical units already carry their display ids.
 * Exceptions: None.
 */
export function formatUnitDisplayRef(unitId: string): string {
  return unitId;
}

/**
 * Inserts an ATX Markdown H1 with a blank line after the heading line (no leading newline, so the opener does not stack with the double newline already inserted before the briefing in the system prompt).
 *
 * Purpose: Shared H1 spacing for strategic `formatBriefing` and the tactical briefing assembler.
 * When to use: Pass a bare title from `sectionHeadings.ts`, never a string that already begins with `#`.
 * Expected outcome: A string fragment that joins cleanly after the prior prompt paragraph.
 * Exceptions: None.
 */
export function markdownHeading1(title: string): string {
  logTrace('briefingMarkdown markdownHeading1', { title });
  return `# ${title}\n\n`;
}

/**
 * Inserts an ATX Markdown H2 with a blank line before the heading (so it never runs into a prior paragraph) and a blank line after the heading line.
 *
 * Purpose: Shared H2 spacing for strategic `formatBriefing` and the tactical briefing assembler.
 * When to use: Pass a bare title from `sectionHeadings.ts`, never a string that already begins with `#`.
 * Expected outcome: A fragment that joins with prior content without merging the heading into the previous paragraph.
 * Exceptions: None.
 */
export function markdownHeading2(title: string): string {
  logTrace('briefingMarkdown markdownHeading2', { title });
  return `\n\n## ${title}\n\n`;
}
