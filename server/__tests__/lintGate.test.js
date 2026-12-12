const { spawnSync } = require('child_process');
const path = require('path');

// Errors fail the build; the 113 remaining warnings are unused bindings from
// earlier refactors. The cap can only move down: fixing one lowers it, adding
// one fails here.
const WARNING_BUDGET = 113;

test('the server passes ESLint within its warning budget', () => {
  const result = spawnSync(
    process.execPath,
    [path.join(__dirname, '..', 'node_modules', 'eslint', 'bin', 'eslint.js'), '.', '--ext', '.js', '--max-warnings', String(WARNING_BUDGET)],
    { cwd: path.join(__dirname, '..'), encoding: 'utf8' },
  );
  // --max-warnings turns any error or an over-budget warning into a non-zero
  // exit, so the status is the whole assertion.
  expect(result.status).toBe(0, [result.stdout, result.stderr].filter(Boolean).join('\n'));
}, 180000);
