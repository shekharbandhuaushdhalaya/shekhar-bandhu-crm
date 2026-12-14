const express = require('express');
const mongoose = require('mongoose');
const { escapeRegex } = require('../../utils/escapeRegex');
const { sendInternalError } = require('../../utils/sendInternalError');
const Vendor = require('../../models/Vendor');
const { authorize } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const idempotency = require('../../middleware/idempotency');
const { getVendorReferenceCounts, hasReferences } = require('../../utils/partyReferenceCounts');
const { logAction } = require('../../utils/auditLogger');
const { respondWithError } = require('../../utils/httpErrors');

const router = express.Router();

// GET /api/vendors — List vendors with optional search filter
router.get('/', authorize('vendor:view'), async (req, res) => {
  try {
    const allowedQueryKeys = new Set(['search', 'page', 'limit']);
    const unsupportedKey = Object.keys(req.query).find(key => !allowedQueryKeys.has(key));
    if (unsupportedKey) return res.status(400).json({ error: `Unsupported vendor filter: ${unsupportedKey}`, code: 'INVALID_VENDOR_FILTER' });

    const { search, page, limit } = req.query;
    if (search !== undefined && (typeof search !== 'string' || search.length > 100)) {
      return res.status(400).json({ error: 'Vendor search must be text of at most 100 characters', code: 'INVALID_VENDOR_SEARCH' });
    }

    const hasPagination = page !== undefined || limit !== undefined;
    let pageNum = 1;
    let limitNum = 50;
    if (hasPagination) {
      const pageValue = page === undefined ? '1' : page;
      const limitValue = limit === undefined ? '50' : limit;
      if (typeof pageValue !== 'string' || !/^[1-9]\d*$/.test(pageValue) ||
          typeof limitValue !== 'string' || !/^[1-9]\d*$/.test(limitValue)) {
        return res.status(400).json({ error: 'page and limit must be positive integers', code: 'INVALID_VENDOR_PAGINATION' });
      }
      pageNum = Number(pageValue);
      limitNum = Number(limitValue);
      if (!Number.isSafeInteger(pageNum) || !Number.isSafeInteger(limitNum) || limitNum > 100) {
        return res.status(400).json({ error: 'page must be safe and limit cannot exceed 100', code: 'INVALID_VENDOR_PAGINATION' });
      }
    }

    const filter = {};
    const safeSearch = (search || '').trim();
    if (safeSearch) {
      const pattern = escapeRegex(safeSearch);
      filter.$or = [
        { name: { $regex: pattern, $options: 'i' } },
        { company: { $regex: pattern, $options: 'i' } },
        { productCategory: { $regex: pattern, $options: 'i' } },
      ];
    }

    let query = Vendor.find(filter).sort({ createdAt: -1 });
    if (hasPagination) query = query.skip((pageNum - 1) * limitNum).limit(limitNum);
    const vendors = await query.lean();
    const sanitized = vendors.map(v => {
      if (!req.user || !req.user.canAccessCash) v.cashBalance = 0;
      return v;
    });
    if (hasPagination) {
      const total = await Vendor.countDocuments(filter);
      return res.json({ data: sanitized, total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) });
    }
    res.json(sanitized);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/vendors — Create new vendor
router.post('/', authorize('vendor:create'), validate(schemas.vendorSchema), idempotency, async (req, res) => {
  try {
    const data = {
      ...req.body,
      name: req.body.displayName || req.body.name || '',
      company: req.body.registeredName || req.body.company || '',
    };
    delete data.cashBalance;
    const vendor = await Vendor.create(data);
    if (req.io) {
      req.io.emit('vendor_updated', { type: 'created', id: vendor._id });
    }
    res.status(201).json(vendor);

    await logAction({
      action: 'CREATE_VENDOR',
      description: `Created vendor: ${vendor.company || vendor.name} (${vendor.gstin || 'No GSTIN'})`,
      details: { vendorId: vendor._id, name: vendor.name, company: vendor.company },
      req
    });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the vendor request' });
  }
});

// PUT /api/vendors/:id — Update vendor details
router.put('/:id', authorize('vendor:edit'), validate(schemas.vendorSchema.partial()), idempotency, async (req, res) => {
  try {
    const data = { ...req.body };
    if (req.body.displayName || req.body.name) {
      data.name = req.body.displayName ?? req.body.name;
    }
    if (req.body.registeredName || req.body.company) {
      data.company = req.body.registeredName ?? req.body.company;
    }
    delete data.cashBalance;
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid vendor identifier' });
    // A partial schema re-materialises defaults, so only keys the caller supplied may be applied.
    const parsedUpdate = schemas.vendorSchema.partial().safeParse(data);
    if (!parsedUpdate.success) return res.status(400).json({ error: 'Invalid vendor update fields' });
    const suppliedKeys = new Set(Object.keys(data));
    const updateData = Object.fromEntries(Object.entries(parsedUpdate.data).filter(([key]) => suppliedKeys.has(key)));
    const vendor = await Vendor.findById(new mongoose.Types.ObjectId(req.params.id));
    if (vendor) {
      Object.assign(vendor, updateData);
      await vendor.save();
    }
    if (!vendor) return res.status(404).json({ error: 'Vendor not found' });

    const doc = vendor.toObject();
    if (!req.user || !req.user.canAccessCash) doc.cashBalance = 0;
    if (req.io) {
      req.io.emit('vendor_updated', { type: 'updated', id: doc._id });
    }
    res.json(doc);

    await logAction({
      action: 'UPDATE_VENDOR',
      description: `Updated vendor: ${doc.company || doc.name}`,
      details: { vendorId: doc._id, changes: Object.keys(req.body) },
      req
    });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the vendor request' });
  }
});

// DELETE /api/vendors/:id — Remove vendor
router.delete('/:id', authorize('vendor:delete'), idempotency, async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.params.id);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found' });
    const referenceCounts = await getVendorReferenceCounts(vendor._id);
    if (hasReferences(referenceCounts)) {
      return res.status(409).json({
        error: 'Vendor has linked purchasing, inventory, or compliance history and cannot be deleted. Keep the record for audit continuity.',
        code: 'VENDOR_HAS_REFERENCES',
        referenceCounts,
      });
    }
    await Vendor.deleteOne({ _id: vendor._id });
    if (req.io) {
      req.io.emit('vendor_updated', { type: 'deleted', id: req.params.id });
    }
    res.json({ message: 'Vendor deleted' });

    await logAction({
      action: 'DELETE_VENDOR',
      description: `Deleted vendor: ${vendor.company || vendor.name} (ID: ${vendor._id})`,
      details: { vendorId: vendor._id, name: vendor.name, company: vendor.company },
      req
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
