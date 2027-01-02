#!/usr/bin/env node
// `hatchlock check` for people, Git hooks and CI. Reads Git objects only: no
// dependencies, no network, no compilers.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { reviewStaged, incomplete } from './review.mjs';

const help = `HatchLock finds code that hides an error instead of fixing it.

Usage
  npx hatchlock check                 Check staged changes
  npx hatchlock check --base main     Check what this branch added since main
  npx hatchlock                       Start the MCP server (your editor does this)

Options
  --base <ref>   Compare HEAD with the point where it left <ref>
  --strict       Also fail on lines with "hatchlock-allow: <reason>" and on deleted test files
  --json         Print the result as JSON
  -v, --version  Print the version
  -h, --help     Print this help

Exit codes: 0 nothing new, 1 new suppressions, 2 the check could not run.
Only new lines count. Keep one on purpose with "hatchlock-allow: <reason>" on that line.`;

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
// GitHub workflow commands: escape values so a file name cannot start a new command.
const escapeData = s => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escapeProperty = s => escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
// File names and source lines come from the repository. Never let them drive the terminal.
const printable = s => s.replace(/\p{Cc}/gu, '?');

export const isCommand = arg => ['check', 'help', '-h', '--help', '-v', '--version'].includes(arg);

// Returns the exit code.
export function main(args, cwd = process.cwd()) {
  let values, positionals;
  try {
    ({ values, positionals } = parseArgs({ args, allowPositionals: true, options: {
      base: { type: 'string' }, strict: { type: 'boolean' }, json: { type: 'boolean' },
      version: { type: 'boolean', short: 'v' }, help: { type: 'boolean', short: 'h' },
    } }));
    if (values.base === '') throw new Error('--base needs a branch or commit');
    if (positionals.length > 1 || !['check', 'help', undefined].includes(positionals[0])) throw new Error(`Unknown command: ${positionals.join(' ')}`);
  } catch (error) {
    console.error(`${printable(error.message)}\n\n${help}`);
    return 2;
  }
  if (values.version) {
    console.log(JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version);
    return 0;
  }
  if (values.help || positionals[0] !== 'check') {
    console.log(help);
    return 0;
  }

  let report;
  try {
    report = reviewStaged(cwd, { base: values.base, source: !values.json });
  } catch {
    console.error(incomplete);
    return 2;
  }
  const failing = report.findings.filter(f => values.strict || f.kind === 'suppression');
  // Findings are capped at 50 but counted in full, so a capped report always fails.
  const failed = failing.length > 0 || report.count > report.findings.length || (values.strict && report.deletedTests.length > 0);
  if (values.json) {
    console.log(JSON.stringify(report));
    return failed ? 1 : 0;
  }

  for (const { path, line, kind, text } of report.findings) {
    const note = kind === 'exception' ? 'allowed: ' : '';
    console.log(`${printable(path)}:${line}\n  ${note}${printable(text).slice(0, 160)}`);
    if (process.env.GITHUB_ACTIONS === 'true') {
      const level = failing.some(f => f.path === path && f.line === line) ? 'error' : 'notice';
      console.log(`::${level} file=${escapeProperty(path)},line=${line},title=HatchLock::${escapeData(level === 'error'
        ? 'This line hides an error. Fix the cause, or add "hatchlock-allow: <reason>" to keep it.' : 'Kept on purpose with hatchlock-allow.')}`);
    }
  }
  if (report.count > report.findings.length) console.log(`and ${report.count - report.findings.length} more`);
  for (const path of report.deletedTests) {
    console.log(`${printable(path)}\n  deleted test file`);
    if (process.env.GITHUB_ACTIONS === 'true') console.log(`::${values.strict ? 'error' : 'notice'} file=${escapeProperty(path)},title=HatchLock::This change deletes a test file.`);
  }
  const scope = values.base ? `since ${printable(values.base)}` : 'staged';
  if (report.unstaged) console.log(`Nothing is staged. ${plural(report.unstaged, 'changed file')} ${report.unstaged === 1 ? 'is' : 'are'} not staged and ${report.unstaged === 1 ? 'was' : 'were'} not checked.\nRun "git add" first, or compare a branch with "npx hatchlock check --base main".`);
  else if (report.checked === 0) console.log(`No supported source files changed (${scope}).`);
  else console.log(`${report.findings.length ? '\n' : ''}${plural(report.count, 'new suppression')} in ${plural(report.checked, 'file')} (${scope}).`);
  if (failed) console.log('Fix the cause, or keep a line on purpose with "hatchlock-allow: <reason>".');
  return failed ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
