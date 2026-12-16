const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const LedgerAccount = require('../models/LedgerAccount');
const JournalEntry = require('../models/JournalEntry');
const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const GeneralExpense = require('../models/GeneralExpense');
const MrExpense = require('../models/MrExpense');
const posting = require('../services/documentPostingService');
const ledger = require('../services/ledgerService');
const reconciliation = require('../services/ledgerReconciliationService');
const { ACCOUNTS } = require('../migrations/chartOfAccounts');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([JournalEntry.createIndexes(), LedgerAccount.createIndexes(), Invoice.createIndexes(), CreditNote.createIndexes()]);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    LedgerAccount.deleteMany({}),
    JournalEntry.deleteMany({}),
    Invoice.deleteMany({}),
    CreditNote.deleteMany({}),
    GeneralExpense.deleteMany({}),
    MrExpense.deleteMany({}),
  ]);
  await asFirm(() => LedgerAccount.insertMany(ACCOUNTS.map(account => ({ ...account }))));
});

const saleInvoice = (overrides = {}) => ({
  invoiceNo: 'INV-1',
  type: 'sale',
  date: new Date('2026-04-10'),
  customerName: 'Vaidya Stores',
  amount: 1180,
  baseAmount: 1000,
  cgst: 90,
  sgst: 90,
  isFinalized: true,
  ...overrides,
});

/** What posting a sale invoice writes: debtor in, revenue and tax out. */
const saleEntry = (invoice, { taxableMinor = 100000, taxMinor = 18000 } = {}) => ({
  date: invoice.date,
  narration: `Sale invoice ${invoice.invoiceNo}`,
  sourceType: 'invoice',
  sourceId: String(invoice._id),
  lines: [
    { accountCode: '1110', debitMinor: taxableMinor + taxMinor },
    { accountCode: '4010', creditMinor: taxableMinor },
    { accountCode: '2021', creditMinor: taxMinor / 2 },
    { accountCode: '2022', creditMinor: taxMinor / 2 },
  ],
});

