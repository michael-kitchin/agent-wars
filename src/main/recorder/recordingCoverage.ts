/**
 * Judges recordings against the coverage the Godot port needs.
 *
 * Purpose: The user plays the reference matches, and this module says whether each recording is complete and whether the set covers every mechanic.
 * When to use: `npm run recording:coverage`, through `checkRecordingCoverage`, after `collectRecordingFacts` has read each file.
 * Expected outcome: A file that fails any completeness check is rejected with its reasons, and its mechanics do not count. The set passes when every file is complete and every requirement has evidence.
 * Exceptions: None.
 */

import { logDebug, logError } from '../logger';
import { collectRecordingFacts, type MechanicKey, type RecordingFacts } from './recordingCoverageFacts';

/**
 * The verdict for one file.
 *
 * Purpose: The report lists each file with its reasons.
 * When to use: `CoverageReport.files`.
 * Expected outcome: Reasons are empty only for an accepted file.
 * Exceptions: None.
 */
export interface FileVerdict {
  /**
   * The path that was checked.
   *
   * Contract: As passed on the command line.
   * When to use: The report line.
   * Expected outcome: The label.
   * Exceptions: None.
   */
  readonly filePath: string;
  /**
   * Why the file was rejected.
   *
   * Contract: One sentence per failed check, naming the step where it helps. Empty when the file is complete.
   * When to use: The report, and deciding whether its mechanics count.
   * Expected outcome: A list of reasons.
   * Exceptions: None.
   */
  readonly reasons: readonly string[];
}

/**
 * A file that could not be read.
 *
 * Purpose: The report says why, so a cut-off file and one from a newer build can be told apart.
 * When to use: `checkRecordingCoverage` collects these for `buildCoverageReport`.
 * Expected outcome: The file is listed as rejected.
 * Exceptions: None.
 */
export interface UnreadableFile {
  /**
   * The path that was tried.
   *
   * Contract: As passed on the command line.
   * When to use: The report line.
   * Expected outcome: The label.
   * Exceptions: None.
   */
  readonly filePath: string;
  /**
   * What the reader reported.
   *
   * Contract: The error's message.
   * When to use: The reason printed under the file.
   * Expected outcome: One short text.
   * Exceptions: None.
   */
  readonly cause: string;
}

/**
 * One requirement of the set and whether it was met.
 *
 * Purpose: The report shows what is still missing.
 * When to use: `CoverageReport.requirements`.
 * Expected outcome: Each requirement is listed once.
 * Exceptions: None.
 */
export interface RequirementVerdict {
  /**
   * The requirement in words.
   *
   * Contract: A short phrase.
   * When to use: The report line.
   * Expected outcome: The label.
   * Exceptions: None.
   */
  readonly label: string;
  /**
   * Whether an accepted file showed it.
   *
   * Contract: Rejected files never count.
   * When to use: The pass decision.
   * Expected outcome: A boolean.
   * Exceptions: None.
   */
  readonly met: boolean;
}

/**
 * The full outcome of one check.
 *
 * Purpose: One value feeds the printed report and the exit code.
 * When to use: `buildCoverageReport` returns it.
 * Expected outcome: `passed` is true only when every file is complete and every requirement is met.
 * Exceptions: None.
 */
export interface CoverageReport {
  /**
   * One verdict per file passed in.
   *
   * Contract: In the order given.
   * When to use: The report.
   * Expected outcome: A list.
   * Exceptions: None.
   */
  readonly files: readonly FileVerdict[];
  /**
   * One verdict per requirement.
   *
   * Contract: In a fixed order.
   * When to use: The report.
   * Expected outcome: A list.
   * Exceptions: None.
   */
  readonly requirements: readonly RequirementVerdict[];
  /**
   * Whether the set is enough.
   *
   * Contract: True only with no rejected file and no unmet requirement.
   * When to use: The exit code.
   * Expected outcome: A boolean.
   * Exceptions: None.
   */
  readonly passed: boolean;
}

/**
 * Keeps a list of reasons short.
 *
 * Purpose: A recording with hundreds of turns missing one event must not print hundreds of lines.
 * When to use: Each per-step check.
 * Expected outcome: The first five labels, then a count of the rest.
 * Exceptions: None.
 */
function summarizeMisses(prefix: string, misses: readonly string[]): string[] {
  if (misses.length === 0) return [];
  const shown = misses.slice(0, 5).join(', ');
  const rest = misses.length > 5 ? ` and ${misses.length - 5} more` : '';
  return [`${prefix}: ${shown}${rest}.`];
}

