const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const outputDir = path.join(root, '.test-dist');
const compiler = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  return result.status === null ? 1 : result.status;
}

// The modules to compile are the ones the tests import, derived from the tests themselves.
// A hand-maintained list is a trap: it silently omits the module a new test needs, and the
// failure reads as "test file crashed" rather than "the runner was never told about this".
function modulesUnderTest() {
  const testsDir = path.join(root, 'tests');
  const testFiles = fs.readdirSync(testsDir).filter(name => name.endsWith('.test.cjs'));
  const modules = new Set();
  const missing = new Set();
  for (const name of testFiles) {
    const source = fs.readFileSync(path.join(testsDir, name), 'utf8');
    for (const match of source.matchAll(/\.test-dist\/([\w/.-]+)\.js/g)) {
      const sourcePath = ['.ts', '.tsx'].map(ext => `${match[1]}${ext}`).find(candidate => fs.existsSync(path.join(root, candidate)));
      if (sourcePath) modules.add(sourcePath);
      else missing.add(`${match[1]} (imported by tests/${name})`);
    }
  }
  if (missing.size > 0) {
    throw new Error(`tests import compiled modules with no source file:\n  ${[...missing].sort().join('\n  ')}`);
  }
  if (modules.size === 0) {
    throw new Error('no modules found in the tests; the .test-dist discovery is broken');
  }
  return [...modules].sort();
}

let exitCode = 1;
try {
  const compileStatus = run(process.execPath, [
    compiler,
    '--target', 'ES2020',
    '--module', 'commonjs',
    '--moduleResolution', 'node',
    // The app is built by Metro with the automatic runtime, so a component that does not
    // import React is valid source; the test compile has to agree or it rejects real files.
    '--jsx', 'react-jsx',
    '--esModuleInterop',
    '--strict',
    '--skipLibCheck',
    '--outDir', outputDir,
    ...modulesUnderTest(),
  ]);

  if (compileStatus !== 0) {
    exitCode = compileStatus;
  } else {
    // Discovered, not listed: a hand-maintained list silently skips any test file a later
    // change adds, and the README's "N test files" then describes files that never run.
    const testFiles = fs
      .readdirSync(path.join(root, 'tests'))
      .filter(name => name.endsWith('.test.cjs'))
      .sort()
      .map(name => path.join('tests', name));
    exitCode = run(process.execPath, ['--test', ...testFiles]);
  }
} catch (error) {
  console.error(error && error.message ? error.message : error);
  exitCode = 1;
} finally {
  fs.rmSync(outputDir, { recursive: true, force: true });
}

process.exitCode = exitCode;
