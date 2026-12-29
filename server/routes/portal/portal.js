const express = require('express');
const { readSearch } = require('../../utils/queryParams');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const Invoice = require('../../models/Invoice');
const Product = require('../../models/Product');
const InventoryEntry = require('../../models/InventoryEntry');
const Order = require('../../models/Order');
const Challan = require('../../models/Challan');
const Dispatch = require('../../models/Dispatch');
const { authenticatePortalCustomer } = require('../../middleware/authenticatePortalCustomer');
const { resolvePrice, resolveScheme, money } = require('../../services/salesPricingService');
const { createSalesOrder } = require('../../services/salesOrderService');
const idempotency = require('../../middleware/idempotency');
const { escapeRegex } = require('../../utils/escapeRegex');
const { sendInternalError } = require('../../utils/sendInternalError');
const { parsePagination } = require('../../utils/pagination');
const { respondWithError, safeMessage } = require('../../utils/httpErrors');
const { getInvoiceAgeMetrics } = require('../../services/invoiceAgingService');
const erasureRequestService = require('../../services/erasureRequestService');
const { readPagination } = require('../../utils/queryInput');

const portalSchemas = {
  // A person asking to be forgotten has to say yes to the sentence above the button; a request
  // that arrives without that acknowledgement is refused rather than guessed at.
  erasureRequest: z.object({
    reason: z.string().max(500).optional(),
    confirm: z.literal(true),
  }).strict(),
  orderCreate: z.object({
    clientOrderRef: z.string().optional(),
  }).passthrough(),
  repeat: z.object({
    clientOrderRef: z.string().optional(),
    shippingAddress: z.unknown().optional(),
  }).passthrough(),
};

const router = express.Router();
router.use(authenticatePortalCustomer);

const sellableInventoryFilter = (productId) => ({
  productId,
  qtyBoxes: { $gt: 0 },
  qcStatus: 'approved',
  // Same gate the order service applies when allocating stock: unreleased lots are not available.
  marketReleased: { $ne: false },
  $or: [{ expiryDate: null }, { expiryDate: { $exists: false } }, { expiryDate: { $gt: new Date() } }],
});

function publicProduct(product) {
  return {
    _id: product._id,
    name: product.name,
    sku: product.sku || '',
    description: product.description || '',
    benefits: product.benefits || '',
    ingredients: product.ingredients || '',
    suggestedDosage: product.suggestedDosage || '',
    category: product.category || 'General',
    productType: product.productType || '',
    disease: product.disease || '',
    colour: product.colour || '',
    weight: product.weight || '',
    image: product.image || product.imageUrl || '',
    size: product.size || '',
    mrp: Number(product.mrp || product.price || 0),
  };
}

router.get('/invoices', async (req, res) => {
  try {
    // A customer keeps every invoice they have ever been issued; the portal shows
    // one page at a time instead of the whole history.
    let pagination;
    try {
      pagination = parsePagination(req.query, { defaultLimit: 200, maxLimit: 500 });
    } catch (error) {
      return respondWithError(res, error, req, { message: 'Unable to complete portal request' });
    }
    const invoices = await Invoice.find({ type: 'sale', customerId: req.customer._id })
      .sort({ date: -1 }).skip(pagination.skip).limit(pagination.limit).lean();
    res.set('X-Page-Limit', String(pagination.limit));
    res.json(invoices);
  } catch (error) { sendInternalError(error, req, res, { message: 'Unable to complete portal request' }); }
});

router.get('/invoices/:id/pdf', async (req, res) => {
  try {
    const invoice = await Invoice.findOne({ _id: req.params.id, type: 'sale', customerId: req.customer._id }).lean();
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
    res.json({
      title: `TAX INVOICE ${invoice.invoiceNo}`, invoiceNo: invoice.invoiceNo, date: invoice.date,
      customerName: invoice.customerName, billingAddress: invoice.partyAddress || req.customer.billingAddress,
      items: invoice.items || [], subTotal: invoice.baseAmount || invoice.amount, cgst: invoice.cgst || 0,
      sgst: invoice.sgst || 0, igst: invoice.igst || 0, tcsAmount: invoice.tcsAmount || 0,
      grandTotal: invoice.amount || 0, amountPaid: invoice.amountPaid || 0,
      balanceDue: Math.max(0, Number(invoice.amount || 0) - Number(invoice.amountPaid || 0)), status: invoice.status,
    });
  } catch (error) { sendInternalError(error, req, res, { message: 'Unable to complete portal request' }); }
});

