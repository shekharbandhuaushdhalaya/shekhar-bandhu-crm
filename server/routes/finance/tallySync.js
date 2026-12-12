const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const Invoice = require('../../models/Invoice');
const Customer = require('../../models/Customer');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const { extractXmlTagValues } = require('../../utils/xmlTagParser');
const { sendInternalError } = require('../../utils/sendInternalError');

const tallySchemas = {
  importXml: z.object({
    xmlPayload: z.string().optional(),
  }).passthrough(),
};

const router = express.Router();

function cleanXmlText(value) {
  return String(value || '').replace(/<!\[CDATA\[|\]\]>/g, '').trim();
}

// POST /api/tally/import-xml — Import an external Tally sales voucher as a reconciliation draft.
// It deliberately does NOT create a finalized CRM sale invoice: physical movement must still
// originate from a posted Sale Challan and receivables are posted only when that CRM invoice finalizes.
router.post('/import-xml', authorize('invoice:create'), idempotency, validate(tallySchemas.importXml), async (req, res) => {
  try {
    const { xmlPayload } = req.body;
    if (!xmlPayload || typeof xmlPayload !== 'string') return res.status(400).json({ error: 'xmlPayload string is required' });

    if (xmlPayload.length > 1000000) return res.status(413).json({ error: 'Tally XML payload exceeds the 1 MB limit', code: 'TALLY_XML_TOO_LARGE' });

    const externalVoucherNo = cleanXmlText(extractXmlTagValues(xmlPayload, 'VOUCHERNUMBER', 256, 1)[0] || '');
    const partyName = cleanXmlText(extractXmlTagValues(xmlPayload, 'PARTYLEDGERNAME', 256, 1)[0] || '');
    const amountValues = extractXmlTagValues(xmlPayload, 'AMOUNT', 64, 1000);
    const parsedAmounts = amountValues.map(value => Math.abs(Number.parseFloat(cleanXmlText(value)) || 0)).filter(n => Number.isFinite(n) && n > 0);
    const amount = parsedAmounts.length ? Math.max(...parsedAmounts) : 0;

    if (!externalVoucherNo || !partyName || !(amount > 0)) {
      return res.status(422).json({ error: 'Tally voucher must contain VOUCHERNUMBER, PARTYLEDGERNAME and a positive AMOUNT', code: 'TALLY_VOUCHER_INCOMPLETE' });
    }

    const duplicate = await Invoice.findOne({ type: 'sale', reference: `TALLY:${externalVoucherNo}` }).lean();
    if (duplicate) return res.status(200).json({ status: 'already_imported', externalVoucherNo, invoice: duplicate });

    const customers = await Customer.find({ $or: [{ name: partyName }, { company: partyName }] }).limit(2);
    if (customers.length !== 1) {
      return res.status(409).json({
        error: customers.length ? `Tally party "${partyName}" matches more than one customer. Resolve the customer before import.` : `No CRM customer matches Tally party "${partyName}". Create/link the customer first.`,
        code: customers.length ? 'TALLY_CUSTOMER_AMBIGUOUS' : 'TALLY_CUSTOMER_NOT_FOUND'
      });
    }

    const customer = customers[0];
    const invoiceNo = await generateAtomicDocumentNumber('tallyReconciliationInvoiceNo', 'TALLY-DRAFT-', 6);
    const invoice = await Invoice.create({
      type: 'sale',
      invoiceNo,
      customerId: customer._id,
      customerName: customer.company || customer.name,
      amount,
      baseAmount: amount,
      date: new Date(),
      status: 'unpaid',
      isFinalized: false,
      deductInventory: false,
      reference: `TALLY:${externalVoucherNo}`,
      sourceDocType: '',
      items: [],
    });

    res.status(201).json({
      status: 'reconciliation_draft',
      message: 'Tally voucher imported as a non-posting draft. Match it to a posted Sale Challan before creating/finalizing the authoritative CRM invoice.',
      externalVoucherNo,
      partyName,
      amount,
      invoice,
    });
  } catch (err) {
    sendInternalError(err, req, res, { code: 'TALLY_IMPORT_FAILED' });
  }
});

module.exports = router;
