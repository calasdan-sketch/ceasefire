# Changelog

## 0.2.1 - 2026-11-27

- Fixed: `ceasefire check` said a plain "clear" when the only overlapping intent was held under the same agent name as the checker. Agents on one machine share the OS username by default, so they never warned each other. `check` now says so in a note and tells you to give each agent its own `CEASEFIRE_AGENT`. The README quickstart says the same.

## 0.2.0 - 2026-11-27

- New: `ceasefire hook` is a Claude Code PreToolUse adapter. Before an agent edits a file it warns if another agent holds it. With `CEASEFIRE_STRICT=1` it blocks the edit. Strict mode is a courtesy, not access control: agent names are self-declared.
- New: `ceasefire list` (and `--json`) shows who holds which files and when each claim expires.
- Fixed: on Windows a corrupt `intents.db` could not be set aside, because the file stayed open. It is now closed first.
- Fixed: file-claim overlap checks now understand backslash paths.
- Branded README with banner and a real two-agent transcript; `--help` now shows a first-run example; README no longer says "zero runtime dependencies" (the MCP SDK is one, loaded only for `--mcp`).
- Tests now run on Windows as well as Linux and macOS (`npm test`). 11 tests that need a POSIX shell are skipped on Windows.
- README states the limits first and shows the hook setup. Package author is now Calas Automations.
