const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadMigrations, plan, checksumOf } = require('../scripts/run-migrations');

function writeMigration(dir, name, source) {
  fs.writeFileSync(path.join(dir, name), source);
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'migrations-'));
}

const SIMPLE = 'module.exports = { description: "noop", up: async () => {} };';

describe('migration runner', () => {
  let dir;

  beforeEach(() => {
    dir = tempDir();
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('loads files in filename order and derives the id from the name', () => {
    writeMigration(dir, '0002-second.js', SIMPLE);
    writeMigration(dir, '0001-first.js', SIMPLE);
    const migrations = loadMigrations(dir);
    expect(migrations.map((m) => m.id)).toEqual(['0001-first', '0002-second']);
  });

  test('refuses a migration with no up function', () => {
    writeMigration(dir, '0001-broken.js', 'module.exports = { description: "x" };');
    expect(() => loadMigrations(dir)).toThrow(/no up\(\) function/);
  });

  test('checksums the file so a later edit is detectable', () => {
    writeMigration(dir, '0001-one.js', SIMPLE);
    const [first] = loadMigrations(dir);
    writeMigration(dir, '0001-one.js', `${SIMPLE}\n// edited`);
    const [edited] = loadMigrations(dir);
    expect(first.checksum).toBe(checksumOf(SIMPLE));
    expect(edited.checksum).not.toBe(first.checksum);
  });

  test('plans every unapplied migration as pending', () => {
    writeMigration(dir, '0001-one.js', SIMPLE);
    writeMigration(dir, '0002-two.js', SIMPLE);
    const { pending, drift } = plan(loadMigrations(dir), [{ id: '0001-one', checksum: checksumOf(SIMPLE) }]);
    expect(pending.map((m) => m.id)).toEqual(['0002-two']);
    expect(drift).toEqual([]);
  });

  test('reports drift when an applied file changed', () => {
    writeMigration(dir, '0001-one.js', SIMPLE);
    const { pending, drift } = plan(loadMigrations(dir), [{ id: '0001-one', checksum: 'stale' }]);
    expect(pending).toEqual([]);
    expect(drift.map((m) => m.id)).toEqual(['0001-one']);
  });

  test('stops at --to, so a run can be bounded', () => {
    writeMigration(dir, '0001-one.js', SIMPLE);
    writeMigration(dir, '0002-two.js', SIMPLE);
    writeMigration(dir, '0003-three.js', SIMPLE);
    const { pending } = plan(loadMigrations(dir), [], '0002-two');
    expect(pending.map((m) => m.id)).toEqual(['0001-one', '0002-two']);
  });

  test('an empty directory is not an error', () => {
    expect(loadMigrations(dir)).toEqual([]);
  });
});
