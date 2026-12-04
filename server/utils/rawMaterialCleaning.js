function calculateRawMaterialCleaning({ currentQty, reservedQty = 0, cleanedQty }) {
  const current = Number(currentQty);
  const reserved = Number(reservedQty);
  const cleaned = Number(cleanedQty);

  if (!Number.isFinite(current) || current < 0 ||
      !Number.isFinite(reserved) || reserved < 0 ||
      !Number.isFinite(cleaned) || cleaned < 0) {
    throw Object.assign(new Error('Cleaning quantities must be finite, non-negative numbers'), {
      statusCode: 400, code: 'INVALID_CLEANING_QUANTITY'
    });
  }
  if (cleaned > current) {
    throw Object.assign(new Error('cleanedQty cannot exceed current quantity'), {
      statusCode: 400, code: 'CLEANED_QTY_EXCEEDS_STOCK'
    });
  }
  if (cleaned < reserved) {
    throw Object.assign(new Error('Cleaning cannot reduce stock below its reserved quantity; release or reconcile reservations first'), {
      statusCode: 409, code: 'CLEANING_BELOW_RESERVED_STOCK'
    });
  }

  const loss = Number((current - cleaned).toFixed(3));
  return {
    cleanedQty: cleaned,
    loss,
    lossPercent: current > 0 ? Number(((loss / current) * 100).toFixed(2)) : 0
  };
}

module.exports = { calculateRawMaterialCleaning };
