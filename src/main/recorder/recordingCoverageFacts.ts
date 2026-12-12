/**
 * Reads one recording file into the small set of facts the coverage check needs.
 *
 * Purpose: A full-detail match decodes to hundreds of megabytes, so the check must not keep records or payloads. This module reads the file one record at a time and keeps counts, step keys, and a few flags.
 * When to use: `npm run recording:coverage`, through `collectRecordingFacts`.
 * Expected outcome: A `RecordingFacts` value whose size follows the number of steps, not the size of the file.
 * Exceptions: `collectRecordingFacts` rejects when the file cannot be read.
 */

import type { MatchRecord } from '../../shared/matchRecording';
import { logDebug } from '../logger';
import { visitRecordingFile } from './matchRecordingFile';

/**
 * A rule the set of recordings must show at least once.
 *
 * Purpose: The names of the evidence the reference matches have to cover.
 * When to use: `RecordingFacts.mechanics` and the report.
 * Expected outcome: One of the fixed names.
 * Exceptions: None.
 */
export type MechanicKey =
  | 'sealift'
  | 'airlift'
  | 'missiles'
  | 'airStrikeUrban'
  | 'airStrikeAirport'
  | 'airStrikeSeaport'
  | 'fortifications'
  | 'mercenaries'
  | 'agreements'
  | 'messages'
  | 'humanBattle'
  | 'aiOnlyBattle';

/**
 * What one recording file showed, with no record or payload kept.
 *
 * Purpose: Completeness and mechanics checks run on these facts after the file has been read.
 * When to use: The result of `collectRecordingFacts`.
 * Expected outcome: Maps are keyed as described on each field.
 * Exceptions: None.
 */
export interface RecordingFacts {
  /**
   * The path that was read.
   *
   * Contract: As passed on the command line.
   * When to use: The report.
   * Expected outcome: The label of the file.
   * Exceptions: None.
   */
  readonly filePath: string;
  /**
   * The match id from the header.
   *
   * Contract: Empty when the header has none.
   * When to use: Counting one match once.
   * Expected outcome: The id.
   * Exceptions: None.
   */
  matchId: string;
  /**
   * The map the first frame names.
   *
   * Contract: `game_map_id` of the first frame's `game_config`, `global` when it has none, null when no frame was read.
   * When to use: The map requirements.
   * Expected outcome: A map id.
   * Exceptions: None.
   */
  mapId: string | null;
  /**
   * The number of seats in the first frame.
   *
   * Contract: Zero when no frame was read.
   * When to use: The three-sides requirement.
   * Expected outcome: A count.
   * Exceptions: None.
   */
  sideCount: number;
  /**
   * Whether `match_started` says the match was recorded in full detail.
   *
   * Contract: False when the row is missing.
   * When to use: The first completeness check.
   * Expected outcome: A boolean.
   * Exceptions: None.
   */
  fullDetail: boolean;
  /**
   * The first turn the recording holds.
   *
   * Contract: From `match_started`, null when missing.
   * When to use: The from-the-start check.
   * Expected outcome: A turn number.
   * Exceptions: None.
   */
  firstRecordedTurn: number | null;
  /**
   * Whether a `match_ended` event exists.
   *
   * Contract: False until one is read.
   * When to use: The finished check.
   * Expected outcome: A boolean.
   * Exceptions: None.
   */
  matchEnded: boolean;
  /**
   * Whether a `random_draws` event of kind `newGame` exists.
   *
   * Contract: False until one is read.
   * When to use: The from-the-start check.
   * Expected outcome: A boolean.
   * Exceptions: None.
   */
  newGameDraws: boolean;
  /**
   * How many `resolution_input` events were read.
   *
   * Contract: Keyed `kind|stepKey`.
   * When to use: The per-step completeness checks.
   * Expected outcome: A count per key.
   * Exceptions: None.
   */
  readonly inputs: Map<string, number>;
  /**
   * How many `random_draws` events were read.
   *
   * Contract: Keyed `kind|stepKey`.
   * When to use: The per-step completeness checks.
   * Expected outcome: A count per key.
   * Exceptions: None.
   */
  readonly draws: Map<string, number>;
  /**
   * Steps that have a `strategic_resolution`.
   *
   * Contract: Step keys.
   * When to use: The turns check.
   * Expected outcome: A set.
   * Exceptions: None.
   */
  readonly strategicResolutionSteps: Set<string>;
  /**
   * Steps that have a `tactical_resolution`.
   *
   * Contract: Step keys.
   * When to use: The beats check.
   * Expected outcome: A set.
   * Exceptions: None.
   */
  readonly tacticalResolutionSteps: Set<string>;
  /**
   * The battles seen in tactical resolutions.
   *
   * Contract: Keyed by the turn's strategic step key, holding battle ids.
   * When to use: The battle-starts check.
   * Expected outcome: A set per turn.
   * Exceptions: None.
   */
  readonly battlesByTurn: Map<string, Set<string>>;
  /**
   * The AI seats each frame says were still in the match.
   *
   * Contract: Keyed by the frame's step key.
   * When to use: The views check.
   * Expected outcome: Seat ids with `kind` `ai` and a null `out_turn`.
   * Exceptions: None.
   */
  readonly requiredViews: Map<string, Set<string>>;
  /**
   * The seats that have a `seat_view` at each step.
   *
   * Contract: Keyed by step key.
   * When to use: The views check.
   * Expected outcome: Seat ids.
   * Exceptions: None.
   */
  readonly seatViews: Map<string, Set<string>>;
  /**
   * `consultation` events that made at least one model call.
   *
   * Contract: Keyed `stepKey|seatId|stage`.
   * When to use: The consultations check.
   * Expected outcome: A count per key.
   * Exceptions: None.
   */
  readonly consultations: Map<string, number>;
  /**
   * `consultation_exchange` events.
   *
   * Contract: Keyed `stepKey|seatId|stage`.
   * When to use: The consultations check.
   * Expected outcome: A count per key.
   * Exceptions: None.
   */
  readonly exchanges: Map<string, number>;
  /**
   * The mechanics this file showed.
   *
   * Contract: Each key is present once its evidence rule matched.
   * When to use: The set-wide mechanics check, for accepted files only.
   * Expected outcome: A set.
   * Exceptions: None.
   */
  readonly mechanics: Set<MechanicKey>;
}

