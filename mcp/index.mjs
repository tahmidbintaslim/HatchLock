#!/usr/bin/env node
// HatchLock as a local MCP server (stdio). Wraps the plugin's bash checks so any
// MCP client can call them. Runs your own compilers; HatchLock itself makes no network calls.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { loadSkills } from '@modelcontextprotocol/server/ext/skills/node';
import { reviewStaged, incomplete } from './review.mjs';
import { isCommand, main } from './cli.mjs';
import * as z from 'zod';

// A person or CI job. MCP clients start the server without arguments.
if (isCommand(process.argv[2])) process.exit(main(process.argv.slice(2)));
if (process.stdin.isTTY) console.error('HatchLock MCP server: waiting for an MCP client on stdin. To check code yourself, run: npx hatchlock check');

const here = dirname(fileURLToPath(import.meta.url));
// setup.mjs is source-only. npm pack leaves ignored copies in mcp/ that
// can be older than the checkout. Installed packages use only bundled files.
const root = existsSync(join(here, 'setup.mjs')) ? dirname(here) : here;
const SCRIPTS = join(root, 'scripts');
const SKILLS = join(root, 'skills');
const VERSION = '1.4.1';

// Run one HatchLock script with a hook-style JSON payload on stdin.
function run(script, payload, projectDir, args = []) {
  // Hooks deliberately skip checks without jq. An MCP caller needs to know
  // that no check ran. The doctor command does not use jq.
  if (script !== 'lsp-doctor.sh' && spawnSync('jq', ['--version'], { stdio: 'ignore', timeout: 5000 }).status !== 0) {
    return null;
  }
  const res = spawnSync('bash', [join(SCRIPTS, script), ...args], {
    input: JSON.stringify(payload),
    cwd: projectDir,
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
    encoding: 'utf8',
    timeout: 300_000,
  });
  // A completed check exits 0 (clear or skipped) or 2 (finding).
  if (res.error || (res.status !== 0 && res.status !== 2)) return null;
  return { code: res.status, out: (res.stdout || '').trim(), err: (res.stderr || '').trim() };
}

const projectOf = (dir) => resolve(dir || process.cwd());
const text = (t) => [{ type: 'text', text: t }];
const checkFailed = () => ({
  isError: true,
  content: text('HatchLock could not complete the check. Verify the project directory and ensure bash and jq are on the MCP server PATH. Restart the server and retry.'),
});
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
// Compilers can run code from the project (build scripts, node_modules/.bin/tsc) and
// download its packages, so clients must not treat these tools as safe to run unasked.
const runsProject = { ...readOnly, readOnlyHint: false, openWorldHint: true };
const projectDirField = z.string().optional().describe('Project root. Defaults to the server working directory.');

const checkMessages = new Map([
  ['clear', 'No new type-checker suppressions.'],
  ['unsupported', 'Skipped. HatchLock has no suppression rules for this file type.'],
  ['disabled', 'Skipped. Suppression checks for this language are disabled.'],
]);

const server = new McpServer({ name: 'hatchlock', version: VERSION });

server.registerTool(
  'review_staged',
  {
    title: 'Review staged changes before committing',
    description: 'Inspect the Git index for new suppression lines, including inline exceptions. Returns up to 50 locations without source text, and the test files the change deletes. Fix new suppressions and ask the reviewer about exceptions and deleted tests. Unstaged and untracked work is excluded; `unstaged` counts it when nothing is staged.',
    inputSchema: z.object({ project_dir: projectDirField }),
    outputSchema: z.object({
      checked: z.number(), skipped: z.number(), count: z.number(),
      findings: z.array(z.object({ path: z.string(), line: z.number(), kind: z.enum(['suppression', 'exception']) })),
      deletedTests: z.array(z.string()), unstaged: z.number().optional(),
    }),
    annotations: readOnly,
  },
  async ({ project_dir }) => {
    try {
      const report = reviewStaged(projectOf(project_dir));
      return { content: text(JSON.stringify(report)), structuredContent: report };
    } catch {
      return { isError: true, content: text(incomplete) };
    }
  },
);