/**
 * Whether a step has an input or draws event of one kind.
 *
 * Purpose: Most per-step checks ask this.
 * When to use: The completeness checks.
 * Expected outcome: True when at least one event of that kind is counted at that step.
 * Exceptions: None.
 */
function has(counts: ReadonlyMap<string, number>, kind: string, step: string): boolean {
  return (counts.get(`${kind}|${step}`) ?? 0) > 0;
}

/**
 * Lists the steps that are missing something.
 *
 * Purpose: The turn, melee, and beat checks share this loop.
 * When to use: The completeness checks.
 * Expected outcome: The steps for which `ok` is false, in the order given.
 * Exceptions: None.
 */
function stepsMissing(steps: Iterable<string>, ok: (step: string) => boolean): string[] {
  return [...steps].filter((step) => !ok(step));
}

/**
 * Checks one file for completeness.
 *
 * Purpose: Every turn and battle beat must hold its input, draws, views, and exchanges, or the port cannot replay it.
 * When to use: Once per file, after it has been read.
 * Expected outcome: The reasons the file is rejected, or an empty list. A file recorded without full detail gets one reason and no other check.
 * Exceptions: None.
 */
export function completenessReasons(facts: RecordingFacts): string[] {
  if (!facts.fullDetail) return ['Recorded without full detail.'];
  const reasons: string[] = [];
  if (facts.firstRecordedTurn !== 1) reasons.push('The recording does not start at turn 1.');
  if (!facts.newGameDraws) reasons.push('The new-match draws are missing.');
  if (!facts.matchEnded) reasons.push('The match has no end event.');
  const turns = stepsMissing(facts.strategicResolutionSteps, (step) =>
    has(facts.inputs, 'orderGathering', step) && has(facts.inputs, 'strategicTurn', step) && has(facts.draws, 'strategicTurn', step));
  reasons.push(...summarizeMisses('Turns missing a gathering input, a turn input, or turn draws', turns));
  const melee = stepsMissing(
    [...facts.inputs.keys()].filter((key) => key.startsWith('meleeDecision|')).map((key) => key.slice('meleeDecision|'.length)),
    (step) => has(facts.draws, 'meleeDecision', step)
  );
  reasons.push(...summarizeMisses('Melee decisions missing draws', melee));
  const starts = stepsMissing(facts.battlesByTurn.keys(), (turn) => {
    const battles = facts.battlesByTurn.get(turn)?.size ?? 0;
    return (facts.inputs.get(`battleStart|${turn}`) ?? 0) >= battles && (facts.draws.get(`battleStart|${turn}`) ?? 0) >= battles;
  });
  reasons.push(...summarizeMisses('Turns with more battles than recorded battle starts', starts));
  const beats = stepsMissing(facts.tacticalResolutionSteps, (step) => has(facts.inputs, 'tacticalBeat', step) && has(facts.draws, 'tacticalBeat', step));
  reasons.push(...summarizeMisses('Battle beats missing an input or draws', beats));
  const views = [...facts.requiredViews].filter(([step, seats]) => [...seats].some((seatId) => !facts.seatViews.get(step)?.has(seatId))).map(([step]) => step);
  reasons.push(...summarizeMisses('Frames missing a commander view', views));
  const exchanges = [...facts.consultations].filter(([key, count]) => (facts.exchanges.get(key) ?? 0) < count).map(([key]) => key.replace(/\|/g, ' '));
  reasons.push(...summarizeMisses('Consultations missing their requests and replies (step, seat, stage)', exchanges));
  return reasons;
}

/**
 * The mechanics requirements, in report order.
 *
 * Purpose: One table names each requirement and the evidence key that meets it.
 * When to use: `buildCoverageReport`.
 * Expected outcome: Twelve mechanics, each shown by a `MechanicKey`.
 * Exceptions: None.
 */
const MECHANIC_REQUIREMENTS: readonly { readonly key: MechanicKey; readonly label: string }[] = [
  { key: 'sealift', label: 'Sealift: a land unit carried by a naval unit and landed on another hex' },
  { key: 'airlift', label: 'Airlift: infantry dropped from the air, or carried by an air unit that ferried' },
  { key: 'missiles', label: 'Missiles: a launch' },
  { key: 'airStrikeUrban', label: 'Air strike on an urban hex' },
  { key: 'airStrikeAirport', label: 'Air strike on an airport' },
  { key: 'airStrikeSeaport', label: 'Air strike on a seaport' },
  { key: 'fortifications', label: 'Fortifications: a report' },
  { key: 'mercenaries', label: 'Mercenaries: a hired unit' },
  { key: 'agreements', label: 'Agreements: one recorded' },
  { key: 'messages', label: 'Messages: one sent' },
  { key: 'humanBattle', label: 'A battle the player fought' },
  { key: 'aiOnlyBattle', label: 'An AI-only battle' },
];

