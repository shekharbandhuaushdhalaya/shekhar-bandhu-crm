const express = require('express');
const { z } = require('zod');
const mongoose = require('mongoose');
const Order = require('../../models/Order');
const Challan = require('../../models/Challan');
const Invoice = require('../../models/Invoice');
const Dispatch = require('../../models/Dispatch');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const { logAction } = require('../../utils/auditLogger');
const { sendInternalError } = require('../../utils/sendInternalError');
const { sendList } = require('../../utils/listWindow');
const { respondWithError } = require('../../utils/httpErrors');
const Customer = require('../../models/Customer');
const DecisionPolicy = require('../../models/DecisionPolicy');
const decisionService = require('../../services/decisionService');
const { approvalReason, evaluate, findRelease } = require('../../services/creditControlService');

const orderSchemas = {
  status: z.object({ status: z.string().optional() }).passthrough().default({}),
  reject: z.object({ reason: z.string().optional() }).passthrough().default({}),
  creditRelease: z.object({
    note: z.string().max(2000).optional(),
    expiresAt: z.string().datetime().optional(),
  }).passthrough().default({}),
};

const router = express.Router();

function addStatusAlert(order, newStatus) {
  if (order.status === newStatus) return;
  let message = '';
  if (newStatus === 'processing') message = `[Order update]: ${order.orderNo || order._id} is being processed.`;
  else if (newStatus === 'cancelled') message = `[Order update]: ${order.orderNo || order._id} was cancelled.`;
  if (message) {
    order.notifications = order.notifications || [];
    order.notifications.push(`${new Date().toISOString()}:: ${message}`);
  }
}

async function enrichOrders(orders) {
  if (!orders.length) return [];
  const orderIds = orders.map(o => o._id);
  // unbounded-ok: $in over the order ids on this page
  const challans = await Challan.find({ salesOrderId: { $in: orderIds } }).select('_id salesOrderId challanNo status inventoryPostingStatus invoiceId invoiceNo date createdAt').lean();
  const challanIds = challans.map(c => c._id);
  const invoiceIds = [...new Set(orders.flatMap(o => (o.invoiceIds || []).map(String)).concat(challans.map(c => c.invoiceId).filter(Boolean).map(String)))];
  const [invoices, dispatches] = await Promise.all([
    // unbounded-ok: $in over the invoice ids of the orders on this page
    invoiceIds.length ? Invoice.find({ _id: { $in: invoiceIds } }).select('_id invoiceNo status isFinalized sourceDocId date amount createdAt').lean() : [],
    // unbounded-ok: $in over the challan ids of the orders on this page
    challanIds.length ? Dispatch.find({ challanId: { $in: challanIds } }).select('_id challanId dispatchNo status trackingId courierName deliveredAt createdAt').lean() : [],
  ]);
  const challansByOrder = new Map();
  for (const c of challans) {
    const key = String(c.salesOrderId);
    if (!challansByOrder.has(key)) challansByOrder.set(key, []);
    challansByOrder.get(key).push(c);
  }
  const invoicesById = new Map(invoices.map(i => [String(i._id), i]));
  const dispatchesByChallan = new Map();
  for (const d of dispatches) {
    const key = String(d.challanId);
    if (!dispatchesByChallan.has(key)) dispatchesByChallan.set(key, []);
    dispatchesByChallan.get(key).push(d);
  }
  return orders.map(order => {
    const cs = challansByOrder.get(String(order._id)) || [];
    const invoiceSet = new Map();
    for (const id of order.invoiceIds || []) { const inv = invoicesById.get(String(id)); if (inv) invoiceSet.set(String(inv._id), inv); }
    for (const c of cs) { const inv = c.invoiceId ? invoicesById.get(String(c.invoiceId)) : null; if (inv) invoiceSet.set(String(inv._id), inv); }
    const ds = cs.flatMap(c => dispatchesByChallan.get(String(c._id)) || []);
    const invoiceList = [...invoiceSet.values()];
    return {
      ...order,
      challans: cs,
      invoices: invoiceList,
      dispatches: ds,
      hasChallan: cs.length > 0,
      challanNo: cs[0]?.challanNo || null,
      hasInvoice: invoiceList.length > 0,
      invoiceNo: invoiceList[0]?.invoiceNo || null,
      hasDispatch: ds.length > 0,
      dispatchNo: ds[0]?.dispatchNo || null,
    };
  });
}

