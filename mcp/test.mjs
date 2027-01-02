// End-to-end: a real MCP client starts the server over stdio and calls each tool.
import { execFileSync, spawnSync } from 'node:child_process';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, symlinkSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const source = dirname(fileURLToPath(import.meta.url));
const install = process.env.HATCHLOCK_TEST_INSTALL;
const here = install ? join(install, 'node_modules', 'hatchlock') : source;
const project = mkdtempSync(join(tmpdir(), 'hatchlock-mcp-'));
let client;

const call = async (name, args) => {
  const res = await client.callTool({ name, arguments: args });
  return { text: res.content.map((c) => c.text).join('\n'), data: res.structuredContent };
};

before(async () => {
  client = new Client({ name: 'hatchlock-test', version: '0.0.0' });
  const server = install
    ? { command: join(install, 'node_modules', '.bin', 'hatchlock') }
    : { command: process.execPath, args: [join(here, 'index.mjs')] };
  await client.connect(new StdioClientTransport({ ...server, cwd: project }));
});
after(async () => {
  await client?.close();
  rmSync(project, { recursive: true, force: true });
});

test('source setup prints tested JSON and leaves the caller project alone', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'hatchlock caller-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const config = join(cwd, '.cursor', 'mcp.json');
  mkdirSync(join(cwd, '.cursor'));
  writeFileSync(config, '{"mcpServers":{"existing":{}}}');
  const run = PATH => spawnSync(process.execPath, [join(source, 'setup.mjs')], {
    cwd, encoding: 'utf8', timeout: 30000,
    env: { PATH, HOME: cwd, TMPDIR: cwd, GIT_DIR: join(cwd, 'do-not-use'), GIT_INDEX_FILE: join(cwd, 'index') },
  });
  const ok = run(process.env.PATH);
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout), {
    mcpServers: { hatchlock: { command: process.execPath, args: [join(source, 'index.mjs')] } },
  });
  const missing = run(cwd);
  assert.equal(missing.status, 1);
  assert.equal(missing.stdout, '');
  assert.match(missing.stderr, /Git/);
  assert.equal(readFileSync(config, 'utf8'), '{"mcpServers":{"existing":{}}}');
  assert.deepEqual(readdirSync(cwd), ['.cursor']);
});

test('lists the seven tools; those that run project programs are not marked read-only', async () => {
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  assert.deepEqual(names, ['capture_baseline', 'check_suppressions', 'compare_baseline', 'doctor', 'review_staged', 'verify_file', 'verify_project']);
  // Clients may run read-only tools without asking, and a compiler can run code from the project.
  const runsProject = ['capture_baseline', 'compare_baseline', 'verify_file', 'verify_project'];
  for (const t of tools) {
    assert.equal(t.annotations?.readOnlyHint, !runsProject.includes(t.name), `${t.name} read-only hint`);
    assert.equal(t.annotations?.destructiveHint, false, `${t.name} must not be destructive`);
  }
});

test('reports the local package version and serves all six skill files', async () => {
  const manifest = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
  assert.equal(client.getServerVersion().version, manifest.version);
  const names = ['architect', 'clean', 'doctor', 'optimize', 'review-staged', 'tight-diff'];
  const { resources } = await client.listResources();
  assert.deepEqual(resources.map(r => r.uri).sort(), names.map(name => `skill://${name}/SKILL.md`));
  for (const name of names) {
    const uri = `skill://${name}/SKILL.md`;
    const { contents } = await client.readResource({ uri });
    assert.equal(contents.length, 1);
    assert.equal(contents[0].text, readFileSync(join(source, '..', 'skills', name, 'SKILL.md'), 'utf8'), uri);
  }
});

