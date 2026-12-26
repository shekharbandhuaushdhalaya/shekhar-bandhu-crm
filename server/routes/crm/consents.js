const express = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const consentService = require('../../services/consentService');
const consentImportService = require('../../services/consentImportService');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');
const { logAction } = require('../../utils/auditLogger');

const PARTY_TYPES = ['Doctor', 'Customer'];

const updateSchema = z.object({
  marketingStatus: z.enum(['unknown', 'granted', 'withdrawn']).optional(),
  serviceStatus: z.enum(['allowed', 'withdrawn']).optional(),
  wordingVersion: z.string().max(60).optional(),
  source: z.enum(['verbal', 'form', 'app', 'import', 'phone_call']).optional(),
  notes: z.string().max(1000).optional(),
}).strict().refine(
  value => value.marketingStatus !== undefined || value.serviceStatus !== undefined,
  { message: 'marketingStatus or serviceStatus is required' }
);

const IMPORT_MAX_ROWS = 2000;
const IMPORT_MAX_BYTES = 1024 * 1024;

const importSchema = z.object({
  rows: z.array(z.record(z.string(), z.string().max(300))).min(1).max(IMPORT_MAX_ROWS),
  // Absent means dry run. The dangerous default would be the one that writes.
  dryRun: z.boolean().optional(),
  source: z.string().trim().min(1).max(40).optional(),
}).strict();

const router = express.Router();

function partyFromParams(req, res) {
  const { partyType, partyId } = req.params;
  if (!PARTY_TYPES.includes(partyType)) {
    res.status(400).json({ error: `partyType must be one of ${PARTY_TYPES.join(', ')}`, code: 'CONSENT_BAD_PARTY_TYPE' });
    return null;
  }
  if (!/^[a-f0-9]{24}$/i.test(partyId)) {
    res.status(400).json({ error: 'partyId must be an id', code: 'CONSENT_BAD_PARTY_ID' });
    return null;
  }
  return { partyType, partyId };
}

// GET /api/consents/Doctor/:id — what we hold for this person, one row per channel.
router.get('/:partyType/:partyId', authorize('consent:view'), async (req, res) => {
  try {
    const party = partyFromParams(req, res);
    if (!party) return;
    const rows = await consentService.listForParty(party);
    res.json(rows);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/consents/shadow-report?from=&to= — what the gate would have refused.
//
// This is the report an owner reads before switching CONSENT_ENFORCEMENT to block: how
// many messages, to how many people, by channel, purpose and source. It reads
// ConsentCheck, which never holds message text or a phone number.
router.get('/shadow-report', authorize('consent:manage'), async (req, res) => {
  try {
    const report = await consentService.shadowReport({ from: req.query.from, to: req.query.to });
    res.json(report);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to build the consent shadow report' });
  }
});

// POST /api/consents/import — turn consent the firm already holds evidence of into records.
//
// Dry run unless the body says `"dryRun": false`, and the summary is the answer: how many
// rows would be granted, withdrawn, unchanged or skipped, and why each skip happened. The
// service refuses to manufacture evidence; this route refuses to accept more than one
// screenful of it at a time.
router.post('/import', authorize('consent:manage'), idempotency, (req, res, next) => {
  const declared = Number(req.headers['content-length'] || 0);
  if (declared > IMPORT_MAX_BYTES) {
    return res.status(413).json({
      error: `The import body is limited to ${IMPORT_MAX_BYTES} bytes`,
      code: 'CONSENT_IMPORT_TOO_LARGE',
    });
  }
  return next();
}, validate(importSchema), async (req, res) => {
  try {
    const summary = await consentImportService.importConsents(req.body.rows, {
      dryRun: req.body.dryRun !== false,
      source: req.body.source || 'api-import',
      req,
    });
    await logAction({
      action: summary.dryRun ? 'CONSENT_IMPORT_DRY_RUN' : 'CONSENT_IMPORT_APPLIED',
      description: `${summary.read} rows, ${summary.granted} granted, ${summary.withdrawn} withdrawn, ${summary.skipped.length} skipped`,
      details: {
        dryRun: summary.dryRun,
        read: summary.read,
        granted: summary.granted,
        withdrawn: summary.withdrawn,
        unchanged: summary.unchanged,
        skipped: summary.skipped.length,
      },
      req,
    });
    res.json(summary);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to import the consent rows' });
  }
});

// PUT /api/consents/Doctor/:id/:channel — record what the person said.
// A withdrawal is the same write with a different value, so the two can never disagree.
router.put('/:partyType/:partyId/:channel', authorize('consent:manage'), idempotency, validate(updateSchema), async (req, res) => {
  try {
    const party = partyFromParams(req, res);
    if (!party) return;
    const { channel } = req.params;
    if (!consentService.CHANNELS.includes(channel)) {
      return res.status(400).json({ error: `channel must be one of ${consentService.CHANNELS.join(', ')}`, code: 'CONSENT_BAD_CHANNEL' });
    }

    // Read the row before writing it: a withdrawal is an event about a change, and the audit
    // entry can only say what changed if it knows what was there.
    const before = await consentService.getOne({ ...party, channel });

    const record = await consentService.setStatus({
      ...party,
      channel,
      marketingStatus: req.body.marketingStatus,
      serviceStatus: req.body.serviceStatus,
      wordingVersion: req.body.wordingVersion,
      source: req.body.source,
      notes: req.body.notes,
      recordedBy: req.user?.id || req.user?._id || null,
    });

    const withdrawn = req.body.marketingStatus === 'withdrawn' || req.body.serviceStatus === 'withdrawn';
    const purposes = [
      req.body.marketingStatus === 'withdrawn' ? 'marketing' : null,
      req.body.serviceStatus === 'withdrawn' ? 'service' : null,
    ].filter(Boolean);
    await logAction({
      action: withdrawn ? 'CONSENT_WITHDRAWN' : 'CONSENT_RECORDED',
      // What a withdrawal stops and what it keeps, in the entry rather than in a status field:
      // the consent row is evidence of what the person agreed to, so it stays, and the entry has
      // to say so or a reader will think the erasure was incomplete.
      description: withdrawn
        ? `${purposes.join(' and ')} consent withdrawn for ${party.partyType} ${party.partyId} on ${channel}; the record of what they agreed to is kept as evidence`
        : `${party.partyType} ${party.partyId} on ${channel}`,
      details: {
        purposes: withdrawn ? purposes : undefined,
        from: withdrawn && before ? { marketingStatus: before.marketingStatus, serviceStatus: before.serviceStatus } : undefined,
        to: { marketingStatus: record.marketingStatus, serviceStatus: record.serviceStatus },
        withdrawnAt: withdrawn ? record.withdrawnAt : undefined,
        kept: withdrawn ? 'the consent record and the wording version it agreed to' : undefined,
        wordingVersion: record.wordingVersion,
        source: record.source,
      },
      req,
    });

    res.json(record);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to record the consent decision' });
  }
});

module.exports = router;
