const { assertCanRejectStockTransfer } = require('../utils/stockTransferLifecycle');

describe('stock transfer rejection lifecycle', () => {
  test('allows rejection only while a transfer is pending', () => {
    expect(assertCanRejectStockTransfer({ status: 'pending' })).toBe(true);
  });

  test.each(['in_transit', 'completed', 'cancelled'])(
    'prevents rejection of a %s transfer so stock cannot bypass the Challan reversal workflow',
    status => {
      expect(() => assertCanRejectStockTransfer({ status })).toThrow(expect.objectContaining({
        code: 'TRANSFER_REJECTION_STATE_CONFLICT',
        statusCode: 409
      }));
    }
  );

  test('rejects a missing transfer record', () => {
    expect(() => assertCanRejectStockTransfer(null)).toThrow(expect.objectContaining({
      code: 'TRANSFER_REJECTION_STATE_CONFLICT',
      statusCode: 409
    }));
  });
});