describe('the ledger against the documents', () => {
  test('a finalised invoice that never posted shows up as a delta and on the unposted list', async () => {
    const invoice = await asFirm(() => Invoice.create(saleInvoice()));

    const result = await asFirm(() => reconciliation.reconciliation({ from: '2026-04-01', to: '2026-04-30' }));

    expect(result.sales.ledgerMinor).toBe(0);
    expect(result.sales.documentMinor).toBe(100000);
    expect(result.sales.deltaMinor).toBe(100000);
    expect(result.sales.reconciled).toBe(false);
    expect(result.outputTax.documentMinor).toBe(18000);
    expect(result.unposted.total).toBe(1);
    expect(result.unposted.documents[0]).toMatchObject({
      id: String(invoice._id),
      documentType: 'Sale invoice',
      documentNo: 'INV-1',
      amountMinor: 118000,
    });
  });

  test('once the invoice posts the delta closes and it leaves the unposted list', async () => {
    const invoice = await asFirm(() => Invoice.create(saleInvoice()));
    await asFirm(() => ledger.postJournal(saleEntry(invoice)));

    const result = await asFirm(() => reconciliation.reconciliation({ from: '2026-04-01', to: '2026-04-30' }));

    expect(result.sales).toMatchObject({ ledgerMinor: 100000, documentMinor: 100000, deltaMinor: 0, reconciled: true });
    expect(result.outputTax).toMatchObject({ ledgerMinor: 18000, documentMinor: 18000, deltaMinor: 0, reconciled: true });
    expect(result.unposted.total).toBe(0);
  });

  test('a customer credit note reduces the document side, so a posted-only ledger shows the gap', async () => {
    const invoice = await asFirm(() => Invoice.create(saleInvoice()));
    await asFirm(() => CreditNote.create({
      noteNo: 'CN-1',
      type: 'credit_note',
      partyType: 'Customer',
      partyId: new mongoose.Types.ObjectId(),
      partyName: 'Vaidya Stores',
      date: new Date('2026-04-12'),
      baseAmount: 400,
      cgst: 36,
      sgst: 36,
      totalAmount: 472,
      status: 'finalized',
    }));
    await asFirm(() => ledger.postJournal(saleEntry(invoice)));

    const result = await asFirm(() => reconciliation.reconciliation({ from: '2026-04-01', to: '2026-04-30' }));

    expect(result.sales.documentMinor).toBe(60000);
    expect(result.sales.ledgerMinor).toBe(100000);
    expect(result.sales.deltaMinor).toBe(-40000);
    expect(result.outputTax.documentMinor).toBe(10800);
    expect(result.unposted.documents.map(row => row.documentNo)).toEqual(['CN-1']);
  });

  test('a reversed entry stops counting on the ledger side', async () => {
    const invoice = await asFirm(() => Invoice.create(saleInvoice()));
    const { entry } = await asFirm(() => ledger.postJournal(saleEntry(invoice)));
    await asFirm(() => ledger.reverseJournal(entry._id, 'Wrong customer'));

    const result = await asFirm(() => reconciliation.reconciliation({ from: '2026-04-01', to: '2026-04-30' }));

    expect(result.sales.ledgerMinor).toBe(0);
    expect(result.sales.deltaMinor).toBe(100000);
  });

  test('a document outside the window is left out of both sides', async () => {
    await asFirm(() => Invoice.create(saleInvoice({ date: new Date('2026-03-31') })));

    const result = await asFirm(() => reconciliation.reconciliation({ from: '2026-04-01', to: '2026-04-30' }));

    expect(result.sales.documentMinor).toBe(0);
    expect(result.unposted.total).toBe(0);
  });

  test('an expense recorded and posted on both sides reconciles', async () => {
    const expense = await asFirm(() => GeneralExpense.create({
      expenseNo: 'EXP/26-27/00001',
      title: 'March rent',
      category: 'rent',
      amount: 25000,
      date: new Date('2026-04-05'),
      paymentMode: 'bank_transfer',
    }));
    await asFirm(() => posting.postGeneralExpense({ expense }));

    const result = await asFirm(() => reconciliation.reconciliation({ from: '2026-04-01', to: '2026-04-30' }));

    expect(result.expenses.ledgerMinor).toBe(2500000);
    expect(result.expenses.documentMinor).toBe(2500000);
    expect(result.expenses.reconciled).toBe(true);
  });

  test('an approved field claim is a cost and reconciles against the ledger', async () => {
    const claim = await asFirm(() => MrExpense.create({
      mrId: new mongoose.Types.ObjectId(),
      date: new Date('2026-04-06'),
      category: 'travel',
      amount: 1200,
      status: 'approved',
    }));
    await asFirm(() => posting.postMrExpense({ expense: claim }));

    const result = await asFirm(() => reconciliation.reconciliation({ from: '2026-04-01', to: '2026-04-30' }));

    expect(result.expenses.ledgerMinor).toBe(120000);
    expect(result.expenses.reconciled).toBe(true);
  });
});

describe('the unposted report', () => {
  test('an unfinalised draft is not expected in the books and is not listed', async () => {
    await asFirm(() => Invoice.create(saleInvoice({ isFinalized: false })));
    const result = await asFirm(() => reconciliation.unpostedDocuments({ from: '2026-04-01', to: '2026-04-30' }));
    expect(result.total).toBe(0);
  });

  test('the list is newest first so the operator starts at the most recent mistake', async () => {
    await asFirm(() => Invoice.insertMany([
      saleInvoice({ invoiceNo: 'INV-OLD', date: new Date('2026-04-02') }),
      saleInvoice({ invoiceNo: 'INV-NEW', date: new Date('2026-04-20') }),
    ]));
    const result = await asFirm(() => reconciliation.unpostedDocuments({ from: '2026-04-01', to: '2026-04-30' }));
    expect(result.documents.map(row => row.documentNo)).toEqual(['INV-NEW', 'INV-OLD']);
  });
});
