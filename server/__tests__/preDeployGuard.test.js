const { evaluateBackupGuard } = require('../utils/preDeployGuard');

const NOW = Date.parse('2026-12-15T12:00:00.000Z');
const hoursAgo = hours => new Date(NOW - hours * 3_600_000).toISOString();

describe('pre-deploy backup guard', () => {
  test('is inactive unless the operator opts in', () => {
    const result = evaluateBackupGuard({}, NOW);
    expect(result).toMatchObject({ ok: true, skipped: true });
  });

  test('accepts a backup inside the window', () => {
    const result = evaluateBackupGuard(
      { REQUIRE_RECENT_BACKUP: 'true', LAST_VERIFIED_BACKUP_AT: hoursAgo(3) },
      NOW,
    );
    expect(result.ok).toBe(true);
    expect(result.ageHours).toBeCloseTo(3, 5);
  });

  test('refuses a backup older than the limit', () => {
    const result = evaluateBackupGuard(
      { REQUIRE_RECENT_BACKUP: 'true', LAST_VERIFIED_BACKUP_AT: hoursAgo(30) },
      NOW,
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/30\.0h old, limit is 26h/);
  });

  test('honours a custom window', () => {
    const result = evaluateBackupGuard(
      { REQUIRE_RECENT_BACKUP: 'true', LAST_VERIFIED_BACKUP_AT: hoursAgo(10), MAX_BACKUP_AGE_HOURS: '8' },
      NOW,
    );
    expect(result.ok).toBe(false);
  });

  test('refuses when the opt-in has no evidence to check', () => {
    expect(evaluateBackupGuard({ REQUIRE_RECENT_BACKUP: 'true' }, NOW).ok).toBe(false);
  });

  test('refuses an unparseable timestamp rather than treating it as fresh', () => {
    const result = evaluateBackupGuard(
      { REQUIRE_RECENT_BACKUP: 'true', LAST_VERIFIED_BACKUP_AT: 'last tuesday' },
      NOW,
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/not an ISO timestamp/);
  });

  test('refuses a non-numeric window instead of defaulting silently', () => {
    const result = evaluateBackupGuard(
      { REQUIRE_RECENT_BACKUP: 'true', LAST_VERIFIED_BACKUP_AT: hoursAgo(1), MAX_BACKUP_AGE_HOURS: 'a day' },
      NOW,
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/positive number/);
  });
});
