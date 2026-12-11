'use strict';

function equipmentIdsFromStages(stages = []) {
  return [...new Set(stages
    .map(stage => stage && stage.equipmentId ? String(stage.equipmentId._id || stage.equipmentId) : '')
    .filter(Boolean))];
}

async function loadEquipmentCalibrationById(stages = [], Equipment, session) {
  const ids = equipmentIdsFromStages(stages);
  if (!ids.length) return new Map();
  let query = Equipment.find({ _id: { $in: ids } })
    .select('_id status calibrationLogs calibrationDueDate');
  if (session) query = query.session(session);
  const equipment = await query.lean();
  return new Map(equipment.map(item => [String(item._id), item]));
}

module.exports = { equipmentIdsFromStages, loadEquipmentCalibrationById };
