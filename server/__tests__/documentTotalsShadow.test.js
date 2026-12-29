const {
  observeDocumentTotals,
  shadowCounters,
  resetShadowCounters,
  SUPPLY_INTRA,
  MODE_DOCUMENT,
} = require('../utils/documentTotals');

/**
 * D-A is answered as `shadow`: a route keeps its numbers, the engine computes beside them, and a
 * disagreement is one log line and a counter. These tests hold the three promises that makes:
 * the route's numbers are returned unchanged, a disagreement is never silent, and the strict switch
 * belongs to whoever is watching a staging deploy.
 */
const ITEMS = [{ qty: 10, rate: 100, packing: 1, gstRate: 12 }];

const silentLogger = () => {
  const lines = [];
  const logger = { warn: line => lines.push(line) };
  return { logger, lines };
};

describe('the totals engine in shadow', () => {
  beforeEach(() => {
    resetShadowCounters();
    delete process.env.NODE_ENV;
    delete process.env.DOCUMENT_TOTALS_MODE;
  });

  test('agreement returns the route’s own numbers and says nothing', () => {
    const { logger, lines } = silentLogger();
    const actual = { baseAmount: 1000, cgst: 60, sgst: 60, igst: 0, grandTotal: 1120 };
    const returned = observeDocumentTotals({ site: 'test', items: ITEMS, supplyType: SUPPLY_INTRA, mode: MODE_DOCUMENT, actual, logger });

    expect(returned).toEqual(actual);
    expect(lines).toEqual([]);
    expect(shadowCounters()).toMatchObject({ comparisons: 1, mismatches: 0, bySite: {} });
  });

  test('a disagreement is logged once with both numbers, and the route’s number still wins', () => {
    const { logger, lines } = silentLogger();
    const actual = { baseAmount: 1000, cgst: 60, sgst: 60, igst: 0, grandTotal: 1121 };
    const returned = observeDocumentTotals({
      site: 'test',
      documentId: 'CH-1',
      items: ITEMS,
      supplyType: SUPPLY_INTRA,
      mode: MODE_DOCUMENT,
      actual,
      logger,
    });

    expect(returned.grandTotal).toBe(1121);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('site=test');
    expect(lines[0]).toContain('document=CH-1');
    expect(lines[0]).toContain('grandTotal route=1121 engine=1120');
    expect(shadowCounters()).toMatchObject({ comparisons: 1, mismatches: 1, bySite: { test: 1 } });
  });

  test('staging throws on a disagreement; production does not', () => {
    process.env.NODE_ENV = 'staging';
    const { logger } = silentLogger();
    const actual = { baseAmount: 1000, cgst: 60, sgst: 60, igst: 0, grandTotal: 1121 };

    expect(() => observeDocumentTotals({ site: 'test', items: ITEMS, supplyType: SUPPLY_INTRA, mode: MODE_DOCUMENT, actual, logger }))
      .toThrow(/Document totals disagree at test/);

    process.env.NODE_ENV = 'production';
    expect(observeDocumentTotals({ site: 'test', items: ITEMS, supplyType: SUPPLY_INTRA, mode: MODE_DOCUMENT, actual, logger }))
      .toEqual(actual);
  });

  test('an engine that cannot read the basket does not fail the write', () => {
    const { logger, lines } = silentLogger();
    const actual = { baseAmount: 5, grandTotal: 5 };
    const returned = observeDocumentTotals({
      site: 'test',
      items: [{ qty: 'not a number' }],
      mode: 'no-such-mode',
      actual,
      logger,
    });

    expect(returned).toEqual(actual);
    expect(lines[0]).toContain('could not read test');
    expect(shadowCounters().comparisons).toBe(0);
  });

  test('enforce writes the engine’s numbers, which is the half of D-A not taken', () => {
    process.env.DOCUMENT_TOTALS_MODE = 'enforce';
    const { logger } = silentLogger();
    const actual = { baseAmount: 1000, cgst: 60, sgst: 60, igst: 0, grandTotal: 1121 };
    const returned = observeDocumentTotals({ site: 'test', items: ITEMS, supplyType: SUPPLY_INTRA, mode: MODE_DOCUMENT, actual, logger });

    expect(returned.grandTotal).toBe(1120);
    expect(returned.cgst).toBe(60);
  });
});
