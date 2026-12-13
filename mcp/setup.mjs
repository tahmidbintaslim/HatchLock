// Test only this checkout. Never load or overwrite an editor's MCP configuration.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const server = { command: process.execPath, args: [fileURLToPath(new URL('./index.mjs', import.meta.url))] };
const client = new Client({ name: 'hatchlock-setup', version: '1.0.0' });
const cwd = mkdtempSync(join(tmpdir(), 'hatchlock setup-'));
// Keep Git overrides, credentials and project-specific configuration out of the fixture.
const env = { PATH: process.env.PATH || '', HOME: cwd, GIT_CONFIG_NOSYSTEM: '1' };
const git = (...args) => execFileSync('git', args, { cwd, env, stdio: 'ignore', timeout: 5000 });
const call = async (name, args) => {
  const result = await client.callTool({ name, arguments: args });
  if (result.isError || !result.structuredContent) throw new Error(name);
  return result.structuredContent;
};

let step = 'Check that recent Git with --no-lazy-fetch support is on PATH.';
try {
  git('--no-lazy-fetch', 'init', '-q', '--template=');
  step = 'Check the local server and its dependencies.';
  await client.connect(new StdioClientTransport({ ...server, cwd, env }));
  const { tools } = await client.listTools();
  for (const name of ['check_suppressions', 'doctor', 'review_staged', 'verify_file', 'verify_project']) {
    if (!tools.some(tool => tool.name === name)) throw new Error(name);
  }
  step = 'Check that Bash and jq are on PATH and the local guard is available.';
  const path = join(cwd, 'sample.ts');
  const flagged = '// @ts-ignore\nconst n: number = "3";\n';
  const clean = 'const n: number = 3;\n';
  for (const [new_text, expected] of [[flagged, 'blocked'], [clean, 'clear']]) {
    const result = await call('check_suppressions', { path, old_text: '', new_text });
    if (result.status !== expected) throw new Error(expected);
  }
  step = 'Check that the local verification scripts match this checkout.';
  const project = await call('verify_project', { project_dir: cwd });
  if (project.status !== 'unchanged') throw new Error('empty project');
  const shell = join(cwd, 'sample.sh');
  writeFileSync(shell, '#!/usr/bin/env bash\necho ok\n');
  const file = await call('verify_file', { project_dir: cwd, path: shell });
  if (file.status !== 'passed') throw new Error('clean file');
  const doctor = await client.callTool({ name: 'doctor', arguments: { project_dir: cwd } });
  if (doctor.isError || !doctor.content.some(item => item.type === 'text' && item.text.includes('shell'))) {
    throw new Error('shell diagnostics');
  }
  step = 'Check that Git can stage and read files in the temporary directory.';
  writeFileSync(path, flagged);
  git('add', 'sample.ts');
  writeFileSync(path, clean);
  const before = await call('review_staged', { project_dir: cwd });
  if (before.checked !== 1 || before.count !== 1 || before.findings[0]?.line !== 1) throw new Error('staged finding');
  git('add', 'sample.ts');
  const after = await call('review_staged', { project_dir: cwd });
  if (after.checked !== 1 || after.count !== 0) throw new Error('staged fix');
  console.error('Verified all five tools in a temporary project.');
  console.error('Merge only the hatchlock entry into your editor settings. Keep existing servers.');
  console.log(JSON.stringify({ mcpServers: { hatchlock: server } }, null, 2));
} catch {
  console.error('HatchLock setup failed. ' + step);
  process.exitCode = 1;
} finally {
  try { await client.close(); } finally { rmSync(cwd, { recursive: true, force: true }); }
}
