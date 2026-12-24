const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const LedgerAccount = require('../models/LedgerAccount');
const JournalEntry = require('../models/JournalEntry');
const LedgerPeriod = require('../models/LedgerPeriod');
const GoodsReceivedNote = require('../models/GoodsReceivedNote');
const PurchaseOrder = require('../models/PurchaseOrder');
const { ACCOUNTS } = require('../migrations/chartOfAccounts');
const { runWithTenant } = require('../utils/tenantContext');
const accrual = require('../services/grnAccrualService');
const posting = require('../services/documentPostingService');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

const grn = (overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  grnNo: 'GRN/25-26/00012',
  vendorName: 'Shed Repairs',
  verifiedAt: new Date('2026-05-02T09:00:00Z'),
  items: [
    { name: 'Paracetamol IP', qtyAccepted: 40, rawMaterialId: new mongoose.Types.ObjectId() },
    { name: 'Alu-Alu foil', qtyAccepted: 10 },
  ],
  ...overrides,
});

const po = (overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  poNo: 'PO/25-26/00004',
  items: [
    { name: 'Paracetamol IP', unitPrice: 250 },
    { name: 'Alu-Alu foil', unitPrice: 1000 },
  ],
  ...overrides,
});

const voucherLines = (entry) => entry.lines.map(line => [line.accountCode, line.debitMinor, line.creditMinor]);

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    LedgerAccount.deleteMany({}),
    JournalEntry.deleteMany({}),
    LedgerPeriod.deleteMany({}),
    GoodsReceivedNote.deleteMany({}),
    PurchaseOrder.deleteMany({}),
  ]);
  await asFirm(() => LedgerAccount.insertMany(ACCOUNTS.map(account => ({ ...account }))));
});

describe('buildAccrual', () => {
  test('prices accepted quantity from the order, not from an invoice that has not arrived', () => {
    const result = accrual.buildAccrual(grn(), po());
    expect(result.netMinor).toBe(40 * 250 * 100 + 10 * 1000 * 100);
    expect([...result.buckets.entries()]).toEqual([
      ['stock_raw_material', 1000000],
      ['stock_finished_goods', 1000000],
    ]);
    expect(result.uncosted).toEqual([]);
  });

  test('a rejected quantity is not accrued', () => {
    const result = accrual.buildAccrual(grn({
      items: [{ name: 'Paracetamol IP', qtyReceived: 40, qtyAccepted: 30, qtyRejected: 10, rawMaterialId: new mongoose.Types.ObjectId() }],
    }), po());
    expect(result.netMinor).toBe(30 * 250 * 100);
  });

  test('a line the order cannot price is reported, never accrued at zero', () => {
    const result = accrual.buildAccrual(grn({ items: [{ name: 'Mystery excipient', qtyAccepted: 5 }] }), po());
    expect(result.netMinor).toBe(0);
    expect(result.uncosted).toEqual([{ name: 'Mystery excipient', qty: 5, reason: 'NO_ORDER_PRICE' }]);
  });

  test('a zero-price order line does not price anything', () => {
    const result = accrual.buildAccrual(
      grn({ items: [{ name: 'Paracetamol IP', qtyAccepted: 5 }] }),
      po({ items: [{ name: 'Paracetamol IP', unitPrice: 0 }] }),
    );
    expect(result.netMinor).toBe(0);
    expect(result.uncosted).toHaveLength(1);
  });
});

describe('postGrnAccrual', () => {
  test('flag off values the receipt and writes nothing', async () => {
    const result = await asFirm(() => accrual.postGrnAccrual({ grn: grn(), po: po(), enabled: false }));
    expect(result.posted).toBe(false);
    expect(result.reason).toBe('FLAG_OFF');
    expect(result.projection.netMinor).toBe(2000000);
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(0);
  });

  test('the environment flag is the default when no override is passed', async () => {
    const previous = process.env.LEDGER_GRN_ACCRUAL_ENABLED;
    delete process.env.LEDGER_GRN_ACCRUAL_ENABLED;
    try {
      const result = await asFirm(() => accrual.postGrnAccrual({ grn: grn(), po: po() }));
      expect(result.posted).toBe(false);
      expect(result.reason).toBe('FLAG_OFF');
    } finally {
      if (previous === undefined) delete process.env.LEDGER_GRN_ACCRUAL_ENABLED;
      else process.env.LEDGER_GRN_ACCRUAL_ENABLED = previous;
    }
  });

  test('stock comes in against a goods-received-not-invoiced liability', async () => {
    const document = grn();
    const result = await asFirm(() => accrual.postGrnAccrual({ grn: document, po: po(), enabled: true }));
    expect(result.posted).toBe(true);
    expect(voucherLines(result.entry)).toEqual([
      ['1210', 1000000, 0],
      ['1230', 1000000, 0],
      ['2080', 0, 2000000],
    ]);
    expect(document.accruedMinor).toBe(2000000);
    expect(document.accruedAt).toBeInstanceOf(Date);
  });

  test('verifying twice replays the same entry', async () => {
    const document = grn();
    const first = await asFirm(() => accrual.postGrnAccrual({ grn: document, po: po(), enabled: true }));
    const second = await asFirm(() => accrual.postGrnAccrual({ grn: document, po: po(), enabled: true }));
    expect(second.replayed).toBe(true);
    expect(second.entry.entryNo).toBe(first.entry.entryNo);
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(1);
  });
});

