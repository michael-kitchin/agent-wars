/**
 * Table model, markdown assembly, and shared labels for "Possible unit actions" briefing output.
 *
 * Purpose: Keeps prompt table shaping and row aggregation separate from hex discovery / indexing in `possibleUnitActions.ts`.
 * When to use: From `buildPossibleUnitActionsMarkdown` and `renderThisTurnOptionsTableMarkdown` after raw legal hex rows are collected.
 * Expected outcome: Stable markdown tables and row ordering; no game-state mutation.
 * Exceptions: None for these pure helpers.
 */

import { buildPromptTableLines } from '../promptTableHelpers';
import { compareHexIds } from './possibleUnitActionsPartition';
import { logDebug, logTrace } from '../logger';
import { compareUnitIdsNaturally } from '../../shared/unitIds';

/**
 * Bucket label used when partitioning enemy-reachable hexes for the briefing table.
 *
 * Purpose: Typed bucket key for `PossibleActionTableRow` and `BUCKET_PRIORITY` ordering.
 * When to use: Row construction and `groupRowsByBucket` output keys.
 * Expected outcome: One of three stable bucket names.
 * Exceptions: None.
 */
export type PossibleActionBucket = 'homeland' | 'nearest' | 'other';

/**
 * One aggregated row in the possible-actions markdown table (post `aggregateRows`).
 *
 * Purpose: Stable contract for briefing markdown generation and tests that snapshot table shape.
 * When to use: After raw per-action rows are merged per `(unitId, unitType, targetH3)`.
 * Expected outcome: `actionTypes` is a comma-separated sorted list of action labels for that cell.
 * Exceptions: None.
 */
export interface PossibleActionTableRow {
  /**
   * Specifies the contract for the `bucket` member (bucket: PossibleActionBucket;).

   * Contract: Homeland vs nearest-homeland vs other partition for markdown section placement.
   * When to use: After `partitionHomelandNearestOther` and aggregation choose the strongest bucket per hex key.
   * Expected outcome: One of `homeland`, `nearest`, or `other`.
   * Exceptions: None.
   */
  bucket: PossibleActionBucket;
  /**
   * Specifies the contract for the `unitId` member (unitId: string;).

   * Contract: Stable unit identifier from the game snapshot.
   * When to use: Row identity and per-unit row cap selection.
   * Expected outcome: Non-empty string matching a unit in the briefing state.
   * Exceptions: None.
   */
  unitId: string;
  /**
   * Specifies the contract for the `unitType` member (unitType: string;).

   * Contract: Tactical unit type label for the table's unit-type column.
   * When to use: Display and tie-breaking when multiple rows share a unit.
   * Expected outcome: Same type string as in game state for that unit.
   * Exceptions: None.
   */
  unitType: string;
  /**
   * Specifies the contract for the `actionTypes` member (actionTypes: string;).

   * Contract: Comma-separated, deterministically ordered action labels for this unit and target hex.
   * When to use: Final markdown cell after `aggregateRows` merges raw rows.
   * Expected outcome: Subset of move/melee, approach, ferry, ranged, air strike, and air drop labels used by this module.
   * Exceptions: None.
   */
  actionTypes: string;
  /**
   * Specifies the contract for the `targetH3` member (targetH3: string;).

   * Contract: Destination or strike hex index in H3 string form.
   * When to use: Distance, lat/lng sort, and map correlation for the briefing.
   * Expected outcome: Valid res cell for the current game map.
   * Exceptions: None.
   */
  targetH3: string;
  /**
   * Specifies the contract for the `distance` member (distance: number;).

   * Contract: Grid distance from the unit origin to `targetH3` for the listed action context.
   * When to use: Sorting within a unit's top rows and display.
   * Expected outcome: Non-negative integer grid steps when distance computation succeeded upstream.
   * Exceptions: None.
   */
  distance: number;
  /**
   * Specifies the contract for the `enemySummary` member (enemySummary: string;).

   * Contract: Human-readable summary of enemy presence at the hex, or em dash when none.
   * When to use: Enemy column in the markdown table.
   * Expected outcome: Short stable text suitable for prompt context.
   * Exceptions: None.
   */
  enemySummary: string;
  /**
   * Specifies the contract for the `featuresSummary` member (featuresSummary: string;).

   * Contract: Human-readable infrastructure or strike-relevant feature summary for the hex.
   * When to use: Features column; may differ for air strikes vs other actions upstream.
   * Expected outcome: Short stable text suitable for prompt context.
   * Exceptions: None.
   */
  featuresSummary: string;
  /**
   * Specifies the contract for the `enemyUnitCount` member (enemyUnitCount: number;).

   * Contract: Count of enemy units at `targetH3` used for row priority sorting.
   * When to use: Prefer rows with more contested hexes when trimming per unit.
   * Expected outcome: Non-negative integer.
   * Exceptions: None.
   */
  enemyUnitCount: number;
  /**
   * Specifies the contract for the `urbanHexCount` member (urbanHexCount: number;).

   * Contract: Urban infrastructure count signal for the hex used in row priority sorting.
   * When to use: Secondary sort key after enemy counts.
   * Expected outcome: Non-negative integer.
   * Exceptions: None.
   */
  urbanHexCount: number;
}

