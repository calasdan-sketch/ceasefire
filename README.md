<!-- Image URLs are absolute on purpose: GitHub resolves relative paths, npm does not. -->
![ceasefire: Parallel AI agents, zero merge fights.](https://raw.githubusercontent.com/calasdan-sketch/ceasefire/main/docs/brand/ceasefire-banner.png)

**Warns your AI agents before they edit the same files, and forecasts merge conflicts between branches before anyone pushes.**

```sh
npx ceasefire init
```

Run it in a git repo. It adds an advisory pre-push hook and a GitHub workflow stub. Needs Node 22 or newer and git.

Real output from a throwaway repo with two agents (`agent-a` publishes an intent, `agent-b` checks the same file; transcript in [docs/brand/demo-transcript.txt](https://github.com/calasdan-sketch/ceasefire/blob/main/docs/brand/demo-transcript.txt)):

```
$ ceasefire start "refactor login" --paths src/auth/   # as agent-a
ceasefire: intent 960f69be published by "agent-a" on main (expires in 3h 59m). Release with `ceasefire done`.

$ ceasefire check src/auth/login.ts   # as agent-b
CEASEFIRE VERDICT: ADVISORY — another agent is actively working on these files.
Holder: agent "agent-a" (branch main, intent 960f69be — "refactor login", expires in 3h 59m)
Files in contention:
  - src/auth/login.ts

Recommended next actions:
  1. Pick different files: run `ceasefire suggest` for unclaimed alternatives you can work on now.
  ...
[exit 2]
```

- **Intent ledger.** Agents publish soft, expiring, advisory intents ("I'm about to work on these paths"). `ceasefire check` warns before you edit files another agent holds. Intents never block; they only inform.
- **Merge-tree forecast.** `ceasefire conflicts` runs `git merge-tree` pairwise across local branches and reports textual collisions before anyone pushes.
- **Nothing to run or host.** No daemon, no lock server. Advisory by default, strict is opt-in.

[![npm](https://img.shields.io/npm/v/ceasefire)](https://www.npmjs.com/package/ceasefire)
![License](https://img.shields.io/badge/license-MIT-blue)
![Node](https://img.shields.io/badge/node-%3E%3D22-green)

---

## Quickstart

```sh
npx ceasefire init                                            # once per repo
ceasefire start "refactor login" --paths src/auth/          # tell other agents what you hold
ceasefire check <files...>                                    # before editing shared files
ceasefire done                                                # when you finish
```

**Give every agent its own name** with `CEASEFIRE_AGENT=<name>` (for example `CEASEFIRE_AGENT=agent-a ceasefire start ...`). The default name is your OS username, which every agent on your machine shares, and an agent never gets a warning about its own name's intents: two agents run under the same name will each see "clear". `check` prints a note when this is what happened.

One line for your `AGENTS.md`: `ceasefire check <files...>   # before editing shared files`.

SQLite comes from `node:sqlite` (built in since Node 22) and tests use `node:test`. The one runtime dependency is the MCP SDK, loaded only for `ceasefire --mcp`. Git 2.38 or newer gives full rename and binary conflict detection; older gits fall back to a legacy parser without rename detection.

## Limits up front

Advisory by default: it warns, it does not lock. Agent identity is a
self-asserted label. `git merge-tree` cannot see same-file *disjoint* edits (the intent ledger
covers that, if agents publish intents). No semantic (imports, duplicate symbol) detection yet.
Needs Node >= 22 and git. Tests: Linux/macOS full suite; on Windows 11 tests that use POSIX shell
fixtures are skipped (see Dev). Details in the [Trust model](#trust-model).

## Commands

| Command | Effect |
|---|---|
| `ceasefire init` | Installs advisory pre-push hook + `.github/workflows/ceasefire.yml` stub |
| `ceasefire check <files...> [--json]` | Pre-edit collision check |
| `ceasefire start "<task>" --paths <...>` | Publish an intent (4h TTL, broadcast via git refs) |
| `ceasefire done [--id <id>]` | Complete your active intent |
| `ceasefire conflicts [--json]` | Collision matrix: textual (branches) + intent (agents) |
| `ceasefire suggest [files...] [--json]` | Unclaimed files to work on instead |
| `ceasefire list [--json]` | Who holds which files right now |
| `ceasefire --mcp` | Start an MCP stdio server (`ceasefire_check`, `ceasefire_conflicts`) |
| `ceasefire hook` | Claude Code PreToolUse adapter: reads the tool payload on stdin (see below) |

Exit codes: `0` clear · `1` error · `2` advisory · `3` hard block.

## Claude Code: check every edit automatically

Add to `.claude/settings.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      { "matcher": "Edit|Write|MultiEdit",
        "hooks": [{ "type": "command", "command": "npx --no-install ceasefire hook" }] }
    ]
  }
}
```

Advisory: the agent is told who holds the file and the edit proceeds. With `CEASEFIRE_STRICT=1`
the hook exits 2 and Claude Code blocks the edit. Unreadable payloads never break the agent.

## Environment

| Var | Effect |
|---|---|
| `CEASEFIRE_JSON=1` | Force JSON output |
| `CEASEFIRE_STRICT=1` | Advisory becomes a hard block (exit 3) |
| `CEASEFIRE_ALLOW_CONFLICT=1` | Proceed anyway (exit 0, risk accepted) |
| `CEASEFIRE_AGENT=<name>` | Agent identity (default: OS username) |
| `CEASEFIRE_DIR=<dir>` | Intent store location |
| `CEASEFIRE_SYNC=0` | Disable git-refs broadcast |

The blocked-agent message is written for an LLM reader: verdict first,
named holder, numbered next actions, a `ceasefire suggest` alternative, and
the `CEASEFIRE_ALLOW_CONFLICT=1` override.

## Layout (core)

- `src/intent/` — SQLite intent store (TTL, upsert for remote intents)
- `src/forecast/` — `git merge-tree` collision engine + intent overlap
- `src/cli/` — commands, blocked-agent formatting, git-refs sync
- `src/github/`, `src/mcp/`, `src/claimlock/` — owned by the Action/MCP worker

Known limitation: `git merge-tree` cannot see same-file *disjoint* edits
(they merge cleanly). The intent ledger covers that case advisorially —
which is exactly what `ceasefire check` is for. Semantic collision detection
(imports, duplicate symbols) is stubbed as a severity for v1.1.

## Trust model

Ceasefire coordinates **trusted-but-uncoordinated** agents. Know the boundaries:

- **Agent identity is self-asserted.** `CEASEFIRE_AGENT` (or the OS username)
  is a label, not an authentication. Any agent on the machine can publish
  intents as another agent, or complete another agent's intents with
  `ceasefire done`. Intents are advisory, so the blast radius is bad advice —
  not a security boundary. In adversarial fleets, treat the ledger as
  hints and keep `CEASEFIRE_STRICT=1` decisions human-gated.
- **Broadcast intents are validated, not trusted.** Anyone with push
  access can plant `refs/ceasefire/intents/*` refs. Fetched intents are
  shape-checked, size-capped (64KB), count-capped (500), and ids must be
  ref-safe — malformed or absurd ones are dropped, never imported.
- **`CEASEFIRE_ALLOW_CONFLICT=1` is a self-service override**, not a
  privilege escalation: it only affects the agent's own process, and every
  use is appended to `<store>/overrides.log` (JSONL) for audit.
- **PR comments** escape agent-supplied text (pipes, brackets, newlines);
  claimlock paths are shown repo-relative so machine directory layouts
  never leak into comments. The claimlock adapter opens its DB read-only
  and never writes.

## Dev

```sh
npm test    # tsc + node:test (cross-platform runner scripts/run-tests.mjs), 147 tests
            # on Windows, 11 POSIX-shell-fixture tests are skipped, not failed
npx tsc     # build -> dist/
```
