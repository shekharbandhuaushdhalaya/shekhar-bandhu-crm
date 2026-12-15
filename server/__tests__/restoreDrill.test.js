const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  assertLocalTarget, scratchUri, pickLatestArchive, compareCounts, formatLogRow,
} = require('../utils/restoreDrill');

describe('restore drill helpers', () => {
  test('refuses a non-local host', () => {
    expect(() => assertLocalTarget('mongodb://db.example.com:27017/x')).toThrow(/local host/);
    expect(() => assertLocalTarget('mongodb+srv://cluster0.mongodb.net/x')).toThrow(/local host/);
  });

  test('accepts the loopback spellings, including a bracketed IPv6 literal', () => {
    for (const host of ['127.0.0.1', 'localhost', '[::1]']) {
      expect(() => assertLocalTarget(`mongodb://${host}:27017/x`)).not.toThrow();
    }
  });

  test('an unbracketed IPv6 host is rejected as malformed, not parsed as something else', () => {
    expect(() => assertLocalTarget('mongodb://::1:27017/x')).toThrow(/not a valid MongoDB URI/);
  });

  test('builds a scratch database on the same local host and port', () => {
    const target = scratchUri('mongodb://127.0.0.1:27018', '2026-12-15T10-00-00');
    expect(target.database).toBe('restore_drill_2026-12-15T10-00-00');
    expect(target.uri).toBe('mongodb://127.0.0.1:27018/restore_drill_2026-12-15T10-00-00');
  });

  test('scratchUri refuses a remote base URI', () => {
    expect(() => scratchUri('mongodb://prod.example.com/app')).toThrow(/local host/);
  });

  test('picks the newest archive, not the alphabetically last', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drill-'));
    fs.writeFileSync(path.join(dir, 'z-old.archive.gz'), 'a');
    fs.writeFileSync(path.join(dir, 'a-new.archive.gz'), 'b');
    const old = new Date('2026-12-01T00:00:00Z');
    const recent = new Date('2026-12-14T00:00:00Z');
    fs.utimesSync(path.join(dir, 'z-old.archive.gz'), old, old);
    fs.utimesSync(path.join(dir, 'a-new.archive.gz'), recent, recent);
    expect(path.basename(pickLatestArchive(dir))).toBe('a-new.archive.gz');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('refuses an empty backup directory', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drill-empty-'));
    expect(() => pickLatestArchive(dir)).toThrow(/no .archive.gz backups/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('a count short by more than the tolerance is a mismatch', () => {
    const result = compareCounts({ invoices: 1000, challans: 40 }, { invoices: 1010, challans: 100 });
    expect(result.ok).toBe(false);
    expect(result.mismatches).toHaveLength(1);
    expect(result.mismatches[0].collection).toBe('challans');
  });

  test('a small delta and a missing collection both report', () => {
    const result = compareCounts({ invoices: 1000 }, { invoices: 1010, payments: 5 });
    expect(result.ok).toBe(false);
    expect(result.mismatches.map(m => m.reason)).toEqual(['missing collection']);
  });

  test('formats the log row the drill prints', () => {
    const row = formatLogRow({
      date: '2026-12-15', archive: '/backups/x.archive.gz', durationMs: 95_000, rtoMet: true, note: 'indexes ok',
    });
    expect(row).toBe('| 2026-12-15 | x.archive.gz | 1m 35s | yes | indexes ok |');
  });
});
