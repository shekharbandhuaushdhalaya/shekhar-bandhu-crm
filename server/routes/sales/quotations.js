const express = require('express');
const Quotation = require('../../models/Quotation');
const { escapeRegex } = require('../../utils/escapeRegex');
const { authorize } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const idempotency = require('../../middleware/idempotency');
const { logAction } = require('../../utils/auditLogger');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const Challan = require('../../models/Challan');
const Order = require('../../models/Order');
const Customer = require('../../models/Customer');
const Warehouse = require('../../models/Warehouse');
const { createSalesOrder, createDraftFulfillment } = require('../../services/salesOrderService');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError, safeMessage } = require('../../utils/httpErrors');

const router = express.Router();

// GET /api/quotations — List quotations
router.get('/', authorize('quotation:view'), async (req, res) => {
  try {
    const allowedQueryKeys = new Set(['search', 'filter', 'page', 'limit']);
    const unsupportedKey = Object.keys(req.query).find(key => !allowedQueryKeys.has(key));
    if (unsupportedKey) return res.status(400).json({ error: `Unsupported quotation filter: ${unsupportedKey}`, code: 'INVALID_QUOTATION_FILTER' });

    const { search, filter: mode } = req.query;
    if (search !== undefined && (typeof search !== 'string' || search.length > 100)) {
      return res.status(400).json({ error: 'Quotation search must be plain text of at most 100 characters', code: 'INVALID_QUOTATION_SEARCH' });
    }
    if (mode !== undefined && (typeof mode !== 'string' || !['all', 'regular', 'pakka', 'cash'].includes(mode))) {
      return res.status(400).json({ error: 'Invalid quotation mode filter', code: 'INVALID_QUOTATION_MODE' });
    }

    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    let page = 1;
    let limit = 25;
    if (hasPagination) {
      const pageValue = req.query.page === undefined ? '1' : req.query.page;
      const limitValue = req.query.limit === undefined ? '25' : req.query.limit;
      if (typeof pageValue !== 'string' || !/^[1-9]\d*$/.test(pageValue) ||
          typeof limitValue !== 'string' || !/^[1-9]\d*$/.test(limitValue)) {
        return res.status(400).json({ error: 'page and limit must be positive integers', code: 'INVALID_QUOTATION_PAGINATION' });
      }
      page = Number(pageValue);
      limit = Number(limitValue);
      if (!Number.isSafeInteger(page) || !Number.isSafeInteger(limit) || limit > 100) {
        return res.status(400).json({ error: 'page must be safe and limit cannot exceed 100', code: 'INVALID_QUOTATION_PAGINATION' });
      }
    }

    const filter = {};
    if (mode && mode !== 'all') filter.mode = { $eq: mode };

    const safeSearch = (search || '').trim();
    if (safeSearch) {
      const pattern = escapeRegex(safeSearch);
      filter.$or = [
        { quotationNo: { $regex: pattern, $options: 'i' } },
        { customerName: { $regex: pattern, $options: 'i' } },
        { status: { $regex: pattern, $options: 'i' } },
      ];
    }

    const query = Quotation.find(filter).sort({ date: -1, createdAt: -1 });
    if (!hasPagination) {
      const quotations = await query.lean();
      return res.json(quotations);
    }

    const [items, total] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      Quotation.countDocuments(filter),
    ]);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/quotations — Create quotation
router.post('/', authorize('quotation:create'), validate(schemas.quotationSchema), idempotency, async (req, res) => {
  try {
    const data = {
      ...req.body,
      quotationNo: req.body.quotationNo || await generateAtomicDocumentNumber('quotationNo', 'QT-', 5),
    };
    const quotation = await Quotation.create(data);
    if (req.io) {
      req.io.emit('quotation_updated', { type: 'created', id: quotation._id });
    }
    res.status(201).json(quotation);

    await logAction({
      action: 'CREATE_QUOTATION',
      description: `Created quotation ${quotation.quotationNo} for ${quotation.customerName} — ₹${quotation.amount || 0}`,
      details: { quotationId: quotation._id, quotationNo: quotation.quotationNo, customer: quotation.customerName, amount: quotation.amount },
      req
    });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the quotation request' });
  }
});

// PUT /api/quotations/:id — Edit quotation
router.put('/:id', authorize('quotation:edit'), validate(schemas.quotationSchema.partial()), idempotency, async (req, res) => {
  try {
    const quotation = await Quotation.findById(req.params.id);
    if (!quotation) return res.status(404).json({ error: 'Quotation not found' });
    if (quotation.isFinalized) {
      return res.status(409).json({ error: 'A finalized quotation is immutable', code: 'QUOTATION_FINALIZED' });
    }
    
    // Keep quotationNo immutable during edits
    const { quotationNo, ...updateData } = req.body;
    Object.assign(quotation, updateData);
    await quotation.save();
    if (req.io) {
      req.io.emit('quotation_updated', { type: 'updated', id: quotation._id });
    }
    res.json(quotation);

    await logAction({
      action: 'UPDATE_QUOTATION',
      description: `Updated quotation ${quotation.quotationNo} for ${quotation.customerName}`,
      details: { quotationId: quotation._id, quotationNo: quotation.quotationNo, changes: Object.keys(updateData) },
      req
    });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the quotation request' });
  }
});

// PATCH /api/quotations/:id/finalize — lock the commercial offer before conversion.
router.patch('/:id/finalize', authorize('quotation:edit'), idempotency, async (req, res) => {
  try {
    const quotation = await Quotation.findById(req.params.id);
    if (!quotation) return res.status(404).json({ error: 'Quotation not found' });
    if (quotation.isFinalized) return res.json(quotation);
    if (!quotation.customerId) {
      return res.status(409).json({ error: 'Link a CRM Customer before finalizing the quotation', code: 'CUSTOMER_REQUIRED' });
    }
    if (!quotation.warehouseId) {
      return res.status(409).json({ error: 'Select a source warehouse before finalizing the quotation', code: 'WAREHOUSE_REQUIRED' });
    }
    if (!['draft', 'sent'].includes(quotation.status)) {
      return res.status(409).json({ error: `A quotation in status ${quotation.status} cannot be finalized`, code: 'QUOTATION_STATUS_NOT_FINALIZABLE' });
    }
    const finalized = await Quotation.findOneAndUpdate(
      { _id: quotation._id, isFinalized: { $ne: true }, status: { $in: ['draft', 'sent'] } },
      { $set: { isFinalized: true, status: 'approved' } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!finalized) return res.status(409).json({ error: 'Quotation changed while finalization was being prepared; reload and review it again', code: 'QUOTATION_FINALIZE_CONCURRENT_UPDATE' });
    if (req.io) req.io.emit('quotation_updated', { type: 'finalized', id: finalized._id });
    await logAction({ action: 'FINALIZE_QUOTATION', description: `Finalized quotation ${finalized.quotationNo}`, details: { quotationId: finalized._id }, req });
    res.json(finalized);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the quotation request', code: 'QUOTATION_FINALIZE_FAILED' });
  }
});

// DELETE /api/quotations/:id — Delete quotation
router.delete('/:id', authorize('quotation:delete'), idempotency, async (req, res) => {
  try {
    const quotation = await Quotation.findById(req.params.id);
    if (!quotation) return res.status(404).json({ error: 'Quotation not found' });
    if (quotation.isFinalized || quotation.convertedToOrder || quotation.convertedToChallan ||
        quotation.salesOrderId || quotation.challanId || quotation.invoiceId) {
      return res.status(409).json({
        error: 'Finalized or converted quotations are retained as commercial and audit history',
        code: 'QUOTATION_HAS_LIFECYCLE_REFERENCES'
      });
    }
    const deletion = await Quotation.deleteOne({
      _id: quotation._id,
      isFinalized: { $ne: true },
      convertedToOrder: { $ne: true },
      convertedToChallan: { $ne: true },
      salesOrderId: null,
      challanId: null,
      invoiceId: null
    });
    if (!deletion.deletedCount) {
      return res.status(409).json({ error: 'Quotation was finalized or converted while deletion was being prepared', code: 'QUOTATION_DELETE_CONCURRENT_UPDATE' });
    }

    if (req.io) {
      req.io.emit('quotation_updated', { type: 'deleted', id: req.params.id });
    }
    res.json({ message: 'Quotation deleted' });

    await logAction({
      action: 'DELETE_QUOTATION',
      description: `Deleted quotation ${quotation.quotationNo} for ${quotation.customerName}`,
      details: { quotationId: quotation._id, quotationNo: quotation.quotationNo },
      req
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/quotations/:id/convert-to-challan — create an authoritative draft Sale Challan.
router.post('/:id/convert-to-challan', authorize('quotation:edit', 'order:create', 'challan:create'), idempotency, async (req, res) => {
  try {
    const quotation = await Quotation.findById(req.params.id);
    if (!quotation) return res.status(404).json({ error: 'Quotation not found' });
    if (quotation.convertedToChallan && quotation.challanId) {
      const existing = await Challan.findById(quotation.challanId).lean();
      if (existing) return res.status(409).json({ error: `Quotation has already been converted to Challan ${existing.challanNo}`, code: 'QUOTATION_ALREADY_CONVERTED' });
    }
    if (!quotation.isFinalized || quotation.status !== 'approved') {
      return res.status(409).json({ error: 'Finalize and approve the quotation before creating its Sales Order and Challan', code: 'QUOTATION_NOT_FINALIZED' });
    }
    if (!quotation.warehouseId) return res.status(409).json({ error: 'Select a source warehouse before converting the quotation.', code: 'WAREHOUSE_REQUIRED' });
    const warehouse = await Warehouse.findById(quotation.warehouseId);
    if (!warehouse) return res.status(404).json({ error: 'Quotation warehouse not found', code: 'WAREHOUSE_NOT_FOUND' });

    let customer = quotation.customerId ? await Customer.findById(quotation.customerId) : null;
    if (!customer && quotation.customerName) {
      const escaped = String(quotation.customerName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const matches = await Customer.find({ $or: [{ name: new RegExp(`^${escaped}$`, 'i') }, { company: new RegExp(`^${escaped}$`, 'i') }] }).limit(2);
      if (matches.length === 1) customer = matches[0];
    }
    if (!customer) return res.status(409).json({ error: 'Link the quotation to a CRM Customer before fulfillment.', code: 'CUSTOMER_REQUIRED' });

    let order = quotation.salesOrderId ? await Order.findById(quotation.salesOrderId) : null;
    if (!order) order = await Order.findOne({ clientOrderRef: `QUOTATION:${quotation._id}` });
    if (!order) {
      const result = await createSalesOrder({
        customerId: customer._id,
        clientOrderRef: `QUOTATION:${quotation._id}`,
        orderChannel: 'crm',
        sourceType: 'direct',
        warehouseId: warehouse._id,
        shippingAddress: quotation.shippingAddress || customer.shippingAddress?.street || customer.billingAddress?.street || '-',
        billingAddress: quotation.partyAddress || customer.billingAddress?.street || '',
        notes: `Created from finalized quotation ${quotation.quotationNo}`,
        items: (quotation.items || []).map((item) => ({
          productId: item.productId,
          name: item.name,
          qty: Number(item.qty || item.boxes || 0),
          price: Number(item.rate || 0),
          freeQty: 0,
          discountPercent: Number(item.discountPercent || 0),
          pricingSource: 'finalized_quotation',
        })),
      }, { customer, fixedPricing: true, preApproved: true, notePrefix: `Quotation ${quotation.quotationNo}. ` });
      order = result.order;
    }

    let challan = await Challan.findOne({ salesOrderId: order._id, status: { $ne: 'cancelled' } });
    if (!challan) {
      const fulfillmentItems = order.items.map((item) => {
        const quoted = (quotation.items || []).find((row) => String(row.productId) === String(item.productId));
        return {
          productId: item.productId,
          qty: Number(item.qty || 0) + Number(item.freeQty || 0),
          packing: Number(quoted?.packing || 1),
          batchNo: quoted?.batchNo || undefined,
        };
      });
      challan = await createDraftFulfillment(order, { warehouseId: warehouse._id, items: fulfillmentItems });
      challan.mode = quotation.mode === 'cash' ? 'regular' : 'pakka';
      challan.partyAddress = quotation.partyAddress || '';
      challan.gstin = quotation.gstin || customer.gstin || '';
      challan.stateOfSupply = quotation.stateOfSupply || customer.state || '';
      challan.notes = `Created from quotation ${quotation.quotationNo}`;
      await challan.save();
    }
    quotation.customerId = customer._id;
    quotation.customerName = customer.company || customer.name;
    quotation.status = 'converted';
    quotation.convertedToOrder = true;
    quotation.salesOrderId = order._id;
    quotation.orderNo = order.orderNo;
    quotation.convertedToChallan = true;
    quotation.challanId = challan._id;
    quotation.challanNo = challan.challanNo;
    quotation.convertedAt = new Date();
    await quotation.save();
    if (req.io) req.io.emit('challan_updated', { type: 'created_from_quotation', id: challan._id });
    await logAction({ action: 'CONVERT_QUOTATION_TO_ORDER_AND_CHALLAN', description: `Converted quotation ${quotation.quotationNo} → Sales Order ${order.orderNo} → Challan ${challan.challanNo}`, details: { quotationId: quotation._id, orderId: order._id, challanId: challan._id }, req });
    res.status(201).json({ message: 'Quotation converted to a Sales Order and draft Sale Challan. Finalize the Challan to move stock.', order, challan, quotation });
  } catch (err) { res.status(err.status || 500).json({ error: safeMessage(err, 'Unable to convert the quotation'), code: err.code || 'QUOTATION_CONVERSION_FAILED' }); }
});

// Direct Quotation → Invoice bypass is retired; physical fulfillment must be represented by a posted Sale Challan first.
router.post('/:id/convert-to-invoice', authorize('quotation:edit'), (_req, res) => res.status(410).json({
  error: 'Direct Quotation to Invoice conversion is retired. Convert the quotation to a Sales Order and Sale Challan, post the Challan, then create the invoice from it.',
  code: 'QUOTATION_ORDER_CHALLAN_REQUIRED'
}));

module.exports = router;
