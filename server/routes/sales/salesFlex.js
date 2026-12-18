const express = require('express');
const mongoose = require('mongoose');
const Order = require('../../models/Order');
const Challan = require('../../models/Challan');
const Customer = require('../../models/Customer');
const Product = require('../../models/Product');
const InventoryEntry = require('../../models/InventoryEntry');
const Invoice = require('../../models/Invoice');
const Payment = require('../../models/Payment');
const SalesScheme = require('../../models/SalesScheme');
const SalesReturn = require('../../models/SalesReturn');
const CommissionRule = require('../../models/CommissionRule');
const SystemSettings = require('../../models/SystemSettings');
const { authorize } = require('../../middleware/authorize');
const { money, getSalesPolicy } = require('../../services/salesPricingService');
const { createSalesOrder, createDraftFulfillment } = require('../../services/salesOrderService');
const { createSplitPayments } = require('../../services/paymentPostingService');
const { createSalesReturn, postSalesReturn, reverseSalesReturn } = require('../../services/salesReturnService');
const idempotency = require('../../middleware/requiredIdempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const { respondWithError, safeMessage } = require('../../utils/httpErrors');
const { LIST_CAP } = require('../../utils/queryLimits');

// Shape-only schemas: the sales services own the business rules and their codes
// (TENDERS_REQUIRED, RETURN_ITEMS_REQUIRED, ORDER_CREATE_FAILED, ...).
const numeric = z.union([z.number(), z.string()]);
const flexSchemas = {
  orderCreate: z.object({
    orderChannel: z.string().optional(),
    customerId: z.string().optional(),
    items: z.array(z.unknown()).optional(),
  }).passthrough(),
  fulfill: z.object({
    warehouseId: z.string().optional(),
    items: z.array(z.unknown()).optional(),
  }).passthrough().default({}),
  splitPayment: z.object({
    tenders: z.array(z.object({ amount: numeric.optional(), method: z.string().optional() }).passthrough()).optional(),
  }).passthrough(),
  salesReturn: z.object({
    challanId: z.string().optional(),
    resolution: z.string().optional(),
    items: z.array(z.unknown()).optional(),
  }).passthrough(),
  returnReverse: z.object({ reason: z.string().optional() }).passthrough().default({}),
  scheme: z.object({
    name: z.string().optional(),
    code: z.string().optional(),
    productId: z.string().optional(),
    customerIds: z.array(z.string()).optional(),
    customerTypes: z.array(z.string()).optional(),
  }).passthrough().default({}),
  commissionRule: z.object({
    personId: z.string().optional(),
    basis: z.string().optional(),
    percent: numeric.optional(),
    slabs: z.array(z.unknown()).optional(),
    active: z.boolean().optional(),
    validFrom: z.union([z.string(), z.number()]).optional(),
    validUntil: z.union([z.string(), z.number()]).nullable().optional(),
  }).passthrough(),
  policy: z.object({
    autoApproveBelow: numeric.optional(),
    maxAutoDiscountPercent: numeric.optional(),
    blockCreditLimit: z.boolean().optional(),
    allowBackorder: z.boolean().optional(),
  }).passthrough().default({}),
  quickSale: z.object({
    warehouseId: z.string().optional(),
    items: z.array(z.unknown()).optional(),
  }).passthrough(),
};

const router = express.Router();
const nonExpiredFilter = () => ({ $or: [{ expiryDate: null }, { expiryDate: { $exists: false } }, { expiryDate: { $gt: new Date() } }] });

router.get('/dashboard', authorize('report:view'), async (req, res) => {
  try {
    const start = req.query.from ? new Date(req.query.from) : new Date(new Date().setHours(0,0,0,0));
    const end = req.query.to ? new Date(req.query.to) : new Date();
    const [orders, invoices, payments, pendingApprovals, partials] = await Promise.all([
      Order.find({ createdAt: { $gte: start, $lte: end } }).lean(),
      Invoice.find({ type: 'sale', date: { $gte: start, $lte: end }, isFinalized: true }).lean(),
      Payment.find({ type: 'receive', date: { $gte: start, $lte: end } }).lean(),
      Order.countDocuments({ approvalStatus: 'pending_approval' }),
      Order.countDocuments({ status: 'partially_fulfilled' }),
    ]);
    const bySource = {};
    for (const order of orders) {
      const key = order.sourcePersonName || order.mrName || order.sourceType || 'Direct';
      bySource[key] = money((bySource[key] || 0) + Number(order.totalAmount || 0));
    }
    res.json({ period: { start, end }, kpis: { sales: money(invoices.reduce((s,i)=>s+Number(i.amount||0),0)), orders: orders.length, invoices: invoices.length, collections: money(payments.reduce((s,p)=>s+Number(p.amount||0),0)), pendingApprovals, partiallyFulfilled: partials }, bySource });
  } catch (error) { sendInternalError(error, req, res); }
});

router.post('/orders', authorize('order:create'), idempotency, validate(flexSchemas.orderCreate), async (req, res) => {
  try {
    const result = await createSalesOrder({
      ...req.body,
      orderChannel: req.body.orderChannel || 'crm',
      createdByUserId: req.user?.id || req.user?._id || null,
      createdByName: req.user?.name || req.user?.email || ''
    });
    res.status(201).json(result);
  } catch (error) { respondWithError(res, error, req, { message: 'Unable to complete the sales request', code: 'ORDER_CREATE_FAILED' }); }
});

router.post('/orders/:id/fulfill', authorize('order:fulfill'), idempotency, validate(flexSchemas.fulfill), async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found', code: 'ORDER_NOT_FOUND' });
    const challan = await createDraftFulfillment(order, req.body);
    res.status(201).json({ challan, message: 'Draft Challan prepared. Finalize it to move physical stock.' });
  } catch (error) { respondWithError(res, error, req, { message: 'Unable to complete the sales request', code: 'FULFILLMENT_CREATE_FAILED' }); }
});

