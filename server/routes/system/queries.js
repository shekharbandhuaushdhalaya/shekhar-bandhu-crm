const express = require('express');
const { z } = require('zod');
const mongoose = require('mongoose');
const ProductQuery = require('../../models/ProductQuery');
const Contact = require('../../models/Contact');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { escapeRegex } = require('../../utils/escapeRegex');
const { sendInternalError } = require('../../utils/sendInternalError');

const queryStatusSchemas = {
  status: z.object({
    status: z.string().optional(),
  }).passthrough().default({}),
};

const router = express.Router();

// Middleware to verify JWT token (helper inside route or passed from server)
// We import authenticateJWT or define a standard verify check.
// In server.js, authenticateJWT is passed as a middleware.
// Let's create a local middleware wrapper or inspect if we should export it.
// To keep things simple and decoupled, we can extract the user role check since
// authenticateJWT will be applied in server.js when mounting.

// GET /api/queries — List all queries (Authenticated)
router.get('/', authorize('contact:view'), async (req, res) => {
  try {
    const paginated = req.query.page !== undefined || req.query.limit !== undefined || req.query.search !== undefined || req.query.status !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const filter = {};
    const allowedStatuses = ['pending', 'contacted', 'converted', 'closed'];
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    if (status && status !== 'all' && allowedStatuses.includes(status)) filter.status = status;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
    if (search) {
      const pattern = escapeRegex(search);
      filter.$or = ['name', 'email', 'phone', 'productName', 'query'].map(field => ({ [field]: { $regex: pattern, $options: 'i' } }));
    }
    const query = ProductQuery.find(filter).sort({ createdAt: -1 });
    if (!paginated) return res.json(await query.lean());
    const [items, total, counts] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      ProductQuery.countDocuments(filter),
      Promise.all(['pending', 'contacted', 'converted', 'closed'].map(async value => [value, await ProductQuery.countDocuments({ ...(search ? { $or: ['name', 'email', 'phone', 'productName', 'query'].map(field => ({ [field]: { $regex: escapeRegex(search), $options: 'i' } })) } : {}), status: value })])),
    ]);
    const statusCounts = Object.fromEntries(counts);
    statusCounts.all = Object.values(statusCounts).reduce((sum, count) => sum + count, 0);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit), statusCounts });
  } catch (err) {
    sendInternalError(err, req, res, { message: 'Unable to retrieve queries' });
  }
});

// PATCH /api/queries/:id/status — Update query status (Authenticated)
router.patch('/:id/status', authorize('contact:edit'), idempotency, validate(queryStatusSchemas.status), async (req, res) => {
  try {
    const { status } = req.body;
    const allowedStatuses = ['pending', 'contacted', 'converted', 'closed'];
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id) ||
        typeof status !== 'string' || !allowedStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid query identifier or status' });
    }
    const updated = await ProductQuery.findByIdAndUpdate(
      new mongoose.Types.ObjectId(req.params.id),
      { $set: { status } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!updated) return res.status(404).json({ error: 'Query not found' });
    res.json(updated);
  } catch (err) {
    sendInternalError(err, req, res, { message: 'Unable to update query status' });
  }
});

// POST /api/queries/:id/convert — Convert query to CRM Lead Contact (Authenticated)
router.post('/:id/convert', authorize('contact:create'), validate(schemas.queryConvertSchema), idempotency, async (req, res) => {
  try {
    const queryDoc = await ProductQuery.findById(req.params.id);
    if (!queryDoc) return res.status(404).json({ error: 'Query not found' });

    // Retrieve product to estimate a B2B deal value for the pipeline
    let dealValue = 5000; // default backup bulk value
    const Product = require('../../models/Product');
    let dbProd = null;
    if (queryDoc.productId) {
      dbProd = await Product.findById(queryDoc.productId);
    } else {
      dbProd = await Product.findOne({ name: new RegExp(queryDoc.productName, 'i') });
    }
    if (dbProd && dbProd.price) {
      dealValue = dbProd.price * 50; // estimate based on a standard bulk order of 50 boxes/units
    }

    // Create a new Contact record in CRM pipeline stage "lead"
    const lead = await Contact.create({
      name: queryDoc.name,
      company: 'Web Inquirer',
      email: queryDoc.email,
      phone: queryDoc.phone,
      stage: 'lead',
      dealSource: 'Website', 
      leadSource: 'Website',
      dealValue,
      productInterest: [queryDoc.productName],
      interactions: [
        {
          type: 'email',
          note: `Public query submitted: "${queryDoc.query}".` + 
                (queryDoc.image ? ` View attached photo: ${queryDoc.image}` : ''),
          date: queryDoc.createdAt
        }
      ]
    });

    // Update query status to converted
    queryDoc.status = 'converted';
    await queryDoc.save();

    res.json({ message: 'Query converted to lead successfully', lead, query: queryDoc });
  } catch (err) {
    sendInternalError(err, req, res, { message: 'Unable to convert query to lead' });
  }
});


module.exports = router;
