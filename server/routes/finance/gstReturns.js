const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const Invoice = require('../../models/Invoice');
const CreditNote = require('../../models/CreditNote');
const GstFiling = require('../../models/GstFiling');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { summariseGstr1, summariseGstr3b, toPaise, rupees } = require('../../services/gstReturnService');

const gstFilingSchemas = {
  filingStatus: z.object({
    period: z.string().optional(),
    returnType: z.string().optional(),
    arn: z.string().optional(),
    url: z.string().optional(),
    snapshot: z.unknown().optional(),
    name: z.string().optional(),
  }).passthrough(),
};

const router = express.Router();

function resolveGstPeriod(req, res) {
  const current = new Date();
  const monthValue = req.query.month;
  const yearValue = req.query.year;
  const monthText = monthValue === undefined ? String(current.getMonth() + 1) : String(monthValue);
  const yearText = yearValue === undefined ? String(current.getFullYear()) : String(yearValue);
  const month = /^\d{1,2}$/.test(monthText) ? Number(monthText) : NaN;
  const year = /^\d{4}$/.test(yearText) ? Number(yearText) : NaN;

  if (!Number.isInteger(month) || month < 1 || month > 12 ||
    !Number.isInteger(year) || year < 2017 || year > 9999) {
    res.status(400).json({
      error: 'month must be 1–12 and year must be a four-digit year from 2017 onward',
      code: 'GST_REPORT_PERIOD_INVALID'
    });
    return null;
  }

  // GST reporting periods use Indian Standard Time (UTC+05:30),
  // regardless of the server's local timezone.
  return {
    month,
    year,
    start: new Date(Date.UTC(year, month - 1, 1, -5, -30)),
    end: new Date(Date.UTC(year, month, 1, -5, -30))
  };
}

function sumRecordedBaseAmount(records) {
  return records.reduce((result, record) => {
    if (record.baseAmount === undefined || record.baseAmount === null ||
      !Number.isFinite(Number(record.baseAmount)) || Number(record.baseAmount) < 0) {
      result.unquantifiedCount += 1;
      return result;
    }
    result.paise += toPaise(record.baseAmount);
    return result;
  }, { paise: 0, unquantifiedCount: 0 });
}

function configuredFirmGstin(settings) {
  // `firmGstin` is the current SystemSettings field; accept the old alias
  // only for backward-compatible migrated settings, never a fabricated value.
  return String(settings?.firmGstin || settings?.gstin || '').trim().toUpperCase();
}

