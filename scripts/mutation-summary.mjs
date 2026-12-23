// Prints the mutation score from Stryker's JSON report as a markdown line (checks.yml adds it to the run summary).
// Prints nothing when there's no report, e.g. Stryker failed to start.
import { existsSync, readFileSync } from 'node:fs';

const file = process.argv[2] ?? 'reports/mutation/mutation.json';
if (existsSync(file)) {
  const report = JSON.parse(readFileSync(file, 'utf-8'));
  let killed = 0;
  let total = 0;
  for (const { mutants } of Object.values(report.files)) {
    for (const { status } of mutants) {
      if (['CompileError', 'RuntimeError', 'Ignored'].includes(status)) continue;
      total += 1;
      if (status === 'Killed' || status === 'Timeout') killed += 1;
    }
  }
  const score = total ? ((100 * killed) / total).toFixed(1) : 'n/a';
  console.log(`## Mutation score: ${score}% (${killed}/${total} mutants killed)`);
}