router.post('/orders/:id/reconcile-fulfillment', authorize('order:fulfill'), idempotency, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    // unbounded-ok: the challans of one order
const challans = await Challan.find({ salesOrderId: order._id, status: 'finalized', inventoryPostingStatus: 'posted' }).lean();
    for (const item of order.items) {
      item.fulfilledQty = challans.flatMap(c => c.items || []).filter(i => String(i.productId) === String(item.productId)).reduce((sum, i) => sum + Number(i.qty || 0), 0);
      item.backorderedQty = Math.max(0, Number(item.qty || 0) + Number(item.freeQty || 0) - Number(item.fulfilledQty || 0));
    }
    const done = order.items.every(i => Number(i.backorderedQty || 0) <= 0);
    const any = order.items.some(i => Number(i.fulfilledQty || 0) > 0);
    order.status = done ? 'fulfilled' : any ? 'partially_fulfilled' : 'processing';
    await order.save();
    res.json(order);
  } catch (error) { respondWithError(res, error, req, { message: 'Unable to complete the sales request' }); }
});

router.post('/invoices/:id/split-payment', authorize('payment:create'), idempotency, validate(flexSchemas.splitPayment), async (req, res) => {
  try {
    const invoice = await Invoice.findOne({ _id: req.params.id, type: 'sale', isFinalized: true });
    if (!invoice || !invoice.customerId) return res.status(404).json({ error: 'Finalized customer-linked Sale Invoice not found', code: 'INVOICE_NOT_FOUND' });
    const tenders = Array.isArray(req.body.tenders) ? req.body.tenders.filter(t => Number(t.amount || 0) > 0) : [];
    if (!tenders.length) return res.status(400).json({ error: 'At least one payment tender is required', code: 'TENDERS_REQUIRED' });
    const outstanding = money(Math.max(0, Number(invoice.amount || 0) - Number(invoice.amountPaid || 0)));
    const total = money(tenders.reduce((sum, t) => sum + Number(t.amount || 0), 0));
    if (total > outstanding + 0.01) return res.status(409).json({ error: `Payment total ${total} exceeds balance ${outstanding}`, code: 'PAYMENT_EXCEEDS_BALANCE' });
    const result = await createSplitPayments({ invoiceId: invoice._id, tenders, actorName: req.user?.name || 'System' });
    if (req.io) req.io.emit('payment_updated', { type: 'split_payment', invoiceId: invoice._id });
    res.json(result);
  } catch (error) { respondWithError(res, error, req, { message: 'Unable to complete the sales request', code: 'SPLIT_PAYMENT_FAILED' }); }
});