/**
 * Checks the map requirements across the accepted files.
 *
 * Purpose: The set needs one global match and two regional matches on different maps, each with three or more sides. One match passed twice counts once.
 * When to use: `buildCoverageReport`.
 * Expected outcome: The three map requirements, in report order.
 * Exceptions: None.
 */
function mapRequirements(accepted: readonly RecordingFacts[]): RequirementVerdict[] {
  const byMatch = new Map<string, RecordingFacts>();
  for (const facts of accepted) if (facts.sideCount >= 3 && !byMatch.has(facts.matchId || facts.filePath)) byMatch.set(facts.matchId || facts.filePath, facts);
  const maps = [...byMatch.values()].map((facts) => facts.mapId);
  const regional = new Set(maps.filter((mapId) => mapId !== null && mapId !== 'global'));
  return [
    { label: 'One global match with three or more sides', met: maps.includes('global') },
    { label: 'Two regional matches on different maps, each with three or more sides', met: regional.size >= 2 },
  ];
}

/**
 * Judges the files that were read.
 *
 * Purpose: See the module comment.
 * When to use: After every file has been read.
 * Expected outcome: Verdicts for every file and requirement, and the overall result. A file that could not be read arrives in `unreadable` and counts as rejected.
 * Exceptions: None.
 */
export function buildCoverageReport(files: readonly RecordingFacts[], unreadable: readonly UnreadableFile[] = []): CoverageReport {
  logDebug('recordingCoverage buildCoverageReport', { fileCount: files.length, unreadableCount: unreadable.length });
  const verdicts: FileVerdict[] = files.map((facts) => ({ filePath: facts.filePath, reasons: completenessReasons(facts) }));
  const accepted = files.filter((_, index) => verdicts[index]!.reasons.length === 0);
  const requirements: RequirementVerdict[] = [
    ...mapRequirements(accepted),
    ...MECHANIC_REQUIREMENTS.map(({ key, label }) => ({ label, met: accepted.some((facts) => facts.mechanics.has(key)) })),
  ];
  const rejectedUnreadable: FileVerdict[] = unreadable.map(({ filePath, cause }) => ({ filePath, reasons: [`The file could not be read. ${cause}`] }));
  const all = [...verdicts, ...rejectedUnreadable];
  return {
    files: all,
    requirements,
    passed: all.every((verdict) => verdict.reasons.length === 0) && requirements.every((requirement) => requirement.met),
  };
}

/**
 * Reads each file in turn and judges the set.
 *
 * Purpose: Files are read one at a time, so memory follows the largest file's facts, not the set. A file that cannot be read is reported and the others are still checked.
 * When to use: The command line entry.
 * Expected outcome: The report.
 * Exceptions: None.
 */
export async function checkRecordingCoverage(filePaths: readonly string[]): Promise<CoverageReport> {
  logDebug('recordingCoverage checkRecordingCoverage', { fileCount: filePaths.length });
  const read: RecordingFacts[] = [];
  const unreadable: UnreadableFile[] = [];
  for (const filePath of filePaths) {
    try {
      read.push(await collectRecordingFacts(filePath));
    } catch (err) {
      logError('recordingCoverage could not read a recording', { filePath, err });
      unreadable.push({ filePath, cause: err instanceof Error ? err.message : String(err) });
    }
  }
  return buildCoverageReport(read, unreadable);
}

/**
 * Prints a report as text.
 *
 * Purpose: The command writes this to stdout.
 * When to use: After `checkRecordingCoverage`.
 * Expected outcome: Each file with its reasons, each requirement as met or missing, and a closing line.
 * Exceptions: None.
 */
export function formatCoverageReport(report: CoverageReport): string {
  const lines: string[] = ['Files'];
  for (const file of report.files) {
    lines.push(file.reasons.length === 0 ? `  complete  ${file.filePath}` : `  REJECTED  ${file.filePath}`);
    for (const reason of file.reasons) lines.push(`            ${reason}`);
  }
  lines.push('', 'Requirements');
  for (const requirement of report.requirements) lines.push(`  ${requirement.met ? 'met    ' : 'MISSING'}  ${requirement.label}`);
  lines.push('', report.passed ? 'The recordings are complete and cover every requirement.' : 'The recordings are not enough yet.');
  return `${lines.join('\n')}\n`;
}
