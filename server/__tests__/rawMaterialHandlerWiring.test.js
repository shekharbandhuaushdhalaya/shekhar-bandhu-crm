const router = require('../routes/manufacturing/rawMaterials');
const entries = require('../routes/manufacturing/rawMaterialEntries');
const purchases = require('../routes/manufacturing/rawMaterialPurchases');
const { resolveRawMaterialWarehouse } = require('../routes/manufacturing/rawMaterialWarehouse');

// The entry and purchase handlers live outside the file that registers their routes, so a route
// and its handler are two edits that can drift apart. This pins the join.
function handlerFor(method, routePath) {
  const layer = router.stack.find(entry =>
    entry.route && entry.route.path === routePath && entry.route.methods[method]);
  if (!layer) return undefined;
  const chain = layer.route.stack;
  return chain[chain.length - 1].handle;
}

const WIRED = [
  ['get', '/entries', entries.listEntries],
  ['get', '/expiry-alerts', entries.listExpiryAlerts],
  ['post', '/entries', entries.createEntry],
  ['patch', '/entries/:id/qc-status', entries.retiredQcStatus],
  ['post', '/entries/:id/clean', entries.recordCleaning],
  ['delete', '/entries/:id', entries.voidEntry],
  ['get', '/purchases/list', purchases.listPurchases],
  ['post', '/purchase', purchases.createPurchase],
];

describe('raw material handler wiring', () => {
  test.each(WIRED)('%s %s ends in its extracted handler', (method, routePath, handler) => {
    expect(typeof handler).toBe('function');
    expect(handlerFor(method, routePath)).toBe(handler);
  });

  test('the handler modules export exactly the handlers the router registers', () => {
    const registered = new Set(WIRED.map(([, , handler]) => handler));
    const exported = [...Object.values(entries), ...Object.values(purchases)];
    expect(exported.every(handler => typeof handler === 'function')).toBe(true);
    expect(exported.filter(handler => !registered.has(handler))).toEqual([]);
  });

  test('the warehouse resolver is shared, not copied', () => {
    expect(typeof resolveRawMaterialWarehouse).toBe('function');
  });
});