router.get('/', authorize('order:view'), async (req, res) => {
  try {
    const allowedQueryKeys = new Set(['customerId', 'status', 'page', 'limit']);
    const unsupportedKey = Object.keys(req.query).find(key => !allowedQueryKeys.has(key));
    if (unsupportedKey) return res.status(400).json({ error: `Unsupported order filter: ${unsupportedKey}`, code: 'INVALID_ORDER_FILTER' });

    const { customerId, status } = req.query;
    if (customerId !== undefined && (typeof customerId !== 'string' || !/^[a-f0-9]{24}$/i.test(customerId))) {
      return res.status(400).json({ error: 'customerId must be a valid identifier', code: 'INVALID_ORDER_CUSTOMER' });
    }
    const allowedStatuses = ['draft', 'pending', 'processing', 'partially_fulfilled', 'fulfilled', 'shipped', 'delivered', 'cancelled'];
    if (status !== undefined && (typeof status !== 'string' || !allowedStatuses.includes(status))) {
      return res.status(400).json({ error: 'Invalid order status filter', code: 'INVALID_ORDER_STATUS' });
    }

    const paginate = req.query.page !== undefined || req.query.limit !== undefined;
    let page = 1;
    let limit = 50;
    if (paginate) {
      const pageValue = req.query.page === undefined ? '1' : req.query.page;
      const limitValue = req.query.limit === undefined ? '50' : req.query.limit;
      if (typeof pageValue !== 'string' || !/^[1-9]\d*$/.test(pageValue) ||
          typeof limitValue !== 'string' || !/^[1-9]\d*$/.test(limitValue)) {
        return res.status(400).json({ error: 'page and limit must be positive integers', code: 'INVALID_ORDER_PAGINATION' });
      }
      page = Number(pageValue);
      limit = Number(limitValue);
      if (!Number.isSafeInteger(page) || !Number.isSafeInteger(limit) || limit > 100) {
        return res.status(400).json({ error: 'page must be safe and limit cannot exceed 100', code: 'INVALID_ORDER_PAGINATION' });
      }
    }

    const filter = {};
    if (customerId) filter.customerId = new mongoose.Types.ObjectId(customerId);
    if (status) {
      switch (status) {
        case 'draft': filter.status = 'draft'; break;
        case 'pending': filter.status = 'pending'; break;
        case 'processing': filter.status = 'processing'; break;
        case 'partially_fulfilled': filter.status = 'partially_fulfilled'; break;
        case 'fulfilled': filter.status = 'fulfilled'; break;
        case 'shipped': filter.status = 'shipped'; break;
        case 'delivered': filter.status = 'delivered'; break;
        case 'cancelled': filter.status = 'cancelled'; break;
      }
    }
    const window = { page, limit, skip: (page - 1) * limit, paginated: paginate };
    const [orders, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1, _id: -1 }).skip(window.skip).limit(window.limit).lean(),
      Order.countDocuments(filter),
    ]);
    const data = await enrichOrders(orders);
    sendList(res, { items: data, total, window, key: 'data' });
  } catch (error) { sendInternalError(error, req, res); }
});

router.patch('/:id/status', authorize('order:edit'), idempotency, validate(orderSchemas.status), async (req, res) => {
  try {
    const { status } = req.body;
    if (['shipped','delivered'].includes(status)) return res.status(409).json({ error: 'Shipping and delivery status are controlled by Dispatch records.', code: 'DISPATCH_STATUS_AUTHORITY' });
    if (status === 'cancelled') return res.status(409).json({ error: 'Use the dedicated cancel action so Challan dependencies can be checked.', code: 'USE_CANCEL_ENDPOINT' });
    if (!['pending','processing','draft'].includes(status)) return res.status(400).json({ error: 'Invalid manually assignable status' });
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    addStatusAlert(order, status);
    order.status = status;
    await order.save();
    if (req.io) req.io.emit('order_updated', { type: 'status_changed', id: order._id });
    res.json(order);
  } catch (error) { sendInternalError(error, req, res); }
});

