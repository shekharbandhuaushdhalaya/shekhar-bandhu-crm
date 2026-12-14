const express = require('express');
const { z } = require('zod');
const mongoose = require('mongoose');
const { sendInternalError } = require('../../utils/sendInternalError');
const Customer = require('../../models/Customer');
const { authorize } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const { logAction } = require('../../utils/auditLogger');
const idempotency = require('../../middleware/idempotency');
const { getCustomerReferenceCounts, hasReferences } = require('../../utils/partyReferenceCounts');
const { respondWithError } = require('../../utils/httpErrors');

const customerExtraSchemas = {
  importCsv: z.object({
    rows: z.array(z.unknown()).optional(),
  }).passthrough(),
  portalAccess: z.object({
    email: z.string().optional(),
    enabled: z.boolean().optional(),
    password: z.string().optional(),
  }).passthrough(),
};

const router = express.Router();

// GET /api/customers — List customers with optional search filter
router.get('/', authorize('customer:view'), async (req, res) => {
  try {
    const allowedQueryKeys = new Set(['search', 'page', 'limit', 'mode', 'segment']);
    const unsupportedKey = Object.keys(req.query).find(key => !allowedQueryKeys.has(key));
    if (unsupportedKey) return res.status(400).json({ error: `Unsupported customer filter: ${unsupportedKey}`, code: 'INVALID_CUSTOMER_FILTER' });

    const { search, page, limit, mode, segment } = req.query;
    if (segment !== undefined && (typeof segment !== 'string' || !['all', 'b2c', 'b2b', 'doctor'].includes(segment))) return res.status(400).json({ error: 'Invalid customer segment', code: 'INVALID_CUSTOMER_SEGMENT' });
    if (search !== undefined && (typeof search !== 'string' || search.length > 100)) {
      return res.status(400).json({ error: 'Customer search must be text of at most 100 characters', code: 'INVALID_CUSTOMER_SEARCH' });
    }
    if (mode !== undefined && (typeof mode !== 'string' || !['all', 'cash', 'gst'].includes(mode))) {
      return res.status(400).json({ error: 'Invalid customer mode filter', code: 'INVALID_CUSTOMER_MODE' });
    }

    const hasPagination = page !== undefined || limit !== undefined;
    let pageNum = 1;
    let limitNum = 50;
    if (hasPagination) {
      const pageValue = page === undefined ? '1' : page;
      const limitValue = limit === undefined ? '50' : limit;
      if (typeof pageValue !== 'string' || !/^[1-9]\d*$/.test(pageValue) ||
          typeof limitValue !== 'string' || !/^[1-9]\d*$/.test(limitValue)) {
        return res.status(400).json({ error: 'page and limit must be positive integers', code: 'INVALID_CUSTOMER_PAGINATION' });
      }
      pageNum = Number(pageValue);
      limitNum = Number(limitValue);
      if (!Number.isSafeInteger(pageNum) || !Number.isSafeInteger(limitNum) || limitNum > 100) {
        return res.status(400).json({ error: 'page must be safe and limit cannot exceed 100', code: 'INVALID_CUSTOMER_PAGINATION' });
      }
    }

    const filter = {};
    const safeSearch = (search || '').trim();
    if (safeSearch) {
      // $text receives only a validated scalar; request data never controls MongoDB operators or query structure.
      filter.$text = mongoose.trusted({ $search: safeSearch });
    }
    if (segment && segment !== 'all') filter.customerSegment = segment === 'b2b' ? mongoose.trusted({ $in: ['b2b', null] }) : segment;
    if (mode === 'cash' || mode === 'gst') {
      // customerType is the stored registration mode; gstin presence is only a fallback for rows created before it existed.
      const legacyGstin = mode === 'cash' ? { $in: [null, ''] } : { $nin: [null, ''] };
      filter.$or = [{ customerType: mode }, { customerType: null, gstin: mongoose.trusted(legacyGstin) }];
    }

    // Mongoose sanitizes any untrusted nested filter values; only the explicit server-authored operators above are marked trusted.
    const safeFilter = mongoose.sanitizeFilter(filter);
    let query = Customer.find(safeFilter).sort({ createdAt: -1 });
    if (hasPagination) query = query.skip((pageNum - 1) * limitNum).limit(limitNum);
    const customers = await query.lean();
    const sanitized = customers.map(c => {
      if (!req.user || !req.user.canAccessCash) c.cashBalance = 0;
      return c;
    });
    if (hasPagination) {
      const total = await Customer.countDocuments(safeFilter);
      return res.json({ data: sanitized, total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) });
    }
    res.json(sanitized);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/customers — Create new customer
router.post('/', authorize('customer:create'), validate(schemas.customerSchema), idempotency, async (req, res) => {
  try {
    const data = { ...req.body };
    if (data.customerSegment === 'doctor' || data.partySubType === 'doctor') return res.status(409).json({ error: 'Doctor/HCP profiles are created only through the approved MR onboarding workflow', code: 'DOCTOR_APPROVAL_REQUIRED' });
    if (!req.user || !req.user.canAccessCash) {
      delete data.cashBalance;
    }
    const customer = await Customer.create(data);
    const doc = customer.toObject();
    if (!req.user || !req.user.canAccessCash) {
      doc.cashBalance = 0;
    }
    if (req.io) {
      req.io.emit('customer_updated', { type: 'created', id: doc._id });
    }
    res.status(201).json(doc);

    await logAction({
      action: 'CREATE_CUSTOMER',
      description: `Created customer: ${doc.company || doc.name} (${doc.gstin || 'No GSTIN'})`,
      details: { customerId: doc._id, name: doc.name, company: doc.company, gstin: doc.gstin },
      req
    });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to save customer' });
  }
});

// PUT /api/customers/:id — Update customer details
router.put('/:id', authorize('customer:edit'), validate(schemas.customerSchema.partial()), idempotency, async (req, res) => {
  try {
    const data = { ...req.body };
    if (!req.user || !req.user.canAccessCash) {
      delete data.cashBalance;
    }
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid customer identifier' });
    // A partial schema re-materialises defaults, so only keys the caller supplied may be applied.
    const parsedUpdate = schemas.customerSchema.partial().safeParse(data);
    if (!parsedUpdate.success) return res.status(400).json({ error: 'Invalid customer update fields' });
    const suppliedKeys = new Set(Object.keys(data));
    const updateData = Object.fromEntries(Object.entries(parsedUpdate.data).filter(([key]) => suppliedKeys.has(key)));
    const customer = await Customer.findById(new mongoose.Types.ObjectId(req.params.id));
    if (data.customerSegment === 'doctor' || data.partySubType === 'doctor' || customer?.customerSegment === 'doctor') return res.status(409).json({ error: 'Doctor/HCP profiles are read-only here and must be managed through the MR approval workflow', code: 'DOCTOR_APPROVAL_REQUIRED' });
    if (customer) {
      Object.assign(customer, updateData);
      await customer.save();
    }
    if (!customer) return res.status(404).json({ error: 'Customer not found' });
    const doc = customer.toObject();
    if (!req.user || !req.user.canAccessCash) {
      doc.cashBalance = 0;
    }
    if (req.io) {
      req.io.emit('customer_updated', { type: 'updated', id: doc._id });
    }
    res.json(doc);

    await logAction({
      action: 'UPDATE_CUSTOMER',
      description: `Updated customer: ${doc.company || doc.name}`,
      details: { customerId: doc._id, changes: Object.keys(req.body) },
      req
    });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to save customer' });
  }
});

// DELETE /api/customers/:id — Remove customer
router.delete('/:id', authorize('customer:delete'), idempotency, async (req, res) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) return res.status(404).json({ error: 'Customer not found' });
    if (customer.customerSegment === 'doctor') return res.status(409).json({ error: 'Doctor/HCP profiles cannot be deleted from the financial customer directory', code: 'DOCTOR_PROFILE_READ_ONLY' });
    const referenceCounts = await getCustomerReferenceCounts(customer._id);
    if (hasReferences(referenceCounts)) {
      return res.status(409).json({
        error: 'Customer has linked commercial or accounting history and cannot be deleted. Keep the record for audit continuity.',
        code: 'CUSTOMER_HAS_REFERENCES',
        referenceCounts,
      });
    }
    await Customer.deleteOne({ _id: customer._id });
    if (req.io) {
      req.io.emit('customer_updated', { type: 'deleted', id: req.params.id });
    }
    res.json({ message: 'Customer deleted' });

    await logAction({
      action: 'DELETE_CUSTOMER',
      description: `Deleted customer: ${customer.company || customer.name} (ID: ${customer._id})`,
      details: { customerId: customer._id, name: customer.name, company: customer.company },
      req
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/customers/export-csv — Export customers list as CSV format
router.get('/export-csv', authorize('customer:view'), async (req, res) => {
  try {
    const customers = await Customer.find({}).lean();
    let csv = 'Name,Company,CustomerSegment,PartySubType,Email,Phone,GSTIN,State,VolumeTier,CreditLimit,OutstandingBalance\n';

    customers.forEach(c => {
      const name = `"${(c.name || '').replace(/"/g, '""')}"`;
      const company = `"${(c.company || '').replace(/"/g, '""')}"`;
      const segment = c.customerSegment || 'b2b';
      const subType = c.partySubType || '';
      const email = c.email || '';
      const phone = c.phone || '';
      const gstin = c.gstin || '';
      const state = c.state || '';
      const tier = c.volumeTier || 'none';
      const limit = c.creditLimit || 0;
      const balance = c.regularBalance || 0;
      csv += `${name},${company},${segment},${subType},${email},${phone},${gstin},${state},${tier},${limit},${balance}\n`;
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="customers_export.csv"');
    res.status(200).send(csv);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/customers/import-csv — Import customers from JSON array of CSV rows
router.post('/import-csv', authorize('customer:create'), idempotency, validate(customerExtraSchemas.importCsv), async (req, res) => {
  try {
    const { rows } = req.body;
    if (!rows || !Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'rows array is required' });
    }

    let createdCount = 0;
    for (const r of rows) {
      if (r.name || r.company) {
        await Customer.create({
          name: r.name || r.company,
          company: r.company || r.name,
          email: r.email || '',
          phone: r.phone || '',
          gstin: r.gstin || '',
          state: r.state || 'Maharashtra',
          volumeTier: r.volumeTier || 'none',
          creditLimit: Number(r.creditLimit || 0)
        });
        createdCount++;
      }
    }

    res.status(201).json({ message: `Successfully imported ${createdCount} customer(s)` });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});


// PUT /api/customers/:id/portal-access — enable/disable website self-service safely.
router.put('/:id/portal-access', authorize('customer:edit'), validate(customerExtraSchemas.portalAccess), async (req, res) => {
  try {
    const bcrypt = require('bcryptjs');
    const customer = await Customer.findById(req.params.id);
    if (!customer) return res.status(404).json({ error: 'Customer not found' });
    if (customer.customerSegment === 'doctor') return res.status(409).json({ error: 'Doctor/HCP profiles do not use customer portal access', code: 'DOCTOR_PROFILE_READ_ONLY' });
    if (req.body.email !== undefined) customer.email = String(req.body.email || '').trim().toLowerCase();
    if (req.body.enabled !== undefined) customer.portalEnabled = !!req.body.enabled;
    if (req.body.password) {
      if (String(req.body.password).length < 8) return res.status(400).json({ error: 'Portal password must be at least 8 characters' });
      customer.passwordHash = await bcrypt.hash(String(req.body.password), 12);
      customer.portalEnabled = true;
    }
    if (customer.portalEnabled && !customer.email) return res.status(400).json({ error: 'Customer email is required for portal access' });
    await customer.save();
    await logAction({ action:'CUSTOMER_PORTAL_ACCESS', description:`${customer.portalEnabled?'Enabled':'Disabled'} portal access for ${customer.name}`, details:{customerId:customer._id,enabled:customer.portalEnabled}, req });
    res.json({ id:customer._id, email:customer.email, portalEnabled:customer.portalEnabled, hasPassword:!!customer.passwordHash });
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to save customer' }); }
});

module.exports = router;
