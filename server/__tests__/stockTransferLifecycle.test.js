const fs = require('node:fs');
const path = require('node:path');
const { assertCanApproveStockTransfer, assertCanRejectStockTransfer, getStockTransferRejectionReason } = require('../utils/stockTransferLifecycle');

const transferRoute = fs.readFileSync(
  path.join(__dirname, '../routes/inventory/transfers.js'),
  'utf8'
);

function captureError(action) {
  try {
    action();
  } catch (error) {
    return error;
  }
  return null;
}

describe('stock transfer approval lifecycle', () => {
  test('allows approval only while a transfer is pending', () => {
    expect(assertCanApproveStockTransfer({ status: 'pending' })).toBe(true);
  });

  test.each(['in_transit', 'completed', 'cancelled'])(
    'prevents approval of a %s transfer',
    status => {
      expect(() => assertCanApproveStockTransfer({ status })).toThrow(expect.objectContaining({
        code: 'TRANSFER_APPROVAL_STATE_CONFLICT',
        statusCode: 409
      }));
    }
  );

  test('transfer creation validates warehouse, product, item-count and notes inputs before persistence', () => {
    expect(transferRoute).toContain("const mongoose = require('mongoose')");
    expect(transferRoute).toContain("code: 'INVALID_TRANSFER_WAREHOUSE'");
    expect(transferRoute).toContain("items.length > 200");
    expect(transferRoute).toContain("code: 'INVALID_TRANSFER_NOTES'");
    expect(transferRoute).toContain("code: 'INVALID_TRANSFER_PRODUCT'");
    expect(transferRoute).toContain("String(item.batchNo || '').length > 100");
    const createHandler = transferRoute.slice(transferRoute.indexOf("router.post('/',"), transferRoute.indexOf("// PATCH /api/inventory/transfers/:id/approve"));
    expect(createHandler.indexOf('mongoose.Types.ObjectId.isValid(fromWarehouseId)')).toBeLessThan(createHandler.indexOf('Warehouse.findById(fromWarehouseId)'));
    expect(createHandler.indexOf('mongoose.Types.ObjectId.isValid(item.productId)')).toBeLessThan(createHandler.indexOf('Product.findById(item.productId)'));
  });

  test('the approval route checks lifecycle state before recording approval', () => {
    const handler = transferRoute.slice(
      transferRoute.indexOf("router.patch('/:id/approve'"),
      transferRoute.indexOf("// PATCH /api/inventory/transfers/:id/reject")
    );
    expect(handler.indexOf('assertCanApproveStockTransfer(transfer)'))
      .toBeLessThan(handler.indexOf('transfer.approvedBy ='));
    expect(handler).toContain("res.status(err.statusCode || 409)");
  });
});

describe('stock transfer rejection lifecycle', () => {
  test('allows rejection only while a transfer is pending', () => {
    expect(assertCanRejectStockTransfer({ status: 'pending' })).toBe(true);
  });

  test.each(['in_transit', 'completed', 'cancelled'])(
    'prevents rejection of a %s transfer so stock cannot bypass the Challan reversal workflow',
    status => {
      const error = captureError(() => assertCanRejectStockTransfer({ status }));
      expect(error).toMatchObject({
        code: 'TRANSFER_REJECTION_STATE_CONFLICT',
        statusCode: 409
      });
    }
  );

  test("accepts the API client's reason field and the legacy rejectionReason field", () => {
    expect(getStockTransferRejectionReason({ reason: '  Incorrect destination  ' })).toBe('Incorrect destination');
    expect(getStockTransferRejectionReason({ rejectionReason: 'Wrong quantity' })).toBe('Wrong quantity');
    expect(getStockTransferRejectionReason({})).toBe('');
  });

  test('rejects a missing transfer record', () => {
    const error = captureError(() => assertCanRejectStockTransfer(null));
    expect(error).toMatchObject({
      code: 'TRANSFER_REJECTION_STATE_CONFLICT',
      statusCode: 409
    });
  });

  test('the rejection route checks lifecycle state before cancelling the transfer', () => {
    const handler = transferRoute.slice(
      transferRoute.indexOf("router.patch('/:id/reject'"),
      transferRoute.indexOf('// PATCH /api/inventory/transfers/:id/ship')
    );
    expect(handler.indexOf('assertCanRejectStockTransfer(transfer)'))
      .toBeLessThan(handler.indexOf("transfer.status = 'cancelled'"));
    expect(handler).toContain('err.statusCode || 500');
    expect(handler).toContain('getStockTransferRejectionReason(req.body)');
  });
});
