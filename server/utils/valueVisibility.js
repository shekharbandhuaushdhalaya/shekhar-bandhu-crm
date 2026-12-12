const { getRolePermissions } = require('../middleware/authorize');

const INVENTORY_VALUE_FIELDS = ['purchaseRate', 'purchaseRateBasis'];
const MANUFACTURING_VALUE_FIELDS = [
  'rawMaterialCost', 'overheadCost', 'jobWorkCharges', 'totalCost',
  'costPerUnit', 'materialCost', 'labourCost',
];

async function canSeeInventoryValue(req) {
  if (!req.user) return false;
  // Fail closed when a caller stubs the authorize middleware without the resolver.
  if (typeof getRolePermissions !== 'function') return false;
  const perms = await getRolePermissions(req.user.firmRole || req.user.role, req.user.firmId || null);
  return perms.includes('*') || perms.includes('inventory:viewValue');
}

/** Removes cost fields in place so a caller can keep its existing response shape. */
function stripInventoryValues(rows) {
  const strip = (row) => {
    if (!row || typeof row !== 'object') return row;
    INVENTORY_VALUE_FIELDS.forEach((field) => { delete row[field]; });
    return row;
  };
  return Array.isArray(rows) ? rows.map(strip) : strip(rows);
}

function stripManufacturingValues(rows) {
  const strip = (row) => {
    if (!row || typeof row !== 'object') return row;
    MANUFACTURING_VALUE_FIELDS.forEach((field) => { delete row[field]; });
    return row;
  };
  return Array.isArray(rows) ? rows.map(strip) : strip(rows);
}

module.exports = { canSeeInventoryValue, stripInventoryValues, stripManufacturingValues, INVENTORY_VALUE_FIELDS, MANUFACTURING_VALUE_FIELDS };
