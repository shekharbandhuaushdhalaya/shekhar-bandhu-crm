const router = require('../routes/manufacturing/batchProductions/lifecycle');
const stages = require('../routes/manufacturing/batchProductions/lifecycleStages');
const completion = require('../routes/manufacturing/batchProductions/lifecycleCompletion');

// The stage and completion handlers live outside the file that registers their routes, so a
// route and its handler are two edits that can drift apart. This pins the join.
function handlerFor(method, routePath) {
  const layer = router.stack.find(entry =>
    entry.route && entry.route.path === routePath && entry.route.methods[method]);
  if (!layer) return undefined;
  const chain = layer.route.stack;
  return chain[chain.length - 1].handle;
}

const WIRED = [
  ['patch', '/:id/stage/:stageIndex', stages.advanceStage],
  ['patch', '/:id/stage/:stageIndex/verify', stages.verifyStage],
  ['patch', '/:id/complete', completion.completeBatch],
];

describe('batch lifecycle handler wiring', () => {
  test.each(WIRED)('%s %s ends in its extracted handler', (method, routePath, handler) => {
    expect(typeof handler).toBe('function');
    expect(handlerFor(method, routePath)).toBe(handler);
  });

  test('the handler modules export exactly the handlers the router registers', () => {
    const registered = new Set(WIRED.map(([, , handler]) => handler));
    const exported = [...Object.values(stages), ...Object.values(completion)];
    expect(exported.every(handler => typeof handler === 'function')).toBe(true);
    expect(exported.filter(handler => !registered.has(handler))).toEqual([]);
  });
});
