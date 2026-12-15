const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

// Errors are gated; the existing backlog is recorded in eslint-suppressions.json
// so it can only shrink. Warnings are capped at the current count for the same
// reason: exhaustive-deps fixes lower the number, new ones fail here. Lower the
// cap with each fix - the 48 left are all stale-closure decisions.
const root = path.join(__dirname, '..');

test('the frontend passes ESLint against the suppressed baseline', () => {
  const result = spawnSync(
    process.execPath,
    [path.join(root, 'node_modules', 'eslint', 'bin', 'eslint.js'), '.', '--max-warnings', '48'],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(result.status, 0, `eslint failed:\n${result.stdout}\n${result.stderr}`);
});
