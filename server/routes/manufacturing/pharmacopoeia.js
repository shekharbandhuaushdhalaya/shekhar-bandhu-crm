const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const PharmacopoeiaEntry = require('../../models/PharmacopoeiaEntry');
const { PHARMACOPOEIA_SEED_DATA } = require('../../utils/pharmacopoeiaSeedData');
const { sendInternalError } = require('../../utils/sendInternalError');
const logger = require('../../utils/logger');
const { LIST_CAP, MASTER_LIMIT } = require('../../utils/queryLimits');
const pharmaSchemas = {
  importToRawMaterials: z.object({ monographId: z.string().optional(), importAll: z.boolean().optional() }).passthrough().default({}),
  create: z.object({ ayurvedicName: z.string().optional(), botanicalName: z.string().optional() }).passthrough(),
  // parseMonographUpdate owns the field whitelist; the schema only guards the shape.
  monographUpdate: z.object({}).passthrough(),
};

const router = express.Router();

// Helper to escape special characters in regex patterns
function escapeRegex(str) {
  if (!str) return '';
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

let isSeedSynced = false;

// Helper to ensure seed data is present in MongoDB (run once at startup)
async function ensureSeedSynced() {
  try {
    const count = await PharmacopoeiaEntry.countDocuments();
    if (count === 0) {
      const ops = PHARMACOPOEIA_SEED_DATA.map(item => ({
        updateOne: {
          filter: { ayurvedicName: item.ayurvedicName },
          update: { $set: item },
          upsert: true
        }
      }));
      if (ops.length > 0) {
        await PharmacopoeiaEntry.bulkWrite(ops);
      }
      isSeedSynced = true;
      return;
    }

    if (!isSeedSynced) {
      if (count < PHARMACOPOEIA_SEED_DATA.length) {
        const ops = PHARMACOPOEIA_SEED_DATA.map(item => ({
          updateOne: {
            filter: { ayurvedicName: item.ayurvedicName },
            update: { $set: item },
            upsert: true
          }
        }));
        if (ops.length > 0) {
          await PharmacopoeiaEntry.bulkWrite(ops);
        }
      } else {
        const existingNames = new Set(
          (await PharmacopoeiaEntry.find({}, 'ayurvedicName').limit(MASTER_LIMIT).lean()).map(e => e.ayurvedicName)
        );
        const missingSeeds = PHARMACOPOEIA_SEED_DATA.filter(item => !existingNames.has(item.ayurvedicName));
        if (missingSeeds.length > 0) {
          const ops = missingSeeds.map(item => ({
            updateOne: {
              filter: { ayurvedicName: item.ayurvedicName },
              update: { $set: item },
              upsert: true
            }
          }));
          await PharmacopoeiaEntry.bulkWrite(ops);
        }
      }
      isSeedSynced = true;
    }
  } catch (err) {
    logger.error('Error syncing pharmacopoeia seed data:', err.message);
  }
}

// Startup safety check: detect duplicate ayurvedicName entries before index reliance (Gap 5)

function parseMonographUpdate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const updates = {};
  const stringFields = ['ayurvedicName', 'botanicalName', 'acceptedScientificName', 'botanicalAuthority', 'family', 'genus', 'species', 'taxonomicRank', 'taxonomicStatus', 'taxonomySource', 'partUsed', 'monographRef', 'virya', 'vipaka', 'dosage', 'description'];
  for (const field of stringFields) {
    if (body[field] === undefined) continue;
    if (typeof body[field] !== 'string' || body[field].length > 4000) return null;
    updates[field] = body[field];
  }
  const arrayFields = ['synonyms', 'commonNames', 'therapeuticUses', 'rasa', 'guna'];
  for (const field of arrayFields) {
    if (body[field] === undefined) continue;
    if (!Array.isArray(body[field]) || body[field].length > 100 || body[field].some(value => typeof value !== 'string' || value.length > 200)) return null;
    updates[field] = body[field];
  }
  if (body.pharmacopoeialStandard !== undefined) {
    if (!['API', 'AFI', 'IP', 'BP', 'USP', 'House Standard'].includes(body.pharmacopoeialStandard)) return null;
    updates.pharmacopoeialStandard = body.pharmacopoeialStandard;
  }
  if (body.source !== undefined) {
    if (!['manual', 'AI-generated', 'GBIF'].includes(body.source)) return null;
    updates.source = body.source;
  }
  if (body.isScheduleE1 !== undefined) {
    if (typeof body.isScheduleE1 !== 'boolean') return null;
    updates.isScheduleE1 = body.isScheduleE1;
  }
  return updates;
}