router.post('/returns', authorize('salesreturn:create'), idempotency, validate(flexSchemas.salesReturn), async (req, res) => {
  try { res.status(201).json(await createSalesReturn(req.body)); }
  catch (error) { res.status(error.code?.includes('NOT_FOUND') ? 404 : 400).json({ error: safeMessage(error, 'Unable to complete the sales workflow'), code: error.code || 'RETURN_CREATE_FAILED' }); }
});
router.post('/returns/:id/post', authorize('salesreturn:post'), idempotency, async (req, res) => {
  try {
    const result = await postSalesReturn(req.params.id, { id: req.user?.id, name: req.user?.name || 'System' });
    if (req.io) { req.io.emit('inventory_updated', { type: 'sales_return_posted', returnId: req.params.id }); req.io.emit('invoice_updated', { type: 'sales_return_credit', returnId: req.params.id }); }
    res.json(result);
  } catch (error) { respondWithError(res, error, req, { message: 'Unable to complete the sales request', code: 'RETURN_POST_FAILED' }); }
});
router.post('/returns/:id/reverse', authorize('salesreturn:reverse'), idempotency, validate(flexSchemas.returnReverse), async (req, res) => {
  try {
    const result = await reverseSalesReturn(req.params.id, { id: req.user?.id, name: req.user?.name || 'System' }, req.body.reason || '');
    if (req.io) req.io.emit('inventory_updated', { type: 'sales_return_reversed', returnId: req.params.id });
    res.json(result);
  } catch (error) { respondWithError(res, error, req, { message: 'Unable to complete the sales request', code: 'RETURN_REVERSE_FAILED' }); }
});
router.get('/returns', authorize('salesreturn:view'), async (req, res) => {
  try {
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const query = SalesReturn.find({}).sort({ createdAt: -1 }).limit(200);
    if (!hasPagination) return res.json(await query.limit(200).lean());
    const [items, total] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      SalesReturn.countDocuments({})
    ]);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (error) { sendInternalError(error, req, res); }
});

