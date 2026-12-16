const cogs = require('../services/cogsService');

// Costing rules that must not drift: a rate is used only when its unit basis is
// recorded, and the paise are rounded once per line so a journal is the exact sum of
// its lines.

describe('lineCostMinor', () => {
  test('a per-box rate costs boxes at that rate', () => {
    expect(cogs.lineCostMinor({ purchaseRate: 100, purchaseRateBasis: 'per_box', packing: 1, qty: 10 })).toBe(100000);
  });

  test('a per-piece rate multiplies by the packing size', () => {
    expect(cogs.lineCostMinor({ purchaseRate: 5, purchaseRateBasis: 'per_piece', packing: 10, qty: 2 })).toBe(10000);
  });

  test('an unknown basis is never costed', () => {
    expect(cogs.lineCostMinor({ purchaseRate: 100, purchaseRateBasis: 'unknown', packing: 1, qty: 10 })).toBeNull();
    expect(cogs.lineCostMinor({ purchaseRate: 100, packing: 1, qty: 10 })).toBeNull();
  });

  test('a per-piece rate without a packing size is never costed', () => {
    expect(cogs.lineCostMinor({ purchaseRate: 5, purchaseRateBasis: 'per_piece', packing: 0, qty: 2 })).toBeNull();
  });

  test('a zero or missing rate is never costed', () => {
    expect(cogs.lineCostMinor({ purchaseRate: 0, purchaseRateBasis: 'per_box', qty: 10 })).toBeNull();
    expect(cogs.lineCostMinor({ purchaseRateBasis: 'per_box', qty: 10 })).toBeNull();
  });

  test('a non-positive quantity is never costed', () => {
    expect(cogs.lineCostMinor({ purchaseRate: 100, purchaseRateBasis: 'per_box', qty: 0 })).toBeNull();
  });

  test('the sign of the quantity does not change the cost', () => {
    expect(cogs.lineCostMinor({ purchaseRate: 100, purchaseRateBasis: 'per_box', qty: -10 }))
      .toBe(cogs.lineCostMinor({ purchaseRate: 100, purchaseRateBasis: 'per_box', qty: 10 }));
  });

  test('a fractional box quantity rounds to the nearest paisa', () => {
    expect(cogs.lineCostMinor({ purchaseRate: 33.333, purchaseRateBasis: 'per_box', qty: 3 })).toBe(10000);
  });

  test('a lot row keyed by qtyBoxes is costed the same way', () => {
    expect(cogs.lineCostMinor({ purchaseRate: 100, purchaseRateBasis: 'per_box', qtyBoxes: 10 })).toBe(100000);
  });
});

describe('summariseLines', () => {
  test('separates the cost it knows from the cost it refuses to guess', () => {
    const result = cogs.summariseLines([
      { name: 'A', qty: 10, packing: 1, purchaseRate: 100, purchaseRateBasis: 'per_box' },
      { name: 'B', qty: 5, packing: 1, purchaseRate: 80, purchaseRateBasis: 'unknown' },
      { name: 'C', qty: 2, packing: 10, purchaseRate: 5, purchaseRateBasis: 'per_piece' },
    ]);
    expect(result.costedMinor).toBe(110000);
    expect(result.uncosted).toEqual([
      { name: 'B', batchNo: '', qty: 5, purchaseRate: 80, purchaseRateBasis: 'unknown' },
    ]);
  });
});

describe('flag', () => {
  test('is off unless the value is exactly true', () => {
    expect(cogs.isEnabled({})).toBe(false);
    expect(cogs.isEnabled({ LEDGER_COGS_ENABLED: '1' })).toBe(false);
    expect(cogs.isEnabled({ LEDGER_COGS_ENABLED: 'yes' })).toBe(false);
    expect(cogs.isEnabled({ LEDGER_COGS_ENABLED: 'TRUE' })).toBe(true);
    expect(cogs.isEnabled({ LEDGER_COGS_ENABLED: ' true ' })).toBe(true);
  });
});

describe('shadowReport', () => {
  const saleChallan = {
    _id: 'c1', challanNo: 'CH-1', challanType: 'sale', date: '2026-04-01',
    items: [
      { name: 'A', qty: 10, packing: 1, purchaseRate: 100, purchaseRateBasis: 'per_box' },
      { name: 'B', qty: 5, packing: 1, purchaseRate: 80, purchaseRateBasis: 'unknown' },
    ],
  };
  const transferChallan = { _id: 'c2', challanNo: 'CH-2', challanType: 'transfer', items: saleChallan.items };
  const salesReturn = {
    _id: 'r1', returnNo: 'SR-1', postedAt: '2026-04-05',
    items: [{ name: 'A', qty: 2, packing: 1, purchaseRate: 100, purchaseRateBasis: 'per_box' }],
  };

  test('skips transfers, which move no value between firms', () => {
    const report = cogs.shadowReport({ challans: [saleChallan, transferChallan], salesReturns: [] });
    expect(report.rows.map(row => row.document)).toEqual(['CH-1']);
  });

  test('nets returns against sales', () => {
    const report = cogs.shadowReport({ challans: [saleChallan], salesReturns: [salesReturn] });
    expect(report.totals.wouldPostMinor).toBe(100000 - 20000);
  });

  test('counts uncosted lines so the gap is visible before the flag goes on', () => {
    const report = cogs.shadowReport({ challans: [saleChallan], salesReturns: [salesReturn] });
    expect(report.totals.uncostedLines).toBe(1);
    expect(report.rows[0].uncosted[0].name).toBe('B');
  });

  test('writes nothing', async () => {
    const report = await cogs.shadowReport({ challans: [saleChallan], salesReturns: [salesReturn] });
    expect(Object.keys(report)).toEqual(['rows', 'totals']);
  });
});

describe('productCostIndex', () => {
  test('averages per box over costed lots only', () => {
    const index = cogs.productCostIndex([
      { productId: 'p1', qtyBoxes: 10, packing: 1, purchaseRate: 100, purchaseRateBasis: 'per_box' },
      { productId: 'p1', qtyBoxes: 10, packing: 1, purchaseRate: 200, purchaseRateBasis: 'per_box' },
      { productId: 'p1', qtyBoxes: 50, packing: 1, purchaseRate: 999, purchaseRateBasis: 'unknown' },
    ]);
    expect(index.get('p1')).toBe(15000);
  });

  test('a product with no costed lot is absent, not zero', () => {
    const index = cogs.productCostIndex([
      { productId: 'p2', qtyBoxes: 10, packing: 1, purchaseRate: 0, purchaseRateBasis: 'unknown' },
    ]);
    expect(index.has('p2')).toBe(false);
  });

  test('a per-piece lot is averaged per box', () => {
    const index = cogs.productCostIndex([
      { productId: 'p3', qtyBoxes: 1, packing: 10, purchaseRate: 5, purchaseRateBasis: 'per_piece' },
    ]);
    expect(index.get('p3')).toBe(5000);
  });
});
