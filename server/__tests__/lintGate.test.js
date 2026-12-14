const { spawnSync } = require('child_process');
const path = require('path');

// Errors and warnings both fail the build. The 111 warnings this gate used to
// carry are fixed, so the budget is zero and stays there: a new unused binding
// fails here rather than accumulating.
const WARNING_BUDGET = 0;

test('the server passes ESLint within its warning budget', () => {
  const result = spawnSync(
    process.execPath,
    [path.join(__dirname, '..', 'node_modules', 'eslint', 'bin', 'eslint.js'), '.', '--ext', '.js', '--max-warnings', String(WARNING_BUDGET)],
    { cwd: path.join(__dirname, '..'), encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 },
  );
  // --max-warnings turns any error or an over-budget warning into a non-zero
  // exit, so the status is the whole assertion.
  const diagnostic = [result.error?.message, result.stdout, result.stderr].filter(Boolean).join('\n');
  if (result.status !== 0) {
    throw new Error(`ESLint exited with status ${result.status}.\\n${diagnostic}`);
  }
  expect(result.status).toBe(0);
}, 180000);