router.get('/schemes', authorize('pricing:view'), async (req, res) => res.json(await SalesScheme.find({}).sort({ createdAt: -1 }).limit(LIST_CAP).lean()));
router.post('/schemes', authorize('pricing:edit'), idempotency, validate(flexSchemas.scheme), async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const isText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
    const isNumber = value => typeof value === 'number' && Number.isFinite(value);
    if (!isText(body.name, 160) || !isText(body.code, 64)) {
      return res.status(400).json({ error: 'Scheme name and code are required' });
    }
    if (typeof body.productId !== 'string' || !/^[a-f0-9]{24}$/i.test(body.productId)) {
      return res.status(400).json({ error: 'A valid productId is required' });
    }
    if (body.customerIds !== undefined &&
        (!Array.isArray(body.customerIds) || body.customerIds.length > 500 ||
         body.customerIds.some(id => typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)))) {
      return res.status(400).json({ error: 'customerIds must contain valid identifiers' });
    }
    if (body.customerTypes !== undefined &&
        (!Array.isArray(body.customerTypes) || body.customerTypes.length > 50 ||
         body.customerTypes.some(value => typeof value !== 'string' || value.length > 64))) {
      return res.status(400).json({ error: 'customerTypes must be an array of short strings' });
    }
    for (const field of ['minQty', 'freeQty', 'discountPercent', 'maxApplicationsPerOrder']) {
      if (body[field] !== undefined && (!isNumber(body[field]) || body[field] < 0)) {
        return res.status(400).json({ error: field + ' must be a non-negative number' });
      }
    }
    if (body.discountPercent !== undefined && body.discountPercent > 100) {
      return res.status(400).json({ error: 'discountPercent cannot exceed 100' });
    }
    for (const field of ['active', 'stackable']) {
      if (body[field] !== undefined && typeof body[field] !== 'boolean') {
        return res.status(400).json({ error: field + ' must be a boolean' });
      }
    }
    const validFrom = body.validFrom === undefined ? new Date() : new Date(body.validFrom);
    const validUntil = body.validUntil == null ? null : new Date(body.validUntil);
    if (Number.isNaN(validFrom.getTime()) || (validUntil && Number.isNaN(validUntil.getTime()))) {
      return res.status(400).json({ error: 'Scheme dates must be valid dates' });
    }
    if (body.notes !== undefined && (typeof body.notes !== 'string' || body.notes.length > 2000)) {
      return res.status(400).json({ error: 'notes must be a string of at most 2000 characters' });
    }
    const input = {
      name: body.name.trim(),
      code: body.code.trim(),
      active: body.active === undefined ? true : body.active,
      validFrom,
      validUntil,
      customerTypes: body.customerTypes === undefined ? [] : body.customerTypes.map(value => value.trim()),
      customerIds: (body.customerIds || []).map(id => new mongoose.Types.ObjectId(id)),
      productId: new mongoose.Types.ObjectId(body.productId),
      minQty: body.minQty === undefined ? 1 : body.minQty,
      freeQty: body.freeQty === undefined ? 0 : body.freeQty,
      discountPercent: body.discountPercent === undefined ? 0 : body.discountPercent,
      maxApplicationsPerOrder: body.maxApplicationsPerOrder === undefined ? 0 : body.maxApplicationsPerOrder,
      stackable: body.stackable === undefined ? false : body.stackable,
      notes: body.notes === undefined ? '' : body.notes,
    };
    res.status(201).json(await SalesScheme.create(input));
  } catch (error) {
    respondWithError(res, error, req, { message: 'Unable to complete the sales request' });
  }
});
router.put('/schemes/:id', authorize('pricing:edit'), idempotency, validate(flexSchemas.scheme), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id) || typeof req.params.id !== 'string') {
      return res.status(400).json({ error: 'A valid scheme id is required' });
    }
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const update = {};
    const isText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
    if (body.name !== undefined) {
      if (!isText(body.name, 160)) return res.status(400).json({ error: 'name must be a non-empty string of at most 160 characters' });
      update.name = body.name.trim();
    }
    if (body.code !== undefined) {
      if (!isText(body.code, 64)) return res.status(400).json({ error: 'code must be a non-empty string of at most 64 characters' });
      update.code = body.code.trim();
    }
    if (body.active !== undefined) {
      if (typeof body.active !== 'boolean') return res.status(400).json({ error: 'active must be a boolean' });
      update.active = body.active;
    }
    if (body.stackable !== undefined) {
      if (typeof body.stackable !== 'boolean') return res.status(400).json({ error: 'stackable must be a boolean' });
      update.stackable = body.stackable;
    }
    if (body.validFrom !== undefined) {
      const validFrom = new Date(body.validFrom);
      if (Number.isNaN(validFrom.getTime())) return res.status(400).json({ error: 'validFrom must be a valid date' });
      update.validFrom = validFrom;
    }
    if (body.validUntil !== undefined) {
      if (body.validUntil === null) update.validUntil = null;
      else {
        const validUntil = new Date(body.validUntil);
        if (Number.isNaN(validUntil.getTime())) return res.status(400).json({ error: 'validUntil must be a valid date' });
        update.validUntil = validUntil;
      }
    }
    if (body.customerTypes !== undefined) {
      if (!Array.isArray(body.customerTypes) || body.customerTypes.length > 50 ||
          body.customerTypes.some(value => typeof value !== 'string' || value.length > 64)) {
        return res.status(400).json({ error: 'customerTypes must be an array of short strings' });
      }
      update.customerTypes = body.customerTypes.map(value => value.trim());
    }
    if (body.customerIds !== undefined) {
      if (!Array.isArray(body.customerIds) || body.customerIds.length > 500 ||
          body.customerIds.some(id => typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id))) {
        return res.status(400).json({ error: 'customerIds must contain valid identifiers' });
      }
      update.customerIds = body.customerIds.map(id => new mongoose.Types.ObjectId(id));
    }
    if (body.productId !== undefined) {
      if (typeof body.productId !== 'string' || !/^[a-f0-9]{24}$/i.test(body.productId)) {
        return res.status(400).json({ error: 'A valid productId is required' });
      }
      update.productId = new mongoose.Types.ObjectId(body.productId);
    }
    for (const field of ['minQty', 'freeQty', 'discountPercent', 'maxApplicationsPerOrder']) {
      if (body[field] !== undefined) {
        if (typeof body[field] !== 'number' || !Number.isFinite(body[field]) || body[field] < 0) {
          return res.status(400).json({ error: field + ' must be a non-negative number' });
        }
        if (field === 'discountPercent' && body[field] > 100) {
          return res.status(400).json({ error: 'discountPercent cannot exceed 100' });
        }
        update[field] = body[field];
      }
    }
    if (body.notes !== undefined) {
      if (typeof body.notes !== 'string' || body.notes.length > 2000) {
        return res.status(400).json({ error: 'notes must be a string of at most 2000 characters' });
      }
      update.notes = body.notes;
    }
    if (!Object.keys(update).length) return res.status(400).json({ error: 'No supported scheme fields supplied' });
    const schemeId = new mongoose.Types.ObjectId(req.params.id);
    const scheme = await SalesScheme.findOneAndUpdate(
      { _id: schemeId },
      { $set: update },
      { returnDocument: 'after', runValidators: true }
    );
    if (!scheme) return res.status(404).json({ error: 'Sales scheme not found' });
    res.json(scheme);
  } catch (error) {
    respondWithError(res, error, req, { message: 'Unable to complete the sales request' });
  }
});

