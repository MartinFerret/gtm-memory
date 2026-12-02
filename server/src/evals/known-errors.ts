import { appendFileSync } from 'node:fs';

export interface KnownErrorRow {
  id: string;
  declared: 'open' | 'fixed';
  observed: 'open' | 'fixed';
  issue: string;
}

/**
 * What to do when a known error is not in the state its file declares.
 *
 * A replay reads committed recordings: it gives the same answer every time, so a change of state
 * comes from our code or from the case file, and the run fails until a person updates the file
 * and its issue.
 *
 * A live run asks the model again, and one answer is not a verdict: the same error was seen
 * "fixed" one night and back the next. The change is reported, as a warning on the run, and the
 * run does not fail for it.
 */
export function settleKnownErrors(
  mode: 'replay' | 'record',
  rows: KnownErrorRow[],
  report: (line: string) => void = reportOnTheRun,
): KnownErrorRow[] {
  const changes = rows.filter((row) => row.observed !== row.declared);
  if (mode === 'replay') {
    if (changes.length > 0) {
      throw new Error(changes.map((c) => `${c.id}: declared ${c.declared}, observed ${c.observed}. Update the case and ${c.issue}.`).join('\n'));
    }
    return changes;
  }
  for (const c of changes) {
    report(`${c.id}: declared ${c.declared}, observed ${c.observed} in this live run. Not a failure: check it on other runs, then update the case and ${c.issue}.`);
  }
  return changes;
}

/** A warning in the log, an annotation on a GitHub Actions run, and a line in its summary. */
function reportOnTheRun(line: string): void {
  console.warn(`known error changed state: ${line}`);
  if (process.env.GITHUB_ACTIONS) console.log(`::warning title=Known error changed state::${line}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- Known error changed state: ${line}\n`);
}
