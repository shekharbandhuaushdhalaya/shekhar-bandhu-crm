// Issue detectors the read projections and the release gates share. Each takes the
// batch document and returns findings; none of them touch the database.

function getRetentionSampleIssues(batch, retentionSamples = [], now = new Date()) {
  const productId = batch.productId && batch.productId._id ? batch.productId._id : batch.productId;
  const validSample = retentionSamples.some(sample =>
    String(sample.batchNo || '') === String(batch.batchNo || '') &&
    String(sample.productId || '') === String(productId || '') &&
    Number.isFinite(Number(sample.qtyRetained)) && Number(sample.qtyRetained) > 0 &&
    Boolean(sample.retainedBy) && Boolean(sample.retainedAt) &&
    Boolean(String(sample.storageLocation || '').trim()) &&
    sample.status === 'stored' &&
    sample.retentionUntil && new Date(sample.retentionUntil) > now
  );
  return validSample ? [] : [
    'A current, stored retention sample matching the batch and product, with quantity, custodian, storage location and retention period, is required'
  ];
}

function getPackagingReconciliationIssues(batch, _dispensingRecords = []) {
  if (batch.packagingMode !== 'self_packed') return [];
  const formula = batch.bomSnapshot && Array.isArray(batch.bomSnapshot.ingredients)
    ? batch.bomSnapshot.ingredients : [];
  const packagingIngredients = formula.filter(item => item.itemType === 'packaging');
  if (!packagingIngredients.length) {
    return ['Self-packed batch has no packaging materials in its pinned formula snapshot'];
  }
  const records = Array.isArray(batch.labelReconciliation) ? batch.labelReconciliation : [];
  const consumed = Array.isArray(batch.ingredientsConsumed) ? batch.ingredientsConsumed : [];
  const issues = [];
  for (const ingredient of packagingIngredients) {
    const rawMaterialId = ingredient.rawMaterialId && ingredient.rawMaterialId._id
      ? String(ingredient.rawMaterialId._id) : String(ingredient.rawMaterialId || '');
    const record = records.find(item => String(item.rawMaterialId || '') === rawMaterialId);
    if (!record) {
      issues.push('Packaging material reconciliation is missing for formula material: ' + rawMaterialId);
      continue;
    }
    const issuedFromGenealogy = consumed
      .filter(item => String(item.rawMaterialId && item.rawMaterialId._id ? item.rawMaterialId._id : item.rawMaterialId) === rawMaterialId)
      .reduce((sum, item) => sum + Number(item.qtyConsumed || 0), 0);
    const qtyIssued = Number(record.qtyIssued);
    const qtyUsed = Number(record.qtyUsed);
    const qtyDamaged = Number(record.qtyDamaged);
    const qtyReturned = Number(record.qtyReturnedToStore);
    const qtyUnaccounted = Number(record.unaccountedQty);
    const quantitiesValid = [qtyIssued, qtyUsed, qtyDamaged, qtyReturned, qtyUnaccounted]
      .every(Number.isFinite) && qtyIssued > 0 && qtyUsed >= 0 && qtyDamaged >= 0 &&
      qtyReturned >= 0 && qtyUnaccounted >= 0 &&
      qtyUsed + qtyDamaged + qtyReturned <= qtyIssued + 0.0001;
    const accountedUnissued = quantitiesValid
      ? Math.max(0, qtyIssued - qtyUsed - qtyDamaged - qtyReturned) : NaN;
    if (!record.reconciled || record.auditStatus !== 'passed' || record.discrepancyFlagged ||
      !record.reconciledBy || !record.reconciledAt || !record.verifiedBy || !record.verifiedAt ||
      String(record.reconciledBy) === String(record.verifiedBy) ||
      !quantitiesValid || Math.abs(qtyIssued - issuedFromGenealogy) > 0.0001 ||
      !Number.isFinite(accountedUnissued) || Math.abs(qtyUnaccounted - accountedUnissued) > 0.0001 ||
      qtyUnaccounted > 0.01) {
      issues.push('Independent packaging reconciliation is incomplete, unreconciled or discrepant for formula material: ' + rawMaterialId);
    }
  }
  return issues;
}