router.get('/commission-rules', authorize('report:view'), async (req, res) => res.json(await CommissionRule.find({}).sort({ createdAt: -1 }).limit(LIST_CAP).lean()));
router.post('/commission-rules', authorize('settings:edit'), idempotency, validate(flexSchemas.commissionRule), async (req, res) => { try { res.status(201).json(await CommissionRule.create(req.body)); } catch (error) { respondWithError(res, error, req, { message: 'Unable to complete the sales request' }); } });
router.get('/commissions', authorize('report:view'), async (req, res) => {
  try {
    const from = req.query.from ? new Date(req.query.from) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const to = req.query.to ? new Date(req.query.to) : new Date();
    const orders = await Order.find({ createdAt: { $gte: from, $lte: to }, status: { $nin: ['draft','cancelled'] }, sourcePersonId: { $ne: null } }).lean();
    const rules = await CommissionRule.find({ active: true, validFrom: { $lte: to }, $or: [{ validUntil: null }, { validUntil: { $gte: from } }] }).lean();
    const rows = orders.map(order => {
      let rate = 0;
      const rule = rules.find(r => (!r.personId || String(r.personId) === String(order.sourcePersonId)) && r.basis === 'net_sales');
      if (rule) {
        rate = Number(rule.percent || 0);
        const slab = (rule.slabs || []).find(s => Number(order.totalAmount) >= Number(s.min || 0) && (s.max == null || Number(order.totalAmount) <= Number(s.max)));
        if (slab) rate = Number(slab.percent || rate);
      }
      return { orderId: order._id, orderNo: order.orderNo, personId: order.sourcePersonId, personName: order.sourcePersonName || order.mrName, netSales: order.totalAmount, rate, commission: money(Number(order.totalAmount) * rate / 100) };
    });
    res.json({ from, to, rows, total: money(rows.reduce((sum, row) => sum + row.commission, 0)) });
  } catch (error) { sendInternalError(error, req, res); }
});

router.get('/policy', authorize('pricing:view'), async (req, res) => { try { res.json(await getSalesPolicy()); } catch (error) { sendInternalError(error, req, res); } });
router.put('/policy', authorize('pricing:edit'), idempotency, validate(flexSchemas.policy), async (req, res) => {
  try {
    const current = await SystemSettings.findOne({ key: 'company_config' });
    const policy = { autoApproveBelow: Number(req.body.autoApproveBelow ?? 50000), maxAutoDiscountPercent: Number(req.body.maxAutoDiscountPercent ?? 10), blockCreditLimit: req.body.blockCreditLimit !== false, allowBackorder: req.body.allowBackorder !== false };
    const settings = current || new SystemSettings({ key: 'company_config' });
    settings.salesPolicy = policy; settings.markModified('salesPolicy'); await settings.save(); res.json(policy);
  } catch (error) { respondWithError(res, error, req, { message: 'Unable to complete the sales request' }); }
});

router.get('/availability/:productId', authorize('inventory:view'), async (req, res) => {
  try {
    // Never pass raw URL values into a MongoDB filter.
    if (!mongoose.isValidObjectId(req.params.productId)) {
      return res.status(400).json({ error: 'A valid product id is required' });
    }
    if (req.query.warehouseId !== undefined && !mongoose.isValidObjectId(req.query.warehouseId)) {
      return res.status(400).json({ error: 'A valid warehouse id is required' });
    }
    const filter = { productId: new mongoose.Types.ObjectId(req.params.productId), qtyBoxes: { $gt: 0 }, qcStatus: 'approved', ...nonExpiredFilter() };
    if (req.query.warehouseId) filter.warehouseId = new mongoose.Types.ObjectId(req.query.warehouseId);
    const rows = await InventoryEntry.find(filter).sort({ expiryDate: 1, mfgDate: 1, createdAt: 1 }).lean();
    res.json(rows.map(r => ({ _id: r._id, warehouseId: r.warehouseId, warehouseName: r.warehouseName, batchNo: r.batchNo || '', qtyBoxes: r.qtyBoxes, packing: r.packing || 1, mfgDate: r.mfgDate, expiryDate: r.expiryDate, qcStatus: r.qcStatus, vendorId: r.vendorId || '', vendorName: r.vendorName || '' })));
  } catch (error) { sendInternalError(error, req, res); }
});