/**
 * One raw legal-hex contribution before aggregation merges action types for the same target hex.
 *
 * Purpose: Intermediate row shape produced while scanning legal moves, ranged, strikes, and ferries.
 * When to use: Only while building `rawRows` inside `buildPossibleUnitActionsMarkdown`.
 * Expected outcome: One action type per row; duplicates merged by `aggregateRows`.
 * Exceptions: None.
 */
export interface RawPossibleActionRow {
  /**
   * Specifies the contract for the `bucket` member (bucket: PossibleActionBucket;).

   * Contract: Homeland vs nearest vs other for this raw legal hex before aggregation.
   * When to use: Each `appendRowsForLegalHexes` bucket pass sets this consistently with partition output.
   * Expected outcome: One of `homeland`, `nearest`, or `other`.
   * Exceptions: None.
   */
  bucket: PossibleActionBucket;
  /**
   * Specifies the contract for the `unitId` member (unitId: string;).

   * Contract: Owning unit id for this candidate row.
   * When to use: Aggregation groups rows by unit and target hex.
   * Expected outcome: Non-empty string.
   * Exceptions: None.
   */
  unitId: string;
  /**
   * Specifies the contract for the `unitType` member (unitType: string;).

   * Contract: Unit type for display and merge keys with `unitId` and `targetH3`.
   * When to use: Raw row construction for each legal destination.
   * Expected outcome: Same type string as in game state for that unit.
   * Exceptions: None.
   */
  unitType: string;
  /**
   * Specifies the contract for the `actionType` member (actionType: string;).

   * Contract: Single action label for this row before merge (move/melee, approach, ferry, ranged attack, air strike, or air drop).
   * When to use: One raw row per (unit, target, action) before `aggregateRows`.
   * Expected outcome: A known label from this module's action constants.
   * Exceptions: None.
   */
  actionType: string;
  /**
   * Specifies the contract for the `targetH3` member (targetH3: string;).

   * Contract: Candidate H3 index for this action row.
   * When to use: Linking to lat/lng maps and distance from unit origin.
   * Expected outcome: Valid res cell on the map.
   * Exceptions: None.
   */
  targetH3: string;
  /**
   * Specifies the contract for the `distance` member (distance: number;).

   * Contract: Grid distance from the unit to `targetH3` for sorting and display.
   * When to use: Populated when grid distance succeeds for the pair.
   * Expected outcome: Non-negative integer.
   * Exceptions: None.
   */
  distance: number;
  /**
   * Specifies the contract for the `enemySummary` member (enemySummary: string;).

   * Contract: Enemy presence summary at `targetH3` for this raw row.
   * When to use: Merged via `preferredSummary` when multiple action rows share a key.
   * Expected outcome: Short text or em dash placeholder.
   * Exceptions: None.
   */
  enemySummary: string;
  /**
   * Specifies the contract for the `featuresSummary` member (featuresSummary: string;).

   * Contract: Infrastructure or strike-context summary for `targetH3`.
   * When to use: Merged when aggregating rows for the same unit and hex.
   * Expected outcome: Short text or em dash placeholder.
   * Exceptions: None.
   */
  featuresSummary: string;
  /**
   * Specifies the contract for the `enemyUnitCount` member (enemyUnitCount: number;).

   * Contract: Enemy unit count at the hex for priority computation.
   * When to use: `aggregateRows` keeps the maximum across merged raw rows.
   * Expected outcome: Non-negative integer.
   * Exceptions: None.
   */
  enemyUnitCount: number;
  /**
   * Specifies the contract for the `urbanHexCount` member (urbanHexCount: number;).

   * Contract: Urban count signal at the hex for priority computation.
   * When to use: `aggregateRows` keeps the maximum across merged raw rows.
   * Expected outcome: Non-negative integer.
   * Exceptions: None.
   */
  urbanHexCount: number;
}

