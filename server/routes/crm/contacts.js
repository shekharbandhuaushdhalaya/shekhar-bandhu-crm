const express = require('express');
const { z } = require('zod');
const mongoose = require('mongoose');
const Contact = require('../../models/Contact');
const Activity = require('../../models/Activity');
const { authorize } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const idempotency = require('../../middleware/idempotency');
const { escapeRegex } = require('../../utils/escapeRegex');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');

const contactExtraSchemas = {
  merge: z.object({
    masterId: z.string().optional(),
    duplicateId: z.string().optional(),
  }).passthrough(),
};

const router = express.Router();

// GET /api/contacts — list contacts with optional search and stage filter
router.get('/', authorize('contact:view'), async (req, res) => {
  try {
    const { search, stage, page, limit } = req.query;
    const filter = {};
    const safeSearch = typeof search === 'string' ? search.trim().slice(0, 100) : '';
    if (safeSearch) {
      const searchPattern = escapeRegex(safeSearch);
      filter.$or = [
        { name: { $regex: searchPattern, $options: 'i' } },
        { company: { $regex: searchPattern, $options: 'i' } },
        { email: { $regex: searchPattern, $options: 'i' } },
      ];
    }
    const allowedStages = Contact.schema.path('stage').enumValues;
    if (typeof stage === 'string' && stage !== 'all' && allowedStages.includes(stage)) filter.stage = stage;
    const isPaginated = page !== undefined || limit !== undefined;
    const pageNum = Math.max(1, Number.parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 50));
    let query = Contact.find(filter)
      .select('name company email phone stage dealValue interactions createdAt updatedAt')
      .sort({ createdAt: -1 });
    if (!isPaginated) return res.json(await query.lean());
    query = query.skip((pageNum - 1) * limitNum).limit(limitNum);
    const [contacts, total, stageRows] = await Promise.all([
      query.lean(),
      Contact.countDocuments(filter),
      Contact.aggregate([
        { $match: filter },
        { $group: { _id: '$stage', count: { $sum: 1 }, dealValue: { $sum: '$dealValue' } } },
      ]),
    ]);
    const byStage = Object.fromEntries(stageRows.map(row => [row._id, { count: row.count, dealValue: row.dealValue }]));
    const totalPipeline = Object.entries(byStage).reduce((sum, [key, value]) => sum + (key !== 'won' && key !== 'lost' ? value.dealValue : 0), 0);
    res.json({
      data: contacts,
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum),
      summary: { totalLeads: total, totalPipeline, wonTotal: byStage.won?.dealValue || 0, byStage },
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/contacts/:id — get single contact
router.get('/:id', authorize('contact:view'), async (req, res, next) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return next();
  try {
    const contact = await Contact.findById(req.params.id).lean();
    if (!contact) return res.status(404).json({ error: 'Contact not found' });
    if (req.io) {
      req.io.emit('contact_updated', { type: 'updated', id: contact._id });
    }
    res.json(contact);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/contacts — create contact
router.post('/', authorize('contact:create'), validate(schemas.contactSchema), idempotency, async (req, res) => {
  try {
    const data = {
      ...req.body,
      interactions: [{ type: 'System', note: 'Contact created', date: new Date() }],
    };
    const contact = await Contact.create(data);

    await Activity.create({
      type: 'system',
      text: `${contact.name} added as a new ${contact.stage}`,
      contactId: contact._id,
    });

    if (req.io) {
      req.io.emit('contact_updated', { type: 'created', id: contact._id });
    }
    res.status(201).json(contact);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the contact request' });
  }
});

// PUT /api/contacts/:id — update contact (stage changes, full edits)
router.put('/:id', authorize('contact:edit'), validate(schemas.contactSchema.partial()), idempotency, async (req, res) => {
  try {
    const contact = await Contact.findById(req.params.id);
    if (!contact) return res.status(404).json({ error: 'Contact not found' });

    const oldStage = contact.stage;

    Object.assign(contact, req.body);

    if (req.body.stage && req.body.stage !== oldStage) {
      contact.interactions.unshift({
        type: 'System',
        note: `Stage changed from '${oldStage}' to '${req.body.stage}'`,
        date: new Date(),
      });
      await Activity.create({
        type: 'system',
        text: `${contact.name} moved to '${req.body.stage}'`,
        contactId: contact._id,
      });
    }

    await contact.save();
    res.json(contact);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the contact request' });
  }
});

// POST /api/contacts/:id/interactions — log interaction
router.post('/:id/interactions', authorize('contact:edit'), validate(schemas.interactionSchema), idempotency, async (req, res) => {
  try {
    const contact = await Contact.findById(req.params.id);
    if (!contact) return res.status(404).json({ error: 'Contact not found' });

    const { type, note } = req.body;
    contact.interactions.unshift({ type, note, date: new Date() });
    await contact.save();

    await Activity.create({
      type: type.toLowerCase(),
      text: `${type} logged with ${contact.name}`,
      contactId: contact._id,
    });

    res.json(contact);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the contact request' });
  }
});

// DELETE /api/contacts/:id — remove contact
router.delete('/:id', authorize('contact:delete'), idempotency, async (req, res) => {
  try {
    const contact = await Contact.findByIdAndDelete(req.params.id);
    if (!contact) return res.status(404).json({ error: 'Contact not found' });
    if (req.io) {
      req.io.emit('contact_updated', { type: 'deleted', id: req.params.id });
    }
    res.json({ message: 'Contact deleted' });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/contacts/duplicates/scan — Detect potential duplicate contact pairs
router.get('/duplicates/scan', authorize('contact:view'), async (req, res) => {
  try {
    const contacts = await Contact.find({}).lean();
    const duplicates = [];
    const seenMap = new Map();

    for (const c of contacts) {
      const nameKey = (c.name || '').trim().toLowerCase().replace(/\s+/g, '');
      const phoneKey = (c.phone || '').trim().replace(/[^0-9]/g, '');
      const emailKey = (c.email || '').trim().toLowerCase();

      let matchedMaster = null;
      if (phoneKey && phoneKey.length >= 10 && seenMap.has(`phone:${phoneKey}`)) {
        matchedMaster = seenMap.get(`phone:${phoneKey}`);
      } else if (emailKey && seenMap.has(`email:${emailKey}`)) {
        matchedMaster = seenMap.get(`email:${emailKey}`);
      } else if (nameKey && seenMap.has(`name:${nameKey}`)) {
        matchedMaster = seenMap.get(`name:${nameKey}`);
      }

      if (matchedMaster && matchedMaster._id.toString() !== c._id.toString()) {
        duplicates.push({
          masterContact: matchedMaster,
          duplicateContact: c,
          reason: matchedMaster.phone === c.phone ? 'Matching Phone' : (matchedMaster.email === c.email ? 'Matching Email' : 'Matching Name')
        });
      } else {
        if (nameKey) seenMap.set(`name:${nameKey}`, c);
        if (phoneKey && phoneKey.length >= 10) seenMap.set(`phone:${phoneKey}`, c);
        if (emailKey) seenMap.set(`email:${emailKey}`, c);
      }
    }

    res.json({ totalDuplicatePairs: duplicates.length, duplicates });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/contacts/merge — Merge duplicate contact into target master contact
router.post('/merge', authorize('contact:edit'), idempotency, validate(contactExtraSchemas.merge), async (req, res) => {
  try {
    const { masterId, duplicateId } = req.body;
    if (typeof masterId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(masterId) ||
        typeof duplicateId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(duplicateId)) {
      return res.status(400).json({ error: 'Valid masterId and duplicateId are required' });
    }

    if (masterId === duplicateId) {
      return res.status(400).json({ error: 'Cannot merge a contact into itself' });
    }

    const master = await Contact.findById(new mongoose.Types.ObjectId(masterId));
    const duplicate = await Contact.findById(new mongoose.Types.ObjectId(duplicateId));

    if (!master || !duplicate) {
      return res.status(404).json({ error: 'Master or duplicate contact not found' });
    }

    // Merge interactions & notes
    const combinedInteractions = [
      ...(master.interactions || []),
      ...(duplicate.interactions || []),
      { type: 'System', note: `Merged contact '${duplicate.name}' (${duplicate._id}) into master`, date: new Date() }
    ];
    master.interactions = combinedInteractions;

    if (!master.email && duplicate.email) master.email = duplicate.email;
    if (!master.phone && duplicate.phone) master.phone = duplicate.phone;
    if (!master.company && duplicate.company) master.company = duplicate.company;

    await master.save();

    // Re-link Activities & Tasks to master contact
    const Task = require('../../models/Task');
    await Activity.updateMany({ contactId: duplicate._id }, { contactId: master._id });
    await Task.updateMany({ contactId: duplicate._id }, { contactId: master._id });

    // Remove duplicate contact document
    await Contact.findByIdAndDelete(duplicate._id);

    res.json({
      message: `Contact '${duplicate.name}' successfully merged into '${master.name}'`,
      masterContact: master
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