for (const missing of ['bash', 'jq']) {
  test(`local checks report an error when ${missing} is missing from the editor PATH`, async (t) => {
    const bin = mkdtempSync(join(tmpdir(), 'hatchlock-path-'));
    t.after(() => rmSync(bin, { recursive: true, force: true }));
    for (const command of ['bash', 'jq', 'cat', 'dirname']) {
      if (command === missing) continue;
      const path = execFileSync('sh', ['-c', 'command -v "$1"', 'sh', command], { encoding: 'utf8' });
      symlinkSync(path.trim(), join(bin, command));
    }
    const isolated = new Client({ name: 'hatchlock-path-test', version: '0.0.0' });
    t.after(() => isolated.close());
    await isolated.connect(new StdioClientTransport({
      command: process.execPath, args: [join(here, 'index.mjs')], env: { PATH: bin },
    }));
    const path = join(project, 'sample.ts');
    writeFileSync(path, 'const x: number = 3;');
    if (missing === 'bash') {
      const result = await isolated.callTool({ name: 'doctor', arguments: { project_dir: project } });
      assert.equal(result.isError, true);
      assert.match(result.content[0].text, /bash/);
    }
    for (const [name, args] of [
      ['check_suppressions', { path, new_text: '// @ts-ignore' }],
      ['verify_file', { path, project_dir: project }],
      ['verify_project', { project_dir: project }],
    ]) {
      const result = await isolated.callTool({ name, arguments: args });
      assert.equal(result.isError, true, name + ' must report an incomplete check');
      assert.equal(result.structuredContent, undefined);
      assert.match(result.content[0].text, /PATH/);
      assert.doesNotMatch(result.content[0].text, /@ts-ignore|sample\.ts/);
    }
  });
}

test('a missing project directory cannot produce a passing project check', async () => {
  const result = await client.callTool({ name: 'verify_project', arguments: { project_dir: join(project, 'missing') } });
  assert.equal(result.isError, true);
  assert.equal(result.structuredContent, undefined);
  assert.match(result.content[0].text, /project directory/);
});

test('local checks distinguish skipped files from completed checks', async (t) => {
  const isolated = new Client({ name: 'hatchlock-status-test', version: '0.0.0' });
  t.after(() => isolated.close());
  await isolated.connect(new StdioClientTransport({
    command: process.execPath, args: [join(here, 'index.mjs')], cwd: project,
    env: { HATCHLOCK_DISABLED_LANGUAGES: 'Python' },
  }));
  for (const [path, new_text, status] of [
    ['sample.ts', '// @ts-ignore', 'blocked'],
    ['sample.ts', 'const n: number = 3;', 'clear'],
    ['sample.d.ts', 'declare const n: any;', 'unsupported'],
    ['sample.md', '// @ts-ignore', 'unsupported'],
    ['ts', '// @ts-ignore', 'unsupported'],
    ['sample.py', 'n = 3  # type: ignore', 'disabled'],
  ]) {
    const result = await isolated.callTool({ name: 'check_suppressions', arguments: { path, new_text } });
    assert.deepEqual(result.structuredContent, { blocked: status === 'blocked', status }, path);
    if (status === 'unsupported' || status === 'disabled') {
      assert.match(result.content[0].text, /Skipped/);
      assert.doesNotMatch(result.content[0].text, /No new|sample|@ts-ignore|# type/);
    }
  }
});

test('a failed pattern search cannot return clear', async (t) => {
  const bin = mkdtempSync(join(tmpdir(), 'hatchlock-grep-'));
  t.after(() => rmSync(bin, { recursive: true, force: true }));
  writeFileSync(join(bin, 'grep'), '#!/bin/sh\nexit 2\n', { mode: 0o755 });
  const isolated = new Client({ name: 'hatchlock-grep-test', version: '0.0.0' });
  t.after(() => isolated.close());
  await isolated.connect(new StdioClientTransport({
    command: process.execPath, args: [join(here, 'index.mjs')], cwd: project,
    env: { PATH: bin + ':' + process.env.PATH },
  }));
  const result = await isolated.callTool({
    name: 'check_suppressions', arguments: { path: 'sample.ts', new_text: '// @ts-ignore' },
  });
  assert.equal(result.isError, true);
  assert.equal(result.structuredContent, undefined);
});

test('check_suppressions and review_staged agree on TypeScript module files', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'hatchlock-modules-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q'], { cwd });
  for (const name of ['a.cts', 'b.mts', 'c.d.cts', 'd.d.mts']) {
    const path = join(cwd, name);
    const new_text = 'export declare const value: any;';
    const check = await call('check_suppressions', { path, new_text });
    assert.equal(check.data.blocked, !name.includes('.d.'), name);
    writeFileSync(path, new_text);
  }
  execFileSync('git', ['add', '.'], { cwd });
  const { data } = await call('review_staged', { project_dir: cwd });
  assert.equal(data.checked, 2);
  assert.equal(data.skipped, 2);
  assert.deepEqual(data.findings, ['a.cts', 'b.mts'].map(path => ({ path, line: 1, kind: 'suppression' })));
});