server.registerTool(
  'check_suppressions',
  {
    title: 'Check for type-checker escape hatches',
    description:
      'Call BEFORE writing or editing a file. Reports new lines in the proposed text that hide an error: @ts-ignore, as any, ' +
      'eslint-disable, # type: ignore, # noqa, #[allow(...)], //nolint, @SuppressWarnings and their equivalents in 17 languages, plus skipped tests. ' +
      'If blocked, fix the cause instead of writing the suppression. Only clear means the check ran without blocking. ' +
      'Report unsupported or disabled as skipped.',
    inputSchema: z.object({
      path: z.string().describe('File that will be written (its extension picks the language).'),
      new_text: z.string().describe('The new file content, or the replacement text for an edit.'),
      old_text: z.string().optional().describe('Pass the replaced text for an edit, an empty string for an insertion, or omit for a whole-file write.'),
    }),
    outputSchema: z.object({
      blocked: z.boolean(),
      status: z.enum(['blocked', 'clear', 'unsupported', 'disabled']),
    }),
    annotations: readOnly,
  },
  async ({ path, new_text, old_text }) => {
    const payload = { tool_input: { file_path: resolve(path), content: new_text, old_string: old_text } };
    const r = run('guard-escape-hatches.sh', payload, process.cwd(), ['--report-status']);
    if (!r) return checkFailed();
    const blocked = r.code === 2;
    const status = blocked ? 'blocked' : r.out;
    const message = blocked ? r.err : checkMessages.get(status);
    if (!message) return checkFailed();
    return { content: text(message), structuredContent: { blocked, status } };
  },
);

const fileMessages = new Map([
  ['passed', 'File check passed.'],
  ['missing', 'Skipped. The file is missing or is not a regular file.'],
  ['symlink', 'Skipped. Check the actual file within the project instead of a symbolic link.'],
  ['outside_project', 'Skipped. The file is outside the project.'],
  ['disabled', 'Skipped. Checks for this language are disabled.'],
  ['no_checker', 'Skipped. No per-file checker was available. Check the toolchain or run verify_project for project-level checks.'],
]);

server.registerTool(
  'verify_file',
  {
    title: 'Check one file with local tools',
    description: 'After editing a file, run a fast local syntax or type check. Only status passed confirms a successful check. Report failed with diagnostics and all other statuses as skipped.',
    inputSchema: z.object({ path: z.string().describe('File that was edited.'), project_dir: projectDirField }),
    outputSchema: z.object({
      passed: z.boolean(),
      status: z.enum(['passed', 'failed', 'missing', 'symlink', 'outside_project', 'disabled', 'no_checker']),
    }),
    annotations: runsProject,
  },
  async ({ path, project_dir }) => {
    const dir = projectOf(project_dir);
    const r = run('verify-edit.sh', { tool_input: { file_path: resolve(dir, path) } }, dir, ['--report-status']);
    if (!r) return checkFailed();
    const status = r.code === 2 ? 'failed' : r.out;
    const message = status === 'failed' ? r.err : fileMessages.get(status);
    if (!message) return checkFailed();
    // As with verify_project, skips remain non-blocking for older clients.
    return { content: text(message), structuredContent: { passed: status !== 'failed', status } };
  },
);

const projectMessages = new Map([
  ['passed', 'The project checks that ran passed.'],
  ['unchanged', 'Skipped. No changed files in this project.'],
  ['not_git', 'Skipped. The project is outside a Git working tree.'],
  ['no_checker', 'Skipped. No enabled project checker was available for the changed files.'],
]);

server.registerTool(
  'verify_project',
  {
    title: 'Run project compilers',
    description: 'Run project checks for languages with uncommitted changes. Compilers read the working tree. Only status passed confirms that checks ran and succeeded. Report unchanged, not_git or no_checker as skipped.',
    inputSchema: z.object({ project_dir: projectDirField }),
    outputSchema: z.object({
      passed: z.boolean(),
      status: z.enum(['passed', 'failed', 'unchanged', 'not_git', 'no_checker']),
    }),
    annotations: runsProject,
  },
  async ({ project_dir }) => {
    const dir = projectOf(project_dir);
    const r = run('verify-project.sh', { stop_hook_active: false }, dir, ['--report-status']);
    if (!r) return checkFailed();
    const status = r.code === 2 ? 'failed' : r.out;
    const message = status === 'failed' ? r.err : projectMessages.get(status);
    if (!message) return checkFailed();
    // Preserve the original non-blocking boolean for existing clients.
    return { content: text(message), structuredContent: { passed: status !== 'failed', status } };
  },
);