describe('the invoice clears the accrual', () => {
  const storedGrn = async (overrides = {}) => {
    const document = await asFirm(() => GoodsReceivedNote.create({
      grnNo: 'GRN/25-26/00013',
      poId: new mongoose.Types.ObjectId(),
      poNo: 'PO/25-26/00004',
      vendorId: new mongoose.Types.ObjectId(),
      vendorName: 'Shed Repairs',
      warehouseId: new mongoose.Types.ObjectId(),
      items: [{ name: 'Paracetamol IP', qtyReceived: 40, qtyAccepted: 40, batchNo: 'B-1' }],
      ...overrides,
    }));
    return document;
  };

  test('an invoice naming the GRN debits the liability instead of stock', async () => {
    const document = await storedGrn({ accruedMinor: 10000000 });
    const result = await asFirm(() => posting.postPurchaseInvoice({
      invoice: {
        _id: new mongoose.Types.ObjectId(),
        invoiceNo: 'PUR-7',
        grnId: document._id,
        amount: 118000,
        cgst: 9000,
        sgst: 9000,
      },
    }));
    expect(voucherLines(result.entry)).toEqual([
      ['2080', 10000000, 0],
      ['1301', 900000, 0],
      ['1302', 900000, 0],
      ['2010', 0, 11800000],
    ]);
    const after = await asFirm(() => GoodsReceivedNote.findById(document._id).lean());
    expect(after.accruedMinor).toBe(0);
  });

  test('a price difference above the accrual still lands in stock', async () => {
    const document = await storedGrn({ accruedMinor: 8000000 });
    const result = await asFirm(() => posting.postPurchaseInvoice({
      invoice: {
        _id: new mongoose.Types.ObjectId(),
        invoiceNo: 'PUR-8',
        grnId: document._id,
        amount: 118000,
        cgst: 9000,
        sgst: 9000,
      },
    }));
    expect(voucherLines(result.entry)).toEqual([
      ['1230', 2000000, 0],
      ['2080', 8000000, 0],
      ['1301', 900000, 0],
      ['1302', 900000, 0],
      ['2010', 0, 11800000],
    ]);
  });

  test('a GRN with no accrual leaves the invoice posting as it was', async () => {
    const document = await storedGrn({ accruedMinor: 0 });
    const result = await asFirm(() => posting.postPurchaseInvoice({
      invoice: {
        _id: new mongoose.Types.ObjectId(),
        invoiceNo: 'PUR-9',
        grnId: document._id,
        amount: 118000,
        cgst: 9000,
        sgst: 9000,
      },
    }));
    expect(voucherLines(result.entry)).toEqual([
      ['1230', 10000000, 0],
      ['1301', 900000, 0],
      ['1302', 900000, 0],
      ['2010', 0, 11800000],
    ]);
  });

  test('a partial invoice leaves the rest of the accrual standing', async () => {
    const document = await storedGrn({ accruedMinor: 10000000 });
    await asFirm(() => posting.postPurchaseInvoice({
      invoice: {
        _id: new mongoose.Types.ObjectId(),
        invoiceNo: 'PUR-10',
        grnId: document._id,
        amount: 59000,
        cgst: 4500,
        sgst: 4500,
      },
    }));
    const after = await asFirm(() => GoodsReceivedNote.findById(document._id).lean());
    expect(after.accruedMinor).toBe(5000000);
  });

  test('re-posting the same invoice does not decrement the accrual twice', async () => {
    const document = await storedGrn({ accruedMinor: 10000000 });
    const invoice = {
      _id: new mongoose.Types.ObjectId(),
      invoiceNo: 'PUR-11',
      grnId: document._id,
      amount: 118000,
      cgst: 9000,
      sgst: 9000,
    };
    await asFirm(() => posting.postPurchaseInvoice({ invoice }));
    await asFirm(() => posting.postPurchaseInvoice({ invoice: { ...invoice } }));
    const after = await asFirm(() => GoodsReceivedNote.findById(document._id).lean());
    expect(after.accruedMinor).toBe(0);
    expect(await asFirm(() => JournalEntry.countDocuments({ sourceType: 'invoice' }))).toBe(1);
  });
});

describe('the verification route accrues inside its transaction', () => {
  test('the handler calls the accrual service after saving the verified status', () => {
    const fs = require('fs');
    const path = require('path');
    const route = fs.readFileSync(path.join(__dirname, '..', 'routes', 'procurement', 'purchaseOrderGoodsReceived.js'), 'utf8');
    expect(route).toContain("require('../../services/grnAccrualService')");
    expect(route).toContain('grnAccrual.postGrnAccrual({');
    expect(route).toContain('session,');
  });
});