/**
 * Carries what must be remembered between records while one file is read.
 *
 * Purpose: Sealift and airlift need small sets of unit ids from earlier records.
 * When to use: Inside `collectRecordingFacts` only.
 * Expected outcome: Sets that stay as small as the units of one match.
 * Exceptions: None.
 */
interface ScanMemory {
  /**
   * Land units seen aboard a naval unit, with the hex they were on.
   *
   * Contract: Keyed by land unit id.
   * When to use: Sealift evidence.
   * Expected outcome: Entries removed once the unit is seen ashore, aboard an air unit, or gone.
   * Exceptions: None.
   */
  readonly embarkedAt: Map<string, string>;
  /**
   * The step of the last `strategicTurn` input.
   *
   * Contract: A step key, or empty.
   * When to use: Matching a ferry move to the carriers of its own step.
   * Expected outcome: The step the carriers belong to.
   * Exceptions: None.
   */
  carriersStep: string;
  /**
   * Carrier unit ids from that input's transport assignments.
   *
   * Contract: Replaced for each `strategicTurn` input.
   * When to use: Airlift evidence.
   * Expected outcome: Ids of units that carried a land unit before resolution.
   * Exceptions: None.
   */
  carriers: Set<string>;
}

/**
 * Reads a payload as a plain object.
 *
 * Purpose: Payloads come from a file, so no field is trusted.
 * When to use: Before reading a field.
 * Expected outcome: The object, or an empty one.
 * Exceptions: None.
 */