async function checkDuplicatePharmacopoeiaEntries() {
  try {
    const duplicates = await PharmacopoeiaEntry.aggregate([
      {
        $project: {
          ayurvedicName: 1,
          normalizedName: { $toUpper: { $trim: { input: '$ayurvedicName' } } }
        }
      },
      {
        $group: {
          _id: '$normalizedName',
          count: { $sum: 1 },
          docs: { $push: { id: '$_id', originalName: '$ayurvedicName' } }
        }
      },
      {
        $match: {
          count: { $gt: 1 }
        }
      }
    ]);

    if (duplicates.length > 0) {
      logger.warn('⚠️ WARNING: Duplicate Pharmacopoeia entries detected in database:');
      duplicates.forEach(dup => {
        logger.warn(` - Name "${dup._id}": ${dup.count} duplicates found (${dup.docs.map(d => d.id).join(', ')})`);
      });
    }
  } catch (err) {
    logger.error('Error checking duplicate pharmacopoeia entries:', err.message);
  }
}

// GET /api/pharmacopoeia — List / Search pharmacopoeia monographs
router.get('/', authorize('manufacturing:view'), async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'public, max-age=300');

    const { search, q, standard, page, limit, all } = req.query;
    if (search !== undefined && (typeof search !== 'string' || search.length > 100)) return res.status(400).json({ error: 'Invalid pharmacopoeia search term' });
    if (q !== undefined && (typeof q !== 'string' || q.length > 100)) return res.status(400).json({ error: 'Invalid pharmacopoeia search term' });
    if (standard !== undefined && (typeof standard !== 'string' || !['all', 'API', 'AFI', 'IP', 'BP', 'USP', 'House Standard'].includes(standard))) return res.status(400).json({ error: 'Invalid pharmacopoeial standard' });
    const queryTerm = (search || q || '').trim();

    const filter = {};
    if (queryTerm) {
      const escaped = escapeRegex(queryTerm);
      filter.$or = [
        { ayurvedicName: { $regex: escaped, $options: 'i' } },
        { botanicalName: { $regex: escaped, $options: 'i' } },
        { synonyms: { $regex: escaped, $options: 'i' } },
        { family: { $regex: escaped, $options: 'i' } }
      ];
    }
    if (standard && standard !== 'all') {
      filter.pharmacopoeialStandard = { $eq: standard };
    }

    let query = PharmacopoeiaEntry.find(filter).sort({ ayurvedicName: 1 });
    if (all !== 'true' && limit !== 'all') {
      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const limitNum = Math.max(1, parseInt(limit, 10) || 50);
      query = query.skip((pageNum - 1) * limitNum).limit(limitNum);
    }

    const entries = await query.lean();
    res.json(entries);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/pharmacopoeia/unverified — List all unverified pharmacopoeia monographs