const baselineMessages = new Map([
  ['captured', 'Baseline recorded. Call compare_baseline after editing to see what the changes broke or fixed.'],
  ['no_checker', 'Skipped. No project compiler was available for the languages in this project.'],
  ['changed', 'Not recorded. Files changed while the compilers ran. Call capture_baseline again before editing.'],
  ['not_git', 'Skipped. The project is outside a Git working tree.'],
  ['disabled', 'Skipped. Baselines are turned off with HATCHLOCK_BASELINE=0.'],
]);
// Local MCP clients share one baseline per project; hooks key theirs by session.
const mcpSession = { session_id: 'mcp', source: 'startup' };

server.registerTool(
  'capture_baseline',
  {
    title: 'Record the errors that exist before editing',
    description: 'Call BEFORE the first edit of a task. Runs the project compilers (tsc, cargo check, go vet, dotnet build, swift build) and records their errors, so compare_baseline can separate errors your changes introduce from errors that were already there. HatchLock itself writes only a cache file outside the project.',
    inputSchema: z.object({ project_dir: projectDirField }),
    outputSchema: z.object({ status: z.enum(['captured', 'no_checker', 'changed', 'not_git', 'disabled']) }),
    annotations: runsProject,
  },
  async ({ project_dir }) => {
    const dir = projectOf(project_dir);
    const r = run('baseline.sh', mcpSession, dir, ['capture', '--report-status']);
    const message = r && baselineMessages.get(r.out);
    if (!message) return checkFailed();
    return { content: text(message), structuredContent: { status: r.out } };
  },
);

const diagnostic = z.object({ checker: z.string(), path: z.string(), line: z.number(), code: z.string(), message: z.string() });

server.registerTool(
  'compare_baseline',
  {
    title: 'Show what your changes broke or fixed',
    description: 'Call after editing and before reporting the task as done. Reruns the compilers recorded by capture_baseline and returns the errors your changes introduced (new), the errors they cleared (fixed) and how many were already there (still_failing). Errors listed as new did not exist before: fix them and never describe them as pre-existing.',
    inputSchema: z.object({ project_dir: projectDirField }),
    outputSchema: z.object({
      status: z.enum(['new_errors', 'no_new_errors', 'no_baseline', 'no_checker', 'not_git', 'disabled']),
      new_count: z.number(), fixed_count: z.number(), still_failing: z.number(),
      new: z.array(diagnostic), fixed: z.array(diagnostic), checkers: z.array(z.string()),
    }),
    annotations: runsProject,
  },
  async ({ project_dir }) => {
    const dir = projectOf(project_dir);
    const r = run('baseline.sh', mcpSession, dir, ['compare']);
    let report;
    try { report = JSON.parse(r?.out || ''); } catch { return checkFailed(); }
    const where = (d) => `${d.path || '(project)'}${d.line ? `:${d.line}` : ''} ${d.code ? `${d.code} ` : ''}${d.message}`;
    const summary = {
      new_errors: `${report.new_count} new error(s) introduced by these changes. Fix them before finishing:\n` + report.new.map(where).join('\n'),
      no_new_errors: `No new errors. ${report.fixed_count} fixed, ${report.still_failing} were already there before the baseline.`,
      no_baseline: 'No baseline recorded. Call capture_baseline before editing.',
      no_checker: 'Skipped. No project compiler was available.',
      not_git: 'Skipped. The project is outside a Git working tree.',
      disabled: 'Skipped. Baselines are turned off with HATCHLOCK_BASELINE=0.',
    }[report.status];
    if (!summary) return checkFailed();
    return { content: text(summary), structuredContent: report };
  },
);

server.registerTool(
  'doctor',
  {
    title: 'Show available language servers and compilers',
    description: 'Lists which compilers and language servers HatchLock can use for the languages in the project.',
    inputSchema: z.object({ project_dir: projectDirField, all: z.boolean().optional().describe('List every supported language.') }),
    annotations: readOnly,
  },
  async ({ project_dir, all }) => {
    const dir = projectOf(project_dir);
    const r = run('lsp-doctor.sh', {}, dir, all ? ['--all'] : []);
    if (!r || r.code !== 0) return { isError: true, content: text('Doctor could not run. Check the project directory and bash on the MCP server PATH.') };
    return { content: text(r.out || r.err) };
  },
);

// Serve the same SKILL.md files over MCP for clients that support the skills extension.
if (existsSync(SKILLS)) (await loadSkills(SKILLS)).attach(server);

await server.connect(new StdioServerTransport());