function asObject(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/**
 * Reads one table of a state payload as rows keyed by column name.
 *
 * Purpose: Columns are read by name, never by position.
 * When to use: Frame and `resolution_input` tables.
 * Expected outcome: One object per row. An absent or malformed table gives an empty list.
 * Exceptions: None.
 */
function tableRows(payload: unknown, table: string): Record<string, unknown>[] {
  const snapshot = asObject(asObject(asObject(payload).tables)[table]);
  const columns = Array.isArray(snapshot.columns) ? snapshot.columns.map(String) : [];
  const rows = Array.isArray(snapshot.rows) ? snapshot.rows : [];
  return rows.map((row) => {
    const entry: Record<string, unknown> = {};
    if (Array.isArray(row)) columns.forEach((column, index) => { entry[column] = row[index]; });
    return entry;
  });
}

/**
 * Reads a payload field as a list of objects.
 *
 * Purpose: Resolution payloads hold their evidence in top-level lists.
 * When to use: The mechanics scan.
 * Expected outcome: The entries that are objects. A missing or malformed field gives an empty list.
 * Exceptions: None.
 */
function listField(payload: unknown, key: string): Record<string, unknown>[] {
  const value = asObject(payload)[key];
  return Array.isArray(value) ? value.filter((entry) => typeof entry === 'object' && entry !== null).map(asObject) : [];
}

/**
 * Adds one to a counter map.
 *
 * Purpose: Every per-step fact is a count.
 * When to use: While reading records.
 * Expected outcome: The key's count is one higher.
 * Exceptions: None.
 */
function bump(counts: Map<string, number>, key: string): void {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

/**
 * Adds a value to the set stored under a key.
 *
 * Purpose: Several facts are sets per step.
 * When to use: While reading records.
 * Expected outcome: The set exists and holds the value.
 * Exceptions: None.
 */
function addTo(sets: Map<string, Set<string>>, key: string, value: string): void {
  const set = sets.get(key) ?? new Set<string>();
  set.add(value);
  sets.set(key, set);
}

/**
 * Takes what a frame shows: the map, the sides, who still needs a view, mercenaries, and sealift.
 *
 * Purpose: The first frame names the map and the sides. Every frame lists the AI seats that must have a view, and carries the unit tables that show mercenaries and sealift.
 * When to use: For each frame record.
 * Expected outcome: `facts` and `memory` are updated.
 * Exceptions: None.
 */
function absorbFrame(facts: RecordingFacts, memory: ScanMemory, record: MatchRecord): void {
  const seats = tableRows(record.payload, 'seats');
  if (facts.mapId === null) {
    const mapRow = tableRows(record.payload, 'game_config').find((row) => row.key === 'game_map_id');
    facts.mapId = typeof mapRow?.value === 'string' && mapRow.value.length > 0 ? mapRow.value : 'global';
    facts.sideCount = seats.length;
  }
  const required = new Set(seats.filter((seat) => seat.kind === 'ai' && seat.out_turn == null).map((seat) => String(seat.seat_id)));
  required.forEach((seatId) => addTo(facts.requiredViews, record.stepKey, seatId));
  const units = tableRows(record.payload, 'units');
  if (units.some((unit) => unit.is_mercenary === 1)) facts.mechanics.add('mercenaries');
  noteSealift(facts, memory, units, tableRows(record.payload, 'unit_transport_assignments'));
}

/**
 * Finds a land unit that a ship carried and that later stands somewhere else, unassigned.
 *
 * Purpose: That is a sealift that reached a destination. `unit_transport_assignments` also holds the cargo of air units, which must not count, so the carrier's type is checked. Only the hexes of units still aboard a ship are kept.
 * When to use: For each frame.
 * Expected outcome: `sealift` is added when a tracked unit is alive, unassigned, and on a different hex.
 * Exceptions: None.
 */
function noteSealift(
  facts: RecordingFacts,
  memory: ScanMemory,
  units: readonly Record<string, unknown>[],
  assignments: readonly Record<string, unknown>[]
): void {
  const hexById = new Map(units.map((unit) => [String(unit.id), String(unit.h3_index)]));
  const navalIds = new Set(units.filter((unit) => unit.unit_type === 'naval').map((unit) => String(unit.id)));
  const assigned = new Set(assignments.map((row) => String(row.land_unit_id)));
  const aboardShip = new Set(
    assignments.filter((row) => navalIds.has(String(row.naval_unit_id))).map((row) => String(row.land_unit_id))
  );
  for (const [unitId, hex] of [...memory.embarkedAt]) {
    if (aboardShip.has(unitId)) continue;
    const now = hexById.get(unitId);
    if (!assigned.has(unitId) && now !== undefined && now !== hex) facts.mechanics.add('sealift');
    memory.embarkedAt.delete(unitId);
  }
  for (const unitId of aboardShip) {
    const hex = hexById.get(unitId);
    if (hex !== undefined && !memory.embarkedAt.has(unitId)) memory.embarkedAt.set(unitId, hex);
  }
}

/**
 * Takes the mechanics evidence from a resolution event.
 *
 * Purpose: Strategic and tactical resolutions carry drops, ferries, missiles, air strike dice, and fortification reports.
 * When to use: For each `strategic_resolution` and `tactical_resolution`.
 * Expected outcome: One mechanic is added for each evidence rule that matched.
 * Exceptions: None.
 */
function absorbResolutionEvidence(facts: RecordingFacts, memory: ScanMemory, record: MatchRecord): void {
  const { payload } = record;
  const drops = listField(payload, 'airDropMoves');
  const carried = memory.carriersStep === record.stepKey ? memory.carriers : new Set<string>();
  const ferries = listField(payload, 'resolvedFerryMoves');
  if (drops.some((drop) => Array.isArray(drop.infantryUnitIds) && drop.infantryUnitIds.length > 0)
    || ferries.some((ferry) => carried.has(String(ferry.unitId)))) {
    facts.mechanics.add('airlift');
  }
  if (listField(payload, 'missileLaunches').length > 0) facts.mechanics.add('missiles');
  if (listField(payload, 'fortificationReports').length > 0) facts.mechanics.add('fortifications');
  for (const roll of listField(payload, 'airStrikeDiceRolls')) {
    if (roll.infrastructureType === 'urban') facts.mechanics.add('airStrikeUrban');
    if (roll.infrastructureType === 'airport') facts.mechanics.add('airStrikeAirport');
    if (roll.infrastructureType === 'seaport') facts.mechanics.add('airStrikeSeaport');
  }
}

/**
 * Takes the facts of one `resolution_input` event.
 *
 * Purpose: Counts the input by kind and step, remembers the carriers of a turn, and tells human battles from AI-only ones.
 * When to use: For each `resolution_input` record.
 * Expected outcome: `inputs` is one higher for the key, with the side effects above.
 * Exceptions: None.
 */
function absorbInput(facts: RecordingFacts, memory: ScanMemory, record: MatchRecord): void {
  const body = asObject(record.payload);
  const kind = String(body.kind);
  bump(facts.inputs, `${kind}|${record.stepKey}`);
  if (kind === 'strategicTurn') {
    memory.carriersStep = record.stepKey;
    memory.carriers = new Set(tableRows(record.payload, 'unit_transport_assignments').map((row) => String(row.naval_unit_id)));
  }
  if (kind === 'tacticalBeat') {
    const lead = asObject(body.context).leadPartyId;
    facts.mechanics.add(lead === null || lead === undefined ? 'humanBattle' : 'aiOnlyBattle');
  }
}

/**
 * Takes the facts of one history record.
 *
 * Purpose: One switch over the record types the checks care about.
 * When to use: For each record, in file order.
 * Expected outcome: `facts` and `memory` are updated. Other record types are ignored.
 * Exceptions: None.
 */
function absorbRecord(facts: RecordingFacts, memory: ScanMemory, record: MatchRecord): void {
  if (record.kind === 'frame') {
    absorbFrame(facts, memory, record);
    return;
  }
  const body = asObject(record.payload);
  switch (record.recordType) {
    case 'match_started':
      facts.fullDetail = body.fullDetail === true;
      facts.firstRecordedTurn = typeof body.firstRecordedTurn === 'number' ? body.firstRecordedTurn : null;
      return;
    case 'match_ended':
      facts.matchEnded = true;
      return;
    case 'resolution_input':
      absorbInput(facts, memory, record);
      return;
    case 'random_draws':
      bump(facts.draws, `${String(body.kind)}|${record.stepKey}`);
      if (body.kind === 'newGame') facts.newGameDraws = true;
      return;
    case 'strategic_resolution':
      facts.strategicResolutionSteps.add(record.stepKey);
      absorbResolutionEvidence(facts, memory, record);
      return;
    case 'tactical_resolution':
      facts.tacticalResolutionSteps.add(record.stepKey);
      addTo(facts.battlesByTurn, `s${record.turnNumber}`, record.battleId);
      absorbResolutionEvidence(facts, memory, record);
      return;
    case 'seat_view':
      addTo(facts.seatViews, record.stepKey, String(body.seatId));
      return;
    case 'consultation':
      if (typeof body.modelCalls === 'number' && body.modelCalls > 0) bump(facts.consultations, `${record.stepKey}|${String(body.seatId)}|${String(body.stage)}`);
      return;
    case 'consultation_exchange':
      bump(facts.exchanges, `${record.stepKey}|${String(body.seatId)}|${String(body.stage)}`);
      return;
    case 'agreement_recorded':
      facts.mechanics.add('agreements');
      return;
    case 'message_sent':
      facts.mechanics.add('messages');
      return;
    default:
  }
}

/**
 * Reads one recording file and keeps only its facts.
 *
 * Purpose: See the module comment.
 * When to use: Once per file, one file at a time.
 * Expected outcome: The facts of the file.
 * Exceptions: Rejects when the file cannot be read, is cut off, or is not a recording this build reads.
 */
export async function collectRecordingFacts(filePath: string): Promise<RecordingFacts> {
  logDebug('recordingCoverageFacts collectRecordingFacts', { file: filePath.split(/[\\/]/).at(-1) });
  const facts: RecordingFacts = {
    filePath,
    matchId: '',
    mapId: null,
    sideCount: 0,
    fullDetail: false,
    firstRecordedTurn: null,
    matchEnded: false,
    newGameDraws: false,
    inputs: new Map(),
    draws: new Map(),
    strategicResolutionSteps: new Set(),
    tacticalResolutionSteps: new Set(),
    battlesByTurn: new Map(),
    requiredViews: new Map(),
    seatViews: new Map(),
    consultations: new Map(),
    exchanges: new Map(),
    mechanics: new Set(),
  };
  const memory: ScanMemory = { embarkedAt: new Map(), carriersStep: '', carriers: new Set() };
  await visitRecordingFile(filePath, {
    header: (header) => { facts.matchId = header.matchId; },
    record: (record) => absorbRecord(facts, memory, record),
  });
  return facts;
}
