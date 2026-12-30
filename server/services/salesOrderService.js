const Order = require('../models/Order');
const Challan = require('../models/Challan');
const Customer = require('../models/Customer');
const Product = require('../models/Product');
const Warehouse = require('../models/Warehouse');
const InventoryEntry = require('../models/InventoryEntry');
const BatchProduction = require('../models/BatchProduction');
const { generateAtomicDocumentNumber, getNextSequenceValue } = require('../utils/documentCounter');
const { priceOrderItems, evaluateOrderApproval, money } = require('./salesPricingService');
const { loadSalesOrderFulfillmentReadData } = require('./salesOrderFulfillmentReadService');
const { assertDispatchAllowed } = require('./creditControlService');

function salesOrderError(code, message, status = 400) {
  const error = new Error(message);
  error.code = code;
  error.status = status;
  return error;
}

async function resolvePricedRows(customer, rawItems) {
  const productRows = [];
  for (const row of rawItems || []) {
    const qty = Number(row.qty || 0);
    if (!(qty > 0)) throw salesOrderError('INVALID_QUANTITY', 'Every order quantity must be greater than zero');
    if (typeof row.productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(row.productId)) throw salesOrderError('INVALID_PRODUCT_ID', 'Every order line requires a valid product identifier');
    const product = await Product.findOne({ _id: { $eq: row.productId } });
    if (!product) throw salesOrderError('PRODUCT_NOT_FOUND', `Product not found: ${row.productId}`, 404);
    productRows.push({ product, qty });
  }
  if (!productRows.length) throw salesOrderError('INVALID_ORDER', 'At least one product is required');
  const priced = await priceOrderItems(customer, productRows);
  const approval = await evaluateOrderApproval(customer, priced.items, priced.totalAmount);
  return { ...priced, ...approval };
}

async function resolveFixedPricedRows(customer, rawItems) {
  const items = [];
  for (const row of rawItems || []) {
    if (typeof row.productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(row.productId)) throw salesOrderError('INVALID_PRODUCT_ID', 'Every fixed-price line requires a valid product identifier');
    const qty = Number(row.qty || 0);
    const price = Number(row.price ?? row.rate ?? 0);
    const freeQty = Number(row.freeQty || 0);
    if (!(qty > 0) || !Number.isFinite(price) || price < 0 || !Number.isFinite(freeQty) || freeQty < 0) {
      throw salesOrderError('INVALID_ORDER_ITEM', 'Every fixed-price order line requires a positive quantity and non-negative price/free quantity');
    }
    const product = await Product.findOne({ _id: { $eq: row.productId } });
    if (!product) throw salesOrderError('PRODUCT_NOT_FOUND', `Product not found: ${row.productId}`, 404);
    items.push({
      productId: product._id,
      name: row.name || product.name,
      qty,
      price,
      size: product.size || '',
      fulfilledQty: 0,
      backorderedQty: qty + freeQty,
      freeQty,
      discountPercent: Number(row.discountPercent || 0),
      pricingSource: row.pricingSource || 'source_document',
      schemeCode: row.schemeCode || '',
    });
  }
  if (!items.length) throw salesOrderError('INVALID_ORDER', 'At least one product is required');
  const totalAmount = money(items.reduce((sum, item) => sum + item.price * item.qty, 0));
  const approval = await evaluateOrderApproval(customer, items, totalAmount);
  return {
    items,
    totalAmount,
    pricingSummary: {
      subtotal: totalAmount,
      discount: 0,
      schemeBenefit: money(items.reduce((sum, item) => sum + item.freeQty * item.price, 0)),
    },
    ...approval,
  };
}

