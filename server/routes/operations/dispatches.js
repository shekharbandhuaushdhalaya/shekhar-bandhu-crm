const express = require('express');
const router = express.Router();
const Dispatch = require('../../models/Dispatch');
const InventoryEntry = require('../../models/InventoryEntry');
const Challan = require('../../models/Challan');
const Invoice = require('../../models/Invoice');
const Order = require('../../models/Order');
const { validate } = require('../../middleware/validate');
const { authorize } = require('../../middleware/authorize');
const schemas = require('../../validation/schemas');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const idempotency = require('../../middleware/requiredIdempotency');

const TRANSITIONS = {
  pending: new Set(['pending', 'dispatched', 'in_transit', 'out_for_delivery', 'delivered', 'returned']),
  dispatched: new Set(['dispatched', 'in_transit', 'out_for_delivery', 'delivered', 'returned']),
  in_transit: new Set(['in_transit', 'out_for_delivery', 'delivered', 'returned']),
  out_for_delivery: new Set(['out_for_delivery', 'delivered', 'returned']),
  delivered: new Set(['delivered']),
  returned: new Set(['returned']),
};

async function nextDispatchNo() {
  return generateAtomicDocumentNumber('dispatchNo', 'DSP-', 5);
}

function escapeRegex(value) {
  return String(value || '').slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function logisticsFields(body = {}) {
  const allowed = ['transporter','lrNo','vehicleNo','courierName','trackingId','trackingUrl','totalBoxes','totalWeight','freightCharge','status','notes','dispatchDate','proofOfDelivery'];
  return Object.fromEntries(allowed.filter(k => Object.prototype.hasOwnProperty.call(body, k)).map(k => [k, body[k]]));
}

const { recomputeOrderLogisticsFromChallan } = require('../../services/dispatchService');
async function hydrateDispatchSource(challanId) {
  const challan = await Challan.findOne({
    _id: { $eq: challanId },
    challanType: 'sale',
    status: 'finalized',
    inventoryPostingStatus: 'posted',
  }).lean();
  if (!challan) {
    const error = new Error('A posted Sale Challan is required before creating Dispatch');
    error.code = 'POSTED_CHALLAN_REQUIRED';
    throw error;
  }
  if (await Dispatch.exists({ challanId: challan._id })) {
    const error = new Error('A Dispatch already exists for this Challan');
    error.code = 'DISPATCH_ALREADY_EXISTS';
    throw error;
  }
  const order = challan.salesOrderId ? await Order.findById(challan.salesOrderId).lean() : null;
  const invoice = challan.invoiceId ? await Invoice.findById(challan.invoiceId).lean() : null;
  return { challan, order, invoice };
}

router.get('/', authorize('dispatch:view'), async (req, res) => {
  try {
    // Express 5's simple query parser preserves bracket/operator syntax in the key
    // (for example, `search[$ne]`) instead of producing an object-valued `search`.
    // Reject those keys explicitly so malformed search input cannot be ignored.
    if (Object.keys(req.query || {}).some(key => [46, 36, 91, 93].some(code => key.includes(String.fromCharCode(code))))) {
      return res.status(400).json({ error: 'Unsupported query parameter syntax', code: 'INVALID_DISPATCH_QUERY' });
    }
    const { status, search, from, to } = req.query;
    const event = typeof req.query.event === 'string' ? req.query.event : 'dispatch';
    if (req.query.search !== undefined && (typeof req.query.search !== 'string' || req.query.search.length > 100)) {
      return res.status(400).json({ error: 'Search must be plain text of at most 100 characters', code: 'INVALID_DISPATCH_SEARCH' });
    }
    if (!['dispatch', 'delivery', 'recorded'].includes(event)) {
      return res.status(400).json({ error: 'event must be dispatch, delivery or recorded', code: 'INVALID_DISPATCH_EVENT' });
    }
    if ((from && !to) || (!from && to)) {
      return res.status(400).json({ error: 'Both from and to dates are required', code: 'INVALID_DATE_RANGE' });
    }
    const filter = {};
    if (from && to) {
      const parseBound = (value, isEnd) => {
        if (typeof value !== 'string') return null;
        const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
        const parsed = new Date(dateOnly ? value + 'T00:00:00.000Z' : value);
        if (!Number.isFinite(parsed.getTime())) return null;
        if (dateOnly && parsed.toISOString().slice(0, 10) !== value) return null;
        if (isEnd) parsed.setTime(parsed.getTime() + (dateOnly ? 86400000 : 1));
        return parsed;
      };
      const fromDate = parseBound(from, false);
      const toExclusive = parseBound(to, true);
      if (!fromDate || !toExclusive || fromDate >= toExclusive) {
        return res.status(400).json({ error: 'A valid inclusive date range is required', code: 'INVALID_DATE_RANGE' });
      }
      const dateField = event === 'delivery' ? 'deliveredAt' : event === 'recorded' ? 'createdAt' : 'dispatchDate';
      filter[dateField] = { $gte: fromDate, $lt: toExclusive };
    }
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    if (typeof status === 'string' && status !== 'all' && status.length <= 40) filter.status = status;
    const safeSearchText = typeof search === 'string' ? search.trim().slice(0, 100) : '';
    if (safeSearchText) { const safeSearch = new RegExp(escapeRegex(safeSearchText), 'i'); filter.$or = [
      { customerName: safeSearch }, { dispatchNo: safeSearch }, { invoiceNo: safeSearch },
      { challanNo: safeSearch }, { lrNo: safeSearch }, { trackingId: safeSearch },
    ]; }
    const query = Dispatch.find(filter).sort({ createdAt: -1 });
    if (!hasPagination) {
      return res.json(await query.lean());
    }
    const statsFilter = { ...filter };
    delete statsFilter.status;
    const [items, total, dispatchedChallanIds, statusCounts] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      Dispatch.countDocuments(filter),
      Dispatch.distinct('challanId'),
      Promise.all(['dispatched', 'in_transit', 'delivered', 'returned'].map(async value => ({
        status: value,
        count: await Dispatch.countDocuments({ ...statsFilter, status: value }),
      }))),
    ]);
    res.json({
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      dispatchedChallanIds: dispatchedChallanIds.map(id => String(id)),
      statusCounts: Object.fromEntries(statusCounts.map(entry => [entry.status, entry.count])),
    });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.post('/', authorize('dispatch:create'), validate(schemas.dispatchSchema), idempotency, async (req, res) => {
  try {
    if (!req.body.challanId) return res.status(400).json({ error: 'challanId is required', code: 'CHALLAN_REQUIRED' });
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!actorId || !actorName) return res.status(403).json({ error: 'Authenticated dispatch operator identity is required' });
    const { challan, order, invoice } = await hydrateDispatchSource(req.body.challanId);
    const dispatchNo = await nextDispatchNo();
    const physicalItems = (challan.items || []).map(item => ({
      productId: item.productId,
      name: item.name,
      qty: Number(item.qty || 0),
      packing: Number(item.packing || 1),
      batchNo: item.batchNo || '',
      inventoryEntryId: item.inventoryEntryId || null,
    }));
    const totalBoxes = physicalItems.reduce((sum, item) => sum + Number(item.qty || 0), 0);
    const dispatch = await Dispatch.create({
      dispatchNo,
      challanId: challan._id,
      challanNo: challan.challanNo,
      invoiceId: invoice?._id || null,
      invoiceNo: invoice?.invoiceNo || challan.invoiceNo || '',
      customerName: order?.name || challan.partyName || '',
      customerPhone: order?.phone || '',
      shippingAddress: order?.shippingAddress || challan.shippingAddress || '',
      items: physicalItems,
      totalBoxes,
      ...logisticsFields(req.body),
      createdByUserId: actorId,
      createdByName: actorName,
      updatedByUserId: actorId,
      updatedByName: actorName,
      updatedByAt: new Date(),
    });
    await recomputeOrderLogisticsFromChallan(challan._id);
    if (req.io) req.io.emit('dispatch_updated', { type: 'created', id: dispatch._id });
    res.status(201).json(dispatch);
  } catch (error) {
    const status = ['POSTED_CHALLAN_REQUIRED','DISPATCH_ALREADY_EXISTS'].includes(error.code) ? 409 : 400;
    res.status(status).json({ error: error.message, code: error.code || 'DISPATCH_CREATE_FAILED' });
  }
});

router.patch('/:id', authorize('dispatch:edit'), validate(schemas.dispatchUpdateSchema), idempotency, async (req, res) => {
  try {
    const dispatch = await Dispatch.findById(req.params.id);
    if (!dispatch) return res.status(404).json({ error: 'Dispatch not found' });
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!actorId || !actorName) return res.status(403).json({ error: 'Authenticated dispatch operator identity is required' });
    const immutable = ['challanId','challanNo','invoiceId','invoiceNo','customerName','customerPhone','shippingAddress','items'];
    if (immutable.some(k => Object.prototype.hasOwnProperty.call(req.body, k))) {
      return res.status(409).json({ error: 'Dispatch source/customer/items are immutable after creation', code: 'DISPATCH_SOURCE_IMMUTABLE' });
    }
    if (req.body.status) {
      const allowed = TRANSITIONS[dispatch.status] || new Set([dispatch.status]);
      if (!allowed.has(req.body.status)) return res.status(409).json({ error: `Invalid dispatch status transition: ${dispatch.status} → ${req.body.status}`, code: 'INVALID_DISPATCH_TRANSITION' });
    }
    const requestedStatus = req.body.status || dispatch.status;
    const pod = req.body.proofOfDelivery || dispatch.proofOfDelivery || {};
    if (requestedStatus === 'delivered') {
      if (!String(pod.recipientName || '').trim() || !pod.receivedAt || !['accepted', 'damaged', 'shortage', 'refused'].includes(pod.condition)) return res.status(400).json({ error: 'Delivery requires recipientName, receivedAt and delivery condition', code: 'POD_REQUIRED' });
      if (['damaged', 'shortage', 'refused'].includes(pod.condition) && !String(pod.notes || '').trim()) return res.status(400).json({ error: 'Delivery exception notes are required', code: 'POD_EXCEPTION_NOTES_REQUIRED' });
    }
    if (dispatch.status === 'delivered' && req.body.proofOfDelivery) return res.status(409).json({ error: 'Proof of delivery is immutable after delivery is recorded', code: 'POD_IMMUTABLE' });
    const update = { ...logisticsFields(req.body), updatedByUserId: actorId, updatedByName: actorName, updatedByAt: new Date() };
    if (requestedStatus === 'delivered' && !dispatch.deliveredAt) update.deliveredAt = pod.receivedAt || new Date();
    const filter = { _id: dispatch._id, status: dispatch.status };
    if (dispatch.updatedAt) filter.updatedAt = dispatch.updatedAt;
    const updated = await Dispatch.findOneAndUpdate(
      filter,
      { $set: update },
      { new: true, runValidators: true }
    );
    if (!updated) return res.status(409).json({
      error: 'Dispatch changed while this update was being prepared; reload the current shipment before retrying',
      code: 'DISPATCH_UPDATE_CONFLICT'
    });
    await recomputeOrderLogisticsFromChallan(updated.challanId);
    if (req.io) req.io.emit('dispatch_updated', { type: 'updated', id: updated._id });
    res.json(updated);
  } catch (error) { res.status(400).json({ error: error.message, code: error.code || 'DISPATCH_UPDATE_FAILED' }); }
});