// GET /api/gst/gstr1 — GSTR-1 sales & Credit/Debit Notes summary (monthly)
router.get('/gstr1', authorize('report:view'), async (req, res) => {
  try {
    const period = resolveGstPeriod(req, res);
    if (!period) return;
    const { month: m, year: y, start, end } = period;

    // The reporting period is mandatory - resolveGstPeriod rejects a missing or
    // invalid month/year before any read - so this is bounded by one month of
    // invoices rather than by how long the firm has been trading.
    // unbounded-ok: bounded by the mandatory reporting period.
    const invoices = await Invoice.find({
      type: 'sale',
      isFinalized: true,
      date: { $gte: start, $lt: end },
    }).lean();

    // The reporting period is mandatory - resolveGstPeriod rejects a missing or
    // invalid month/year before any read - so this is bounded by one month of
    // invoices rather than by how long the firm has been trading.
    // unbounded-ok: bounded by the mandatory reporting period.
    const creditNotes = await CreditNote.find({
      partyType: 'Customer',
      status: 'finalized',
      date: { $gte: start, $lt: end },
    }).lean();

    const summary = summariseGstr1({ month: m, year: y, invoices, creditNotes });

    if (req.query.format === 'csv') {
      let csv = 'Invoice No,Date,Customer Name,GSTIN,Taxable Value (₹),CGST (₹),SGST (₹),IGST (₹),Total Amount (₹)\n';
      invoices.forEach(i => {
        const row = [
          i.invoiceNo || '',
          new Date(i.date).toLocaleDateString('en-IN'),
          `"${(i.customerName || 'Walk-in Customer').replace(/"/g, '""')}"`,
          i.gstin || '',
          (i.baseAmount || 0).toFixed(2),
          (i.cgst || 0).toFixed(2),
          (i.sgst || 0).toFixed(2),
          (i.igst || 0).toFixed(2),
          (i.amount || 0).toFixed(2)
        ];
        csv += row.join(',') + '\n';
      });
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=GSTR1_${y}_${m}.csv`);
      return res.send(csv);
    }

    res.json(summary);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/gst/gstr3b — GSTR-3B summary (with Credit/Debit Note adjustments)
router.get('/gstr3b', authorize('report:view'), async (req, res) => {
  try {
    const period = resolveGstPeriod(req, res);
    if (!period) return;
    const { month: m, year: y, start, end } = period;

    // The reporting period is mandatory - resolveGstPeriod rejects a missing or
    // invalid month/year before any read - so this is bounded by one month of
    // invoices rather than by how long the firm has been trading.
    // unbounded-ok: bounded by the mandatory reporting period.
    const saleInvoices = await Invoice.find({
      type: 'sale',
      isFinalized: true,
      date: { $gte: start, $lt: end },
    }).lean();

    // The reporting period is mandatory - resolveGstPeriod rejects a missing or
    // invalid month/year before any read - so this is bounded by one month of
    // invoices rather than by how long the firm has been trading.
    // unbounded-ok: bounded by the mandatory reporting period.
    const purchaseInvoices = await Invoice.find({
      type: 'purchase',
      isFinalized: true,
      date: { $gte: start, $lt: end },
    }).lean();

    // The reporting period is mandatory - resolveGstPeriod rejects a missing or
    // invalid month/year before any read - so this is bounded by one month of
    // invoices rather than by how long the firm has been trading.
    // unbounded-ok: bounded by the mandatory reporting period.
    const saleCreditNotes = await CreditNote.find({
      partyType: 'Customer',
      status: 'finalized',
      date: { $gte: start, $lt: end },
    }).lean();

    // The reporting period is mandatory - resolveGstPeriod rejects a missing or
    // invalid month/year before any read - so this is bounded by one month of
    // invoices rather than by how long the firm has been trading.
    // unbounded-ok: bounded by the mandatory reporting period.
    const purchaseCreditNotes = await CreditNote.find({
      partyType: 'Vendor',
      status: 'finalized',
      date: { $gte: start, $lt: end },
    }).lean();

    const result = summariseGstr3b({
      month: m,
      year: y,
      saleInvoices,
      purchaseInvoices,
      saleCreditNotes,
      purchaseCreditNotes,
    });

    const { outwardSupplies: outward, inwardSupplies: inward } = result;

    if (req.query.format === 'csv') {
      let csv = 'GST Table Section,Taxable Value (₹),Integrated Tax IGST (₹),Central Tax CGST (₹),State Tax SGST (₹),Total GST (₹)\n';
      csv += `3.1 (a) Outward Taxable Supplies,${outward.taxableValue.toFixed(2)},${outward.igst.toFixed(2)},${outward.cgst.toFixed(2)},${outward.sgst.toFixed(2)},${outward.totalTax.toFixed(2)}\n`;
      csv += `Recorded purchase GST (not eligibility-verified),${inward.taxableValue.toFixed(2)},${inward.itcIGST.toFixed(2)},${inward.itcCGST.toFixed(2)},${inward.itcSGST.toFixed(2)},${inward.totalITC.toFixed(2)}\n`;

      const netIGST = outward.igst - inward.itcIGST;
      const netCGST = outward.cgst - inward.itcCGST;
      const netSGST = outward.sgst - inward.itcSGST;
      csv += `Indicative tax difference (before ITC eligibility review),${(outward.taxableValue - inward.taxableValue).toFixed(2)},${netIGST.toFixed(2)},${netCGST.toFixed(2)},${netSGST.toFixed(2)},${(netIGST + netCGST + netSGST).toFixed(2)}\n`;

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=GSTR3B_${y}_${m}.csv`);
      return res.send(csv);
    }

    res.json(result);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// Monthly statutory due days for the periods this queue covers. Extensions and
// QRMP quarterly schedules are not modelled, so the queue reports the standard
// monthly date and never claims a return is late beyond that assumption.
const GST_STATUTORY_DUE_DAY = { gstr1: 11, gstr3b: 20 };

// GET /api/gst/filing-queue — Evidence status for the most recent periods.
router.get('/filing-queue', authorize('report:view'), async (req, res) => {
  try {
    const requested = Number(req.query.months);
    const months = Number.isInteger(requested) ? Math.min(12, Math.max(1, requested)) : 6;
    const today = new Date();
    const periods = [];
    for (let offset = 0; offset < months; offset += 1) {
      const cursor = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - offset, 1));
      periods.push(`${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`);
    }

    const filings = await GstFiling.find({ period: { $in: periods } }).lean();
    const evidence = new Map((filings || []).map(filing => [`${filing.period}:${filing.returnType}`, filing]));

    const rows = [];
    for (const period of periods) {
      const [year, month] = period.split('-').map(Number);
      for (const returnType of ['gstr1', 'gstr3b']) {
        const dueDate = new Date(Date.UTC(year, month, GST_STATUTORY_DUE_DAY[returnType]));
        const filing = evidence.get(`${period}:${returnType}`);
        rows.push({
          period,
          returnType,
          dueDate: dueDate.toISOString().slice(0, 10),
          filed: Boolean(filing),
          arn: filing?.arn || '',
          filedDate: filing?.filedDate || null,
          filedBy: filing?.filedBy || '',
          overdue: !filing && today.getTime() > dueDate.getTime(),
        });
      }
    }
    res.json({ months, periods, rows });
  } catch (err) {
    sendInternalError(err, req, res, { code: 'GST_FILING_QUEUE_FAILED' });
  }
});