async function createSalesOrder(payload, options = {}) {
  if (!options.customer && (typeof payload.customerId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(payload.customerId))) {
    throw salesOrderError('INVALID_CUSTOMER_ID', 'A valid customer identifier is required');
  }
  const customer = options.customer || await Customer.findOne({ _id: { $eq: payload.customerId } });
  if (!customer) throw salesOrderError('CUSTOMER_NOT_FOUND', 'Customer not found', 404);

  const clientOrderRef = String(payload.clientOrderRef || '').trim();
  if (clientOrderRef) {
    const existing = await Order.findOne({ clientOrderRef: { $eq: clientOrderRef }, customerId: { $eq: customer._id } });
    if (existing) return { order: existing, idempotent: true, approvalRequired: existing.approvalRequired };
  }

  let warehouse = null;
  if (payload.warehouseId) {
    if (typeof payload.warehouseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(payload.warehouseId)) throw salesOrderError('INVALID_WAREHOUSE_ID', 'A valid warehouse identifier is required');
    warehouse = await Warehouse.findOne({ _id: { $eq: payload.warehouseId } });
    if (!warehouse) throw salesOrderError('WAREHOUSE_NOT_FOUND', 'Warehouse not found', 404);
  }

  let priced = options.fixedPricing
    ? await resolveFixedPricedRows(customer, payload.items || [])
    : await resolvePricedRows(customer, payload.items || []);
  if (options.preApproved) {
    priced = { ...priced, approvalRequired: false };
  }
  const orderNo = await generateAtomicDocumentNumber('salesOrderNo_SO', 'SO-', 5);
  const approvalStatus = priced.approvalRequired ? 'pending_approval' : (options.preApproved ? 'approved' : 'none');
  const status = priced.approvalRequired ? 'pending' : 'processing';
  const sourceType = payload.sourceType || options.sourceType || 'direct';
  const sourcePersonId = payload.sourcePersonId || null;
  const sourcePersonName = payload.sourcePersonName || '';

  const order = await Order.create({
    orderNo,
    clientOrderRef,
    orderChannel: payload.orderChannel || options.orderChannel || 'crm',
    customerId: customer._id,
    name: customer.company || customer.name,
    email: customer.email || options.fallbackEmail || 'sales@local.invalid',
    phone: customer.phone || '-',
    shippingAddress: payload.shippingAddress || customer.shippingAddress?.street || customer.billingAddress?.street || '-',
    billingAddress: payload.billingAddress || customer.billingAddress?.street || '',
    customerPoNo: payload.customerPoNo || '',
    expectedDeliveryDate: payload.expectedDeliveryDate || null,
    priority: payload.priority || 'normal',
    paymentTerms: customer.paymentTerms || '',
    creditDays: Number(customer.creditDays || 0),
    warehouseId: warehouse?._id || null,
    warehouseName: warehouse?.name || '',
    items: priced.items,
    totalAmount: priced.totalAmount,
    status,
    sourceType,
    sourcePersonId,
    sourcePersonName,
    mrId: sourceType === 'mr' && sourcePersonId ? sourcePersonId : null,
    mrName: sourceType === 'mr' ? sourcePersonName : '',
    adminNotes: `${options.notePrefix || ''}${payload.notes || ''}`.trim(),
    approvalRequired: priced.approvalRequired,
    approvalStatus,
    createdByUserId: payload.createdByUserId || null,
    createdByName: payload.createdByName || '',
    pricingSummary: priced.pricingSummary,
  });

  return {
    order,
    idempotent: false,
    approvalRequired: priced.approvalRequired,
    credit: priced.credit,
    policy: priced.policy,
  };
}


function sortInventoryEntriesFefo(entries = []) {
  const time = value => {
    const parsed = value ? new Date(value).getTime() : Number.NaN;
    return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
  };
  return [...entries].sort((a, b) =>
    time(a.expiryDate) - time(b.expiryDate) ||
    time(a.mfgDate) - time(b.mfgDate) ||
    time(a.createdAt) - time(b.createdAt)
  );
}