router.delete('/:id', authorize('dispatch:delete'), idempotency, async (req, res) => {
  try {
    const dispatch = await Dispatch.findById(req.params.id);
    if (!dispatch) return res.status(404).json({ error: 'Dispatch not found' });
    if (dispatch.status !== 'pending') return res.status(409).json({ error: 'Only a pending Dispatch may be deleted. Posted logistics history is immutable.', code: 'DISPATCH_IMMUTABLE' });
    const challanId = dispatch.challanId;
    await dispatch.deleteOne();
    if (challanId) await recomputeOrderLogisticsFromChallan(challanId);
    if (req.io) req.io.emit('dispatch_updated', { type: 'deleted', id: req.params.id });
    res.json({ success: true });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/dead-stock', authorize('inventory:view'), async (req, res) => {
  try {
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const cutoff = new Date(Date.now() - 90 * 86400000);
    const [entries, latestMovements] = await Promise.all([
      InventoryEntry.find({ qtyBoxes: { $gt: 0 }, qcStatus: 'approved' })
        .populate('productId', 'name sku price size')
        .populate('warehouseId', 'name')
        .lean(),
      require('../../models/StockLedger').aggregate([
        { $sort: { createdAt: -1 } },
        { $group: {
          _id: { productId: '$productId', warehouseId: '$warehouseId' },
          lastMovementDate: { $first: { $ifNull: ['$date', '$createdAt'] } },
        } },
      ]),
    ]);
    const lastMovementBySlot = new Map(latestMovements.map(item => [
      `${String(item._id.productId)}:${String(item._id.warehouseId)}`,
      item.lastMovementDate,
    ]));
    const deadStock = [];
    for (const entry of entries) {
      const productId = entry.productId?._id || entry.productId;
      const warehouseId = entry.warehouseId?._id || entry.warehouseId;
      const lastDate = lastMovementBySlot.get(`${String(productId)}:${String(warehouseId)}`) || entry.updatedAt || entry.createdAt;
      if (new Date(lastDate) < cutoff) deadStock.push({
        productId,
        productName: entry.productId?.name || 'Unknown',
        productSku: entry.productId?.sku || '',
        price: entry.productId?.price || 0,
        size: entry.productId?.size || '',
        warehouseId,
        warehouseName: entry.warehouseId?.name || 'Default',
        qtyBoxes: entry.qtyBoxes,
        stockValue: Number(entry.qtyBoxes || 0) * Number(entry.productId?.price || 0),
        lastMovementDate: lastDate,
        daysSinceMovement: Math.floor((Date.now() - new Date(lastDate).getTime()) / 86400000),
      });
    }
    deadStock.sort((a, b) => b.daysSinceMovement - a.daysSinceMovement);
    if (!paginated) return res.json(deadStock);
    const total = deadStock.length;
    res.json({ items: deadStock.slice((page - 1) * limit, page * limit), total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

module.exports = router;
, '[', ']'].some(character => key.includes(character)))) {
      return res.status(400).json({ error: 'Unsupported query parameter syntax', code: 'INVALID_DISPATCH_QUERY' });
    }
    const { status, search, from, to } = req.query;
    const event = typeof req.query.event === 'string' ? req.query.event : 'dispatch';
    if (req.query.search !== undefined && (typeof req.query.search !== 'string' || req.query.search.length > 100)) {
      return res.status(400).json({ error: 'Search must be plain text of at most 100 characters', code: 'INVALID_DISPATCH_SEARCH' });
    }
    if (!['dispatch', 'delivery', 'recorded'].includes(event)) {
      return res.status(400).json({ error: 'event must be dispatch, delivery or recorded', code: 'INVALID_DISPATCH_EVENT' });
    }
    if ((from && !to) || (!from && to)) {
      return res.status(400).json({ error: 'Both from and to dates are required', code: 'INVALID_DATE_RANGE' });
    }
    const filter = {};
    if (from && to) {
      const parseBound = (value, isEnd) => {
        if (typeof value !== 'string') return null;
        const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
        const parsed = new Date(dateOnly ? value + 'T00:00:00.000Z' : value);
        if (!Number.isFinite(parsed.getTime())) return null;
        if (dateOnly && parsed.toISOString().slice(0, 10) !== value) return null;
        if (isEnd) parsed.setTime(parsed.getTime() + (dateOnly ? 86400000 : 1));
        return parsed;
      };
      const fromDate = parseBound(from, false);
      const toExclusive = parseBound(to, true);
      if (!fromDate || !toExclusive || fromDate >= toExclusive) {
        return res.status(400).json({ error: 'A valid inclusive date range is required', code: 'INVALID_DATE_RANGE' });
      }
      const dateField = event === 'delivery' ? 'deliveredAt' : event === 'recorded' ? 'createdAt' : 'dispatchDate';
      filter[dateField] = { $gte: fromDate, $lt: toExclusive };
    }
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    if (typeof status === 'string' && status !== 'all' && status.length <= 40) filter.status = status;
    const safeSearchText = typeof search === 'string' ? search.trim().slice(0, 100) : '';
    if (safeSearchText) { const safeSearch = new RegExp(escapeRegex(safeSearchText), 'i'); filter.$or = [
      { customerName: safeSearch }, { dispatchNo: safeSearch }, { invoiceNo: safeSearch },
      { challanNo: safeSearch }, { lrNo: safeSearch }, { trackingId: safeSearch },
    ]; }
    const query = Dispatch.find(filter).sort({ createdAt: -1 });
    if (!hasPagination) {
      return res.json(await query.lean());
    }
    const statsFilter = { ...filter };
    delete statsFilter.status;
    const [items, total, dispatchedChallanIds, statusCounts] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      Dispatch.countDocuments(filter),
      Dispatch.distinct('challanId'),
      Promise.all(['dispatched', 'in_transit', 'delivered', 'returned'].map(async value => ({
        status: value,
        count: await Dispatch.countDocuments({ ...statsFilter, status: value }),
      }))),
    ]);
    res.json({
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      dispatchedChallanIds: dispatchedChallanIds.map(id => String(id)),
      statusCounts: Object.fromEntries(statusCounts.map(entry => [entry.status, entry.count])),
    });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.post('/', authorize('dispatch:create'), validate(schemas.dispatchSchema), idempotency, async (req, res) => {
  try {
    if (!req.body.challanId) return res.status(400).json({ error: 'challanId is required', code: 'CHALLAN_REQUIRED' });
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!actorId || !actorName) return res.status(403).json({ error: 'Authenticated dispatch operator identity is required' });
    const { challan, order, invoice } = await hydrateDispatchSource(req.body.challanId);
    const dispatchNo = await nextDispatchNo();
    const physicalItems = (challan.items || []).map(item => ({
      productId: item.productId,
      name: item.name,
      qty: Number(item.qty || 0),
      packing: Number(item.packing || 1),
      batchNo: item.batchNo || '',
      inventoryEntryId: item.inventoryEntryId || null,
    }));
    const totalBoxes = physicalItems.reduce((sum, item) => sum + Number(item.qty || 0), 0);
    const dispatch = await Dispatch.create({
      dispatchNo,
      challanId: challan._id,
      challanNo: challan.challanNo,
      invoiceId: invoice?._id || null,
      invoiceNo: invoice?.invoiceNo || challan.invoiceNo || '',
      customerName: order?.name || challan.partyName || '',
      customerPhone: order?.phone || '',
      shippingAddress: order?.shippingAddress || challan.shippingAddress || '',
      items: physicalItems,
      totalBoxes,
      ...logisticsFields(req.body),
      createdByUserId: actorId,
      createdByName: actorName,
      updatedByUserId: actorId,
      updatedByName: actorName,
      updatedByAt: new Date(),
    });
    await recomputeOrderLogisticsFromChallan(challan._id);
    if (req.io) req.io.emit('dispatch_updated', { type: 'created', id: dispatch._id });
    res.status(201).json(dispatch);
  } catch (error) {
    const status = ['POSTED_CHALLAN_REQUIRED','DISPATCH_ALREADY_EXISTS'].includes(error.code) ? 409 : 400;
    res.status(status).json({ error: error.message, code: error.code || 'DISPATCH_CREATE_FAILED' });
  }
});

