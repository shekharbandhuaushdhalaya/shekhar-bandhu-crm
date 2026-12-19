const DecisionPolicy = require('../models/DecisionPolicy');
const RolePermission = require('../models/RolePermission');

function badRequest(message, code) {
  return Object.assign(new Error(message), { status: 400, code });
}

/**
 * Bands are read by `pickBand`, which takes the first band whose range contains the amount.
 * Two bands covering the same rupee therefore route by array order, and an amount above the
 * top band silently lands in the last one. Neither is visible in a console, so the shape is
 * checked here instead: contiguous, ascending, and open at the top.
 */
function normaliseBands(bands) {
  if (!Array.isArray(bands) || !bands.length) {
    throw badRequest('A policy needs at least one approval band', 'POLICY_BANDS_REQUIRED');
  }
  const sorted = bands
    .map((band) => ({
      ...band,
      minAmount: Number(band.minAmount) || 0,
      maxAmount: band.maxAmount === null || band.maxAmount === undefined || band.maxAmount === ''
        ? null
        : Number(band.maxAmount),
      approverRoles: [...new Set((band.approverRoles || []).map((role) => String(role).trim()).filter(Boolean))],
    }))
    .sort((a, b) => a.minAmount - b.minAmount);

  sorted.forEach((band, index) => {
    if (!band.approverRoles.length) {
      throw badRequest(`Band ${index + 1} needs at least one approver role`, 'POLICY_BAND_ROLE_REQUIRED');
    }
    if (band.maxAmount !== null && band.maxAmount <= band.minAmount) {
      throw badRequest(`Band ${index + 1}: the upper limit must be above the lower limit`, 'POLICY_BAND_RANGE_INVALID');
    }
  });
  if (sorted[0].minAmount !== 0) {
    throw badRequest('The first band must start at 0', 'POLICY_BAND_GAP');
  }
  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index].minAmount !== sorted[index - 1].maxAmount) {
      throw badRequest(
        `Band ${index + 1} must start where band ${index} ends (${sorted[index - 1].maxAmount})`,
        'POLICY_BAND_GAP',
      );
    }
  }
  const last = sorted[sorted.length - 1];
  if (last.maxAmount !== null) {
    throw badRequest(
      'The last band must have no upper limit, or amounts above it would fall into it silently',
      'POLICY_BAND_OPEN_TOP_REQUIRED',
    );
  }
  return sorted;
}

/** A misspelled role is a band nobody can satisfy, which is a decision nobody can make. */
async function assertRolesExist(bands) {
  const named = [...new Set(bands.flatMap((band) => band.approverRoles))];
  const known = await RolePermission.find({ role: { $in: named } }).select('role').limit(named.length).lean();
  const found = new Set(known.map((row) => row.role));
  const unknown = named.filter((role) => !found.has(role));
  if (unknown.length) {
    throw badRequest(
      `No role is defined as ${unknown.join(', ')}; a band naming it could never be satisfied`,
      'POLICY_BAND_ROLE_UNKNOWN',
    );
  }
}

/**
 * `activePolicy` takes the newest active policy for a subject, so a second one would shadow
 * the first without saying so.
 */
async function assertSingleActive({ subjectType, isActive, excludeId = null }) {
  if (!isActive || !subjectType) return;
  const filter = { subjectType, isActive: true };
  if (excludeId) filter._id = { $ne: excludeId };
  const clash = await DecisionPolicy.findOne(filter).select('name').lean();
  if (clash) {
    throw badRequest(
      `"${clash.name}" is already the active policy for ${subjectType}; deactivate it first`,
      'POLICY_ALREADY_ACTIVE',
    );
  }
}

function assertDelegations(delegations) {
  for (const delegation of delegations || []) {
    if (String(delegation.fromUserId) === String(delegation.toUserId)) {
      throw badRequest('A delegation must name two different people', 'POLICY_DELEGATION_SELF');
    }
    if (new Date(delegation.to) <= new Date(delegation.from)) {
      throw badRequest('A delegation must end after it starts', 'POLICY_DELEGATION_WINDOW_INVALID');
    }
  }
}

module.exports = { normaliseBands, assertRolesExist, assertSingleActive, assertDelegations };