/** Action label for one-step move/melee destinations in the possible-actions table. */
export const ACTION_MOVES_MELEE = 'move/melee';

/**
 * Action label for Best Options approach rows (close toward nearest enemy when no enemy/infra hex is in reach this turn).
 *
 * Purpose: Distinguishes interest-filtered move/melee targets from distance-reducing approach hexes in the Commander table.
 * When to use: Approach fallback branch in `collectAggregatedPossibleActionRows` (strategic and tactical).
 * Expected outcome: Rendered Action column shows `approach`.
 * Exceptions: None.
 */
export const ACTION_APPROACH = 'approach';

/**
 * Action label for a one-step move toward the campaign hex.
 *
 * Purpose: A one-step move toward the campaign hex, kept apart from approach rows, which close on the nearest enemy.
 * When to use: The campaign branch of `applyInterestOrApproach`.
 * Expected outcome: The Action column shows `advance`.
 * Exceptions: None.
 */
export const ACTION_ADVANCE = 'advance';

/** Action label for ranged attack rows. */
export const ACTION_RANGED = 'ranged attack';

/** Action label for air strike rows. */
export const ACTION_AIR_STRIKES = 'air strike';

/**
 * Action label for air-drop rows in Best Options This Turn.
 *
 * Purpose: An air unit with infantry aboard, or with friendly infantry on its hex, lists drop targets the model copies into `airDrops`.
 * When to use: `collectAggregatedPossibleActionRows` when `forThisTurn` is set.
 * Expected outcome: Rendered Action column shows `air drop`.
 * Exceptions: None.
 */
export const ACTION_AIR_DROP = 'air drop';

/**
 * Action label for air ferry destinations in possible-actions / Best Options tables.
 *
 * Purpose: Air units reposition airport-to-airport; labeling those dests `move/melee` invites explicit_move / tempo-rule misuse.
 * When to use: `collectAggregatedPossibleActionRows` air-move rows (strategic owned airports in range; tactical footprint airports).
 * Expected outcome: Rendered Action column shows `ferry`.
 * Exceptions: None.
 */
export const ACTION_FERRY = 'ferry';

/**
 * Drops this-turn ferry rows for air units that already have an air-strike row.
 *
 * Purpose: Listing the same unit on ferry and strike rows forces the model to join two tables to obey
 * strike-or-ferry exclusivity. A unit with a legal strike must not be offered a ferry this turn.
 * When to use: `collectAggregatedPossibleActionRows` after raw rows are built when `forThisTurn` is true.
 * Expected outcome: Ferry raw rows removed for every unitId that also has an air-strike raw row.
 * Exceptions: None; units with only ferry rows are unchanged.
 */