router.put('/:id', authorize('order:edit'), validate(schemas.orderSchema.partial()), idempotency, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const posted = await Challan.exists({ salesOrderId: order._id, status: 'finalized', inventoryPostingStatus: 'posted' });
    const protectedFields = ['items','customerId','warehouseId','totalAmount','name'];
    if (posted && protectedFields.some(field => Object.prototype.hasOwnProperty.call(req.body, field))) {
      return res.status(409).json({ error: 'Commercial/order lines cannot be changed after physical fulfillment has started.', code: 'ORDER_ALREADY_FULFILLED' });
    }
    if (req.body.status && ['shipped','delivered','cancelled'].includes(req.body.status)) {
      return res.status(409).json({ error: 'Shipment/delivery is controlled by Dispatch; cancellation uses the cancel endpoint.', code: 'ORDER_STATUS_PROTECTED' });
    }
    // orderSchema.partial() strips anything it does not declare, so billingAddress,
    // customerPoNo, expectedDeliveryDate and priority never reach this handler.
    const allowed = ['email','phone','shippingAddress','adminNotes','courierName','trackingId','courierLink','status'];
    for (const field of allowed) if (Object.prototype.hasOwnProperty.call(req.body, field)) order[field] = req.body[field];
    await order.save();
    if (req.io) req.io.emit('order_updated', { type: 'updated', id: order._id });
    res.json(order);
  } catch (error) { respondWithError(res, error, req, { message: 'Unable to complete the order request' }); }
});

/**
 * Ask for a recorded release of whatever is holding this order. The answer is a Decision
 * in the existing inbox: the person who raised the order cannot approve it, and the
 * dispatch reads that approval instead of a free-text note.
 */
router.post('/:id/credit-release', authorize('order:edit'), idempotency, validate(orderSchemas.creditRelease), async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found', code: 'ORDER_NOT_FOUND' });
    if (['cancelled', 'fulfilled', 'delivered'].includes(order.status)) {
      return res.status(409).json({ error: `Order is ${order.status} and cannot be released`, code: 'ORDER_NOT_RELEASABLE' });
    }
    const customer = await Customer.findById(order.customerId);
    if (!customer) return res.status(404).json({ error: 'Customer not found', code: 'CUSTOMER_NOT_FOUND' });

    const amount = Number(order.totalAmount || 0);
    const assessment = await evaluate({ customer, amount });
    const reasons = [...assessment.reasons];
    const orderReason = approvalReason(order);
    if (orderReason) reasons.unshift(orderReason);

    if (!reasons.length) {
      return res.status(409).json({ error: 'Nothing is holding this order, so there is nothing to release', code: 'NOTHING_TO_RELEASE' });
    }

    const existing = await findRelease({ orderId: order._id, amount });
    if (existing) return res.json({ decision: existing, reasons, alreadyReleased: true });

    const policy = await DecisionPolicy.findOne({ subjectType: 'credit_release', isActive: true }).lean();
    const decision = await decisionService.createRequest({
      type: 'credit_release',
      subjectModel: 'Order',
      subjectId: order._id,
      subjectLabel: order.orderNo || String(order._id),
      amount,
      evidence: {
        reasons,
        credit: assessment.credit,
        licence: assessment.licence,
        hold: assessment.hold,
        balance: assessment.balance,
        coversAll: true,
        note: typeof req.body?.note === 'string' ? req.body.note.slice(0, 2000) : '',
        expiresAt: req.body?.expiresAt || null,
      },
      requestedBy: req.user?.id || req.user?._id || null,
      policy,
    });
    res.status(201).json({ decision, reasons });
  } catch (error) { sendInternalError(error, req, res); }
});

router.patch('/:id/approve', authorize('order:approve'), idempotency, async (req, res) => {
  try {
    const approverId = req.user?.id || req.user?._id;
    const approverName = req.user?.name || req.user?.email;
    if (!approverId || !approverName) return res.status(403).json({ error: 'Authenticated approver identity is required' });
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.status === 'cancelled' || ['approved', 'rejected'].includes(order.approvalStatus)) {
      return res.status(409).json({ error: 'Order approval is already closed or the order is cancelled', code: 'ORDER_APPROVAL_STATE_CONFLICT' });
    }
    if (order.createdByUserId && String(order.createdByUserId) === String(approverId)) {
      return res.status(403).json({ error: 'Order creator cannot approve their own order', code: 'ORDER_MAKER_CHECKER_REQUIRED' });
    }
    const filter = {
      _id: order._id,
      status: order.status,
      approvalStatus: order.approvalStatus || 'none'
    };
    if (order.updatedAt) filter.updatedAt = order.updatedAt;
    const update = {
      approvalStatus: 'approved',
      approvedBy: approverName,
      approvedByUserId: approverId,
      approvedAt: new Date(),
      rejectionReason: ''
    };
    if (order.status === 'pending') update.status = 'processing';
    const approved = await Order.findOneAndUpdate(
      filter, { $set: update }, { returnDocument: 'after', runValidators: true }
    );
    if (!approved) return res.status(409).json({ error: 'Order changed while approval was being prepared; reload and review it again', code: 'ORDER_APPROVAL_CONCURRENT_UPDATE' });
    if (req.io) req.io.emit('order_updated', { type: 'approved', id: approved._id });
    res.json(approved);
  } catch (error) { sendInternalError(error, req, res); }
});