async function assertMarketReleasedEntry(entry) {
  if (entry.marketReleased === false) {
    throw salesOrderError('PRODUCTION_BATCH_NOT_RELEASED', `Production batch ${entry.batchNo || ''} has not received independent market release`.trim(), 409);
  }
  let batch = null;
  if (entry.productionBatchId) {
    batch = await BatchProduction.findById(entry.productionBatchId).select('batchNo status qcStatus releasedBy releasedAt').lean();
  } else if (entry.manufacturingUnitId || entry.vendorName === 'In-House Production') {
    batch = await BatchProduction.findOne({
      batchNo: entry.batchNo,
      ...(entry.manufacturingUnitId ? { manufacturingUnitId: entry.manufacturingUnitId } : {})
    }).select('batchNo status qcStatus releasedBy releasedAt').lean();
    if (!batch) {
      throw salesOrderError('PRODUCTION_BATCH_RELEASE_UNVERIFIED', `Cannot verify market release for in-house production lot ${entry.batchNo || '(no batch number)'}`, 409);
    }
  }
  if (batch && (batch.status !== 'completed' || batch.qcStatus !== 'approved' || !batch.releasedBy || !batch.releasedAt)) {
    throw salesOrderError('PRODUCTION_BATCH_NOT_RELEASED', `Production batch ${batch.batchNo} has not received independent market release`, 409);
  }
}

const nonExpiredFilter = () => ({
  $or: [
    { expiryDate: null },
    { expiryDate: { $exists: false } },
    { expiryDate: { $gt: new Date() } },
  ],
});


function allocateBillingAcrossLots(lots, { paidRemaining, freeRemaining }) {
  let paid = paidRemaining;
  let free = freeRemaining;
  return lots.map((lot) => {
    const qty = Number(lot.qty || 0);
    const billableQty = Math.min(qty, Math.max(0, paid));
    paid -= billableQty;
    const freeQty = qty - billableQty;
    free -= freeQty;
    if (free < -0.0001) {
      throw salesOrderError('FULFILLMENT_EXCEEDS_REMAINING', 'Fulfillment exceeds the remaining order quantity', 409);
    }
    return { ...lot, billableQty, freeQty };
  });
}

// Stock is recorded per pack (12, 20, 24 to a box), and the order line carries no pack of its
// own, so a caller that does not name one gets the pack of the lot FEFO would issue anyway.
async function resolveIssuePacking({ requestRow, warehouse, product }) {
  const requested = Number(requestRow.packing || 0);
  if (requested > 0) return requested;
  const filter = {
    warehouseId: warehouse._id,
    productId: product._id,
    qcStatus: 'approved',
    marketReleased: { $ne: false },
    qtyBoxes: { $gt: 0 },
    ...nonExpiredFilter(),
  };
  if (requestRow.inventoryEntryId) filter._id = { $eq: requestRow.inventoryEntryId };
  if (requestRow.batchNo) filter.batchNo = requestRow.batchNo;
  // The earliest lot decides the pack, so a window of the soonest-expiring ones is enough.
  const lots = await InventoryEntry.find(filter).sort({ expiryDate: 1, mfgDate: 1, _id: 1 }).limit(50).lean();
  const earliest = sortInventoryEntriesFefo(lots)[0];
  return earliest ? Number(earliest.packing || 1) : 1;
}

