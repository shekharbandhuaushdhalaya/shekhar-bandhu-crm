const DAY_MS = 24 * 60 * 60 * 1000;
const REPORT_LIMIT = 1000;
function recallKey(productId, batchNo) {
  const product = String(productId?._id || productId || '');
  const batch = String(batchNo || '').trim().toUpperCase();
  return product && batch ? `${product}:${batch}` : null;
}
function buildMrSampleStockExceptionReport({ bags = [], returns = [], recalls = [], now = new Date(), limit = REPORT_LIMIT }) {
  const currentTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (!Number.isFinite(currentTime)) throw new TypeError('A valid report timestamp is required');
  if (!Number.isInteger(limit) || limit < 1 || limit > REPORT_LIMIT) throw new TypeError('Invalid report limit');
  const recallKeys = new Set(recalls.map(item => recallKey(item.productId, item.batchNo)).filter(Boolean));
  const items = [];
  let reportTruncated = false;
  const totals = {
    expired: { records: 0, quantity: 0 }, near_expiry: { records: 0, quantity: 0 },
    missing_expiry: { records: 0, quantity: 0 }, recalled: { records: 0, quantity: 0 },
    missing_batch_lineage: { records: 0, quantity: 0 }, missing_source_lot_lineage: { records: 0, quantity: 0 }, quarantined_return: { records: 0, quantity: 0 }
  };
  for (const bag of bags.slice(0, limit)) {
    if (items.length >= limit) { reportTruncated = true; break; }
    const quantity = Math.max(0, Number(bag.qty) || 0);
    if (!quantity) continue;
    const key = recallKey(bag.productId, bag.batchNo);
    const expiryTime = bag.expiryDate ? new Date(bag.expiryDate).getTime() : NaN;
    const sourceAllocations = Array.isArray(bag.sourceAllocations) ? bag.sourceAllocations : [];
    const sourceQty = sourceAllocations.reduce((sum, allocation) => sum + Number(allocation.qty || 0), 0);
    const sourceLineageComplete = sourceAllocations.length > 0 &&
      Math.abs(sourceQty - quantity) < 0.0001 &&
      sourceAllocations.every(allocation =>
        Boolean(allocation.sourceInventoryEntryId && allocation.warehouseId) &&
        Number.isInteger(Number(allocation.qty)) && Number(allocation.qty) > 0 &&
        Number.isInteger(Number(allocation.packing)) && Number(allocation.packing) > 0 &&
        Boolean(allocation.expiryDate && Number.isFinite(new Date(allocation.expiryDate).getTime()))
      );
    let category = null;
    if (key && recallKeys.has(key)) category = 'recalled';
    else if (!String(bag.batchNo || '').trim()) category = 'missing_batch_lineage';
    else if (!Number.isFinite(expiryTime)) category = 'missing_expiry';
    else if (expiryTime <= currentTime) category = 'expired';
    else if (expiryTime <= currentTime + 30 * DAY_MS) category = 'near_expiry';
    else if (!sourceLineageComplete) category = 'missing_source_lot_lineage';
    if (!category) continue;
    totals[category].records += 1;
    totals[category].quantity += quantity;
    items.push({
      type: 'mr_field_bag', category, mrId: bag.mrId?._id || bag.mrId || null,
      mrName: bag.mrId?.name || '', productId: bag.productId?._id || bag.productId || null,
      productName: bag.productId?.name || '', sku: bag.productId?.sku || '',
      batchNo: bag.batchNo || '', expiryDate: bag.expiryDate || null, quantity, sourceLineageComplete
    });
  }
  for (const record of returns.slice(0, limit)) {
    if (items.length >= limit) { reportTruncated = true; break; }
    if (record.status !== 'quarantined') continue;
    for (const line of record.items || []) {
      if (items.length >= limit) { reportTruncated = true; break; }
      const quantity = Math.max(0, Number(line.qty) || 0);
      if (!quantity) continue;
      totals.quarantined_return.records += 1;
      totals.quarantined_return.quantity += quantity;
      items.push({
        type: 'mr_sample_return', category: 'quarantined_return', returnId: record._id,
        returnNo: record.returnNo, mrId: record.mrId?._id || record.mrId || null,
        mrName: record.mrId?.name || '', productId: line.productId?._id || line.productId || null,
        productName: line.productId?.name || '', sku: line.productId?.sku || '',
        batchNo: line.batchNo || '', expiryDate: line.expiryDate || null, quantity,
        condition: line.condition || '', returnStatus: record.status
      });
    }
  }
  return { generatedAt: new Date(currentTime), nearExpiryDays: 30, limit, items, totals, truncated: reportTruncated, quarantinedReturnsAreNotUsableStock: true };
}
module.exports = { buildMrSampleStockExceptionReport, REPORT_LIMIT };
