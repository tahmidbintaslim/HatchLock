import { execFileSync } from 'node:child_process';
const [base, head] = process.argv.slice(2);
if (![base, head].every(ref => /^[0-9a-f]{40}$/.test(ref))) throw Error('Expected two full commit SHAs');
const diff = execFileSync('git', ['diff', '--no-ext-diff', '--no-textconv', '--unified=0', base, head, '--',
  ':(glob)**/*.test.*', ':(glob)**/*.spec.*', ':(glob)**/test_*.py', ':(glob)**/*_test.py'],
  { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
const skip = /^\s*(?:(?:it|test|describe)\.skip\s*\(|@pytest\.mark\.skip(?:if)?\b|@unittest\.skip(?:If|Unless)?\b)/;
let file, line, count = 0;
for (const row of diff.split('\n')) {
  if (row.startsWith('diff --git ')) { line = undefined; continue; }
  if (line === undefined && row.startsWith('+++ ')) { file = row.slice(4); continue; }
  const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(row);
  if (hunk) { line = Number(hunk[1]); continue; }
  if (line === undefined) continue;
  if (row.startsWith('+')) {
    if (skip.test(row.slice(1))) { console.log(JSON.stringify({file, line, finding:'added skip directive'})); count++; }
    line++;
  } else if (row.startsWith(' ')) line++;
}
console.log(JSON.stringify({addedSkipDirectives:count}));
process.exitCode = count ? 1 : 0;