// An invoice that is not yet due is not "current" - it is not due. The portal
// used to report both under one heading, so a customer reading it believed a
// bill due next week was already late.
const PORTAL_BRACKET = {
  notDue: 'notDue',
  b0_30: 'current',
  b31_60: 'days31To60',
  b61_90: 'days61To90',
  b90_plus: 'days90Plus',
};

router.get('/receivables-ageing', async (req, res) => {
  try {
    // unbounded-ok: one customer's own open invoices
    const invoices = await Invoice.find({ type: 'sale', customerId: req.customer._id, isFinalized: true, status: { $in: ['unpaid','partially_paid'] } }).lean();
    const now = new Date();
    const brackets = { notDue: 0, current: 0, days31To60: 0, days61To90: 0, days90Plus: 0 };
    const rows = invoices.map(invoice => {
      const balanceDue = Math.max(0, Number(invoice.amount || 0) - Number(invoice.amountPaid || 0));
      // The bracket edges come from the helper the finance report uses, so a
      // customer and the collections desk read the same invoice the same way.
      const { daysOverdue, bucket } = getInvoiceAgeMetrics(invoice, now);
      const bracket = PORTAL_BRACKET[bucket];
      brackets[bracket] += balanceDue;
      return {
        id: invoice._id, invoiceNo: invoice.invoiceNo, date: invoice.date, dueDate: invoice.dueDate,
        totalAmount: invoice.amount, balanceDue: money(balanceDue),
        ageDays: daysOverdue, daysOverdue, bracket,
      };
    });
    Object.keys(brackets).forEach(key => { brackets[key] = money(brackets[key]); });
    res.json({ customerId: req.customer._id, customerName: req.customer.name, totalOutstanding: money(Object.values(brackets).reduce((a,b)=>a+b,0)), brackets, invoices: rows });
  } catch (error) { sendInternalError(error, req, res, { message: 'Unable to complete portal request' }); }
});

router.get('/orders', async (req, res) => {
  try {
    let pagination;
    try {
      pagination = parsePagination(req.query, { defaultLimit: 200, maxLimit: 500 });
    } catch (error) {
      return respondWithError(res, error, req, { message: 'Unable to complete portal request' });
    }
    const orders = await Order.find({ customerId: req.customer._id })
      .sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).lean();
    res.set('X-Page-Limit', String(pagination.limit));
    res.json(orders);
  } catch (error) { sendInternalError(error, req, res, { message: 'Unable to complete portal request' }); }
});

router.get('/orders/:id/track', async (req, res) => {
  try {
    const order = await Order.findOne({ _id: { $eq: req.params.id }, customerId: { $eq: req.customer._id } }).lean();
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const challans = await Challan.find({ salesOrderId: order._id, status: 'finalized', inventoryPostingStatus: 'posted' }).select('_id challanNo').limit(50).lean();
    const dispatches = challans.length ? await Dispatch.find({ challanId: { $in: challans.map(c => c._id) } }).sort({ dispatchDate: 1, createdAt: 1 }).limit(100).lean() : [];
    res.json({
      orderId: order._id, orderNo: order.orderNo, orderStatus: order.status || 'processing', orderDate: order.createdAt,
      totalAmount: order.totalAmount || 0,
      tracking: dispatches.map(d => ({ dispatchId: d._id, challanId: d.challanId, challanNo: d.challanNo, status: d.status, transporter: d.transporter || '', courierName: d.courierName || '', trackingId: d.trackingId || '', trackingUrl: d.trackingUrl || '', vehicleNo: d.vehicleNo || '', lrNo: d.lrNo || '', dispatchedAt: d.dispatchDate || d.createdAt, deliveredAt: d.deliveredAt || null })),
    });
  } catch (error) { sendInternalError(error, req, res, { message: 'Unable to complete portal request' }); }
});

