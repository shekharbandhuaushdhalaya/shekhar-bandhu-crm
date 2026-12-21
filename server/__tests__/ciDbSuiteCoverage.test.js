/**
 * The DB-backed suites are the ones that catch a broken query or a missing index, and they
 * are also the ones a hurried change is most likely to exclude: they are slow, they need a
 * mongod binary, and a green run is easy to fake with a path filter. This suite reads the
 * CI wiring and fails when the full suite stops being what runs on a pull request.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SERVER = path.join(__dirname, '..');
const WORKFLOW = path.join(ROOT, '.github', 'workflows', 'quality.yml');

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

describe('the pull-request job runs the whole suite, including the DB-backed ones', () => {
  it('test:ci runs jest without a path filter', () => {
    const { scripts } = readJson(path.join(SERVER, 'package.json'));
    const ci = scripts['test:ci'];
    expect(typeof ci).toBe('string');
    expect(ci).toMatch(/jest/);
    expect(ci).not.toMatch(/--testPathIgnorePatterns|--testPathPattern|--testNamePattern/);
    // A `-t "pattern"` narrows a run to one suite name; a shard is the only
    // argument the workflow may add.
    expect(ci).not.toMatch(/(^|\s)-t(\s|$)/);
  });

  it('jest.config.js does not ignore any test path', () => {
    const config = fs.readFileSync(path.join(SERVER, 'jest.config.js'), 'utf8');
    expect(config).not.toMatch(/testPathIgnorePatterns\s*:/);
    expect(config).toMatch(/testMatch:\s*\[[^\]]*__tests__\/\*\*\/\*\.test\.js/);
  });

  it('the workflow runs test:ci in shards and passes it no filter', () => {
    const workflow = fs.readFileSync(WORKFLOW, 'utf8');
    const backendJob = workflow.split(/\n {2}backend:/)[1];
    expect(backendJob).toBeTruthy();
    const shardSteps = backendJob.match(/npm run test:ci -- --shard=\d\/\d/g) || [];
    expect(shardSteps.length).toBeGreaterThanOrEqual(3);
    expect(backendJob).not.toMatch(/--testPathIgnorePatterns|--testPathPattern/);
  });

  it('the workflow does not set a variable that would skip the DB suites', () => {
    const workflow = fs.readFileSync(WORKFLOW, 'utf8');
    expect(workflow).not.toMatch(/SKIP_DB|SKIP_MONGO|MONGOMS_DISABLE/i);
  });

  it('the DB-backed suites are still the majority of the tree', () => {
    const dir = path.join(__dirname);
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.test.js'));
    const dbBacked = files.filter((f) =>
      fs.readFileSync(path.join(dir, f), 'utf8').includes('MongoMemoryServer')
    );
    // Measured at 83 of 403 on 2026-12-21. The floor is deliberately below the count:
    // suites get added and split, and a test that breaks on a refactor teaches people
    // to edit the number instead of reading it. A drop of more than ten means somebody
    // converted DB suites into mocks.
    expect(dbBacked.length).toBeGreaterThanOrEqual(73);
  });
});
