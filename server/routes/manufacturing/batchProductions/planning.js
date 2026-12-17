const express = require('express');
const BatchProduction = require('../../../models/BatchProduction');
const MaterialDispensing = require('../../../models/MaterialDispensing');
const { authorize } = require('../../../middleware/authorize');
const bpSchemas = require('../../../validation/batchProductionSchemas');
const { calculateAggregateMaterialSufficiency } = require('../../../services/batchProductionService');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { validate } = require('../../../middleware/validate');
const { getMaterialGenealogyIssues, getMaterialConsumptionVariances, materialGenealogyIssueCodes } = require('../../../utils/batchProductionIssues');

const router = express.Router();

// GET /api/batch-productions/reconciliation/material-consumption
// Read-only comparison of pinned formula, independently verified dispensing,
// actual consumption genealogy and wastage evidence.
router.get('/reconciliation/material-consumption', authorize('manufacturing:view'), async (req, res) => {
  try {
    const { from, to } = req.query;
    if ((from && !to) || (!from && to)) {
      return res.status(400).json({ error: 'Both from and to dates are required', code: 'INVALID_DATE_RANGE' });
    }
    const filter = { status: { $ne: 'draft' } };
    if (from && to) {
      const parseBound = (value, isEnd) => {
        if (typeof value !== 'string') return null;
        const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
        const parsed = new Date(dateOnly ? value + 'T00:00:00.000Z' : value);
        if (!Number.isFinite(parsed.getTime())) return null;
        if (dateOnly && parsed.toISOString().slice(0, 10) !== value) return null;
        if (isEnd) parsed.setTime(parsed.getTime() + (dateOnly ? 86400000 : 1));
        return parsed;
      };
      const startDate = parseBound(from, false);
      const endExclusive = parseBound(to, true);
      if (!startDate || !endExclusive || startDate >= endExclusive) {
        return res.status(400).json({ error: 'A valid inclusive date range is required', code: 'INVALID_DATE_RANGE' });
      }
      filter.startDate = { $gte: startDate, $lt: endExclusive };
    }
    const limit = Math.min(1000, Math.max(1, Number.parseInt(req.query.limit, 10) || 500));
    const batches = await BatchProduction.find(filter).sort({ startDate: -1 }).limit(limit).lean();
    const dispensingRecords = batches.length
      ? await MaterialDispensing.find({ batchId: { $in: batches.map(batch => batch._id) } }).limit(batches.length).lean()
      : [];
    const recordsByBatch = new Map();
    dispensingRecords.forEach(record => {
      const key = String(record.batchId);
      if (!recordsByBatch.has(key)) recordsByBatch.set(key, []);
      recordsByBatch.get(key).push(record);
    });
    const discrepancies = batches.flatMap(batch => {
      const issues = getMaterialGenealogyIssues(batch, recordsByBatch.get(String(batch._id)) || []);
      const issueCodes = materialGenealogyIssueCodes(issues);
      return issueCodes.length ? [{ batchNo: batch.batchNo, issueCodes, issueCount: issues.length }] : [];
    });
    const consumptionVariances = batches.map(batch => ({ batchNo: batch.batchNo, lines: getMaterialConsumptionVariances(batch) })).filter(batch => batch.lines.length > 0);
    const varianceLineCount = consumptionVariances.reduce((sum, batch) => sum + batch.lines.filter(line => line.status !== 'on_plan').length, 0);
    const discrepancyCount = discrepancies.reduce((sum, item) => sum + item.issueCount, 0);
    const truncated = batches.length === limit;
    res.json({
      ok: discrepancies.length === 0 && !truncated,
      checkedBatches: batches.length,
      reconciledBatches: batches.length - discrepancies.length,
      discrepancyBatches: discrepancies.length,
      discrepancyCount,
      consumptionVariances,
      varianceLineCount,
      truncated,
      discrepancies
    });
  } catch (err) {
    sendInternalError(err, req, res, { code: 'MATERIAL_CONSUMPTION_RECONCILIATION_FAILED' });
  }
});


// POST /api/batch-productions/planning/aggregate-sufficiency — Aggregate raw material sufficiency across planned batches
router.post('/planning/aggregate-sufficiency', authorize('manufacturing:view'), validate(bpSchemas.aggregateSufficiency), async (req, res) => {
  try {
    const { batchIds } = req.body;
    if (!batchIds || !Array.isArray(batchIds) || batchIds.length === 0) {
      return res.status(400).json({ error: 'batchIds array is required' });
    }
    const report = await calculateAggregateMaterialSufficiency(batchIds);
    res.json(report);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
