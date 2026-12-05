'use strict';

function hasCurrentVerifiedCalibration(equipment, now = new Date()) {
  if (!equipment || equipment.status !== 'active') return false;
  const logs = Array.isArray(equipment.calibrationLogs) ? equipment.calibrationLogs : [];
  const latest = logs.slice().sort((a, b) => new Date(b.calibratedOn || 0) - new Date(a.calibratedOn || 0))[0];
  if (!latest || latest.status !== 'verified' || !latest.verifiedBy || !latest.verifiedAt ||
    !latest.calibratedByUser || String(latest.calibratedByUser) === String(latest.verifiedBy) ||
    !String(latest.certificateNo || '').trim() || !String(latest.certificateRef || '').trim() ||
    !latest.nextDue || new Date(latest.nextDue) <= now ||
    !equipment.calibrationDueDate || new Date(equipment.calibrationDueDate) <= now) return false;
  return true;
}

module.exports = { hasCurrentVerifiedCalibration };