export function omitThisTurnFerryRowsForStrikingAir(
  rows: readonly RawPossibleActionRow[]
): RawPossibleActionRow[] {
  const striking = new Set(
    rows.filter((row) => row.actionType === ACTION_AIR_STRIKES).map((row) => row.unitId)
  );
  logDebug('possibleUnitActionsTableAssembly omitThisTurnFerryRowsForStrikingAir', {
    rowCount: rows.length,
    strikingCount: striking.size,
  });
  if (striking.size === 0) return [...rows];
  return rows.filter((row) => !(row.actionType === ACTION_FERRY && striking.has(row.unitId)));
}

/**
 * Urban count used when ranking Best Options rows for the per-unit cap.
 *
 * Purpose: Approach dests omit stay-put stacks; urban count must not outrank a closer closing hex.
 * When to use: `compareTableRowsForUnitPriority` only.
 * Expected outcome: `0` for rows whose action types include `approach` or `advance`; otherwise the row's `urbanHexCount`.
 * Exceptions: None.
 */
function urbanCountForRowPriority(row: PossibleActionTableRow): number {
  return row.actionTypes.includes(ACTION_APPROACH) || row.actionTypes.includes(ACTION_ADVANCE) ? 0 : row.urbanHexCount;
}

/**
 * Sort key so tempo-rule attacks are not crowded out of the per-unit top-5 by high-urban ferry or capture dests.
 *
 * Purpose: Air strike, air drop, and ranged rows must remain visible when a unit also has many ferry or move/melee options; the prompt tells the model to strike now if the table lists a legal shot.
 * When to use: `compareTableRowsForUnitPriority` after enemy occupancy, before urban count.
 * Expected outcome: `0` for air strike or air drop, `1` for ranged, `2` for all other action types (lower sorts earlier).
 * Exceptions: None.
 */
function tempoActionRankForRowPriority(row: PossibleActionTableRow): number {
  if (
    row.actionTypes.includes(ACTION_AIR_STRIKES) ||
    row.actionTypes.includes('air_strike') ||
    row.actionTypes.includes(ACTION_AIR_DROP)
  ) {
    return 0;
  }
  if (row.actionTypes.includes('ranged')) return 1;
  return 2;
}

/**
 * Markdown subsection titles keyed by bucket for stable briefing section ordering.
 *
 * Purpose: Drives `##` headings in `buildPossibleUnitActionsMarkdown` output.
 * When to use: Final markdown assembly loop over grouped rows.
 * Expected outcome: Three titled blocks when each bucket has rows.
 * Exceptions: None.
 */
export const BUCKET_TITLES: ReadonlyArray<{ bucket: PossibleActionBucket; title: string }> = [
  { bucket: 'homeland', title: 'Enemy Homeland Hexes' },
  { bucket: 'nearest', title: 'Hexes Nearest to Enemy Homeland' },
  { bucket: 'other', title: 'Other Hexes' },
];

/**
 * Sort priority when two raw rows merge and disagree on bucket (lower number wins as closer threat).
 *
 * Purpose: Ensures homeland bucket wins over nearest/other when the same hex appears from multiple passes.
 * When to use: Inside `aggregateRows` when reconciling `bucket` on merged keys.
 * Expected outcome: homeland < nearest < other.
 * Exceptions: None.
 */
export const BUCKET_PRIORITY: Record<PossibleActionBucket, number> = {
  homeland: 0,
  nearest: 1,
  other: 2,
};

const TABLE_HEADERS = ['Unit ID', 'Unit Type', 'Action Types', 'Hex', 'Distance', 'Enemy Units', 'Hex Features'];

