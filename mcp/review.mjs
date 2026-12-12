// Review Git objects, never working-tree files or a project's compiler scripts.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { suppressionPattern } from './hosted/suppressions.js';

export function reviewStaged(cwd) {
  const deadline = Date.now() + 15000;
  function git(...args) {
    const timeout = deadline - Date.now();
    if (timeout <= 0) throw new Error('Review timed out');
    return execFileSync('git', ['--no-pager', '--no-lazy-fetch', '--no-replace-objects', ...args], {
      cwd, timeout, maxBuffer: 2 ** 20, stdio: ['ignore', 'pipe', 'pipe'],
    });
  }
  const decode = bytes => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const records = decode(git('diff', '--cached', '--raw', '-z', '--no-abbrev',
    '--no-renames', '--no-ext-diff', '--no-textconv', '--diff-filter=d', '--')).split('\0');
  const report = { checked: 0, skipped: 0, count: 0, findings: [] };
  let budget = 16 * 1024 * 1024;
  function lines(id) {
    const bytes = git('cat-file', 'blob', id);
    budget -= bytes.length;
    if (budget < 0 || bytes.includes(0)) throw new Error('Unsupported input');
    return decode(bytes).split(/\r?\n/);
  }
  for (let i = 0; i < records.length - 1; i += 2) {
    const [oldMode, mode, before, after, status] = records[i].slice(1).split(' ');
    const path = records[i + 1];
    if (!['A', 'M', 'T'].includes(status)) throw new Error('Incomplete Git index');
    const pattern = suppressionPattern(path);
    if (!mode.startsWith('100') || !pattern) {
      report.skipped++;
      continue;
    }
    if (++report.checked > 100) throw new Error('Too many files');
    // Consume old occurrences individually. Moving a line is fine, copying it is new.
    const existing = new Map();
    if (oldMode.startsWith('100')) {
      for (const line of lines(before)) {
        if (pattern.test(line)) existing.set(line, (existing.get(line) ?? 0) + 1);
      }
    }
    for (const [index, line] of lines(after).entries()) {
      if (!pattern.test(line)) continue;
      if (existing.get(line)) {
        existing.set(line, existing.get(line) - 1);
        continue;
      }
      report.count++;
      if (report.findings.length < 50) {
        const kind = /hatchlock-allow:\s*\S/.test(line) ? 'exception' : 'suppression';
        report.findings.push({ path, line: index + 1, kind });
      }
    }
  }
  return report;
}

export const incomplete = 'Review incomplete. Check the Git repository, conflicts, UTF-8 encoding and size limits.';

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