test('local checks agree on chained casts and preserve legacy lines', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'hatchlock-cast-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const path = join(cwd, 'user.ts');
  const old_text = 'const legacy = raw as any[];\n';
  const new_text = old_text + [
    'const user = raw as any as User;',
    'const ok = raw as anything;',
    'function parse(raw: unknown): any { return raw; }',
    'const value = raw as any | null;',
    'const item = raw as any & User;',
  ].join('\n') + '\n';
  const git = (...args) => execFileSync('git', args, { cwd });
  git('init', '-q');
  writeFileSync(path, old_text);
  git('add', 'user.ts');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base');
  const check = await call('check_suppressions', { path, old_text, new_text });
  assert.equal(check.data.blocked, true);
  assert.match(check.text, /2:const user/);
  assert.match(check.text, /4:function parse/);
  assert.match(check.text, /5:const value/);
  assert.match(check.text, /6:const item/);
  assert.doesNotMatch(check.text, /legacy|anything/);
  writeFileSync(path, new_text);
  git('add', 'user.ts');
  const review = await call('review_staged', { project_dir: cwd });
  assert.deepEqual(review.data.findings, [2, 4, 5, 6].map(line => ({ path: 'user.ts', line, kind: 'suppression' })));
});

test('check_suppressions flags a new @ts-ignore', async () => {
  const r = await call('check_suppressions', { path: join(project, 'a.ts'), new_text: '// @ts-ignore\nconst x = 1;' });
  assert.equal(r.data.blocked, true);
  assert.match(r.text, /@ts-ignore/);
});

test('check_suppressions allows a suppression that already existed', async () => {
  const r = await call('check_suppressions', {
    path: join(project, 'a.ts'),
    new_text: '// @ts-ignore legacy\nfoo(1)',
    old_text: '// @ts-ignore legacy\nfoo()',
  });
  assert.equal(r.data.blocked, false);
});

test('check_suppressions preserves one occurrence per line across LF and CRLF', async () => {
  const path = join(project, 'endings.ts');
  const directive = '// @ts-ignore legacy';
  for (const [from, to] of [['\r\n', '\n'], ['\n', '\r\n']]) {
    const old_text = [directive, 'run();', ''].join(from);
    const check = (...lines) => call('check_suppressions', { path, old_text, new_text: lines.join(to) });
    assert.equal((await check(directive, 'run(1);')).data.status, 'clear');
    const duplicate = await check(directive, 'run(1);', directive, 'run(2);');
    assert.equal(duplicate.data.blocked, true);
    assert.match(duplicate.text, /3:\/\/ @ts-ignore legacy/);
    assert.doesNotMatch(duplicate.text, /1:\/\/ @ts-ignore legacy/);
    assert.equal((await check(directive + ' changed', 'run();')).data.blocked, true);
  }
});

test('check_suppressions distinguishes an insertion from a whole-file write', async (t) => {
  const path = join(project, 'insert.ts');
  const line = '// @ts-ignore legacy\n';
  writeFileSync(path, line + 'run();\n');
  t.after(() => rmSync(path));

  const check = async (args) => (await call('check_suppressions', { path, ...args })).data.blocked;
  assert.equal(await check({ new_text: line + 'run(1);\n' }), false);
  assert.equal(await check({ old_text: '', new_text: line }), true);
  assert.equal(await check({ old_text: '', new_text: 'run(2);\n' }), false);
});