function getMaterialGenealogyIssues(batch, dispensingRecords = []) {
  const issues = [];
  const formula = batch.bomSnapshot && batch.bomSnapshot.ingredients;
  if (!Array.isArray(formula) || formula.length === 0) return ['Pinned, non-empty batch formula snapshot is missing'];
  const consumed = Array.isArray(batch.ingredientsConsumed) ? batch.ingredientsConsumed : [];
  const records = Array.isArray(dispensingRecords) ? dispensingRecords : [];
  const verifiedRecords = new Map();
  const verifiedItems = new Map();
  const matchedVerifiedItems = new Set();
  const seenDispensingNos = new Set();
  const seenConsumedLines = new Set();
  if (formula.some(item => item.itemType !== 'packaging') && records.length === 0) {
    issues.push('No independently verified material dispensing records are recorded');
  }
  for (const record of records) {
    const dispensingNo = String(record.dispensingNo || '');
    if (dispensingNo && seenDispensingNos.has(dispensingNo)) {
      issues.push('Duplicate material dispensing record identifier: ' + dispensingNo);
    } else if (dispensingNo) {
      seenDispensingNos.add(dispensingNo);
    }
    const independent = record.status === 'verified' && record.dispensedBy && record.verifiedBy &&
      String(record.dispensedBy) !== String(record.verifiedBy) && record.verifiedAt;
    if (!independent) {
      issues.push('Material dispensing record is not independently verified: ' + (dispensingNo || String(record._id || 'Unknown')));
      continue;
    }
    const stageIndex = Number(record.stageIndex);
    const stage = Number.isInteger(stageIndex) ? (batch.stages || [])[stageIndex] : null;
    if (!dispensingNo || !record.batchNo || String(record.batchNo) !== String(batch.batchNo) ||
      !stage || String(stage.name || '') !== String(record.stageName || '')) {
      issues.push('Verified dispensing record has an invalid batch or manufacturing-stage reference: ' + (dispensingNo || String(record._id || 'Unknown')));
    }
    verifiedRecords.set(dispensingNo, record);
    if (!Array.isArray(record.items) || record.items.length === 0) {
      issues.push('Verified dispensing record has no material lines: ' + dispensingNo);
      continue;
    }
    for (const item of record.items) {
      const entryId = String(item.rawMaterialEntryId?._id || item.rawMaterialEntryId || '');
      const materialId = item.rawMaterialId && item.rawMaterialId._id
        ? String(item.rawMaterialId._id) : String(item.rawMaterialId || '');
      const qtyDispensed = Number(item.qtyDispensed);
      const qtyWasted = Number(item.qtyWasted || 0);
      const wastageReason = String(item.wastageReason || '').trim();
      if (!entryId || !materialId || !item.lotNo ||
        !Number.isFinite(qtyDispensed) || qtyDispensed <= 0 ||
        !Number.isFinite(qtyWasted) || qtyWasted < 0 || qtyWasted > qtyDispensed ||
        (qtyWasted > 0 && !wastageReason)) {
        issues.push('Verified dispensing record contains an incomplete or invalid weighed material line: ' + dispensingNo);
        continue;
      }
      const key = dispensingNo + ':' + entryId;
      if (verifiedItems.has(key)) {
        issues.push('Verified dispensing record contains a duplicate stock-lot line: ' + key);
        continue;
      }
      verifiedItems.set(key, {
        materialId,
        entryId,
        lotNo: String(item.lotNo),
        stageIndex,
        qtyDispensed,
        qtyWasted,
        wastageReason
      });
    }
  }
  if (consumed.length === 0) issues.push('No actual raw-material consumption genealogy is recorded');
  for (const item of consumed) {
    const qty = Number(item.qtyConsumed), wasted = Number(item.qtyWasted || 0);
    if (!item.rawMaterialId || !item.rawMaterialEntryId || !item.batchNo ||
      !Number.isFinite(qty) || qty <= 0 || !Number.isInteger(Number(item.stageIndex)) || !item.dispensingNo) {
      issues.push('A consumed material line is missing its stock lot, dispensing, stage or quantity evidence');
      continue;
    }
    const dispensingNo = String(item.dispensingNo);
    const entryId = String(item.rawMaterialEntryId);
    const key = dispensingNo + ':' + entryId;
    if (seenConsumedLines.has(key)) {
      issues.push('Duplicate batch consumption genealogy line: ' + key);
      continue;
    }
    seenConsumedLines.add(key);
    const verifiedItem = verifiedItems.get(key);
    if (!verifiedRecords.has(dispensingNo) || !verifiedItem) {
      issues.push('Consumed material line is not linked to an independently verified dispensing record: ' + String(item.rawMaterialId));
    } else {
      matchedVerifiedItems.add(key);
      const materialId = item.rawMaterialId && item.rawMaterialId._id
        ? String(item.rawMaterialId._id) : String(item.rawMaterialId);
      if (materialId !== verifiedItem.materialId ||
        Number(item.stageIndex) !== verifiedItem.stageIndex ||
        String(item.batchNo) !== verifiedItem.lotNo) {
        issues.push('Consumed material identity, stock lot or stage does not match its verified dispensing record: ' + String(item.rawMaterialId));
      }
      if (Math.abs(qty - verifiedItem.qtyDispensed) > 0.0001) {
        issues.push('Consumed quantity does not reconcile with independently verified dispensing quantity: ' + String(item.rawMaterialId));
      }
      if (Math.abs(wasted - verifiedItem.qtyWasted) > 0.0001 ||
        (verifiedItem.qtyWasted > 0 && String(item.wastageReason || '').trim() !== verifiedItem.wastageReason)) {
        issues.push('Recorded wastage quantity or reason does not reconcile with independently verified dispensing evidence: ' + String(item.rawMaterialId));
      }
    }
    if (!Number.isFinite(wasted) || wasted < 0 || wasted > qty ||
      (wasted > 0 && !String(item.wastageReason || '').trim())) {
      issues.push('Consumed material line has invalid or unexplained wastage: ' + String(item.rawMaterialId));
    }
  }
  for (const key of verifiedItems.keys()) {
    if (!matchedVerifiedItems.has(key)) {
      issues.push('Verified dispensing line has no matching batch consumption record: ' + key);
    }
  }
  const plannedQty = Number(batch.plannedQty), basis = Number(batch.bomSnapshot.formulationBasis || 100);
  const required = new Map();
  for (const ingredient of formula) {
    if (ingredient.itemType === 'packaging') continue;
    const materialId = ingredient.rawMaterialId && ingredient.rawMaterialId._id
      ? String(ingredient.rawMaterialId._id) : String(ingredient.rawMaterialId || '');
    if (!materialId) { issues.push('A formula ingredient is missing its raw-material identity'); continue; }
    const stageName = String(ingredient.stageName || '').trim().toLowerCase();
    const stageIndex = stageName
      ? (batch.stages || []).findIndex(stage => String(stage.name || '').trim().toLowerCase() === stageName)
      : 0;
    if (stageIndex < 0) { issues.push('Formula ingredient has no matching manufacturing stage: ' + materialId); continue; }
    const expected = ingredient.qtyRequiredForBatch !== undefined && ingredient.qtyRequiredForBatch !== null
      ? Number(ingredient.qtyRequiredForBatch)
      : Number(ingredient.qtyRequired || 0) * (basis > 0 ? plannedQty / basis : 0);
    if (!Number.isFinite(expected) || expected <= 0) { issues.push('Formula ingredient has no valid positive batch quantity: ' + materialId); continue; }
    const key = materialId + ':' + stageIndex;
    const current = required.get(key) || { materialId, stageIndex, expected: 0 };
    current.expected += expected;
    required.set(key, current);
  }
  for (const line of required.values()) {
    const actual = consumed.filter(item => {
      const id = item.rawMaterialId && item.rawMaterialId._id
        ? String(item.rawMaterialId._id) : String(item.rawMaterialId || '');
      return id === line.materialId && Number(item.stageIndex) === line.stageIndex;
    }).reduce((sum, item) => sum + (Number(item.qtyConsumed) || 0), 0);
    if (actual + 0.0001 < line.expected) {
      issues.push('Verified material consumption is below the pinned formula requirement for ' +
        line.materialId + ' at stage ' + line.stageIndex + ' (required ' +
        line.expected.toFixed(4) + ', recorded ' + actual.toFixed(4) + ')');
    }
  }
  return [...new Set(issues)];
}

