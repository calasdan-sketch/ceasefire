// Cross-platform test runner (the old script used `mkdir -p` and `$PWD`, which fail under Windows cmd).
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

// Outside the repo: fixtures must not sit inside a git checkout (breaks 'not a git repo' tests).
const tmp = mkdtempSync(join(tmpdir(), 'ceasefire-tests-'));
const files = [];
const walk = (d) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.test.js')) files.push(p);
  }
};
walk('dist-test/test');
const r = spawnSync(process.execPath, ['--test', ...files], {
  stdio: 'inherit',
  env: { ...process.env, CEASEFIRE_TEST_TMP: tmp },
});
process.exit(r.status ?? 1);