router.patch('/:id', authorize('dispatch:edit'), validate(schemas.dispatchUpdateSchema), idempotency, async (req, res) => {
  try {
    const dispatch = await Dispatch.findById(req.params.id);
    if (!dispatch) return res.status(404).json({ error: 'Dispatch not found' });
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!actorId || !actorName) return res.status(403).json({ error: 'Authenticated dispatch operator identity is required' });
    const immutable = ['challanId','challanNo','invoiceId','invoiceNo','customerName','customerPhone','shippingAddress','items'];
    if (immutable.some(k => Object.prototype.hasOwnProperty.call(req.body, k))) {
      return res.status(409).json({ error: 'Dispatch source/customer/items are immutable after creation', code: 'DISPATCH_SOURCE_IMMUTABLE' });
    }
    if (req.body.status) {
      const allowed = TRANSITIONS[dispatch.status] || new Set([dispatch.status]);
      if (!allowed.has(req.body.status)) return res.status(409).json({ error: `Invalid dispatch status transition: ${dispatch.status} → ${req.body.status}`, code: 'INVALID_DISPATCH_TRANSITION' });
    }
    const requestedStatus = req.body.status || dispatch.status;
    const pod = req.body.proofOfDelivery || dispatch.proofOfDelivery || {};
    if (requestedStatus === 'delivered') {
      if (!String(pod.recipientName || '').trim() || !pod.receivedAt || !['accepted', 'damaged', 'shortage', 'refused'].includes(pod.condition)) return res.status(400).json({ error: 'Delivery requires recipientName, receivedAt and delivery condition', code: 'POD_REQUIRED' });
      if (['damaged', 'shortage', 'refused'].includes(pod.condition) && !String(pod.notes || '').trim()) return res.status(400).json({ error: 'Delivery exception notes are required', code: 'POD_EXCEPTION_NOTES_REQUIRED' });
    }
    if (dispatch.status === 'delivered' && req.body.proofOfDelivery) return res.status(409).json({ error: 'Proof of delivery is immutable after delivery is recorded', code: 'POD_IMMUTABLE' });
    const update = { ...logisticsFields(req.body), updatedByUserId: actorId, updatedByName: actorName, updatedByAt: new Date() };
    if (requestedStatus === 'delivered' && !dispatch.deliveredAt) update.deliveredAt = pod.receivedAt || new Date();
    const filter = { _id: dispatch._id, status: dispatch.status };
    if (dispatch.updatedAt) filter.updatedAt = dispatch.updatedAt;
    const updated = await Dispatch.findOneAndUpdate(
      filter,
      { $set: update },
      { new: true, runValidators: true }
    );
    if (!updated) return res.status(409).json({
      error: 'Dispatch changed while this update was being prepared; reload the current shipment before retrying',
      code: 'DISPATCH_UPDATE_CONFLICT'
    });
    await recomputeOrderLogisticsFromChallan(updated.challanId);
    if (req.io) req.io.emit('dispatch_updated', { type: 'updated', id: updated._id });
    res.json(updated);
  } catch (error) { res.status(400).json({ error: error.message, code: error.code || 'DISPATCH_UPDATE_FAILED' }); }
});