const ACTION_TYPE_ORDER: Record<string, number> = {
  [ACTION_APPROACH]: 0,
  [ACTION_ADVANCE]: 0,
  [ACTION_FERRY]: 1,
  [ACTION_MOVES_MELEE]: 2,
  [ACTION_RANGED]: 3,
  [ACTION_AIR_STRIKES]: 4,
  [ACTION_AIR_DROP]: 5,
};

/**
 * Drops the unit's current hex from a candidate list (no-op move is never listed as a "possible action" destination).
 *
 * Purpose: Shared filter for move, ferry, strike, and ranged candidate hex lists.
 * When to use: Before `appendRowsForLegalHexes` partitions buckets.
 * Expected outcome: Same hexes minus `unitH3` when present.
 * Exceptions: None.
 */
export function excludeUnitCurrentHex(unitH3: string, hexes: string[]): string[] {
  return hexes.filter((h3) => h3 !== unitH3);
}

/**
 * Derives one Action label from an aggregated Best Options row, preferring a shot over a move.
 *
 * Purpose: Picks one Action label when a caller needs a single priority, with shots ahead of moves.
 * When to use: Callers that cannot list every action. The Best Options table uses `bestOptionsActionLabels` instead, so a shared hex keeps both the shot and the move.
 * Expected outcome: One of `air strike`, `air drop`, `ranged`, `advance`, `approach`, `ferry`, `move/melee`, or the raw
 *   `actionTypes` string as fallback. A row that includes an air strike still returns `air strike`.
 * Exceptions: None.
 */
export function deriveThisTurnOptionsActionColumn(r: PossibleActionTableRow): string {
  if (r.actionTypes.includes('air strike') || r.actionTypes.includes('air_strike')) return 'air strike';
  if (r.actionTypes.includes('air drop')) return 'air drop';
  if (r.actionTypes.includes('ranged')) return 'ranged';
  if (r.actionTypes.includes('advance')) return 'advance';
  if (r.actionTypes.includes('approach')) return 'approach';
  if (r.actionTypes.includes('ferry')) return 'ferry';
  if (r.actionTypes.includes('move') || r.actionTypes.includes('melee')) return 'move/melee';
  return r.actionTypes;
}

const BEST_OPTIONS_ACTION_DISPLAY_ORDER = ['air strike', 'air drop', 'ranged', 'advance', 'approach', 'ferry', 'move/melee'] as const;

/**
 * Maps one aggregated action token onto the Best Options Action column label.
 *
 * Purpose: `aggregateRows` stores vendor labels such as `ranged attack`, while the Commander table uses the shorter
 * labels the prompt tells the model to copy.
 * When to use: Only from `bestOptionsActionLabels`.
 * Expected outcome: One stable Action column label. Unknown tokens pass through unchanged.
 * Exceptions: None.
 */
function canonicalBestOptionsAction(token: string): string {
  if (token === ACTION_AIR_STRIKES || token === 'air_strike') return 'air strike';
  if (token === ACTION_AIR_DROP) return 'air drop';
  if (token === ACTION_RANGED || token === 'ranged') return 'ranged';
  if (token === ACTION_ADVANCE) return 'advance';
  if (token === ACTION_APPROACH) return 'approach';
  if (token === ACTION_FERRY) return 'ferry';
  if (token === ACTION_MOVES_MELEE || token === 'move' || token === 'melee') return 'move/melee';
  return token;
}

/**
 * Lists every Best Options action stored on one aggregated row.
 *
 * Purpose: A move onto an enemy hex and a shot at that same hex share one aggregated row. The Action column used to
 * keep only the shot, so the model never received a move/melee hex for that unit.
 * When to use: `renderThisTurnOptionsTableMarkdown`, after the per-unit cap, before rows are grouped by target.
 * Expected outcome: One label per distinct action, in shot-then-move display order. An empty action string yields a
 * one-element list containing that string.
 * Exceptions: None.
 */