function getMaterialConsumptionVariances(batch) {
  const formula = batch.bomSnapshot && batch.bomSnapshot.ingredients;
  if (!Array.isArray(formula) || formula.length === 0) return [];
  const consumed = Array.isArray(batch.ingredientsConsumed) ? batch.ingredientsConsumed : [];
  const grouped = new Map();
  formula.forEach((ingredient, ingredientIndex) => {
    if (ingredient.itemType === 'packaging') return;
    const materialId = ingredient.rawMaterialId && ingredient.rawMaterialId._id ? String(ingredient.rawMaterialId._id) : String(ingredient.rawMaterialId || '');
    if (!materialId) return;
    const stageName = String(ingredient.stageName || '').trim();
    const stageIndex = stageName ? (batch.stages || []).findIndex(stage => String(stage.name || '').trim().toLowerCase() === stageName.toLowerCase()) : 0;
    if (stageIndex < 0) return;
    const basis = Number(batch.bomSnapshot.formulationBasis || 100);
    const expected = ingredient.qtyRequiredForBatch !== undefined && ingredient.qtyRequiredForBatch !== null ? Number(ingredient.qtyRequiredForBatch) : Number(ingredient.qtyRequired || 0) * (basis > 0 ? Number(batch.plannedQty) / basis : 0);
    if (!Number.isFinite(expected) || expected <= 0) return;
    const key = materialId + ':' + stageIndex;
    const line = grouped.get(key) || { ingredientIndex, stageName: (batch.stages || [])[stageIndex]?.name || stageName || 'Unassigned', plannedQty: 0, actualQty: 0 };
    line.plannedQty += expected;
    grouped.set(key, line);
  });
  for (const item of consumed) {
    const materialId = item.rawMaterialId && item.rawMaterialId._id ? String(item.rawMaterialId._id) : String(item.rawMaterialId || '');
    const line = grouped.get(materialId + ':' + Number(item.stageIndex));
    const actual = Number(item.qtyConsumed);
    if (line && Number.isFinite(actual) && actual > 0) line.actualQty += actual;
  }
  return [...grouped.values()].map(line => {
    const varianceQty = line.actualQty - line.plannedQty;
    const variancePercent = line.plannedQty > 0 ? (varianceQty / line.plannedQty) * 100 : 0;
    return { ingredientIndex: line.ingredientIndex, stageName: line.stageName, plannedQty: Number(line.plannedQty.toFixed(4)), actualQty: Number(line.actualQty.toFixed(4)), varianceQty: Number(varianceQty.toFixed(4)), variancePercent: Number(variancePercent.toFixed(2)), status: Math.abs(varianceQty) <= 0.0001 ? 'on_plan' : (varianceQty > 0 ? 'over' : 'under') };
  });
}