router.delete('/:id', authorize('dispatch:delete'), idempotency, async (req, res) => {
  try {
    const dispatch = await Dispatch.findById(req.params.id);
    if (!dispatch) return res.status(404).json({ error: 'Dispatch not found' });
    if (dispatch.status !== 'pending') return res.status(409).json({ error: 'Only a pending Dispatch may be deleted. Posted logistics history is immutable.', code: 'DISPATCH_IMMUTABLE' });
    const challanId = dispatch.challanId;
    await dispatch.deleteOne();
    if (challanId) await recomputeOrderLogisticsFromChallan(challanId);
    if (req.io) req.io.emit('dispatch_updated', { type: 'deleted', id: req.params.id });
    res.json({ success: true });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/dead-stock', authorize('inventory:view'), async (req, res) => {
  try {
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const cutoff = new Date(Date.now() - 90 * 86400000);
    const [entries, latestMovements] = await Promise.all([
      InventoryEntry.find({ qtyBoxes: { $gt: 0 }, qcStatus: 'approved' })
        .populate('productId', 'name sku price size')
        .populate('warehouseId', 'name')
        .lean(),
      require('../../models/StockLedger').aggregate([
        { $sort: { createdAt: -1 } },
        { $group: {
          _id: { productId: '$productId', warehouseId: '$warehouseId' },
          lastMovementDate: { $first: { $ifNull: ['$date', '$createdAt'] } },
        } },
      ]),
    ]);
    const lastMovementBySlot = new Map(latestMovements.map(item => [
      `${String(item._id.productId)}:${String(item._id.warehouseId)}`,
      item.lastMovementDate,
    ]));
    const deadStock = [];
    for (const entry of entries) {
      const productId = entry.productId?._id || entry.productId;
      const warehouseId = entry.warehouseId?._id || entry.warehouseId;
      const lastDate = lastMovementBySlot.get(`${String(productId)}:${String(warehouseId)}`) || entry.updatedAt || entry.createdAt;
      if (new Date(lastDate) < cutoff) deadStock.push({
        productId,
        productName: entry.productId?.name || 'Unknown',
        productSku: entry.productId?.sku || '',
        price: entry.productId?.price || 0,
        size: entry.productId?.size || '',
        warehouseId,
        warehouseName: entry.warehouseId?.name || 'Default',
        qtyBoxes: entry.qtyBoxes,
        stockValue: Number(entry.qtyBoxes || 0) * Number(entry.productId?.price || 0),
        lastMovementDate: lastDate,
        daysSinceMovement: Math.floor((Date.now() - new Date(lastDate).getTime()) / 86400000),
      });
    }
    deadStock.sort((a, b) => b.daysSinceMovement - a.daysSinceMovement);
    if (!paginated) return res.json(deadStock);
    const total = deadStock.length;
    res.json({ items: deadStock.slice((page - 1) * limit, page * limit), total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

module.exports = router;
