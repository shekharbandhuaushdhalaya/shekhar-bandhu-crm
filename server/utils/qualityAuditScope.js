const mongoose = require('mongoose');
const User = require('../models/User');
const UserFirm = require('../models/UserFirm');
const Warehouse = require('../models/Warehouse');

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/**
 * Verify that every referenced staff identity is an active member of the
 * authenticated firm. User records are global identities; membership is the
 * authority for whether they may be assigned work inside a firm.
 */
async function assertFirmMembers(userIds, firmId) {
  if (!firmId) throw httpError(403, 'An active firm context is required');
  if (!Array.isArray(userIds) || userIds.length === 0) return;

  const uniqueIds = [...new Set(userIds.map((id) => String(id)))];
  const memberships = await UserFirm.find({
    firmId,
    active: true,
    userId: { $in: uniqueIds }
  }).select('userId').lean();

  const activeIds = new Set(memberships.map((membership) => String(membership.userId)));
  const missing = uniqueIds.filter((id) => !activeIds.has(id));
  if (missing.length) {
    throw httpError(400, 'Every assigned auditor must be an active member of the current firm');
  }
}

/**
 * Resolve an operator only after proving active membership. This prevents
 * cross-firm user IDs from being used to create manufacturing training records.
 */
async function findFirmMemberUser(userId, firmId) {
  if (!firmId) throw httpError(403, 'An active firm context is required');
  const membership = await UserFirm.exists({ userId, firmId, active: true });
  if (!membership) return null;
  return User.findById(userId).select('_id name').lean();
}

/**
 * Internal audit records reference a warehouse-backed manufacturing location.
 * The Warehouse model's tenant plugin scopes this existence check to the
 * authenticated firm.
 */
async function assertFirmWarehouse(warehouseId) {
  if (typeof warehouseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(warehouseId)) {
    throw httpError(400, 'A valid manufacturing location identifier is required');
  }
  const safeWarehouseId = mongoose.Types.ObjectId.createFromHexString(warehouseId);
  const warehouse = await Warehouse.exists({ _id: safeWarehouseId });
  if (!warehouse) throw httpError(404, 'Manufacturing location was not found in the current firm');
}

module.exports = { assertFirmMembers, findFirmMemberUser, assertFirmWarehouse };