async function resolveRequestedLots({ orderItem, requestRow, warehouse, product, prior }) {
  const physicalRemaining = Math.max(
    0,
    Number(orderItem.qty || 0) + Number(orderItem.freeQty || 0) - Number(orderItem.fulfilledQty || 0)
  );
  const qty = Number(requestRow.qty || 0);
  if (!(qty > 0) || qty > physicalRemaining + 0.0001) {
    throw salesOrderError(
      'FULFILLMENT_EXCEEDS_REMAINING',
      `${orderItem.name}: remaining ${physicalRemaining}, requested ${qty}`,
      409
    );
  }

  if (!product) throw salesOrderError('PRODUCT_NOT_FOUND', `Product not found: ${orderItem.name}`, 404);
  const packing = await resolveIssuePacking({ requestRow, warehouse, product });
  const base = {
    productId: product._id,
    name: orderItem.name,
    rate: Number(orderItem.price || 0),
    packing,
    hsnCode: product.hsnCode || '',
    gstRate: Number(product.gstRate || 0),
  };
  const commonFilter = {
    warehouseId: warehouse._id,
    productId: product._id,
    packing,
    qcStatus: 'approved',
    marketReleased: { $ne: false },
    qtyBoxes: { $gt: 0 },
    ...nonExpiredFilter(),
  };
  const lots = [];

  if (requestRow.inventoryEntryId) {
    if (typeof requestRow.inventoryEntryId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(requestRow.inventoryEntryId)) throw salesOrderError('INVALID_INVENTORY_ENTRY_ID', 'A valid stock-lot identifier is required');
    const entry = await InventoryEntry.findOne({ _id: { $eq: requestRow.inventoryEntryId }, ...commonFilter }).lean();
    if (!entry || Number(entry.qtyBoxes || 0) < qty) {
      throw salesOrderError('BATCH_STOCK_UNAVAILABLE', `${orderItem.name}: selected stock slot is unavailable or insufficient`, 409);
    }
    await assertMarketReleasedEntry(entry);
    lots.push({ ...base, qty, inventoryEntryId: entry._id, batchNo: entry.batchNo || '', vendorId: entry.vendorId || '', vendorName: entry.vendorName || '' });
  } else if (requestRow.batchNo) {
    if (typeof requestRow.batchNo !== 'string' || requestRow.batchNo.length > 100) throw salesOrderError('INVALID_BATCH_NO', 'A valid batch number is required');
    if (requestRow.vendorId !== undefined && (typeof requestRow.vendorId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(requestRow.vendorId))) throw salesOrderError('INVALID_VENDOR_ID', 'A valid vendor identifier is required');
    const batchFilter = { ...commonFilter, batchNo: { $eq: requestRow.batchNo } };
    if (requestRow.vendorId) batchFilter.vendorId = { $eq: requestRow.vendorId };
    const matches = await InventoryEntry.find(batchFilter).limit(2).lean();
    if (!matches.length) throw salesOrderError('BATCH_STOCK_UNAVAILABLE', `${orderItem.name}: selected batch is unavailable`, 409);
    if (matches.length > 1 && !requestRow.vendorId) {
      throw salesOrderError('BATCH_AMBIGUOUS', `${orderItem.name}: batch ${requestRow.batchNo} exists in more than one stock slot; select the exact lot`, 409);
    }
    const entry = matches[0];
    await assertMarketReleasedEntry(entry);
    if (Number(entry.qtyBoxes || 0) < qty) {
      throw salesOrderError('BATCH_STOCK_UNAVAILABLE', `${orderItem.name}: selected batch has only ${entry.qtyBoxes} boxes`, 409);
    }
    lots.push({ ...base, qty, inventoryEntryId: entry._id, batchNo: entry.batchNo || '', vendorId: entry.vendorId || '', vendorName: entry.vendorName || '' });
  } else {
    const entries = sortInventoryEntriesFefo(await InventoryEntry.find(commonFilter).lean());
    let remaining = qty;
    for (const entry of entries) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, Number(entry.qtyBoxes || 0));
      if (!(take > 0)) continue;
      await assertMarketReleasedEntry(entry);
      lots.push({ ...base, qty: take, inventoryEntryId: entry._id, batchNo: entry.batchNo || '', vendorId: entry.vendorId || '', vendorName: entry.vendorName || '' });
      remaining -= take;
    }
    if (remaining > 0.0001) {
      throw salesOrderError('INSUFFICIENT_STOCK', `Insufficient approved non-expired stock for ${orderItem.name}. Short by ${money(remaining)} boxes.`, 409);
    }
  }

  return allocateBillingAcrossLots(lots, {
    paidRemaining: Math.max(0, Number(orderItem.qty || 0) - prior.billable),
    freeRemaining: Math.max(0, Number(orderItem.freeQty || 0) - prior.free),
  });
}

