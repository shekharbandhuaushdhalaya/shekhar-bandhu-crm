const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const coaSchemas = {
  create: z.object({
    batchNo: z.string().optional(),
    productName: z.string().optional(),
    manufacturingDate: z.union([z.string(), z.number()]).optional(),
    expiryDate: z.union([z.string(), z.number()]).optional(),
    testingDate: z.union([z.string(), z.number()]).optional(),
    specificationId: z.string().optional(),
    tests: z.array(z.unknown()).optional(),
    remarks: z.string().optional(),
  }).passthrough(),
  approve: z.object({
    status: z.string().optional(),
    remarks: z.string().optional(),
  }).passthrough().default({}),
};

const router = express.Router();
const CertificateOfAnalysis = require('../../models/CertificateOfAnalysis');
const SystemSettings = require('../../models/SystemSettings');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');

const escapeRegex = value => Array.from(String(value), char => ['.', '*', '+', '?', '^', '$', '{', '}', '(', ')', '|', '[', ']', String.fromCharCode(92)].includes(char) ? String.fromCharCode(92) + char : char).join('');
const isObjectId = value => /^[a-f0-9]{24}$/i.test(String(value || ''));

// GET /api/manufacturing/coa — List / search Certificate of Analysis documents
router.get('/', authorize('quality:view'), async (req, res) => {
  try {
    const { batchNo, status, search } = req.query;
    let query = CertificateOfAnalysis.find();
    if (batchNo !== undefined) {
      if (typeof batchNo !== 'string' || !batchNo.trim() || batchNo.trim().length > 100) return res.status(400).json({ error: 'batchNo filter must be 1–100 characters' });
      query = query.where('batchNo').regex(new RegExp(escapeRegex(batchNo.trim()), 'i'));
    }
    if (status !== undefined) {
      if (typeof status !== 'string' || !['draft', 'approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Invalid CoA status filter' });
      query = query.where('status').equals(status);
    }
    if (search !== undefined) {
      if (typeof search !== 'string' || !search.trim() || search.trim().length > 100) return res.status(400).json({ error: 'search filter must be 1–100 characters' });
      query = query.where('productName').regex(new RegExp(escapeRegex(search.trim()), 'i'));
    }

    const list = await query.sort({ createdAt: -1 }).limit(100).lean();
    res.json(list);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/manufacturing/coa/:batchNo — Get CoA by Batch Number
router.get('/:batchNo', authorize('quality:view'), async (req, res) => {
  try {
    if (!req.params.batchNo || req.params.batchNo.length > 100) return res.status(400).json({ error: 'Invalid batch number' });
    const coa = await CertificateOfAnalysis.findOne({ batchNo: { $eq: req.params.batchNo } }).lean();
    if (!coa) return res.status(404).json({ error: 'Certificate of Analysis not found for this batch' });
    res.json(coa);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/manufacturing/coa — Create an evidence-backed internal draft.
router.post('/', authorize('quality:create'), idempotency, validate(coaSchemas.create), async (req, res) => {
  try {
    const ProductQualitySpecification = require('../../models/ProductQualitySpecification');
    const BatchProduction = require('../../models/BatchProduction');
    const { batchNo, productName, manufacturingDate, expiryDate, testingDate, specificationId, tests, remarks } = req.body;
    if (!req.user || !req.user.id || !req.user.name) return res.status(401).json({ error: 'Authenticated tester identity is required' });
    if (!specificationId) return res.status(400).json({ error: 'An approved product-specific quality specification is required', code: 'COA_SPECIFICATION_REQUIRED' });
    if (!batchNo || !productName || !manufacturingDate || !expiryDate || !testingDate) return res.status(400).json({ error: 'batchNo, productName, manufacturingDate, expiryDate and testingDate are required' });
    if (typeof batchNo !== 'string' || batchNo.trim().length > 100 || typeof productName !== 'string' || productName.trim().length > 200 || String(remarks || '').length > 2000 || !isObjectId(specificationId)) {
      return res.status(400).json({ error: 'CoA identifiers or text fields are invalid or exceed their permitted length' });
    }
    const normalizedBatchNo = batchNo.trim();
    if (!/^[A-Za-z0-9 ._/-]{1,100}$/.test(normalizedBatchNo)) return res.status(400).json({ error: 'Batch number contains unsupported characters' });
    const mfgDate = new Date(manufacturingDate), expDate = new Date(expiryDate), testDate = new Date(testingDate);
    if ([mfgDate, expDate, testDate].some(date => Number.isNaN(date.getTime())) || expDate <= mfgDate || testDate < mfgDate || testDate > new Date()) {
      return res.status(400).json({ error: 'Manufacturing, expiry and testing dates must be valid; expiry must follow manufacture and testing must not precede manufacture or be future-dated' });
    }
    if (!Array.isArray(tests) || tests.length > 200) return res.status(400).json({ error: 'tests must be an array containing no more than 200 entries' });
    const safeSpecificationId = new mongoose.Types.ObjectId(specificationId);
    const spec = await ProductQualitySpecification.findById(safeSpecificationId).lean();
    if (!spec || spec.status !== 'approved') return res.status(400).json({ error: 'Only an approved product-specific QC specification can be used' });
    if (!Array.isArray(spec.tests) || spec.tests.length === 0) return res.status(400).json({ error: 'The approved quality specification has no configured tests' });
    const batch = await BatchProduction.findOne().where('batchNo').equals(normalizedBatchNo);
    if (!batch) return res.status(404).json({ error: 'Batch production record not found' });
    if (String(batch.productId) !== String(spec.productId)) return res.status(400).json({ error: 'QC specification does not belong to this batch product' });

    const supplied = Array.isArray(tests) ? tests : [];
    const specCodes = new Set(spec.tests.map(test => String(test.code || '').trim().toLowerCase()));
    const suppliedCodes = supplied.map(item => String(item && item.code || '').trim().toLowerCase());
    if (suppliedCodes.some(code => !code || !specCodes.has(code)) || new Set(suppliedCodes).size !== suppliedCodes.length) {
      return res.status(400).json({ error: 'QC results must reference unique test codes from the approved specification only', code: 'COA_TEST_SET_INVALID' });
    }
    const resultTests = spec.tests.map(test => {
      const recorded = supplied.find(item => item && String(item.code).trim().toLowerCase() === String(test.code).trim().toLowerCase()) || {};
      const status = ['pass', 'fail', 'pending', 'not_tested'].includes(recorded.status) ? recorded.status : 'not_tested';
      const hasResult = recorded.result !== undefined && recorded.result !== null && String(recorded.result).trim() !== '';
      const testedAt = recorded.testedAt ? new Date(recorded.testedAt) : null;
      const validTimestamp = testedAt && !Number.isNaN(testedAt.getTime());
      return {
        code: test.code, name: test.name, category: test.category, mandatory: test.mandatory !== false,
        specification: test.specification, unit: test.unit, methodReference: test.methodReference,
        result: hasResult ? String(recorded.result) : '',
        numericResult: recorded.numericResult !== undefined && recorded.numericResult !== null && recorded.numericResult !== '' && Number.isFinite(Number(recorded.numericResult)) ? Number(recorded.numericResult) : null,
        status: status === 'pass' && (!hasResult || !validTimestamp) ? 'pending' : status,
        testedBy: ['pass', 'fail'].includes(status) ? req.user.id : null,
        testedByName: ['pass', 'fail'].includes(status) ? req.user.name : '',
        testedAt: validTimestamp ? testedAt : null, remarks: recorded.remarks || ''
      };
    });
    const mandatoryTests = resultTests.filter(test => test.mandatory);
    const missingTests = mandatoryTests.filter(test => !test.result || !test.testedBy || !test.testedAt || !['pass', 'fail'].includes(test.status));
    const failedTests = mandatoryTests.filter(test => test.status === 'fail');
    const allPassed = mandatoryTests.length > 0 && missingTests.length === 0 && failedTests.length === 0 && mandatoryTests.every(test => test.status === 'pass');
    const coa = await CertificateOfAnalysis.create({
      coaNumber: await generateAtomicDocumentNumber('coaNumber', 'COA-', 6),
      batchNo: batchNo.trim(), productName: productName.trim(),
      manufacturingLicenseNo: '', gmpCertificateNo: '',
      pharmacopoeialStandard: spec.pharmacopoeialStandard, specificationId: spec._id,
      specificationVersion: spec.specificationVersion, specificationSource: spec.sourceNote || spec.monographReference || '',
      dosageForm: spec.dosageForm, manufacturingDate: new Date(manufacturingDate),
      expiryDate: new Date(expiryDate), testingDate: new Date(testingDate),
      tests: resultTests, qcCompleted: missingTests.length === 0,
      overallResult: failedTests.length ? 'REJECTED' : (allPassed ? 'APPROVED' : 'PENDING'),
      status: 'draft', officialCertificate: false, documentType: 'INTERNAL_QC_RESULT_DRAFT',
      testedBy: req.user.name, remarks: remarks || ''
    });
    const response = typeof coa.toObject === 'function' ? coa.toObject() : { ...coa };
    response.evidenceComplete = missingTests.length === 0 && allPassed;
    response.missingTests = missingTests.map(test => test.code);
    return res.status(201).json(response);
  } catch (err) {
    return respondWithError(res, err, req, { message: 'Unable to complete the certificate of analysis request' });
  }
});

// PATCH /api/manufacturing/coa/:id/approve — Independent QA review of a manufacturer-issued CoA.
router.patch('/:id/approve', authorize('quality:approve'), idempotency, validate(coaSchemas.approve), async (req, res) => {
  try {
    const { status, remarks } = req.body;
    if (!req.user || !req.user.id || !req.user.name) return res.status(401).json({ error: 'Authenticated QA reviewer identity is required' });
    if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'An explicit approved or rejected disposition is required' });
    if (!isObjectId(req.params.id)) return res.status(400).json({ error: 'A valid CoA identifier is required' });
    if (remarks !== undefined && (typeof remarks !== 'string' || remarks.length > 2000)) return res.status(400).json({ error: 'QA remarks must be text of at most 2000 characters' });
    const coa = await CertificateOfAnalysis.findById(req.params.id);
    if (!coa) return res.status(404).json({ error: 'CoA not found' });
    if (coa.status !== 'draft') return res.status(409).json({ error: 'Only a draft CoA can receive a QA disposition', code: 'COA_DISPOSITION_FINALIZED' });
    if (status === 'approved') {
      if (coa.qcCompleted !== true || coa.overallResult !== 'APPROVED') return res.status(409).json({ error: 'Only a complete CoA with all mandatory tests passed can receive QA approval', code: 'COA_QC_EVIDENCE_INCOMPLETE' });
      const BatchProduction = require('../../models/BatchProduction');
      const ProductQualitySpecification = require('../../models/ProductQualitySpecification');
      const batch = await BatchProduction.findOne({ batchNo: { $eq: coa.batchNo } });
      if (!batch || batch.status !== 'completed' || batch.qcStatus !== 'approved' || !batch.releasedBy || !batch.releasedAt) {
        return res.status(409).json({ error: 'CoA cannot be QA-approved before the linked finished-product batch has independent market release', code: 'COA_BATCH_NOT_RELEASED' });
      }
      const specification = await ProductQualitySpecification.findById(coa.specificationId).lean();
      if (!specification || specification.status !== 'approved' || String(specification.productId) !== String(batch.productId)) {
        return res.status(409).json({ error: 'The pinned product-specific QC specification is no longer approved for this batch', code: 'COA_SPECIFICATION_NOT_CURRENT' });
      }
      const mandatoryTests = (coa.tests || []).filter(test => test.mandatory !== false);
      if (!mandatoryTests.length || mandatoryTests.some(test => test.status !== 'pass' || !test.result || !test.testedAt || !test.testedBy)) {
        return res.status(400).json({ error: 'CoA cannot be approved until every mandatory QC test has a result, tester identity, timestamp and PASS disposition' });
      }
      if (mandatoryTests.some(test => String(test.testedBy) === String(req.user.id))) {
        return res.status(400).json({ error: 'Independent QA review is required; the tester cannot approve their own QC record' });
      }
      const settings = await SystemSettings.findOne().lean() || {};
      const now = new Date();
      if (!settings.manufacturingLicenseNo || !settings.gmpCertificateNo) {
        return res.status(400).json({ error: 'Manufacturing licence and GMP certificate details must be configured before CoA approval' });
      }
      if (settings.licenceValidityType === 'unknown' ||
          (settings.licenceValidityType === 'time_bound' && (!settings.licenseValidTill || new Date(settings.licenseValidTill) < now)) ||
          !settings.gmpValidTill || new Date(settings.gmpValidTill) < now) {
        return res.status(400).json({ error: 'Manufacturing licence or GMP certificate validity is missing, unknown, or expired' });
      }
      coa.manufacturingLicenseNo = settings.manufacturingLicenseNo;
      coa.gmpCertificateNo = settings.gmpCertificateNo;
      coa.officialCertificate = false;
      coa.documentType = 'MANUFACTURER_QA_APPROVED_COA';
    }
    const disposition = {
      status,
      overallResult: status === 'rejected' ? 'REJECTED' : 'APPROVED',
      qaReviewedByUser: req.user.id,
      qaReviewedByName: req.user.name,
      approvedBy: req.user.name,
      approvedAt: new Date()
    };
    if (status === 'approved') {
      disposition.manufacturingLicenseNo = coa.manufacturingLicenseNo;
      disposition.gmpCertificateNo = coa.gmpCertificateNo;
      disposition.officialCertificate = false;
      disposition.documentType = 'MANUFACTURER_QA_APPROVED_COA';
    }
    if (remarks) disposition.remarks = remarks;
    const updated = await CertificateOfAnalysis.findOneAndUpdate(
      { _id: coa._id, status: 'draft' },
      { $set: disposition },
      { returnDocument: 'after', runValidators: true }
    );
    if (!updated) return res.status(409).json({ error: 'CoA disposition was already finalized by another request', code: 'COA_DISPOSITION_FINALIZED' });
    return res.json(updated);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