test('check_suppressions allows a hatchlock-allow line with a reason', async () => {
  const r = await call('check_suppressions', { path: join(project, 'b.py'), new_text: 'x = f()  # type: ignore  # hatchlock-allow: stub lib' });
  assert.equal(r.data.blocked, false);
});

test('verify_file reports a shell syntax error', async () => {
  const f = join(project, 'broken.sh');
  writeFileSync(f, 'if true; then\n');
  const r = await call('verify_file', { path: f, project_dir: project });
  assert.deepEqual(r.data, { passed: false, status: 'failed' });
  assert.match(r.text, /syntax error|SC\d+/);
});

test('verify_file passes a clean file', async () => {
  const f = join(project, 'ok.sh');
  writeFileSync(f, '#!/usr/bin/env bash\necho ok\n');
  const r = await call('verify_file', { path: f, project_dir: project });
  assert.deepEqual(r.data, { passed: true, status: 'passed' });
});

test('verify_file distinguishes skipped files from a successful check', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hatchlock-file-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'sample.ts'), 'const n: number = "3";\n');
  writeFileSync(join(dir, 'broken.sh'), 'if true; then\n');
  symlinkSync('broken.sh', join(dir, 'alias.sh'));
  for (const [path, status] of [
    ['missing.sh', 'missing'], ['sample.ts', 'no_checker'], ['alias.sh', 'symlink'],
  ]) {
    const r = await call('verify_file', { path, project_dir: dir });
    assert.deepEqual(r.data, { passed: true, status });
    assert.match(r.text, /Skipped/);
    assert.doesNotMatch(r.text, /passed|syntax error/);
  }
});

test('verify_project distinguishes skipped checks from a first staged change', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'hatchlock-first-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd });
  const verify = async (status) => {
    const r = await call('verify_project', { project_dir: cwd });
    assert.deepEqual(r.data, { passed: status !== 'failed', status });
    if (['not_git', 'unchanged', 'no_checker'].includes(status)) {
      assert.match(r.text, /Skipped/);
      assert.doesNotMatch(r.text, /passed/);
    }
    return r.text;
  };
  await verify('not_git');
  git('init', '-q');
  await verify('unchanged');
  writeFileSync(join(cwd, 'tsconfig.json'), '{}');
  writeFileSync(join(cwd, 'sample.ts'), 'const n: number = "3";\n');
  writeFileSync(join(cwd, '.gitignore'), 'node_modules/\n');
  git('add', '.');
  await verify('no_checker');
  const bin = join(cwd, 'node_modules', '.bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'tsc'), '#!/bin/sh\necho TS2322 >&2\nexit 2\n', { mode: 0o755 });
  assert.match(await verify('failed'), /TS2322/);
  writeFileSync(join(bin, 'tsc'), '#!/bin/sh\nexit 0\n');
  await verify('passed');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'first');
  await verify('unchanged');
});