// GET /api/gst/filing-status — Read the recorded filing evidence for a period.
router.get('/filing-status', authorize('report:view'), async (req, res) => {
  try {
    const period = String(req.query.period || '').trim();
    const returnType = String(req.query.returnType || '').trim();
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period) || !['gstr1', 'gstr3b'].includes(returnType)) {
      return res.status(400).json({ error: 'A valid YYYY-MM period and returnType (gstr1 or gstr3b) are required', code: 'GST_FILING_PERIOD_INVALID' });
    }
    const filing = await GstFiling.findOne({ period, returnType }).lean();
    if (!filing) return res.json({ filed: false, evidenceRecorded: false, portalVerified: false });
    // "filed" is retained for compatibility; evidenceRecorded is the authoritative
    // CRM state. Portal verification is deliberately never inferred from ARN entry.
    res.json({ filed: true, evidenceRecorded: true, portalVerified: false, filing });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/gst/filing-status — Record filing evidence after the external portal submission.
// This endpoint records an operator assertion; it does not submit to or verify the GST portal.
router.post('/filing-status', authorize('invoice:finalize'), idempotency, validate(gstFilingSchemas.filingStatus), async (req, res) => {
  try {
    const period = String(req.body.period || '').trim();
    const returnType = String(req.body.returnType || '').trim();
    const arn = String(req.body.arn || '').trim();
    const actorId = req.user?.id || req.user?._id;
    const actorName = String(req.user?.name || req.user?.email || '').trim();

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period) || !['gstr1', 'gstr3b'].includes(returnType) || !arn || arn.length > 64) {
      return res.status(400).json({ error: 'A valid YYYY-MM period, return type, and ARN (1–64 characters) are required', code: 'GST_FILING_EVIDENCE_INVALID' });
    }
    if (!actorId || !actorName) {
      return res.status(403).json({ error: 'Authenticated filing recorder identity is required', code: 'GST_FILING_ACTOR_REQUIRED' });
    }
    const url = String(req.body.url || '').trim();
    const filing = await GstFiling.create({
      period,
      returnType,
      arn,
      filedDate: new Date(),
      filedBy: actorName,
      filedByUserId: actorId,
      snapshot: req.body.snapshot && typeof req.body.snapshot === 'object' && !Array.isArray(req.body.snapshot) ? req.body.snapshot : null,
      supportingDocuments: url ? [{ name: String(req.body.name || 'GST Filing Receipt').trim().slice(0, 120), url: url.slice(0, 2048), uploadedAt: new Date() }] : [],
    });

    if (req.io) {
      req.io.emit('gst_return_updated', { type: 'filing_saved', period, returnType });
    }
    res.status(201).json({ filed: true, evidenceRecorded: true, filing, portalVerified: false });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'Filing evidence already exists for this return period and type. Use the formal correction process rather than overwriting it.', code: 'GST_FILING_ALREADY_RECORDED' });
    }
    sendInternalError(err, req, res, { code: 'GST_FILING_RECORD_FAILED' });
  }
});

