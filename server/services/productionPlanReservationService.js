const { normalizeUnit, calculateBatchIngredientRequirement } = require('../utils/productionFormula');

/**
 * Moves already-reserved plan stock into a batch reservation without changing
 * RawMaterialEntry.reservedQty. The stock balance remains reserved throughout;
 * only the owning document changes, inside the caller's MongoDB transaction.
 */
function transferPlanReservations(plan, requirements) {
  if (!plan || !Array.isArray(plan.materialReservations)) {
    throw new Error('Approved production plan has no material reservation ledger');
  }

  const remainingReservations = plan.materialReservations.map(item => ({
    rawMaterialId: item.rawMaterialId,
    rawMaterialEntryId: item.rawMaterialEntryId,
    batchNo: item.batchNo || '',
    qty: Number(item.qty || 0)
  }));
  const transferred = [];

  for (const requirement of requirements) {
    let remaining = Number(requirement.qtyNeeded || 0);
    if (!Number.isFinite(remaining) || remaining < 0) {
      throw new Error('Production batch contains an invalid material requirement');
    }
    for (const reservation of remainingReservations) {
      if (remaining <= 0.0001) break;
      if (String(reservation.rawMaterialId) !== String(requirement.rawMaterialId)) continue;
      const available = Math.max(0, Number(reservation.qty || 0));
      const take = Number(Math.min(remaining, available).toFixed(4));
      if (take <= 0.0001) continue;
      transferred.push({
        rawMaterialId: reservation.rawMaterialId,
        rawMaterialEntryId: reservation.rawMaterialEntryId,
        qtyReserved: take,
        batchNo: reservation.batchNo || '',
        stageName: requirement.stageName || ''
      });
      reservation.qty = Number((reservation.qty - take).toFixed(4));
      remaining = Number((remaining - take).toFixed(4));
    }
    if (remaining > 0.0001) {
      const error = new Error('Approved production plan does not hold enough reserved stock for this planned batch');
      error.code = 'PLAN_RESERVATION_HANDOFF_INCOMPLETE';
      error.rawMaterialId = String(requirement.rawMaterialId);
      error.shortageQty = remaining;
      throw error;
    }
  }

  plan.materialReservations = remainingReservations.filter(item => item.qty > 0.0001);
  return transferred;
}

function getPlannedBatchIngredientRequirements(plannedBatch) {
  const snapshot = plannedBatch && plannedBatch.bomSnapshot;
  const basis = Number(snapshot && snapshot.formulationBasis);
  const plannedQty = Number(plannedBatch && plannedBatch.plannedQty);
  const formulationOutputQty = Number(snapshot && snapshot.formulationOutputQty);
  if (!snapshot || !Array.isArray(snapshot.ingredients) || !Number.isFinite(basis) || basis <= 0 ||
      !Number.isFinite(plannedQty) || plannedQty <= 0 ||
      !Number.isFinite(formulationOutputQty) || formulationOutputQty <= 0 ||
      !snapshot.formulationOutputUnit ||
      normalizeUnit(snapshot.formulationOutputUnit) !== normalizeUnit(snapshot.formulationBasisUnit || 'ml')) {
    throw new Error('Production plan has an invalid pinned recipe or missing verified output-unit conversion; recreate the draft plan');
  }
  const formulationScale = formulationOutputQty / basis;
  return snapshot.ingredients.map(ingredient => {
    const isPackaging = ingredient.itemType === 'packaging' || ingredient.isPrintedMaterial === true;
    const perUnit = Number(ingredient.qtyRequired);
    if (!ingredient.rawMaterialId || !Number.isFinite(perUnit) || perUnit < 0) {
      throw new Error('Production plan contains an invalid pinned material requirement');
    }
    return {
      rawMaterialId: ingredient.rawMaterialId,
      qtyNeeded: calculateBatchIngredientRequirement({
        qtyRequired: perUnit,
        isPackaging,
        plannedQty,
        formulationScale
      }),
      stageName: ingredient.stageName || ''
    };
  }).filter(item => item.qtyNeeded > 0);
}

function sortStockLotsFEFO(entries) {
  return [...(entries || [])].sort((a, b) => {
    if (a.expiryDate && b.expiryDate) return new Date(a.expiryDate) - new Date(b.expiryDate);
    if (a.expiryDate && !b.expiryDate) return -1;
    if (!a.expiryDate && b.expiryDate) return 1;
    const createdOrder = new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
    return createdOrder || String(a._id).localeCompare(String(b._id));
  });
}

module.exports = { transferPlanReservations, getPlannedBatchIngredientRequirements, sortStockLotsFEFO };
