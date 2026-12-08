const { deriveReturnPricing, createSalesReturn } = require('../services/salesReturnService');

describe('Sales Return pricing and quantity safeguards', () => {
  const original = [{
    productId: 'product-1', name: 'Herbal Tablets', batchNo: 'B-01', packing: 1,
    vendorId: 'vendor-1', qty: 10, billableQty: 8, freeQty: 2, rate: 100, gstRate: 5
  }];

  test('allocates free units before paid units and derives value from original Challan', () => {
    const [returned] = deriveReturnPricing(original, [{
      productId: 'product-1', name: 'Herbal Tablets', batchNo: 'B-01', packing: 1,
      vendorId: 'vendor-1', qty: 3, rate: 1, gstRate: 0
    }]);
    expect(returned).toMatchObject({ qty: 3, freeQty: 2, billableQty: 1, rate: 100, gstRate: 5 });
  });

  test('prevents cumulative returns beyond the original dispatched quantity', () => {
    expect(() => deriveReturnPricing(original, [{
      productId: 'product-1', batchNo: 'B-01', packing: 1, vendorId: 'vendor-1', qty: 9
    }], [{ productId: 'product-1', batchNo: 'B-01', packing: 1, vendorId: 'vendor-1', qty: 2, billableQty: 0, freeQty: 2 }]))
      .toThrow('Return quantity exceeds remaining dispatched quantity');
  });

  test('rejects a batch/product combination not present on the source Challan', () => {
    expect(() => deriveReturnPricing(original, [{
      productId: 'product-2', batchNo: 'B-OTHER', packing: 1, vendorId: 'vendor-1', qty: 1
    }])).toThrow('was not dispatched on the original Challan');
  });
});


describe('Sales Return resolution safety', () => {
  const actor = { id: '507f1f77bcf86cd799439011', name: 'Finance Operator' };
  const validRequest = {
    challanId: '507f1f77bcf86cd799439012',
    items: [{ productId: '507f1f77bcf86cd799439013', qty: 1 }]
  };

  test('does not silently record replacement without a linked replacement order', async () => {
    await expect(createSalesReturn({ ...validRequest, resolution: 'replacement' }, actor))
      .rejects.toMatchObject({ code: 'REPLACEMENT_WORKFLOW_REQUIRED' });
  });

  test('does not treat payment reversal as a customer cash refund', async () => {
    await expect(createSalesReturn({ ...validRequest, resolution: 'refund' }, actor))
      .rejects.toMatchObject({ code: 'REFUND_WORKFLOW_REQUIRED' });
  });
});
