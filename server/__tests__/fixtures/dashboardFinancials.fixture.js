/**
 * The documents the dashboard money rules were pinned on, before those rules moved from
 * the browser into `services/dashboardFinancialsService`.
 *
 * The expected numbers in `dashboardFinancialsParity.test.js` were produced by running the
 * retired client helpers (`getDashboardFinancialSummary`, `getMonthlySalesByFinancialYear`,
 * `getFinalizedSalesCostEstimate` and the screen's purchase-invoice sum) over exactly these
 * documents, so the test proves the server answers what the screen used to compute.
 *
 * Covering cases: a finalized sale, an unfinalized one, `baseAmount` present and absent,
 * a null `date` with a `createdAt` fallback, an earlier financial year, items whose
 * `qty` does and does not equal `boxes * packing`, a product bought after the sale that
 * it must not price, a product never bought, and every credit/debit-note variant.
 */
const ids = {
  firm: '650000000000000000000001',
  productA: '6500000000000000000000a1',
  productB: '6500000000000000000000b1',
  productC: '6500000000000000000000c1',
  customer: '6500000000000000000000d1',
  vendor: '6500000000000000000000e1',
};

const sales = [
  {
    _id: '650000000000000000000101',
    invoiceNo: 'INV-0101',
    type: 'sale',
    isFinalized: true,
    date: new Date('2026-12-05T06:00:00Z'),
    baseAmount: 1000,
    amount: 1180,
    items: [{ productId: ids.productA, name: 'A', qty: 10, boxes: 2, packing: 5, rate: 50 }],
  },
  {
    _id: '650000000000000000000102',
    invoiceNo: 'INV-0102',
    type: 'sale',
    isFinalized: true,
    date: new Date('2026-11-10T06:00:00Z'),
    amount: 500,
    items: [{ productId: ids.productA, name: 'A', qty: 4, boxes: 1, packing: 2, rate: 50 }],
  },
  {
    _id: '650000000000000000000103',
    invoiceNo: 'INV-0103',
    type: 'sale',
    isFinalized: false,
    date: new Date('2026-12-06T06:00:00Z'),
    baseAmount: 9999,
    amount: 9999,
    items: [{ productId: ids.productA, name: 'A', qty: 99, boxes: 99, packing: 1, rate: 50 }],
  },
  {
    _id: '650000000000000000000104',
    invoiceNo: 'INV-0104',
    type: 'sale',
    isFinalized: true,
    date: new Date('2026-10-02T06:00:00Z'),
    baseAmount: 250,
    amount: 295,
    items: [],
  },
  {
    // No `date`: the rules read `createdAt` instead.
    _id: '650000000000000000000105',
    invoiceNo: 'INV-0105',
    type: 'sale',
    isFinalized: true,
    date: null,
    createdAt: new Date('2026-12-07T06:00:00Z'),
    amount: 40,
    items: [{ productId: ids.productB, name: 'B', qty: 2, boxes: 1, packing: 2, rate: 20 }],
  },
  {
    // Previous financial year: out of the FY 2026-27 series, in `availableFys`.
    _id: '650000000000000000000106',
    invoiceNo: 'INV-0106',
    type: 'sale',
    isFinalized: true,
    date: new Date('2026-03-20T06:00:00Z'),
    baseAmount: 700,
    amount: 826,
    items: [],
  },
  {
    // The only sale of product C, made before C was ever bought: uncosted on purpose.
    _id: '650000000000000000000107',
    invoiceNo: 'INV-0107',
    type: 'sale',
    isFinalized: true,
    date: new Date('2026-10-05T06:00:00Z'),
    baseAmount: 100,
    amount: 118,
    items: [{ productId: ids.productC, name: 'C', qty: 5, boxes: 5, packing: 1, rate: 20 }],
  },
];

