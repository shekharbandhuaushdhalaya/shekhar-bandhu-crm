/**
 * Refuses a production deploy whose migrations would run without a recent,
 * verified backup behind them. Inactive by default: an operator turns it on by
 * setting REQUIRE_RECENT_BACKUP=true in the service environment, so the guard can
 * be introduced without changing deploy behaviour for anyone who has not opted in.
 *
 * The evidence is a timestamp rather than a file, because the backup is taken and
 * verified by the backup workflow, not by the service host that runs migrations.
 */
const DEFAULT_MAX_AGE_HOURS = 26;

function evaluateBackupGuard(env = process.env, now = Date.now()) {
  if (String(env.REQUIRE_RECENT_BACKUP || '').toLowerCase() !== 'true') {
    return { ok: true, skipped: true, reason: 'REQUIRE_RECENT_BACKUP is not true' };
  }

  const maxAgeHours = Number(env.MAX_BACKUP_AGE_HOURS || DEFAULT_MAX_AGE_HOURS);
  if (!Number.isFinite(maxAgeHours) || maxAgeHours <= 0) {
    return { ok: false, reason: `MAX_BACKUP_AGE_HOURS must be a positive number, got ${env.MAX_BACKUP_AGE_HOURS}` };
  }

  const stamp = env.LAST_VERIFIED_BACKUP_AT;
  if (!stamp) {
    return { ok: false, reason: 'REQUIRE_RECENT_BACKUP=true but LAST_VERIFIED_BACKUP_AT is unset' };
  }

  const verifiedAt = Date.parse(stamp);
  if (Number.isNaN(verifiedAt)) {
    return { ok: false, reason: `LAST_VERIFIED_BACKUP_AT is not an ISO timestamp: ${stamp}` };
  }

  const ageHours = (now - verifiedAt) / 3_600_000;
  if (ageHours > maxAgeHours) {
    return {
      ok: false,
      ageHours,
      maxAgeHours,
      reason: `last verified backup is ${ageHours.toFixed(1)}h old, limit is ${maxAgeHours}h`,
    };
  }

  return { ok: true, ageHours, maxAgeHours };
}

module.exports = { evaluateBackupGuard, DEFAULT_MAX_AGE_HOURS };
