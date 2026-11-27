/**
 * Agent-facing conveniences: `hook` (Claude Code PreToolUse adapter) and `list`.
 * Kept apart from commands.ts so that file stays focused on the core verbs.
 */
import { isAbsolute, relative, resolve } from 'node:path';
import { findGitRoot } from '../forecast/git.js';
import { cmdCheck, allActiveIntents, type CommandResult, type Ctx } from './commands.js';
import { openIntentStore, resolveDbPath } from '../intent/index.js';
import { formatDuration, sanitizeDisplay } from './format.js';
import { EXIT_BLOCKED, EXIT_CLEAR } from '../types.js';

/** Pull the file path out of a Claude Code tool payload (Edit, Write, MultiEdit, NotebookEdit). */
function payloadPath(raw: string): { file: string; cwd?: string } | undefined {
  try {
    const p = JSON.parse(raw) as { cwd?: unknown; tool_input?: Record<string, unknown> };
    const ti = p.tool_input ?? {};
    const file = [ti.file_path, ti.notebook_path, ti.path].find((v) => typeof v === 'string' && v !== '');
    if (typeof file !== 'string') return undefined;
    return { file, ...(typeof p.cwd === 'string' ? { cwd: p.cwd } : {}) };
  } catch {
    return undefined;
  }
}

/**
 * `ceasefire hook`: reads a Claude Code PreToolUse payload on stdin and checks the
 * file about to be edited. Advisory -> exit 0 plus additionalContext the model sees.
 * Strict (CEASEFIRE_STRICT=1) -> exit 2 with the message on stderr, which blocks the edit.
 * Anything unparseable exits 0: a hook must never break the agent.
 */
export function cmdHook(ctx: Ctx, stdin: string): CommandResult {
  const parsed = payloadPath(stdin);
  if (!parsed) return { exitCode: EXIT_CLEAR, stdout: '' };
  const cwd = parsed.cwd ?? ctx.cwd;
  const root = findGitRoot(cwd) ?? cwd;
  const abs = isAbsolute(parsed.file) ? parsed.file : resolve(cwd, parsed.file);
  const rel = relative(root, abs).replace(/\x5c/g, '/');
  if (rel === '' || rel.startsWith('..')) return { exitCode: EXIT_CLEAR, stdout: '' }; // outside the repo
  const res = cmdCheck({ cwd, json: true }, [rel]);
  let report: { verdict?: string; message?: string };
  try {
    report = JSON.parse(res.stdout) as typeof report;
  } catch {
    return { exitCode: EXIT_CLEAR, stdout: '' };
  }
  if (report.verdict === 'clear') return { exitCode: EXIT_CLEAR, stdout: '' };
  const message = report.message ?? 'ceasefire: another agent holds this file.';
  if (res.exitCode === EXIT_BLOCKED) return { exitCode: EXIT_BLOCKED - 1, stdout: '', stderr: message + '\n' };
  return {
    exitCode: EXIT_CLEAR,
    stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: message } }) + '\n',
  };
}

/** `ceasefire list`: who holds what right now. */
export function cmdList(ctx: Ctx, now: number = Date.now()): CommandResult {
  const store = openIntentStore(resolveDbPath(ctx.cwd));
  try {
    const intents = allActiveIntents(ctx.cwd, store, now);
    if (ctx.json) return { exitCode: EXIT_CLEAR, stdout: JSON.stringify({ intents }, null, 2) + '\n' };
    if (intents.length === 0) return { exitCode: EXIT_CLEAR, stdout: 'ceasefire: no active intents.\n' };
    const lines = [`ceasefire: ${intents.length} active intent(s):`];
    for (const i of intents) {
      lines.push(
        `  ${i.id.slice(0, 8)}  ${sanitizeDisplay(i.agent)} on ${sanitizeDisplay(i.branch)} — "${sanitizeDisplay(i.task)}" ` +
          `(expires in ${formatDuration(i.expiresAt - now)})`,
        `      paths: ${i.paths.map(sanitizeDisplay).join(', ')}`,
      );
    }
    return { exitCode: EXIT_CLEAR, stdout: lines.join('\n') + '\n' };
  } finally {
    store.close();
  }
}
