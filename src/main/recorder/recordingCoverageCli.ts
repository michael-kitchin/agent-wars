/**
 * Checks recordings against the coverage the Godot port needs.
 *
 * Purpose: `npm run recording:coverage -- <file> [<file> ...]` reads each recording as a stream, so a long full-detail match does not need to fit in memory.
 * When to use: After `npm run build:main`, with the paths of `.agentwars-recording` files.
 * Expected outcome: The report on stdout and exit code 0 only when every file is complete and the set covers everything. With no path, one sentence on stderr and exit code 1. A file that cannot be read is listed as rejected, and the others are still checked.
 * Exceptions: None. Failures set `process.exitCode`.
 */

import { checkRecordingCoverage, formatCoverageReport } from './recordingCoverage';

/**
 * Runs the coverage command from `process.argv`.
 *
 * Purpose: The process entry stays a function so the file behaves the same when required.
 * When to use: The bottom of this file, once.
 * Expected outcome: The report, or one error sentence and exit code 1.
 * Exceptions: None.
 */
async function main(): Promise<void> {
  const filePaths = process.argv.slice(2);
  if (filePaths.length === 0) {
    process.stderr.write('Pass the path of at least one recording file.\n');
    process.exitCode = 1;
    return;
  }
  const report = await checkRecordingCoverage(filePaths);
  process.stdout.write(formatCoverageReport(report));
  process.exitCode = report.passed ? 0 : 1;
}

void main();
