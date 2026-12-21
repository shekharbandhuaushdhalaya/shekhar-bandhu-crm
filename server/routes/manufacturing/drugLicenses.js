const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const DrugLicense = require('../../models/DrugLicense');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');
const { logAction } = require('../../utils/auditLogger');
const licenceRenewal = require('../../services/rules/licenceRenewal');

const WARNING_WINDOW_DAYS = 60;

// One rule for every read and write: the stored `status` is a cache of this, never a
// second opinion. A licence that expired overnight must read as expired on the next list.
function statusFor(expiryDate, now = new Date()) {
  const expiry = new Date(expiryDate);
  if (Number.isNaN(expiry.getTime())) return 'valid';
  if (expiry <= now) return 'expired';
  if (expiry <= new Date(now.getTime() + WARNING_WINDOW_DAYS * 86400000)) return 'expiring_soon';
  return 'valid';
}

const drugLicenceSchemas = {
  create: z.object({
    licenseNo: z.string().optional(),
    title: z.string().optional(),
    licenseType: z.string().optional(),
    issuingAuthority: z.string().optional(),
    state: z.string().optional(),
    issuedDate: z.union([z.string(), z.number()]).optional(),
    expiryDate: z.union([z.string(), z.number()]).optional(),
    notes: z.string().optional(),
  }).passthrough(),
  update: z.object({
    licenseNo: z.string().max(80).optional(),
    title: z.string().max(200).optional(),
    licenseType: z.string().max(40).optional(),
    issuingAuthority: z.string().max(200).optional(),
    state: z.string().max(80).optional(),
    issuedDate: z.union([z.string(), z.number()]).optional(),
    expiryDate: z.union([z.string(), z.number()]).optional(),
    renewalAppliedDate: z.union([z.string(), z.number(), z.null()]).optional(),
    notes: z.string().max(2000).optional(),
  }).passthrough(),
};

const LICENCE_TYPES = ['Ayush_Form_25D', 'Ayush_Form_28D', 'Wholesale_20B', 'Retail_20', 'GMP_Certificate', 'Other'];

const router = express.Router();

// GET /api/drug-licenses — List all drug & manufacturing licenses
router.get('/', authorize('manufacturing:view'), async (req, res) => {
  try {
    const licenses = await DrugLicense.find({}).sort({ expiryDate: 1 }).lean();
    res.json(licenses.map(lic => ({ ...lic, status: statusFor(lic.expiryDate) })));
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/drug-licenses — Register a drug license
router.post('/', authorize('manufacturing:create'), idempotency, validate(drugLicenceSchemas.create), async (req, res) => {
  try {
    const { licenseNo, title, licenseType = 'Ayush_Form_25D', issuingAuthority, state, issuedDate, expiryDate, notes } = req.body;
    if (!licenseNo || !title || !issuingAuthority || !expiryDate) {
      return res.status(400).json({ error: 'licenseNo, title, issuingAuthority, and expiryDate are required' });
    }

    const exp = new Date(expiryDate);
    if (Number.isNaN(exp.getTime())) {
      return res.status(400).json({ error: 'expiryDate must be a date', code: 'INVALID_LICENCE_EXPIRY' });
    }

    const lic = await DrugLicense.create({
      licenseNo: licenseNo.trim(),
      title: title.trim(),
      licenseType,
      issuingAuthority: issuingAuthority.trim(),
      state: state || 'Uttar Pradesh',
      issuedDate: issuedDate ? new Date(issuedDate) : new Date(),
      expiryDate: exp,
      status: statusFor(exp),
      notes: notes || ''
    });

    await logAction({
      action: 'DRUG_LICENCE_CREATED',
      description: `${lic.licenseNo} — ${lic.title} (expires ${lic.expiryDate.toISOString().slice(0, 10)})`,
      details: { licenseNo: lic.licenseNo, licenseType: lic.licenseType, expiryDate: lic.expiryDate, status: lic.status },
      req,
    });

    res.status(201).json(lic);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the drug licence request' });
  }
});

// PATCH /api/drug-licenses/:id — correct the record, or record a renewal.
// A renewal is the same edit as any other: the expiry moves, and the status follows.
router.patch('/:id', authorize('manufacturing:create'), idempotency, validate(drugLicenceSchemas.update), async (req, res) => {
  try {
    const licence = await DrugLicense.findById(req.params.id);
    if (!licence) return res.status(404).json({ error: 'Drug licence not found', code: 'LICENCE_NOT_FOUND' });

    const body = req.body || {};
    if (body.licenseType !== undefined && !LICENCE_TYPES.includes(body.licenseType)) {
      return res.status(400).json({ error: `licenseType must be one of ${LICENCE_TYPES.join(', ')}`, code: 'INVALID_LICENCE_TYPE' });
    }

    const before = { expiryDate: licence.expiryDate, status: licence.status };
    for (const field of ['licenseNo', 'title', 'licenseType', 'issuingAuthority', 'state', 'notes']) {
      if (typeof body[field] === 'string' && body[field].trim()) licence[field] = body[field].trim();
    }
    for (const field of ['issuedDate', 'expiryDate', 'renewalAppliedDate']) {
      if (body[field] === null) { licence[field] = null; continue; }
      if (body[field] === undefined) continue;
      const parsed = new Date(body[field]);
      if (Number.isNaN(parsed.getTime())) {
        return res.status(400).json({ error: `${field} must be a date`, code: 'INVALID_LICENCE_DATE' });
      }
      licence[field] = parsed;
    }
    licence.status = statusFor(licence.expiryDate);
    await licence.save();

    const renewed = Boolean(body.expiryDate) && new Date(body.expiryDate).getTime() !== new Date(before.expiryDate).getTime();
    // A renewal closes the reminders that were chasing the old date. Leaving them open means
    // somebody works a task for a licence that is already renewed.
    const closedTasks = renewed
      ? await licenceRenewal.closeOpenTasks({ licenceId: licence._id, reason: `renewed to ${new Date(licence.expiryDate).toISOString().slice(0, 10)}` })
      : 0;
    await logAction({
      action: renewed ? 'DRUG_LICENCE_RENEWED' : 'DRUG_LICENCE_UPDATED',
      description: `${licence.licenseNo} — ${licence.title}`,
      details: { before, after: { expiryDate: licence.expiryDate, status: licence.status }, closedTasks },
      req,
    });

    res.json(licence);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the drug licence request' });
  }
});

module.exports = router;