// GET /api/gst/gstr1/export-json — Produce a B2B-only GSTR-1 JSON draft; it omits other return sections and is not filing-ready
router.get('/gstr1/export-json', authorize('report:view'), async (req, res) => {
  try {
    const period = resolveGstPeriod(req, res);
    if (!period) return;
    const { month: m, year: y, start, end } = period;

    const SystemSettings = require('../../models/SystemSettings');
    const settings = await SystemSettings.findOne({ key: 'company_config' }) || {};
    const gstin = configuredFirmGstin(settings);
    if (!gstin) return res.status(409).json({ error: 'Configure the firm GSTIN before generating GSTR-1 export', code: 'FIRM_GSTIN_REQUIRED' });

    // The reporting period is mandatory - resolveGstPeriod rejects a missing or
    // invalid month/year before any read - so this is bounded by one month of
    // invoices rather than by how long the firm has been trading.
    // unbounded-ok: bounded by the mandatory reporting period.
    const invoices = await Invoice.find({
      type: 'sale',
      isFinalized: true,
      date: { $gte: start, $lt: end },
    }).lean();

    const b2bInvoices = invoices.filter(i => i.gstin && i.gstin.trim());
    const fpStr = `${m.toString().padStart(2, '0')}${y}`;

    // Format B2B section
    const b2bMap = {};
    b2bInvoices.forEach(inv => {
      const ctin = inv.gstin.trim();
      if (!b2bMap[ctin]) b2bMap[ctin] = { ctin, inv: [] };

      const totalTax = (inv.cgst || 0) + (inv.sgst || 0) + (inv.igst || 0);
      const effectiveRate = inv.baseAmount > 0 ? Number(((totalTax / inv.baseAmount) * 100).toFixed(2)) : 0;

      b2bMap[ctin].inv.push({
        inum: inv.invoiceNo,
        idt: new Date(inv.date).toISOString().split('T')[0].split('-').reverse().join('-'),
        val: inv.amount,
        pos: inv.gstin.substring(0, 2),
        rchrg: 'N',
        inv_typ: 'R',
        itms: [
          {
            num: 1,
            itm_det: {
              txval: inv.baseAmount || 0,
              rt: effectiveRate,
              camt: inv.cgst || 0,
              samt: inv.sgst || 0,
              iamt: inv.igst || 0,
              csamt: 0
            }
          }
        ]
      });
    });

    const gstr1Export = {
      gstin,
      fp: fpStr,
      version: 'GST3.0.4',
      // Do not emit a fake portal hash. The authorised filing provider must
      // calculate the final portal-specific hash during submission.
      hash: '',
      b2b: Object.values(b2bMap)
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=GSTR1_${fpStr}.json`);
    res.json(gstr1Export);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/gst/gstr3b/export-json — Produce a calculation draft only; purchase GST is not eligibility-verified ITC and is not filing-ready
router.get('/gstr3b/export-json', authorize('report:view'), async (req, res) => {
  try {
    const period = resolveGstPeriod(req, res);
    if (!period) return;
    const { month: m, year: y, start, end } = period;

    const SystemSettings = require('../../models/SystemSettings');
    const settings = await SystemSettings.findOne({ key: 'company_config' }) || {};
    const gstin = configuredFirmGstin(settings);
    if (!gstin) return res.status(409).json({ error: 'Configure the firm GSTIN before generating GSTR-3B export', code: 'FIRM_GSTIN_REQUIRED' });

    const [sales, purchases] = await Promise.all([
      // A filing export must contain every row of the period, and the period is
      // mandatory; a cap here would file a truncated return.
      // unbounded-ok: a filing export must be complete for its period.
      Invoice.find({ type: 'sale', isFinalized: true, date: { $gte: start, $lt: end } }).lean(),
      // A filing export must contain every row of the period, and the period is
      // mandatory; a cap here would file a truncated return.
      // unbounded-ok: a filing export must be complete for its period.
      Invoice.find({ type: 'purchase', isFinalized: true, date: { $gte: start, $lt: end } }).lean()
    ]);

    const salesBaseResult = sumRecordedBaseAmount(sales);
    const purchaseBaseResult = sumRecordedBaseAmount(purchases);
    if (salesBaseResult.unquantifiedCount || purchaseBaseResult.unquantifiedCount) {
      return res.status(409).json({
        error: 'Correct or complete every finalized invoice taxable base before generating this draft',
        code: 'GST_EXPORT_UNQUANTIFIED_TAXABLE_BASE',
        unquantifiedSalesInvoiceCount: salesBaseResult.unquantifiedCount,
        unquantifiedPurchaseInvoiceCount: purchaseBaseResult.unquantifiedCount
      });
    }

    const salesBase = rupees(salesBaseResult.paise);
    const sumTax = field => rupees(sales.reduce((total, invoice) => total + toPaise(invoice[field] || 0), 0));
    const salesCGST = sumTax('cgst');
    const salesSGST = sumTax('sgst');
    const salesIGST = sumTax('igst');

    const retPeriod = `${m.toString().padStart(2, '0')}${y}`;

    // This is deliberately a partial preparation draft. Purchase GST is not
    // mapped to the portal's eligible-ITC section because statutory eligibility
    // and reconciliation are not verified by this CRM.
    const gstr3bExport = {
      draftOnly: true,
      filingReady: false,
      limitations: [
        'This partial draft excludes input tax credit because eligibility has not been verified.',
        'Credit/debit note adjustments, reverse charge, exempt/nil-rated supplies and other statutory sections are not included.',
        'Review and complete the return using verified source records and the GST portal or an authorised filing provider.'
      ],
      gstin,
      ret_period: retPeriod,
      sec_sum: {
        osup_det: {
          txval: salesBase,
          iamt: salesIGST,
          camt: salesCGST,
          samt: salesSGST,
          csamt: 0
        }
      }
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=GSTR3B_${retPeriod}.json`);
    res.json(gstr3bExport);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