export function bestOptionsActionLabels(actionTypes: string): string[] {
  const found = new Set<string>();
  for (const token of actionTypes.split(',')) {
    const trimmed = token.trim();
    if (trimmed.length > 0) found.add(canonicalBestOptionsAction(trimmed));
  }
  const ordered: string[] = BEST_OPTIONS_ACTION_DISPLAY_ORDER.filter((label) => found.has(label));
  for (const label of found) {
    if (!ordered.includes(label)) ordered.push(label);
  }
  const labels = ordered.length > 0 ? ordered : [actionTypes];
  logTrace('possibleUnitActionsTableAssembly bestOptionsActionLabels', {
    actionTypes,
    labelCount: labels.length,
  });
  return labels;
}

/**
 * Picks the richer human-readable summary cell when merging duplicate table keys.
 *
 * Purpose: Prefer longer / non-em-dash summaries when two raw rows target the same hex.
 * When to use: `aggregateRows` merge path for `enemySummary` and `featuresSummary`.
 * Expected outcome: Non-placeholder text when either side has detail.
 * Exceptions: None.
 */
function preferredSummary(a: string, b: string): string {
  if (a === '—') return b;
  if (b === '—') return a;
  return b.length > a.length ? b : a;
}

/**
 * Merges raw per-action rows into deduplicated table rows with combined `actionTypes` strings.
 *
 * Purpose: Collapses multiple action types targeting the same hex into one aggregated row per unit and target.
 * The Best Options table lists each of those actions as its own row afterward.
 * When to use: After all `appendRowsForLegalHexes` calls populated `rawRows`.
 * Expected outcome: Sorted `actionTypes` label ordering via `ACTION_TYPE_ORDER`.
 * Exceptions: None.
 */
