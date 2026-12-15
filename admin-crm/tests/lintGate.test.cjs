const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

// Errors are gated; the existing backlog is recorded in eslint-suppressions.json
// so it can only shrink. Warnings are now capped at zero: every
// react-hooks/exhaustive-deps finding is resolved, so any new one fails here.
const root = path.join(__dirname, '..');

test('the frontend passes ESLint against the suppressed baseline', () => {
  const result = spawnSync(
    process.execPath,
    [path.join(root, 'node_modules', 'eslint', 'bin', 'eslint.js'), '.', '--max-warnings', '0'],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(result.status, 0, `eslint failed:\n${result.stdout}\n${result.stderr}`);
});
