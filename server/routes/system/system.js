const express = require('express');
const { readSearch, readDateRange } = require('../../utils/queryParams');
const { z } = require('zod');
const { authenticateToken } = require('../auth/auth');
const SystemSettings = require('../../models/SystemSettings');
const AuditLog = require('../../models/AuditLog');
const { authorize } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { publicTenant } = require('../../middleware/publicTenant');
const schemas = require('../../validation/schemas');
const idempotency = require('../../middleware/idempotency');

const router = express.Router();

// GET /api/system/settings — every signed-in shell reads this on boot for the firm name,
// GSTIN, licence numbers and bank block that printed documents carry. It holds no
// credential (the gateway secret is not here), so it is authenticated rather than
// permission-gated: gating it left non-admin roles with blank letterheads. Editing stays
// behind `settings:edit`.
router.get('/settings', authenticateToken, async (req, res) => {
  try {
    const { includeAssets } = req.query;
    const projection = includeAssets === 'true' ? null : '-signatureBase64 -qrImageBase64';
    
    let settings;
    try {
      settings = await SystemSettings.findOneAndUpdate(
        { key: 'company_config' },
        { $setOnInsert: { key: 'company_config' } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, select: projection }
      ).lean();
    } catch (upsertErr) {
      if (upsertErr.code === 11000) {
        settings = await SystemSettings.findOne({ key: 'company_config' })
          .select(projection)
          .lean();
      } else {
        throw upsertErr;
      }
    }

    res.json(settings);
  } catch (err) {
    sendInternalError(err, req, res, { message: 'Unable to retrieve system settings' });
  }
});

// GET /api/system/settings/public — Unauthenticated public-safe company details (strictly no secrets)
router.get('/settings/public', publicTenant, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'public, max-age=300');
    const publicFields = 'firmName firmAddress firmEmail firmPhone firmGstin invoicePrefix quotationPrefix challanPrefix dispatchPrefix defaultTerms defaultGstRate signatureUrl dscSignatoryName dscCertificateName manufacturingLicenseNo gmpCertificateNo licenseValidTill gmpValidTill licenceValidityType stateUtCode licenceSerial qrImageUrl';
    
    let settings;
    try {
      settings = await SystemSettings.findOneAndUpdate(
        { key: 'company_config' },
        { $setOnInsert: { key: 'company_config' } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, select: publicFields }
      ).lean();
    } catch (upsertErr) {
      if (upsertErr.code === 11000) {
        settings = await SystemSettings.findOne({ key: 'company_config' })
          .select(publicFields)
          .lean();
      } else {
        throw upsertErr;
      }
    }

    res.json(settings);
  } catch (err) {
    sendInternalError(err, req, res, { message: 'Unable to retrieve public company settings' });
  }
});

// PUT /api/system/settings
router.put('/settings', authenticateToken, authorize('settings:edit'), validate(schemas.systemSettingsSchema), idempotency, async (req, res) => {
  try {
    let settings = await SystemSettings.findOne({ key: 'company_config' });
    if (!settings) {
      try {
        settings = await SystemSettings.create({ key: 'company_config' });
      } catch (createErr) {
        if (createErr.code === 11000) {
          settings = await SystemSettings.findOne({ key: 'company_config' });
        } else {
          throw createErr;
        }
      }
    }

    // Update fields
    if (['razorpayKeySecret', 'razorpayWebhookSecret', 'geminiApiKey'].some(k => Object.prototype.hasOwnProperty.call(req.body, k))) {
      return res.status(400).json({ error: 'Integration secrets must be configured through the deployment secret manager/environment, not stored in the database.' });
    }

    const fields = [
      'firmName', 'firmAddress', 'firmEmail', 'firmPhone', 'firmGstin',
      'bankName', 'bankAccountNo', 'bankIfsc', 'bankBranch', 'bankUpi',
      'invoicePrefix', 'quotationPrefix', 'challanPrefix', 'dispatchPrefix',
      'defaultTerms', 'defaultGstRate',
      'signatureBase64', 'signatureUrl', 'dscSignatoryName', 'dscCertificateName',
      'paymentGatewayEnabled', 'tdsTcsEnabled', 'previousYearTurnover', 'razorpayKeyId', 'manufacturingLicenseNo',
      'gmpCertificateNo', 'licenseValidTill', 'gmpValidTill',
      'qrImageBase64', 'qrImageUrl'
    ];

    fields.forEach(field => {
      if (req.body[field] !== undefined) {
        settings[field] = req.body[field];
      }
    });

    await settings.save();
    if (req.io) {
      req.io.emit('settings_updated', { type: 'updated' });
    }
    res.json(settings);

    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      action: 'UPDATE_SYSTEM_SETTINGS',
      description: `Updated global company settings: ${settings.firmName} (by ${req.user.name})`,
      req
    });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the system request' });
  }
});

const testErrorRequest = z.object({ confirm: z.literal('raise-a-500') });

