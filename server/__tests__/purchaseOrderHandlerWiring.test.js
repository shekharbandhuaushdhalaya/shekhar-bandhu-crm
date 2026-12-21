const router = require('../routes/procurement/purchaseOrders');
const goodsReceived = require('../routes/procurement/purchaseOrderGoodsReceived');
const supplierReturns = require('../routes/procurement/purchaseOrderSupplierReturns');

// The GRN and supplier-return handlers live outside the file that registers their routes, so a
// route and its handler are two edits that can drift apart. This pins the join.
function handlerFor(method, routePath) {
  const layer = router.stack.find(entry =>
    entry.route && entry.route.path === routePath && entry.route.methods[method]);
  if (!layer) return undefined;
  const chain = layer.route.stack;
  return chain[chain.length - 1].handle;
}

const WIRED = [
  ['post', '/:id/grn', goodsReceived.recordGoodsReceived],
  ['get', '/grn', goodsReceived.listGoodsReceived],
  ['get', '/grn/:id', goodsReceived.readGoodsReceived],
  ['patch', '/grn/:id/verify', goodsReceived.verifyGoodsReceived],
  ['get', '/grn/:id/supplier-returns', goodsReceived.listSupplierReturnsForGrn],
  ['post', '/grn/:id/supplier-returns', goodsReceived.requestSupplierReturn],
  ['patch', '/supplier-returns/:id/approve', supplierReturns.approveSupplierReturn],
  ['patch', '/supplier-returns/:id/dispatch', supplierReturns.dispatchSupplierReturn],
  ['patch', '/supplier-returns/:id/resolve', supplierReturns.resolveSupplierReturn],
];

describe('purchase order handler wiring', () => {
  test.each(WIRED)('%s %s ends in its extracted handler', (method, routePath, handler) => {
    expect(typeof handler).toBe('function');
    expect(handlerFor(method, routePath)).toBe(handler);
  });

  test('the two handler modules export exactly the handlers the router registers', () => {
    const registered = new Set(WIRED.map(([, , handler]) => handler));
    const exported = [...Object.values(goodsReceived), ...Object.values(supplierReturns)];
    expect(exported.every(handler => typeof handler === 'function')).toBe(true);
    expect(exported.filter(handler => !registered.has(handler))).toEqual([]);
  });
});
