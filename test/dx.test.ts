/** `ceasefire hook` (Claude Code PreToolUse adapter) and `ceasefire list`. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { makeRepo, tempDir } from './helpers.js';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'cli.js');

function run(args: string[], o: { cwd: string; store: string; agent?: string; input?: string; env?: Record<string, string> }) {
  const r = spawnSync('node', [CLI, ...args], {
    cwd: o.cwd,
    input: o.input ?? '',
    encoding: 'utf8',
    env: {
      ...(process.env as Record<string, string>),
      CEASEFIRE_DIR: o.store,
      CEASEFIRE_AGENT: o.agent ?? 'agent-a',
      CEASEFIRE_SYNC: '0',
      ...o.env,
    },
  });
  return { code: r.status ?? -1, stdout: r.stdout, stderr: r.stderr };
}

function setup() {
  const cwd = makeRepo();
  const store = tempDir('ceasefire-dx-store-');
  run(['start', 'refactor file', '--paths', 'file.txt'], { cwd, store, agent: 'agent-a' });
  return { cwd, store };
}

const payload = (file: string, cwd: string) => JSON.stringify({ tool_name: 'Edit', cwd, tool_input: { file_path: file } });

test('hook: no conflict -> exit 0, silent', () => {
  const { cwd, store } = setup();
  const r = run(['hook'], { cwd, store, agent: 'agent-b', input: payload('other.txt', cwd) });
  assert.equal(r.code, 0);
  assert.equal(r.stdout.trim(), '');
});

test('hook: conflict -> exit 0 with PreToolUse additionalContext naming the holder', () => {
  const { cwd, store } = setup();
  const abs = join(cwd, 'file.txt'); // absolute path, as Claude Code sends it
  const r = run(['hook'], { cwd, store, agent: 'agent-b', input: payload(abs, cwd) });
  assert.equal(r.code, 0);
  const out = JSON.parse(r.stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.match(out.hookSpecificOutput.additionalContext, /agent-a/);
});

test('hook: strict mode -> exit 2 and message on stderr (Claude Code blocks the edit)', () => {
  const { cwd, store } = setup();
  const r = run(['hook'], { cwd, store, agent: 'agent-b', input: payload('file.txt', cwd), env: { CEASEFIRE_STRICT: '1' } });
  assert.equal(r.code, 2);
  assert.match(r.stderr, /agent-a/);
});

test('hook: own intent never conflicts', () => {
  const { cwd, store } = setup();
  const r = run(['hook'], { cwd, store, agent: 'agent-a', input: payload('file.txt', cwd) });
  assert.equal(r.code, 0);
  assert.equal(r.stdout.trim(), '');
});

test('hook: garbage stdin or payload without a path never breaks the agent (exit 0)', () => {
  const { cwd, store } = setup();
  for (const input of ['', 'not json', '{}', JSON.stringify({ tool_input: { command: 'ls' } })]) {
    const r = run(['hook'], { cwd, store, agent: 'agent-b', input });
    assert.equal(r.code, 0, `input ${JSON.stringify(input)}`);
  }
});

test('list: shows active intents with agent, task and paths; --json too', () => {
  const { cwd, store } = setup();
  const r = run(['list'], { cwd, store, agent: 'agent-b' });
  assert.equal(r.code, 0);
  assert.match(r.stdout, /agent-a/);
  assert.match(r.stdout, /refactor file/);
  assert.match(r.stdout, /file\.txt/);
  const j = JSON.parse(run(['list', '--json'], { cwd, store }).stdout);
  assert.equal(j.intents.length, 1);
  assert.equal(j.intents[0].agent, 'agent-a');
});

test('list: empty ledger gives a plain sentence', () => {
  const cwd = makeRepo();
  const r = run(['list'], { cwd, store: tempDir('ceasefire-dx-store-') });
  assert.equal(r.code, 0);
  assert.match(r.stdout, /no active intents/i);
});