test('compare_baseline separates new errors from ones that were already there', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'hatchlock-baseline-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd });
  assert.equal((await call('compare_baseline', { project_dir: cwd })).data.status, 'not_git');
  git('init', '-q');
  writeFileSync(join(cwd, 'tsconfig.json'), '{}');
  writeFileSync(join(cwd, '.gitignore'), 'node_modules/\ntsc-out\n');
  writeFileSync(join(cwd, 'a.ts'), 'export const a = 1;\n');
  const bin = join(cwd, 'node_modules', '.bin');
  mkdirSync(bin, { recursive: true });
  // The stub compiler prints whatever tsc-out holds and fails when it is not empty.
  writeFileSync(join(bin, 'tsc'), '#!/bin/sh\ncat tsc-out\ntest ! -s tsc-out\n', { mode: 0o755 });
  const tsc = (...lines) => writeFileSync(join(cwd, 'tsc-out'), lines.map(l => l + '\n').join(''));
  const old = 'a.ts(1,7): error TS2322: Type string is not assignable to number.';
  tsc(old);
  assert.equal((await call('compare_baseline', { project_dir: cwd })).data.status, 'no_baseline');
  const captured = await call('capture_baseline', { project_dir: cwd });
  assert.deepEqual(captured.data, { status: 'captured' });
  // The old error moved down three lines and one new error appeared.
  tsc(old.replace('(1,7)', '(4,7)'), "a.ts(9,3): error TS2304: Cannot find name 'total'.");
  const broke = await call('compare_baseline', { project_dir: cwd });
  assert.equal(broke.data.status, 'new_errors');
  assert.deepEqual(broke.data.new, [{ checker: 'tsc', path: 'a.ts', line: 9, code: 'TS2304', message: "Cannot find name 'total'." }]);
  assert.equal(broke.data.still_failing, 1);
  assert.match(broke.text, /TS2304/);
  tsc();
  const fixed = await call('compare_baseline', { project_dir: cwd });
  assert.equal(fixed.data.status, 'no_new_errors');
  assert.equal(fixed.data.fixed_count, 1);
  assert.equal(fixed.data.still_failing, 0);
});

test('doctor reports the project languages', async () => {
  mkdirSync(join(project, 'pkg'), { recursive: true });
  writeFileSync(join(project, 'pkg', 'app.py'), 'x = 1\n');
  const r = await call('doctor', { project_dir: project });
  assert.match(r.text, /pyright-lsp@claude-plugins-official/);
});

test('rejects a path outside the project for verify_file', async () => {
  const r = await call('verify_file', { path: '/etc/passwd', project_dir: project });
  assert.deepEqual(r.data, { passed: true, status: 'outside_project' });
  assert.match(r.text, /Skipped/);
});


test('review_staged distinguishes exact renames from copies and newly checked files', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'hatchlock-rename-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd });
  const review = async () => (await call('review_staged', { project_dir: cwd })).data;
  git('init', '-q');
  git('config', 'diff.renames', 'false');
  const legacy = '// @ts-ignore legacy\nrun();\n';
  writeFileSync(join(cwd, 'old file.ts'), legacy);
  writeFileSync(join(cwd, 'legacy.d.ts'), 'declare const data: any;\n');
  writeFileSync(join(cwd, 'example.txt'), '// @ts-ignore sample\n');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base');

  git('mv', 'old file.ts', 'new file.ts');
  assert.deepEqual(await review(), { checked: 1, skipped: 0, count: 0, findings: [], deletedTests: [] });
  git('mv', 'legacy.d.ts', 'runtime.ts');
  git('mv', 'example.txt', 'example.ts');
  writeFileSync(join(cwd, 'z.ts'), '// @ts-ignore added\n');
  git('add', '.');
  assert.deepEqual((await review()).findings, ['example.ts', 'runtime.ts', 'z.ts'].map(
    path => ({ path, line: 1, kind: 'suppression' }),
  ));

  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'move');
  writeFileSync(join(cwd, 'copy.ts'), legacy);
  git('add', 'copy.ts');
  assert.deepEqual((await review()).findings, [{ path: 'copy.ts', line: 1, kind: 'suppression' }]);
});