// POST /api/system/diagnostics/test-error — throws on purpose so an operator can watch one
// error travel from the screen to the log to the alert. It is off unless ERROR_TEST_ENDPOINT
// is exactly 'true', because an endpoint that fails by design is a denial of service if it
// is reachable and a mystery if it is not.
router.post('/diagnostics/test-error', authenticateToken, authorize('settings:edit'), (req, res, next) => {
  if (process.env.ERROR_TEST_ENDPOINT !== 'true') {
    return res.status(404).json({ error: 'Not found', requestId: req.requestId });
  }
  // The flag alone is not enough. This route fails by design, so a stale tab, a retry or a
  // copied curl would put a fake 500 in the error sink and page whoever is on call. The
  // body says what the caller means to happen.
  if (!testErrorRequest.safeParse(req.body ?? {}).success) {
    return res.status(400).json({
      error: 'Send {"confirm":"raise-a-500"} to raise a deliberate 500',
      requestId: req.requestId,
    });
  }
  const err = new Error('Deliberate error from POST /api/system/diagnostics/test-error');
  err.status = 500;
  return next(err);
});

// GET /api/system/audit-logs
router.get('/audit-logs', authenticateToken, authorize('audit:view'), async (req, res) => {
  try {

    const { limit = 50, page = 1 } = req.query;
    const search = readSearch(req.query);
    const { from: dateFrom, to: dateTo } = readDateRange(req.query);
    const filter = {};

    if (search) {
      const escaped = String(search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { userName: { $regex: escaped, $options: 'i' } },
        { userEmail: { $regex: escaped, $options: 'i' } },
        { action: { $regex: escaped, $options: 'i' } },
        { description: { $regex: escaped, $options: 'i' } }
      ];
    }

    if (dateFrom || dateTo) {
      filter.createdAt = {};
      if (dateFrom) {
        const parsed = new Date(dateFrom);
        if (Number.isNaN(parsed.getTime())) return res.status(400).json({ error: 'Invalid dateFrom' });
        filter.createdAt.$gte = parsed;
      }
      if (dateTo) {
        const parsed = new Date(dateTo);
        if (Number.isNaN(parsed.getTime())) return res.status(400).json({ error: 'Invalid dateTo' });
        filter.createdAt.$lte = parsed;
      }
    }

    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);
    const parsedPage = Math.min(Math.max(parseInt(page, 10) || 1, 1), 10000);

    const logs = await AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip((parsedPage - 1) * parsedLimit)
      .limit(parsedLimit)
      .lean();

    const total = await AuditLog.countDocuments(filter);

    res.json({
      logs,
      total,
      pages: Math.ceil(total / parsedLimit),
      currentPage: parsedPage
    });
  } catch (err) {
    sendInternalError(err, req, res, { message: 'Unable to retrieve audit logs' });
  }
});

const multer = require('multer');
const path = require('path');
const { Readable } = require('stream');
const cloudinary = require('cloudinary').v2;
const { sendInternalError } = require('../../utils/sendInternalError');
const logger = require('../../utils/logger');
const { respondWithError } = require('../../utils/httpErrors');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 }, fileFilter: (req, file, cb) => { const allowed = ['image/jpeg','image/png','image/webp','application/pdf']; cb(allowed.includes(file.mimetype) ? null : new Error('Unsupported file type. Allowed: JPEG, PNG, WebP, PDF'), allowed.includes(file.mimetype)); } });

function uploadFileToCloudinary(buffer, filename, folder = 'shekhar-bandhu/supporting-docs') {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, resource_type: 'auto', public_id: path.parse(filename).name + '-' + Date.now() },
      (error, result) => {
        if (error) return reject(error);
        resolve(result.secure_url);
      }
    );
    Readable.from(buffer).pipe(stream);
  });
}

// POST /api/system/upload — Upload a supporting document/image/pdf to Cloudinary
router.post('/upload', authenticateToken, authorize('settings:edit'), upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file provided' });
    }
    const secureUrl = await uploadFileToCloudinary(req.file.buffer, req.file.originalname);
    res.json({
      name: req.file.originalname,
      url: secureUrl
    });
  } catch (err) {
    logger.error('File Upload Error:', err);
    sendInternalError(err, req, res, { message: 'Unable to upload supporting document' });
  }
});

// Database backup/restore is deliberately kept out of the HTTP request path.
// A JSON response containing counts is NOT a recoverable database backup and must
// never be presented as one. Use the controlled mongodump/mongorestore scripts.
router.get('/backup', authenticateToken, authorize('settings:edit'), async (req, res) => {
  return res.status(410).json({
    error: 'HTTP database snapshots are disabled',
    message: 'Use the controlled backup:database script and store backups outside the application host.'
  });
});

router.post('/restore', authenticateToken, authorize('settings:edit'), async (req, res) => {
  return res.status(410).json({
    error: 'HTTP database restore is disabled',
    message: 'Database restores must be executed as a controlled operational release with an explicit restore confirmation.'
  });
});

module.exports = router;