router.patch('/:id/reject', authorize('order:approve'), idempotency, validate(orderSchemas.reject), async (req, res) => {
  try {
    const reviewerId = req.user?.id || req.user?._id;
    const reviewerName = req.user?.name || req.user?.email;
    const reason = String(req.body.reason || '').trim();
    if (!reviewerId || !reviewerName) return res.status(403).json({ error: 'Authenticated reviewer identity is required' });
    if (reason.length < 10) return res.status(400).json({ error: 'A substantive rejection reason of at least 10 characters is required' });
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.status === 'cancelled' || ['approved', 'rejected'].includes(order.approvalStatus)) {
      return res.status(409).json({ error: 'Order approval is already closed or the order is cancelled', code: 'ORDER_APPROVAL_STATE_CONFLICT' });
    }
    if (order.createdByUserId && String(order.createdByUserId) === String(reviewerId)) {
      return res.status(403).json({ error: 'Order creator cannot reject their own order', code: 'ORDER_MAKER_CHECKER_REQUIRED' });
    }
    if (await Challan.exists({ salesOrderId: order._id, status: 'finalized', inventoryPostingStatus: 'posted' })) {
      return res.status(409).json({ error: 'An order with posted Challans cannot be rejected. Reverse the dependent Challans first.', code: 'POSTED_CHALLAN_EXISTS' });
    }
    const filter = { _id: order._id, status: order.status, approvalStatus: order.approvalStatus || 'none' };
    if (order.updatedAt) filter.updatedAt = order.updatedAt;
    const rejected = await Order.findOneAndUpdate(
      filter,
      { $set: {
        approvalStatus: 'rejected', rejectionReason: reason.slice(0, 500),
        status: 'cancelled', rejectedBy: reviewerName, rejectedByUserId: reviewerId, rejectedAt: new Date()
      } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!rejected) return res.status(409).json({ error: 'Order changed while rejection was being prepared; reload and review it again', code: 'ORDER_REJECTION_CONCURRENT_UPDATE' });
    if (req.io) req.io.emit('order_updated', { type: 'rejected', id: rejected._id });
    res.json(rejected);
  } catch (error) { sendInternalError(error, req, res); }
});

router.patch('/:id/cancel', authorize('order:cancel'), idempotency, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (await Challan.exists({ salesOrderId: order._id, status: 'finalized', inventoryPostingStatus: 'posted' })) {
      return res.status(409).json({ error: 'This order has posted Challans. Reverse those physical movements before cancelling the order.', code: 'POSTED_CHALLAN_EXISTS' });
    }
    addStatusAlert(order, 'cancelled');
    order.status = 'cancelled';
    await order.save();
    if (req.io) req.io.emit('order_updated', { type: 'cancelled', id: order._id });
    await logAction({ action: 'CANCEL_ORDER', description: `Cancelled order ${order.orderNo || order._id} for ${order.name}`, details: { orderId: order._id }, req });
    res.json({ message: 'Order cancelled. No inventory was changed because Sales Orders never move stock.', order });
  } catch (error) { sendInternalError(error, req, res); }
});

// Legacy public and direct-invoice endpoints are deliberately retired. Public ordering lives under /api/public/orders and /api/portal/orders.
router.post('/public/create', (_req, res) => res.status(410).json({ error: 'This endpoint is retired. Use the authenticated customer portal.', code: 'LEGACY_ORDER_ENDPOINT_RETIRED' }));
router.get('/public/track/:query', (_req, res) => res.status(410).json({ error: 'Phone-based public tracking is retired. Use customer portal tracking.', code: 'LEGACY_TRACKING_RETIRED' }));
router.post('/:id/invoice', authorize('invoice:create'), (_req, res) => res.status(410).json({ error: 'Direct Order → Invoice conversion is retired. Fulfill the order through a posted Sale Challan, then create the invoice from that Challan.', code: 'CHALLAN_REQUIRED' }));

module.exports = router;