test('review_staged audits the index across languages without returning source', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'hatchlock-index-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd });
  const review = () => call('review_staged', { project_dir: cwd });
  const cli = () => spawnSync(process.execPath, [join(here, 'review.mjs')], { cwd, encoding: 'utf8' });
  const put = (name, body) => writeFileSync(join(cwd, name), body);
  git('init', '-q');
  put('a b.ts', '// @ts-ignore legacy\n');
  git('add', '.');
  assert.equal((await review()).data.count, 1);
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base');
  assert.equal(cli().status, 0);
  put('a b.ts', 'run();\n// @ts-ignore legacy\n// @ts-ignore legacy\n');
  put('b.py', 'x = f() # type: ignore # hatchlock-allow: private-reason\n');
  put('notes.md', '// @ts-ignore');
  git('add', '.');
  put('b.py', 'clean()');
  put('untracked.ts', '// @ts-ignore');
  const result = await review();
  assert.deepEqual(result.data, { checked: 2, skipped: 1, count: 2, findings: [
    { path: 'a b.ts', line: 3, kind: 'suppression' },
    { path: 'b.py', line: 1, kind: 'exception' },
  ], deletedTests: [] });
  assert.doesNotMatch(result.text, /private-reason|legacy/);
  assert.equal(cli().status, 1);
  put('a b.ts', '// @ts-ignore\n'.repeat(55));
  git('add', '.');
  const capped = await review();
  assert.equal(capped.data.count, 56);
  assert.equal(capped.data.findings.length, 50);
  put('a b.ts', Buffer.from([0, 1, 2]));
  git('add', '.');
  assert.equal(cli().status, 2);
  const error = await client.callTool({ name: 'review_staged', arguments: { project_dir: cwd } });
  assert.equal(error.isError, true);
  assert.match(error.content[0].text, /incomplete/);
});

test('direct any aliases are reported by local snippets and staged review', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'hatchlock-alias-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd });
  git('init', '-q');
  const path = join(cwd, 'user.ts');
  const old_text = 'type Legacy = any;\n';
  writeFileSync(path, old_text);
  git('add', 'user.ts');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'baseline');
  const new_text = old_text + [
    'export type User = any;',
    'type Safe = unknown;',
    'type Collection = any[];',
    'type Value = anything;',
    '// type Example = any;',
    'type UserId = string;',
  ].join('\n');
  const check = await call('check_suppressions', { path, old_text, new_text });
  assert.equal(check.data.blocked, true);
  assert.match(check.text, /2:export type User/);
  assert.match(check.text, /4:type Collection/);
  assert.doesNotMatch(check.text, /Legacy|Safe|Value|Example|UserId/);
  writeFileSync(path, new_text);
  git('add', 'user.ts');
  const review = await call('review_staged', { project_dir: cwd });
  assert.deepEqual(review.data.findings, [2, 4].map(line => ({ path: 'user.ts', line, kind: 'suppression' })));
});

test('the command checks staged changes and branches, and says what it found', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'hatchlock-cli-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], { cwd });
  const bin = install ? [join(install, 'node_modules', '.bin', 'hatchlock')] : [process.execPath, join(here, 'index.mjs')];
  const run = (args, env = {}) => spawnSync(bin[0], [...bin.slice(1), ...args], { cwd, encoding: 'utf8', timeout: 20000, env: { ...process.env, GITHUB_ACTIONS: '', ...env } });
  const { version } = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8'));

  assert.equal(run(['--version']).stdout.trim(), version);
  assert.match(run(['--help']).stdout, /check --base main/);
  assert.equal(run(['check']).status, 2, 'not a repository');
  assert.equal(run(['check', '--nope']).status, 2);

  git('init', '-q', '-b', 'main');
  writeFileSync(join(cwd, 'a.ts'), '// @ts-ignore legacy\n');
  git('add', '.'); git('commit', '-qm', 'base');
  assert.equal(run(['check']).status, 0);
  git('switch', '-qc', 'work');
  writeFileSync(join(cwd, 'a.ts'), '// @ts-ignore legacy\nconst user = raw as any;\n');
  writeFileSync(join(cwd, 'b.go'), '// nolint hatchlock-allow: generated\n');
  git('add', '.');
  const staged = run(['check']);
  assert.equal(staged.status, 1);
  assert.match(staged.stdout, /a\.ts:2\n {2}const user = raw as any;/);
  assert.match(staged.stdout, /b\.go:1\n {2}allowed: /);
  assert.doesNotMatch(staged.stdout, /legacy|::error/);
  git('commit', '-qm', 'work');
  assert.equal(run(['check']).status, 0, 'nothing is staged now');
  const ci = run(['check', '--base', 'main'], { GITHUB_ACTIONS: 'true' });
  assert.equal(ci.status, 1);
  assert.match(ci.stdout, /::error file=a\.ts,line=2,/);
  assert.match(ci.stdout, /::notice file=b\.go,line=1,/);
  assert.deepEqual(JSON.parse(run(['check', '--base=main', '--json']).stdout).findings, [
    { path: 'a.ts', line: 2, kind: 'suppression' }, { path: 'b.go', line: 1, kind: 'exception' },
  ]);
  assert.equal(run(['check', '--base', 'missing']).status, 2);
  assert.equal(run(['check', '--base=--output=/tmp/x']).status, 2);
  writeFileSync(join(cwd, 'a.ts'), '// @ts-ignore legacy\n');
  git('commit', '-qam', 'fix');
  assert.equal(run(['check', '--base', 'main']).status, 0, 'an exception with a reason passes');
  assert.equal(run(['check', '--base', 'main', '--strict']).status, 1);
});

