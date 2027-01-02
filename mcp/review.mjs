// Review Git objects, never working-tree files or a project's compiler scripts.
// By default the index against HEAD. With `base`, what HEAD changed since it
// left that commit, for CI. `source` adds the flagged text for a local terminal.
import { execFileSync } from 'node:child_process';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchingLines, suppressionPattern } from './hosted/suppressions.js';

export function reviewStaged(cwd, { base, source = false } = {}) {
  const deadline = Date.now() + (base ? 60_000 : 15_000);
  function git(...args) {
    const timeout = deadline - Date.now();
    if (timeout <= 0) throw new Error('Review timed out');
    return execFileSync('git', ['--no-pager', '--no-replace-objects', '-c', 'core.fsmonitor=false',
      // Block fetches of missing objects in partial clones, on every Git version.
      '-c', 'protocol.allow=never', ...args], {
      cwd, timeout, maxBuffer: 2 ** 20, stdio: ['ignore', 'pipe', 'pipe'],
    });
  }
  const decode = bytes => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  // rev-parse --verify also rejects a base that looks like an option.
  const commit = ref => decode(git('rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`)).trim();
  const range = base ? [decode(git('merge-base', commit(base), 'HEAD')).trim(), 'HEAD'] : ['--cached'];
  const records = decode(git('diff', ...range, '--raw', '-z', '--no-abbrev',
    '--find-renames=100%', '--no-ext-diff', '--no-textconv', '--diff-filter=d', '--')).split('\0');
  const report = { checked: 0, skipped: 0, count: 0, findings: [], deletedTests: [] };
  // A deleted test hides failures as well as a skipped one does. Default rename
  // detection here, so a test that moved with edits is not reported.
  const names = (...args) => decode(git(...args, '-z', '--')).split('\0').filter(Boolean);
  report.deletedTests = names('diff', ...range, '--name-only', '--find-renames', '--no-ext-diff',
    '--no-textconv', '--diff-filter=D').filter(path => testFile.test(path)).slice(0, 50);
  let budget = 16 * 1024 * 1024;
  function lines(id) {
    const bytes = git('cat-file', 'blob', id);
    budget -= bytes.length;
    if (budget < 0 || bytes.includes(0)) throw new Error('Unsupported input');
    return decode(bytes).split(/\r?\n/);
  }
  for (let i = 0; i < records.length - 1;) {
    const [oldMode, mode, before, after, status] = records[i++].slice(1).split(' ');
    // Raw -z rename records have two paths. Only exact moves share a baseline.
    const previous = records[i++];
    const path = status === 'R100' ? records[i++] : previous;
    if (!['A', 'M', 'T', 'R100'].includes(status)) throw new Error('Incomplete Git index');
    const pattern = suppressionPattern(path);
    if (!mode.startsWith('100') || !pattern) {
      report.skipped++;
      continue;
    }
    if (++report.checked > 2000) throw new Error('Too many files');
    // Read even an unchanged blob so size, binary and UTF-8 checks still apply.
    const proposed = lines(after);
    if (status === 'R100' && before === after && oldMode.startsWith('100') &&
        extname(previous) === extname(path) && suppressionPattern(previous) === pattern) continue;
    // Consume old occurrences individually. Moving a line is fine, copying it is new.
    const existing = new Map();
    if (status !== 'R100' && oldMode.startsWith('100')) {
      const old = lines(before);
      for (const index of matchingLines(old, pattern)) {
        existing.set(old[index], (existing.get(old[index]) ?? 0) + 1);
      }
    }
    for (const index of matchingLines(proposed, pattern)) {
      const line = proposed[index];
      if (existing.get(line)) {
        existing.set(line, existing.get(line) - 1);
        continue;
      }
      report.count++;
      if (report.findings.length < 50) {
        const kind = /hatchlock-allow:\s*\S/.test(line) ? 'exception' : 'suppression';
        report.findings.push({ path, line: index + 1, kind, ...(source && { text: line.trim() }) });
      }
    }
  }
  // Staged-only is easy to miss on a first run: count what was left out.
  if (!base && report.checked === 0) report.unstaged = names('ls-files', '--modified', '--others', '--exclude-standard').length;
  return report;
}

const testFile = /(?:^|\/)(?:__tests__|tests?|spec)\/|(?:^|\/)test_[^/]*\.py$|[._-](?:test|spec)\.[^/.]+$|_test\.[^/.]+$|Tests?\.(?:java|kt|cs|swift)$/u;

export const incomplete = 'Review incomplete. Check the repository, the base commit, merge conflicts, UTF-8 encoding and size limits.';

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = reviewStaged(process.cwd());
    console.log(JSON.stringify(result));
    process.exitCode = result.count ? 1 : 0;
  } catch {
    console.error(incomplete);
    process.exitCode = 2;
  }
}