async function createDraftFulfillment(order, payload) {
  if (order.approvalRequired && order.approvalStatus !== 'approved') {
    throw salesOrderError('ORDER_APPROVAL_REQUIRED', 'Order must be approved before fulfillment', 409);
  }
  if (['draft', 'cancelled', 'fulfilled', 'shipped', 'delivered'].includes(order.status)) {
    throw salesOrderError('ORDER_NOT_FULFILLABLE', `Order is ${order.status}`, 409);
  }
  if (!order.customerId) throw salesOrderError('ORDER_CUSTOMER_REQUIRED', 'Sales Order must be linked to a customer', 409);

  const customer = await Customer.findOne({ _id: { $eq: order.customerId } });
  if (customer) {
    await assertDispatchAllowed({ customer, order, amount: Number(order.totalAmount || 0) });
  }

  const warehouseId = payload.warehouseId || (order.warehouseId ? String(order.warehouseId) : '');
  if (typeof warehouseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(warehouseId)) throw salesOrderError('INVALID_WAREHOUSE_ID', 'A valid fulfillment warehouse identifier is required');
  const warehouse = await Warehouse.findOne({ _id: { $eq: warehouseId } });
  if (!warehouse) throw salesOrderError('WAREHOUSE_NOT_FOUND', 'Warehouse not found', 404);

  // Callers pass the id straight off `order.items`, where Mongoose hands back an ObjectId.
  const requestRows = (payload.items || []).map((row) => ({
    ...row,
    productId: row.productId === undefined || row.productId === null ? '' : String(row.productId),
  }));
  const orderItemsByProductId = new Map((order.items || []).map(item => [String(item.productId), item]));
  const productIds = [...new Set(requestRows.map(row => {
    if (typeof row.productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(row.productId)) throw salesOrderError('INVALID_PRODUCT_ID', 'Every fulfillment line requires a valid product identifier');
    if (!orderItemsByProductId.has(row.productId)) throw salesOrderError('ORDER_ITEM_NOT_FOUND', 'Item does not belong to this order', 409);
    return row.productId;
  }))];
  const { productsById, priorByProductId } = await loadSalesOrderFulfillmentReadData({ productIds, orderId: order._id, models: { Product, Challan } });
  const challanItems = [];
  for (const row of requestRows) {
    const orderItem = orderItemsByProductId.get(row.productId);
    const product = productsById.get(String(orderItem.productId));
    if (!product) throw salesOrderError('PRODUCT_NOT_FOUND', `Product not found: ${orderItem.name}`, 404);
    const prior = priorByProductId.get(String(orderItem.productId)) || { physical: 0, billable: 0, free: 0 };
    challanItems.push(...await resolveRequestedLots({ orderItem, requestRow: row, warehouse, product, prior }));
  }
  if (!challanItems.length) throw salesOrderError('EMPTY_FULFILLMENT', 'Select quantities to fulfill');

  const challanNo = await generateAtomicDocumentNumber('challanNo_CH', 'CH-', 5);
  const baseAmount = money(challanItems.reduce(
    (sum, item) => sum + Number(item.billableQty || 0) * Number(item.rate || 0),
    0
  ));
  const fulfillmentSequence = await getNextSequenceValue(`salesOrderFulfillment_${order._id}`);
  const challan = await Challan.create({
    challanNo,
    challanType: 'sale',
    salesOrderId: order._id,
    customerId: order.customerId,
    fulfillmentSequence,
    partyName: order.name,
    shippingAddress: order.shippingAddress,
    warehouseId: warehouse._id,
    warehouseName: warehouse.name,
    items: challanItems,
    status: 'draft',
    mode: 'pakka',
    baseAmount,
    nettTotal: baseAmount,
  });
  await Order.updateOne({ _id: order._id }, { $addToSet: { challanIds: challan._id } });
  return challan;
}

module.exports = {
  createSalesOrder,
  createDraftFulfillment,
  resolvePricedRows,
  salesOrderError,
  sortInventoryEntriesFefo,
  assertMarketReleasedEntry,
};
