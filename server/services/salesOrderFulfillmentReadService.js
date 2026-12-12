'use strict';
function summarizePriorFulfillment(challans, productId) {
  let physical = 0, billable = 0;
  for (const row of challans.flatMap(challan => challan.items || []).filter(item => String(item.productId) === String(productId))) {
    const qty = Number(row.qty || 0);
    physical += qty;
    billable += row.billableQty == null ? Math.max(0, qty - Number(row.freeQty || 0)) : Number(row.billableQty || 0);
  }
  return { physical, billable, free: Math.max(0, physical - billable) };
}
async function loadSalesOrderFulfillmentReadData({ productIds = [], orderId, models }) {
  const ids = [...new Set(productIds.map(String))];
  if (!ids.length) return { productsById: new Map(), priorByProductId: new Map() };
  const [products, challans] = await Promise.all([
    models.Product.find({ _id: { $in: ids } }),
    models.Challan.find({ salesOrderId: orderId, status: 'finalized', inventoryPostingStatus: 'posted' }).select('items').lean()
  ]);
  return {
    productsById: new Map(products.map(product => [String(product._id), product])),
    priorByProductId: new Map(ids.map(id => [id, summarizePriorFulfillment(challans, id)]))
  };
}
module.exports = { loadSalesOrderFulfillmentReadData, summarizePriorFulfillment };
