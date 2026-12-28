const money = require('../utils/money');
const { toPaise } = require('../services/gstReturnService');
const ledgerReconciliation = require('../services/ledgerReconciliationService');
const { reconcileNetSales } = require('../services/netSalesReconciliation');

// The values where a float multiply and a decimal shift disagree. A reader that rounds
// naively returns one paisa less for six of them, which is the whole point of this test.
const EDGE_VALUES = [1.005, 0.285, 1.255, 10.075, 1.015, 0.145, 8.345, 0, 0.01, 99999999.995];

describe('every reader agrees with money.toMinor', () => {
  test.each(EDGE_VALUES)('gstReturnService.toPaise(%p)', value => {
    expect(toPaise(value)).toBe(money.toMinor(value));
  });

  test.each(EDGE_VALUES)('ledgerReconciliationService.toMinor(%p)', value => {
    expect(ledgerReconciliation.toMinor(value)).toBe(money.toMinor(value));
  });

  test('netSalesReconciliation totals through the same converter', () => {
    const result = reconcileNetSales({
      invoices: [
        {
          _id: 'invoice-edge',
          type: 'sale',
          isFinalized: true,
          status: 'finalized',
          currency: 'INR',
          amount: 1.005,
        },
      ],
    });
    expect(result.currencies).toHaveLength(1);
    expect(result.currencies[0].grossInvoiced).toBe(money.fromMinor(money.toMinor(1.005)));
    expect(result.currencies[0].grossInvoiced).toBe(1.01);
  });
});