export function aggregateRows(rows: RawPossibleActionRow[]): PossibleActionTableRow[] {
  const byKey = new Map<string, { row: Omit<PossibleActionTableRow, 'actionTypes'>; actionTypes: Set<string> }>();
  for (const row of rows) {
    const key = `${row.unitId}|${row.unitType}|${row.targetH3}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        row: {
          bucket: row.bucket,
          unitId: row.unitId,
          unitType: row.unitType,
          targetH3: row.targetH3,
          distance: row.distance,
          enemySummary: row.enemySummary,
          featuresSummary: row.featuresSummary,
          enemyUnitCount: row.enemyUnitCount,
          urbanHexCount: row.urbanHexCount,
        },
        actionTypes: new Set([row.actionType]),
      });
      continue;
    }
    existing.actionTypes.add(row.actionType);
    if (BUCKET_PRIORITY[row.bucket] < BUCKET_PRIORITY[existing.row.bucket]) {
      existing.row.bucket = row.bucket;
    }
    existing.row.enemySummary = preferredSummary(existing.row.enemySummary, row.enemySummary);
    existing.row.featuresSummary = preferredSummary(existing.row.featuresSummary, row.featuresSummary);
    existing.row.enemyUnitCount = Math.max(existing.row.enemyUnitCount, row.enemyUnitCount);
    existing.row.urbanHexCount = Math.max(existing.row.urbanHexCount, row.urbanHexCount);
  }
  const out: PossibleActionTableRow[] = [];
  for (const { row, actionTypes } of byKey.values()) {
    const sortedTypes = [...actionTypes].sort(
      (a, b) => (ACTION_TYPE_ORDER[a] ?? 999) - (ACTION_TYPE_ORDER[b] ?? 999) || a.localeCompare(b)
    );
    out.push({ ...row, actionTypes: sortedTypes.join(', ') });
  }
  return out;
}

/**
 * Builds markdown table lines for one possible-actions subsection body.
 *
 * Purpose: Centralizes header contract with `buildPromptTableLines`.
 * When to use: `buildPossibleUnitActionsMarkdown` subsection renderer.
 * Expected outcome: GFM-friendly table lines including header row from `TABLE_HEADERS`.
 * Exceptions: None.
 */
export function markdownTableLines(rows: string[][]): string[] {
  return buildPromptTableLines(TABLE_HEADERS, rows);
}

/**
 * Comparator for picking the top preview rows per unit for briefing size limits.
 *
 * Purpose: Deterministic tie-break when many legal targets exist for one unit.
 * When to use: `selectTopRowsPerUnit` sort step.
 * Expected outcome: Higher enemy pressure and shorter distance sort earlier; stable hex tie-break.
 * Approach rows ignore urban/infra counts so closer empty closing hexes are not crowded out by friendly cities.
 * Air strike and ranged rows rank ahead of ferry/move so the tempo rule's listed shots survive the per-unit cap.
 * Exceptions: None.
 */
function compareTableRowsForUnitPriority(
  a: PossibleActionTableRow,
  b: PossibleActionTableRow,
  latLngByH3: Map<string, [number, number]>
): number {
  if (a.enemyUnitCount !== b.enemyUnitCount) return b.enemyUnitCount - a.enemyUnitCount;
  const tempoA = tempoActionRankForRowPriority(a);
  const tempoB = tempoActionRankForRowPriority(b);
  if (tempoA !== tempoB) return tempoA - tempoB;
  const urbanA = urbanCountForRowPriority(a);
  const urbanB = urbanCountForRowPriority(b);
  if (urbanA !== urbanB) return urbanB - urbanA;
  if (a.distance !== b.distance) return a.distance - b.distance;
  const byAction = a.actionTypes.localeCompare(b.actionTypes);
  if (byAction !== 0) return byAction;
  const la = latLngByH3.get(a.targetH3);
  const lb = latLngByH3.get(b.targetH3);
  if (la && lb) {
    if (la[0] !== lb[0]) return la[0] - lb[0];
    if (la[1] !== lb[1]) return la[1] - lb[1];
  }
  const ca = compareHexIds(a.targetH3, b.targetH3);
  if (ca !== 0) return ca;
  return a.unitType.localeCompare(b.unitType);
}

/**
 * Keeps at most five highest-priority rows per unit id for briefing brevity.
 *
 * Purpose: Caps table size while preserving the most tactically salient targets per unit.
 * When to use: After `groupRowsByBucket`, inside each markdown subsection.
 * Expected outcome: At most five rows per `unitId`, globally sorted within that unit's list.
 * Exceptions: None.
 */
export function selectTopRowsPerUnit(
  rows: PossibleActionTableRow[],
  latLngByH3: Map<string, [number, number]>
): PossibleActionTableRow[] {
  const byUnit = new Map<string, PossibleActionTableRow[]>();
  for (const row of rows) {
    const list = byUnit.get(row.unitId) ?? [];
    list.push(row);
    byUnit.set(row.unitId, list);
  }
  const unitIds = [...byUnit.keys()].sort(compareUnitIdsNaturally);
  const out: PossibleActionTableRow[] = [];
  for (const unitId of unitIds) {
    const unitRows = byUnit.get(unitId) ?? [];
    unitRows.sort((a, b) => compareTableRowsForUnitPriority(a, b, latLngByH3));
    out.push(...unitRows.slice(0, 5));
  }
  return out;
}

/**
 * Splits aggregated rows into homeland / nearest / other buckets for subsection rendering.
 *
 * Purpose: Stable ordering of markdown blocks independent of row collection order.
 * When to use: Immediately before per-bucket subsection titles and tables.
 * Expected outcome: Arrays may be empty for unused buckets.
 * Exceptions: None.
 */
export function groupRowsByBucket(rows: PossibleActionTableRow[]): Record<PossibleActionBucket, PossibleActionTableRow[]> {
  const grouped: Record<PossibleActionBucket, PossibleActionTableRow[]> = {
    homeland: [],
    nearest: [],
    other: [],
  };
  for (const row of rows) grouped[row.bucket].push(row);
  return grouped;
}
