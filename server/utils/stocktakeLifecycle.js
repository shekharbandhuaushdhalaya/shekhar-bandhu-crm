const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;

function stocktakeError(code, message, status = 400) {
  return Object.assign(new Error(message), { code, status });
}

function normalizeStocktakeInput({ warehouseId, warehouseName, items } = {}) {
  if (typeof warehouseId !== 'string' || !OBJECT_ID_PATTERN.test(warehouseId)) {
    throw stocktakeError('INVALID_STOCKTAKE_WAREHOUSE', 'A valid warehouseId is required');
  }
  const safeWarehouseName = typeof warehouseName === 'string' ? warehouseName.trim() : '';
  if (!safeWarehouseName || safeWarehouseName.length > 120) {
    throw stocktakeError('INVALID_STOCKTAKE_WAREHOUSE', 'warehouseName must contain 1 to 120 characters');
  }
  if (!Array.isArray(items) || items.length === 0 || items.length > 500) {
    throw stocktakeError('INVALID_STOCKTAKE_ITEMS', 'Stocktake must contain between 1 and 500 items');
  }

  const seen = new Set();
  const normalizedItems = items.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw stocktakeError('INVALID_STOCKTAKE_ITEM', `Stocktake item ${index + 1} is invalid`);
    }
    if (typeof item.productId !== 'string' || !OBJECT_ID_PATTERN.test(item.productId)) {
      throw stocktakeError('INVALID_STOCKTAKE_PRODUCT', `Stocktake item ${index + 1} requires a valid productId`);
    }
    const expectedQty = item.expectedQty == null ? 0 : Number(item.expectedQty);
    const countedQty = item.countedQty == null ? 0 : Number(item.countedQty);
    if (!Number.isFinite(expectedQty) || expectedQty < 0 || !Number.isFinite(countedQty) || countedQty < 0) {
      throw stocktakeError('INVALID_STOCKTAKE_QUANTITY', `Stocktake quantities must be finite, non-negative numbers (item ${index + 1})`);
    }
    const batchNo = item.batchNo == null ? '' : String(item.batchNo).trim();
    if (batchNo.length > 100) {
      throw stocktakeError('INVALID_STOCKTAKE_BATCH', `Batch number is too long (item ${index + 1})`);
    }
    const key = `${item.productId.toLowerCase()}:${batchNo.toLowerCase()}`;
    if (seen.has(key)) {
      throw stocktakeError('DUPLICATE_STOCKTAKE_ITEM', `Product and batch are listed more than once (item ${index + 1})`);
    }
    seen.add(key);
    const varianceQty = countedQty - expectedQty;
    return {
      productId: item.productId,
      productName: typeof item.productName === 'string' && item.productName.trim()
        ? item.productName.trim().slice(0, 160)
        : 'Product',
      batchNo,
      expectedQty,
      countedQty,
      varianceQty,
      notes: typeof item.notes === 'string' ? item.notes.trim().slice(0, 500) : '',
    };
  });

  return {
    warehouseId,
    warehouseName: safeWarehouseName,
    items: normalizedItems,
    totalVarianceBoxes: normalizedItems.reduce((sum, item) => sum + item.varianceQty, 0),
  };
}

function assertStocktakeCanComplete(stocktake) {
  if (!stocktake) throw stocktakeError('STOCKTAKE_NOT_FOUND', 'Stocktake run not found', 404);
  if (stocktake.status !== 'draft') {
    const code = stocktake.status === 'completed' ? 'STOCKTAKE_ALREADY_COMPLETED' : 'STOCKTAKE_NOT_COMPLETABLE';
    const message = stocktake.status === 'completed'
      ? 'Stocktake is already completed'
      : 'Only draft stocktakes can be completed';
    throw stocktakeError(code, message, 409);
  }
}

module.exports = { normalizeStocktakeInput, assertStocktakeCanComplete };