test('the command names work that is not staged, and test files a change deletes', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'hatchlock-cli-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], { cwd });
  const bin = install ? [join(install, 'node_modules', '.bin', 'hatchlock')] : [process.execPath, join(here, 'index.mjs')];
  const run = args => spawnSync(bin[0], [...bin.slice(1), ...args], { cwd, encoding: 'utf8', timeout: 20000, env: { ...process.env, GITHUB_ACTIONS: '' } });

  git('init', '-q', '-b', 'main');
  writeFileSync(join(cwd, 'cart.ts'), 'export const total = 1;\n');
  writeFileSync(join(cwd, 'cart.test.ts'), 'import { total } from "./cart";\ntest("total", () => {\n  expect(total).toBe(1);\n});\n');
  writeFileSync(join(cwd, 'notes.txt'), 'x\n');
  git('add', '.'); git('commit', '-qm', 'base');
  assert.doesNotMatch(run(['check']).stdout, /not staged/, 'a clean tree has nothing to add');

  writeFileSync(join(cwd, 'cart.ts'), 'export const total = raw as any;\n');
  writeFileSync(join(cwd, 'new.ts'), 'try { run() } catch (e) {}\n');
  const unstaged = run(['check']);
  assert.equal(unstaged.status, 0);
  assert.match(unstaged.stdout, /Nothing is staged\. 2 changed files are not staged and were not checked\./);
  assert.match(unstaged.stdout, /git add/);

  git('add', '.');
  const staged = run(['check']);
  assert.equal(staged.status, 1);
  assert.match(staged.stdout, /new\.ts:1/);
  assert.doesNotMatch(staged.stdout, /not staged/);
  git('commit', '-qm', 'work');

  git('switch', '-qc', 'cleanup');
  git('rm', '-q', 'cart.test.ts', 'notes.txt');
  const deleted = run(['check']);
  assert.equal(deleted.status, 0, 'a deleted test is a notice unless --strict');
  assert.match(deleted.stdout, /cart\.test\.ts\n {2}deleted test file/);
  assert.doesNotMatch(deleted.stdout, /notes\.txt/);
  assert.equal(run(['check', '--strict']).status, 1);
  assert.deepEqual(JSON.parse(run(['check', '--json']).stdout).deletedTests, ['cart.test.ts']);
  git('commit', '-qm', 'cleanup');
  assert.equal(run(['check', '--base', 'main', '--strict']).status, 1);

  git('switch', '-q', 'main');
  git('mv', 'cart.test.ts', 'basket.test.ts');
  writeFileSync(join(cwd, 'basket.test.ts'), 'import { total } from "./cart";\ntest("total", () => {\n  expect(total).toBe(1);\n  expect(total).not.toBe(2);\n});\n');
  git('add', '.');
  assert.doesNotMatch(run(['check']).stdout, /deleted test file/, 'a renamed test is not a deleted one');
});