router.post('/quick-sale', authorize('order:create'), idempotency, validate(flexSchemas.quickSale), async (req, res) => {
  try {
    const { order, credit, policy } = await createSalesOrder({ ...req.body, orderChannel: 'crm' });
    if (order.approvalRequired) {
      return res.status(202).json({ order, challan: null, credit, policy, message: 'Order created and sent for approval. Challan will be prepared after approval.' });
    }
    const fulfillmentItems = order.items.map((item) => ({ productId: item.productId, qty: Number(item.qty || 0) + Number(item.freeQty || 0), packing: Number((req.body.items || []).find(r => String(r.productId) === String(item.productId))?.packing || 1), batchNo: (req.body.items || []).find(r => String(r.productId) === String(item.productId))?.batchNo, vendorId: (req.body.items || []).find(r => String(r.productId) === String(item.productId))?.vendorId, inventoryEntryId: (req.body.items || []).find(r => String(r.productId) === String(item.productId))?.inventoryEntryId }));
    const challan = await createDraftFulfillment(order, { warehouseId: req.body.warehouseId, items: fulfillmentItems });
    res.status(201).json({ order, challan, credit, policy, message: 'Quick Sale prepared. Review and finalize the Challan to move stock.' });
  } catch (error) { respondWithError(res, error, req, { message: 'Unable to complete the sales request', code: 'QUICK_SALE_FAILED' }); }
});

router.get('/search', authorize('report:view'), async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ customers: [], orders: [], challans: [], invoices: [], products: [] });
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const [customers, orders, challans, invoices, products] = await Promise.all([
      Customer.find({ $or: [{ name: rx }, { company: rx }, { phone: rx }] }).limit(10).lean(),
      Order.find({ $or: [{ orderNo: rx }, { name: rx }, { phone: rx }] }).limit(10).lean(),
      Challan.find({ $or: [{ challanNo: rx }, { partyName: rx }] }).limit(10).lean(),
      Invoice.find({ $or: [{ invoiceNo: rx }, { customerName: rx }] }).limit(10).lean(),
      Product.find({ $or: [{ name: rx }, { sku: rx }] }).limit(10).lean(),
    ]);
    res.json({ customers, orders, challans, invoices, products });
  } catch (error) { sendInternalError(error, req, res); }
});

router.get('/analytics', authorize('report:view'), async (req, res) => {
  try {
    const from = req.query.from ? new Date(req.query.from) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const to = req.query.to ? new Date(req.query.to) : new Date();
    const invoices = await Invoice.find({ type: 'sale', isFinalized: true, date: { $gte: from, $lte: to } }).lean();
    const byCustomer = {}, byProduct = {};
    for (const invoice of invoices) {
      const customerKey = invoice.customerName || 'Unknown';
      if (!byCustomer[customerKey]) byCustomer[customerKey] = { customer: customerKey, revenue: 0, invoices: 0 };
      byCustomer[customerKey].revenue = money(byCustomer[customerKey].revenue + Number(invoice.amount || 0));
      byCustomer[customerKey].invoices += 1;
      for (const item of invoice.items || []) {
        const productKey = item.name || String(item.productId || 'Unknown');
        if (!byProduct[productKey]) byProduct[productKey] = { product: productKey, revenue: 0, qty: 0, freeQty: 0 };
        byProduct[productKey].revenue = money(byProduct[productKey].revenue + Number(item.rate || 0) * Number(item.qty || item.boxes || 0));
        byProduct[productKey].qty += Number(item.qty || item.boxes || 0);
        byProduct[productKey].freeQty += Number(item.freeQty || 0);
      }
    }
    res.json({ from, to, customers: Object.values(byCustomer).sort((a,b) => b.revenue - a.revenue), products: Object.values(byProduct).sort((a,b) => b.revenue - a.revenue) });
  } catch (error) { sendInternalError(error, req, res); }
});

module.exports = router;