router.get('/unverified', authorize('manufacturing:view'), async (req, res) => {
  try {
    const unverifiedEntries = await PharmacopoeiaEntry.find({ verified: false }).limit(LIST_CAP).sort({ createdAt: -1 }).lean();
    res.json(unverifiedEntries);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/pharmacopoeia/search — Instant search by herb name or alias
router.get('/search', authorize('manufacturing:view'), async (req, res) => {
  try {
    const rawQueryTerm = req.query.q ?? req.query.query;
    if (typeof rawQueryTerm !== 'string' || rawQueryTerm.length > 100) return res.status(400).json({ error: 'Search query parameter q must be plain text' });
    const queryTerm = rawQueryTerm.trim();
    if (!queryTerm) return res.status(400).json({ error: 'Search query parameter q is required' });

    const escaped = escapeRegex(queryTerm);
    let entries = await PharmacopoeiaEntry.find({
      $or: [
        { ayurvedicName: { $regex: escaped, $options: 'i' } },
        { botanicalName: { $regex: escaped, $options: 'i' } },
        { synonyms: { $regex: escaped, $options: 'i' } }
      ]
    }).limit(10).lean();

    // If not found in local pre-seeded database, query global 10,000+ botanical taxonomy engine (GBIF + AI)
    if (entries.length === 0 && queryTerm.length >= 3) {
      const { resolveHerbDetails } = require('../../utils/botanicalLookup');
      const resolved = await resolveHerbDetails(queryTerm);
      if (resolved && (resolved.scientificName || resolved.matchedName)) {
        const searchRegex = new RegExp(`^${escapeRegex(resolved.matchedName)}$`, 'i');
        let existing = await PharmacopoeiaEntry.findOne({
          $or: [
            { ayurvedicName: searchRegex },
            { botanicalName: { $regex: new RegExp(`^${escapeRegex(resolved.scientificName || resolved.botanicalName)}$`, 'i') } }
          ]
        }).lean();

        if (existing) {
          entries = [existing];
        } else {
          try {
            const newDoc = await PharmacopoeiaEntry.create({
              ayurvedicName: resolved.matchedName.toUpperCase(),
              botanicalName: resolved.scientificName || resolved.botanicalName || queryTerm.toUpperCase(),
              family: resolved.family || '',
              partUsed: resolved.partUsed || 'Whole Plant / Material',
              pharmacopoeialStandard: resolved.pharmacopoeialStandard || 'API',
              monographRef: resolved.monographRef || `API / Botanical Standard (${resolved.source || 'Taxonomy Registry'})`,
              synonyms: resolved.synonyms || [],
              description: resolved.description || `Medicinal plant entry dynamically resolved for ${queryTerm}.`
            });
            entries = [newDoc.toObject ? newDoc.toObject() : newDoc];
          } catch {
            existing = await PharmacopoeiaEntry.findOne({ ayurvedicName: searchRegex }).lean();
            if (existing) entries = [existing];
          }
        }
      }
    }

    res.json(entries);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/pharmacopoeia/seed — Trigger manual re-seeding / reset
router.post('/seed', authorize('manufacturing:edit'), idempotency, async (req, res) => {
  try {
    await PharmacopoeiaEntry.deleteMany({});
    const inserted = await PharmacopoeiaEntry.insertMany(PHARMACOPOEIA_SEED_DATA);
    res.json({ message: `Successfully seeded ${inserted.length} monographs into Pharmacopoeia Dictionary`, count: inserted.length });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/pharmacopoeia/import-to-raw-materials — Bulk/single import monographs into Raw Materials Master
router.post('/import-to-raw-materials', authorize('manufacturing:create'), idempotency, validate(pharmaSchemas.importToRawMaterials), async (req, res) => {
  try {
    const RawMaterial = require('../../models/RawMaterial');
    const { generateRawMaterialSku } = require('../../utils/skuGenerator');
    const { monographId, importAll } = req.body;
    let itemsToImport = [];

    if (monographId) {
      if (typeof monographId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(monographId)) return res.status(400).json({ error: 'Invalid monograph identifier' });
      const entry = await PharmacopoeiaEntry.findById(new mongoose.Types.ObjectId(monographId)).lean();
      if (!entry) return res.status(404).json({ error: 'Monograph entry not found' });
      itemsToImport.push(entry);
    } else if (importAll) {
      await ensureSeedSynced();
      itemsToImport = await PharmacopoeiaEntry.find({}).lean();
    } else {
      return res.status(400).json({ error: 'Specify monographId or importAll: true' });
    }

    let createdCount = 0;
    let skippedCount = 0;
    const createdItems = [];

    for (const item of itemsToImport) {
      const formattedName = (item.ayurvedicName || item.botanicalName).trim().toUpperCase();
      const existing = await RawMaterial.findOne({ name: formattedName }).lean();
      if (existing) {
        skippedCount++;
        continue;
      }

      let computedSku = generateRawMaterialSku(formattedName);
      let conflict = await RawMaterial.findOne({ sku: computedSku }).lean();
      let counter = 1;
      while (conflict) {
        computedSku = `${generateRawMaterialSku(formattedName)}-${counter}`;
        conflict = await RawMaterial.findOne({ sku: computedSku }).lean();
        counter++;
      }

      const newRM = await RawMaterial.create({
        name: formattedName,
        sku: computedSku,
        unit: 'kg',
        category: item.category || 'Dry Herb',
        botanicalName: item.botanicalName || '',
        partUsed: item.partUsed || '',
        pharmacopoeialStandard: item.pharmacopoeialStandard || 'API',
        monographRef: item.monographRef || '',
        isScheduleE1: item.isScheduleE1 || false,
        stockLevel: 0
      });
      createdItems.push(newRM);
      createdCount++;
    }

    res.json({
      message: `Imported ${createdCount} Ayurvedic ingredients into Raw Materials Master (${skippedCount} already existed).`,
      importedCount: createdCount,
      skippedCount,
      createdItems
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/pharmacopoeia/:id — Get monograph details by ID
router.get('/:id', authorize('manufacturing:view'), async (req, res) => {
  try {
    const entry = await PharmacopoeiaEntry.findById(req.params.id).lean();
    if (!entry) return res.status(404).json({ error: 'Monograph not found' });
    res.json(entry);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/pharmacopoeia — Create custom pharmacopoeia entry
router.post('/', authorize('manufacturing:create'), idempotency, validate(pharmaSchemas.create), async (req, res) => {
  try {
    const { ayurvedicName, botanicalName } = req.body;
    if (!ayurvedicName || !botanicalName) {
      return res.status(400).json({ error: 'ayurvedicName and botanicalName are required' });
    }
    const entry = await PharmacopoeiaEntry.create(req.body);
    res.status(201).json(entry);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PUT /api/pharmacopoeia/:id/verify — Approve and optionally update monograph fields
router.put('/:id/verify', authorize('quality:approve'), idempotency, validate(pharmaSchemas.monographUpdate), async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid monograph identifier' });
    const updateData = parseMonographUpdate(req.body);
    if (!updateData) return res.status(400).json({ error: 'Invalid monograph update fields' });
    const updated = await PharmacopoeiaEntry.findById(new mongoose.Types.ObjectId(req.params.id));
    if (!updated) return res.status(404).json({ error: 'Monograph not found' });
    Object.assign(updated, updateData, { verified: true });
    await updated.save();
    res.json(updated);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PUT /api/pharmacopoeia/:id — Update pharmacopoeia entry
router.put('/:id', authorize('manufacturing:edit'), idempotency, validate(pharmaSchemas.monographUpdate), async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid monograph identifier' });
    const updateData = parseMonographUpdate(req.body);
    if (!updateData || Object.keys(updateData).length === 0) return res.status(400).json({ error: 'Invalid monograph update fields' });
    const updated = await PharmacopoeiaEntry.findById(new mongoose.Types.ObjectId(req.params.id));
    if (!updated) return res.status(404).json({ error: 'Monograph not found' });
    Object.assign(updated, updateData);
    await updated.save();
    res.json(updated);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.ensureSeedSynced = ensureSeedSynced;
router.checkDuplicatePharmacopoeiaEntries = checkDuplicatePharmacopoeiaEntries;

module.exports = router;
