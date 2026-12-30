// Opt-in network check. Run from a trusted checkout after npm ci in mcp/.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const guide = readFileSync(new URL('../llms-install.md', import.meta.url), 'utf8');
const { version } = JSON.parse(readFileSync(new URL('package.json', import.meta.url)));
assert.match(version, /^\d+\.\d+\.\d+$/);
const pkg = 'hatchlock@' + version;
const url = 'https://hatchlock.tahmid.space/mcp';
const other = { disabled: true, transport: { type: 'stdio', command: 'node', args: ['--version'] } };

// Check the documented commands without evaluating Markdown as shell code.
async function check(local, home) {
  const args = local ? ['--', 'npx', '-y', pkg] : ['--transport', 'http', url];
  const command = 'cline mcp install hatchlock ' + args.join(' ');
  assert.ok(guide.split(/\r?\n/).includes(command), 'Missing guide command: ' + command);
  const config = join(home, '.cline');
  const data = join(config, 'data');
  const settings = join(data, 'settings', 'cline_mcp_settings.json');
  mkdirSync(join(data, 'settings'), { recursive: true });
  writeFileSync(settings, JSON.stringify({ mcpServers: { other } }));
  const env = { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: join(home, '.config') };
  for (const key of ['PATH', 'SystemRoot', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY',
    'NODE_EXTRA_CA_CERTS', 'NODE_USE_ENV_PROXY', 'NPM_CONFIG_PROXY', 'NPM_CONFIG_HTTPS_PROXY']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  const cline = (...argv) => JSON.parse(execFileSync('cline',
    ['--config', config, '--data-dir', data, ...argv], { cwd: home, env, timeout: 30000, encoding: 'utf8' }));
  const entries = () => cline('config', '--json').mcp.filter(entry => entry.id === 'hatchlock');
  assert.equal(entries().length, 0, 'Refusing to replace an existing connection');
  const result = cline('mcp', 'install', 'hatchlock', '--yes', '--json', ...args);
  assert.equal(result.status, 'installed');
  assert.deepEqual(result.warnings, []);
  const installed = entries();
  assert.equal(installed.length, 1);
  assert.equal(installed[0].enabled, true);
  const { mcpServers } = JSON.parse(readFileSync(settings, 'utf8'));
  assert.deepEqual(mcpServers.other, other);
  const saved = mcpServers.hatchlock.transport;
  assert.deepEqual(saved, local ? { type: 'stdio', command: 'npx', args: ['-y', pkg] }
    : { type: 'streamableHttp', url });

  // Check the saved connection with an MCP client, independently of Cline's model.
  const client = new Client({ name: 'hatchlock-cline-smoke', version });
  try {
    await client.connect(local
      ? new StdioClientTransport({ command: saved.command, args: saved.args, cwd: home, env })
      : new StreamableHTTPClientTransport(new URL(saved.url)));
    const tools = (await client.listTools()).tools.map(tool => tool.name).sort();
    assert.deepEqual(tools, local ? ['capture_baseline', 'check_suppressions', 'compare_baseline', 'doctor', 'review_staged', 'verify_file', 'verify_project']
      : ['check_suppressions']);
    for (const flagged of [true, false]) {
      const clean = 'const x: number = 3;';
      const input = local ? { path: 'example.ts', new_text: flagged ? 'const x = data as any;' : clean }
        : { filename: 'example.ts', proposed: flagged ? '// @ts-ignore' : clean };
      const response = await client.callTool({ name: 'check_suppressions', arguments: input });
      assert.deepEqual(response.structuredContent, local ? { blocked: flagged }
        : { status: flagged ? 'found' : 'clear', count: Number(flagged), lines: flagged ? [1] : [] });
    }
    console.log(saved.type, tools.join(', '), '— both checks passed, existing server preserved');
  } finally {
    await client.close();
  }
}

for (const local of [false, true]) {
  const home = mkdtempSync(join(tmpdir(), 'hatchlock-cline-'));
  try {
    await check(local, home);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