router.get('/me', async (req, res) => {
  const c = req.customer.toObject ? req.customer.toObject() : req.customer;
  res.json({ id: c._id, name: c.name, company: c.company, email: c.email, phone: c.phone, tradeCategory: c.tradeCategory, paymentTerms: c.paymentTerms, creditLimit: c.creditLimit || 0, billingAddress: c.billingAddress, shippingAddress: c.shippingAddress, discountPercent: c.discountPercent || 0, portalEnabled: c.portalEnabled });
});

router.get('/catalog', async (req, res) => {
  try {
    const { page, limit } = readPagination(req.query, { defaultLimit: 24 });
    const searchTerm = readSearch(req.query);
    if (searchTerm !== undefined && (typeof searchTerm !== 'string' || searchTerm.length > 100)) {
      return res.status(400).json({ error: 'Catalog search must be text of at most 100 characters', code: 'INVALID_CATALOG_SEARCH' });
    }
    const q = String(searchTerm || '').trim();
    const pattern = q ? escapeRegex(q) : '';
    const filter = q ? { $or: [{ name: { $regex: pattern, $options: 'i' } }, { sku: { $regex: pattern, $options: 'i' } }, { description: { $regex: pattern, $options: 'i' } }] } : {};
    const [products, total] = await Promise.all([Product.find(filter).sort({ name: 1 }).skip((page - 1) * limit).limit(limit).lean(), Product.countDocuments(filter)]);
    const ids = products.map(p => p._id);
    const entries = ids.length ? await InventoryEntry.find({ productId: { $in: ids }, qtyBoxes: { $gt: 0 }, qcStatus: 'approved', marketReleased: { $ne: false }, $or: [{ expiryDate: null }, { expiryDate: { $exists: false } }, { expiryDate: { $gt: new Date() } }] }).select('productId qtyBoxes').lean() : [];
    const availability = {};
    for (const entry of entries) availability[String(entry.productId)] = Number(availability[String(entry.productId)] || 0) + Number(entry.qtyBoxes || 0);
    const data = [];
    for (const product of products) {
      const pricing = await resolvePrice(req.customer, product, 1);
      const availableQty = availability[String(product._id)] || 0;
      data.push({ ...publicProduct(product), price: pricing.rate, discountPercent: pricing.discountPercent, pricingSource: pricing.pricingSource, availableQty, inStock: availableQty > 0 });
    }
    res.json({ data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) { sendInternalError(error, req, res, { message: 'Unable to complete portal request' }); }
});

router.get('/catalog/:id', async (req, res) => {
  try {
    const product = await Product.findById(req.params.id).lean();
    if (!product) return res.status(404).json({ error: 'Product not found' });
    const qty = Math.max(1, Number(req.query.qty || 1));
    const [pricing, scheme, entries] = await Promise.all([
      resolvePrice(req.customer, product, qty), resolveScheme(req.customer, product._id, qty), InventoryEntry.find(sellableInventoryFilter(product._id)).select('qtyBoxes').lean(),
    ]);
    const availableQty = entries.reduce((sum, entry) => sum + Number(entry.qtyBoxes || 0), 0);
    res.json({ ...publicProduct(product), customerPrice: pricing, scheme: scheme ? { code: scheme.code, name: scheme.name, discountPercent: Number(scheme.discountPercent || 0), freeQty: Number(scheme.calculatedFreeQty || 0) } : null, availableQty, inStock: availableQty > 0 });
  } catch (error) { sendInternalError(error, req, res, { message: 'Unable to complete portal request' }); }
});

router.post('/orders', idempotency, validate(portalSchemas.orderCreate), async (req, res) => {
  try {
    const result = await createSalesOrder({ ...req.body, customerId: req.customer._id, orderChannel: 'website', sourceType: 'online' }, { customer: req.customer, orderChannel: 'website', sourceType: 'online', fallbackEmail: 'portal@customer.invalid' });
    res.status(result.idempotent ? 200 : 201).json({ ...result, message: result.approvalRequired ? 'Order received and awaiting approval.' : 'Order received. Goods move only after a Sale Challan is finalized.' });
  } catch (error) {
    if (error.code === 11000 && req.body.clientOrderRef) {
      const existing = await Order.findOne({ clientOrderRef: { $eq: req.body.clientOrderRef }, customerId: { $eq: req.customer._id } }).lean();
      if (existing) return res.json({ order: existing, idempotent: true });
    }
    res.status(error.code === 'PRODUCT_NOT_FOUND' ? 404 : 400).json({ error: safeMessage(error, 'Unable to complete the request'), code: error.code || 'PORTAL_ORDER_FAILED' });
  }
});

router.post('/orders/:id/repeat', idempotency, validate(portalSchemas.repeat), async (req, res) => {
  try {
    const prior = await Order.findOne({ _id: { $eq: req.params.id }, customerId: { $eq: req.customer._id } }).lean();
    if (!prior) return res.status(404).json({ error: 'Order not found' });
    const body = {
      ...req.body,
      items: (prior.items || []).map(item => ({ productId: item.productId, qty: item.qty })),
      clientOrderRef: req.body.clientOrderRef || `repeat-${prior._id}-${Date.now()}`,
      shippingAddress: req.body.shippingAddress || prior.shippingAddress,
    };
    const result = await createSalesOrder({ ...body, customerId: req.customer._id, orderChannel: 'website', sourceType: 'existing_customer' }, { customer: req.customer, orderChannel: 'website', sourceType: 'existing_customer', fallbackEmail: 'portal@customer.invalid', notePrefix: `Website repeat of ${prior.orderNo}. ` });
    res.status(201).json(result);
  } catch (error) { res.status(error.code === 'PRODUCT_NOT_FOUND' ? 404 : 400).json({ error: safeMessage(error, 'Unable to complete the request'), code: error.code || 'PORTAL_REPEAT_FAILED' }); }
});

// POST /api/portal/erasure-request — the customer asks the firm to forget them.
//
// The request goes into the firm's approval queue and is carried out by a person, not by this
// call: erasing a customer cascades through balances and history, so a portal session that could
// do it alone would be a portal session that could be stolen. What this route promises is that
// the request is recorded, attributed and timestamped.
router.post('/erasure-request', idempotency, validate(portalSchemas.erasureRequest), async (req, res) => {
  try {
    const request = await erasureRequestService.raiseRequest({
      partyType: 'customer',
      partyId: req.customer._id,
      requestedVia: 'portal',
      requestedByName: req.customer.name || '',
      reason: req.body.reason || '',
      req,
    });
    res.status(201).json({
      _id: request._id,
      status: request.status,
      requestedAt: request.requestedAt,
      dueAt: request.dueAt,
      message: 'Your request has been recorded. The office will act on it and keep the record of what was erased.',
    });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to record the erasure request' });
  }
});

// GET /api/portal/erasure-request — what the customer was told, so a repeat visit shows the state
// rather than inviting a second request.
router.get('/erasure-request', async (req, res) => {
  try {
    const rows = await erasureRequestService.listRequests({});
    const mine = rows.filter(row => String(row.partyId) === String(req.customer._id));
    res.json(mine.slice(0, 5));
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to read the erasure request' });
  }
});

router.get('/dashboard', async (req, res) => {
  try {
    const [orders, invoices] = await Promise.all([
      Order.find({ customerId: req.customer._id }).sort({ createdAt: -1 }).limit(10).lean(),
      Invoice.find({ type: 'sale', customerId: req.customer._id }).sort({ date: -1 }).limit(20).lean(),
    ]);
    const outstanding = money(invoices.filter(i => i.isFinalized && ['unpaid','partially_paid'].includes(i.status)).reduce((sum, invoice) => sum + Math.max(0, Number(invoice.amount || 0) - Number(invoice.amountPaid || 0)), 0));
    const creditLimit = Number(req.customer.creditLimit || 0);
    res.json({ customer: { id: req.customer._id, name: req.customer.name, company: req.customer.company }, summary: { openOrders: orders.filter(o => !['fulfilled','delivered','cancelled'].includes(o.status)).length, outstanding, creditLimit, availableCredit: creditLimit > 0 ? Math.max(0, money(creditLimit - outstanding)) : null }, recentOrders: orders, recentInvoices: invoices.slice(0,10) });
  } catch (error) { sendInternalError(error, req, res, { message: 'Unable to complete portal request' }); }
});

module.exports = router;
