const { loadSalesOrderFulfillmentReadData } = require('../services/salesOrderFulfillmentReadService');
describe('sales-order fulfillment read batching', () => {
  test('loads products and posted fulfillment history once for unique products', async () => {
    const products = [{ _id: 'product-a' }, { _id: 'product-b' }];
    const challans = [{ items: [
      { productId: 'product-a', qty: 5, billableQty: 4, freeQty: 1 },
      { productId: 'product-a', qty: 2, freeQty: 1 },
      { productId: 'product-b', qty: 3, billableQty: 3, freeQty: 0 }
    ] }];
    const productFind = jest.fn().mockResolvedValue(products);
    const lean = jest.fn().mockResolvedValue(challans);
    const select = jest.fn(() => ({ lean }));
    const challanFind = jest.fn(() => ({ select }));
    const result = await loadSalesOrderFulfillmentReadData({
      productIds: ['product-a', 'product-b', 'product-a'], orderId: 'order-1',
      models: { Product: { find: productFind }, Challan: { find: challanFind } }
    });
    expect(productFind).toHaveBeenCalledTimes(1);
    expect(productFind).toHaveBeenCalledWith({ _id: { $in: ['product-a', 'product-b'] } });
    expect(challanFind).toHaveBeenCalledTimes(1);
    expect(challanFind).toHaveBeenCalledWith({ salesOrderId: 'order-1', status: 'finalized', inventoryPostingStatus: 'posted' });
    expect(select).toHaveBeenCalledWith('items');
    expect(result.productsById.get('product-a')).toBe(products[0]);
    expect(result.priorByProductId.get('product-a')).toEqual({ physical: 7, billable: 5, free: 2 });
    expect(result.priorByProductId.get('product-b')).toEqual({ physical: 3, billable: 3, free: 0 });
  });
  test('skips reads for empty product IDs', async () => {
    const Product = { find: jest.fn() }, Challan = { find: jest.fn() };
    const result = await loadSalesOrderFulfillmentReadData({ productIds: [], orderId: 'order-1', models: { Product, Challan } });
    expect(Product.find).not.toHaveBeenCalled();
    expect(Challan.find).not.toHaveBeenCalled();
    expect(result.productsById.size).toBe(0);
  });
});