const purchases = [
  {
    _id: '650000000000000000000201',
    invoiceNo: 'INV-0201',
    type: 'purchase',
    isFinalized: true,
    date: new Date('2026-11-01T06:00:00Z'),
    items: [{ productId: ids.productA, name: 'A', qty: 2, boxes: 1, packing: 2, rate: 40 }],
  },
  {
    _id: '650000000000000000000202',
    invoiceNo: 'INV-0202',
    type: 'purchase',
    isFinalized: true,
    date: new Date('2026-12-01T06:00:00Z'),
    items: [
      { productId: ids.productA, name: 'A', qty: 3, boxes: 1, packing: 3, rate: 60 },
      { productId: ids.productB, name: 'B', qty: 1, boxes: 0, packing: 1, rate: 25 },
    ],
  },
  {
    _id: '650000000000000000000203',
    invoiceNo: 'INV-0203',
    type: 'purchase',
    isFinalized: false,
    date: new Date('2026-11-20T06:00:00Z'),
    items: [{ productId: ids.productA, name: 'A', qty: 10, boxes: 10, packing: 1, rate: 999 }],
  },
  {
    _id: '650000000000000000000204',
    invoiceNo: 'INV-0204',
    type: 'purchase',
    isFinalized: true,
    date: new Date('2026-12-10T06:00:00Z'),
    items: [{ productId: ids.productB, name: 'B', qty: 1, boxes: 1, packing: 1, rate: 30 }],
  },
  {
    _id: '650000000000000000000205',
    invoiceNo: 'INV-0205',
    type: 'purchase',
    isFinalized: true,
    date: new Date('2026-12-12T06:00:00Z'),
    items: [{ productId: ids.productC, name: 'C', qty: 20, boxes: 20, packing: 1, rate: 100 }],
  },
];

const notes = [
  {
    _id: '650000000000000000000301',
    invoiceNo: 'INV-0301',
    noteNo: 'CN-0301',
    partyName: 'Party 0301',
    status: 'finalized',
    partyType: 'Customer',
    partyId: ids.customer,
    type: 'credit_note',
    date: new Date('2026-12-08T06:00:00Z'),
    baseAmount: 100,
    totalAmount: 118,
  },
  {
    _id: '650000000000000000000302',
    invoiceNo: 'INV-0302',
    noteNo: 'CN-0302',
    partyName: 'Party 0302',
    status: 'finalized',
    partyType: 'Customer',
    partyId: ids.customer,
    type: 'debit_note',
    date: new Date('2026-11-20T06:00:00Z'),
    baseAmount: 50,
    totalAmount: 59,
  },
  {
    _id: '650000000000000000000303',
    invoiceNo: 'INV-0303',
    noteNo: 'CN-0303',
    partyName: 'Party 0303',
    status: 'finalized',
    partyType: 'Vendor',
    partyId: ids.vendor,
    type: 'credit_note',
    date: new Date('2026-12-09T06:00:00Z'),
    baseAmount: 999,
    totalAmount: 999,
  },
  {
    _id: '650000000000000000000304',
    invoiceNo: 'INV-0304',
    noteNo: 'CN-0304',
    partyName: 'Party 0304',
    status: 'draft',
    partyType: 'Customer',
    partyId: ids.customer,
    type: 'credit_note',
    date: new Date('2026-12-10T06:00:00Z'),
    baseAmount: 999,
    totalAmount: 999,
  },
  {
    // A zero base is a real answer, not an invitation to fall back to the total.
    _id: '650000000000000000000305',
    invoiceNo: 'INV-0305',
    noteNo: 'CN-0305',
    partyName: 'Party 0305',
    status: 'finalized',
    partyType: 'Customer',
    partyId: ids.customer,
    type: 'credit_note',
    date: new Date('2026-11-25T06:00:00Z'),
    baseAmount: 0,
    totalAmount: 30,
  },
];

// Mid-morning IST on 15 December 2026: no document sits on a month boundary.
const now = new Date('2026-12-15T06:00:00Z');

module.exports = { ids, sales, purchases, notes, now };
