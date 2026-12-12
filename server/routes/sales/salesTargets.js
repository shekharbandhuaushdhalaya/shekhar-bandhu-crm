const express = require('express');
const mongoose = require('mongoose');
const { authorize } = require('../../middleware/authorize');
const router = express.Router();
const SalesTarget = require('../../models/SalesTarget');
const Invoice = require('../../models/Invoice');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const idempotency = require('../../middleware/idempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');

// GET all targets (optionally filtered by month/year)
router.get('/', authorize('report:view'), async (req, res) => {
  try {
    const { month, year } = req.query;
    const filter = {};
    if (month) filter.month = parseInt(month);
    if (year) filter.year = parseInt(year);
    const targets = await SalesTarget.find(filter).sort({ year: -1, month: -1 });
    res.json(targets);
  } catch (e) {
    sendInternalError(e, req, res);
  }
});

// GET commission report — report invoice activity, never invent a payable rate.
router.get('/commission', authorize('report:view'), async (req, res) => {
  try {
    const { month, year } = req.query;
    const filter = { type: 'sale', isFinalized: true };
    if (month !== undefined || year !== undefined) {
      const m = Number.parseInt(month, 10);
      const y = Number.parseInt(year, 10);
      if (!Number.isInteger(m) || m < 1 || m > 12 ||
          !Number.isInteger(y) || y < 2000 || y > 2199) {
        return res.status(400).json({ error: 'A valid month and year are required together' });
      }
      filter.date = {
        $gte: new Date(y, m - 1, 1),
        $lt: new Date(y, m, 1),
      };
    }

    const invoices = await Invoice.find(filter).select('amount agentName agentId date');
    const agentMap = new Map();
    invoices.forEach(inv => {
      const agentId = inv.agentId ? String(inv.agentId) : null;
      const agentName = String(inv.agentName || '').trim() || 'Unassigned';
      const key = agentId || `name:${agentName.toLocaleLowerCase('en-IN')}`;
      if (!agentMap.has(key)) {
        agentMap.set(key, {
          agentId,
          agentName,
          totalSales: 0,
          grossInvoicedSales: 0,
          invoiceCount: 0,
          commission: null,
          commissionStatus: 'policy_not_configured'
        });
      }
      const row = agentMap.get(key);
      const amount = Number(inv.amount || 0);
      if (Number.isFinite(amount) && amount >= 0) {
        row.totalSales += amount;
        row.grossInvoicedSales += amount;
      }
      row.invoiceCount += 1;
    });

    const agents = Array.from(agentMap.values())
      .sort((a, b) => b.grossInvoicedSales - a.grossInvoicedSales);
    res.json({
      commissionPolicyConfigured: false,
      commissionRate: null,
      commissionStatus: 'policy_not_configured',
      salesMetric: 'gross_finalized_invoice_value_before_credit_notes',
      message: 'Commission is not payable from this report. An approved effective-dated commission policy and reconciled payout workflow are required.',
      agents
    });
  } catch (_err) {
    sendInternalError(_err, req, res, { message: 'Commission report is temporarily unavailable' });
  }
});

// POST set/update target (upsert)
router.post('/', authorize('settings:edit'), validate(schemas.salesTargetSchema), idempotency, async (req, res) => {
  try {
    const { agentId, agentName, month, year, targetAmount, notes } = req.body;
    if (typeof agentId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(agentId) ||
        typeof agentName !== 'string' || agentName.length > 120 ||
        !Number.isInteger(month) || month < 1 || month > 12 ||
        !Number.isInteger(year) || year < 2000 || year > 2199 ||
        typeof targetAmount !== 'number' || !Number.isFinite(targetAmount) || targetAmount < 0 ||
        (notes !== undefined && (typeof notes !== 'string' || notes.length > 2000))) {
      return res.status(400).json({ error: 'Invalid sales target values' });
    }
    const targetFilter = {
      agentId: { $eq: new mongoose.Types.ObjectId(agentId) },
      month: { $eq: month },
      year: { $eq: year }
    };
    let target = await SalesTarget.findOne(targetFilter);
    if (target) {
      target.agentId = new mongoose.Types.ObjectId(agentId);
      target.agentName = agentName;
      target.month = month;
      target.year = year;
      target.targetAmount = targetAmount;
      target.notes = notes || '';
      await target.save();
    } else {
      target = await SalesTarget.create({ agentId: new mongoose.Types.ObjectId(agentId), agentName, month, year, targetAmount, notes: notes || '' });
    }
    if (req.io) {
      req.io.emit('sales_target_updated', { type: 'created', id: target._id });
    }
    res.status(201).json(target);
  } catch (e) {
    respondWithError(res, e, req, { message: 'Unable to complete the sales target request' });
  }
});

// DELETE
router.delete('/:id', authorize('settings:edit'), idempotency, async (req, res) => {
  try {
    await SalesTarget.findByIdAndDelete(req.params.id);
    if (req.io) {
      req.io.emit('sales_target_updated', { type: 'deleted', id: req.params.id });
    }
    res.json({ success: true });
  } catch (e) {
    sendInternalError(e, req, res);
  }
});

module.exports = router;