function materialGenealogyIssueCodes(issues) {
  const rules = [
    ['PINNED_FORMULA_MISSING', /Pinned, non-empty batch formula snapshot is missing/],
    ['MISSING_VERIFIED_DISPENSING', /No independently verified material dispensing records/],
    ['DUPLICATE_DISPENSING_REFERENCE', /Duplicate material dispensing record identifier/],
    ['DISPENSING_NOT_INDEPENDENTLY_VERIFIED', /Material dispensing record is not independently verified/],
    ['DISPENSING_REFERENCE_MISMATCH', /invalid batch or manufacturing-stage reference/],
    ['DISPENSING_LINES_MISSING', /has no material lines/],
    ['DISPENSING_LINE_INVALID', /incomplete or invalid weighed material line/],
    ['CONSUMPTION_GENEALOGY_MISSING', /No actual raw-material consumption genealogy/],
    ['CONSUMPTION_LINE_INCOMPLETE', /consumed material line is missing its stock lot/],
    ['DUPLICATE_CONSUMPTION_LINE', /Duplicate batch consumption genealogy line/],
    ['CONSUMPTION_DISPENSING_LINK_MISSING', /not linked to an independently verified dispensing record/],
    ['CONSUMPTION_IDENTITY_MISMATCH', /identity, stock lot or stage does not match/],
    ['CONSUMPTION_QUANTITY_MISMATCH', /Consumed quantity does not reconcile/],
    ['WASTAGE_EVIDENCE_MISMATCH', /wastage quantity or reason does not reconcile/],
    ['WASTAGE_INVALID', /invalid or unexplained wastage/],
    ['DISPENSING_WITHOUT_CONSUMPTION', /Verified dispensing line has no matching batch consumption record/],
    ['FORMULA_MATERIAL_ID_MISSING', /formula ingredient is missing its raw-material identity/],
    ['FORMULA_STAGE_MISSING', /Formula ingredient has no matching manufacturing stage/],
    ['FORMULA_QUANTITY_INVALID', /Formula ingredient has no valid positive batch quantity/],
    ['FORMULA_CONSUMPTION_SHORTFALL', /below the pinned formula requirement/],
  ];
  return [...new Set(issues.map(issue => {
    const match = rules.find(([, pattern]) => pattern.test(issue));
    return match ? match[0] : 'GENEALOGY_INTEGRITY_FAILURE';
  }))];
}

// GET /api/batch-productions/reconciliation/material-consumption
// Read-only comparison of pinned formula, independently verified dispensing,
// actual consumption genealogy and wastage evidence.

module.exports = {
  getRetentionSampleIssues,
  getPackagingReconciliationIssues,
  getMaterialGenealogyIssues,
  getMaterialConsumptionVariances,
  materialGenealogyIssueCodes,
};
