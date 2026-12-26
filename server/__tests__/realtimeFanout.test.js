const { createMemoryStore } = require('../utils/sharedStore');
const { CHANNEL, createFanout } = require('../utils/socketFanout');
const realtime = require('../utils/realtime');

function fakeIO() {
  const emitted = [];
  return {
    emitted,
    to(room) {
      return { emit: (event, payload) => emitted.push({ room, event, payload }) };
    },
  };
}

/** A store whose publish loops back to its own subscribers: the transport, not the fan-out logic. */
function loopbackStore() {
  const memory = createMemoryStore();
  return { ...memory, kind: 'redis' };
}

describe('one emit reaches the other instance', () => {
  afterEach(() => realtime.setRealtime(null, {}));

  test('without a shared store the emit goes straight to the local rooms', () => {
    const io = fakeIO();
    realtime.setRealtime(io, { store: createMemoryStore() });
    realtime.emitUser('u1', 'notification_updated', { id: 7 });
    expect(io.emitted).toEqual([{ room: 'user:u1', event: 'notification_updated', payload: { id: 7 } }]);
  });

  test('with a shared store the emit is published and replayed into the local rooms', async () => {
    const io = fakeIO();
    const store = loopbackStore();
    realtime.setRealtime(io, { store });
    await new Promise((resolve) => setTimeout(resolve, 10));
    realtime.emitFirm('f1', 'invoice_created', { id: 9 });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(io.emitted).toEqual([{ room: 'firm:f1', event: 'invoice_created', payload: { id: 9 } }]);
  });

  test('the fan-out is a JSON envelope on one channel, so one instance cannot double-apply a room', async () => {
    const store = loopbackStore();
    const published = [];
    const fanout = createFanout({ store: { ...store, publish: async (channel, message) => published.push([channel, message]) } });
    fanout.emit('firm:f2', 'x', { a: 1 });
    await Promise.resolve();
    expect(published).toEqual([[CHANNEL, JSON.stringify({ room: 'firm:f2', event: 'x', payload: { a: 1 } })]]);
  });

  test('a message that is not JSON is dropped instead of throwing inside the socket handler', async () => {
    const warnings = [];
    const io = fakeIO();
    const store = loopbackStore();
    const fanout = createFanout({ store, logger: { warn: (message) => warnings.push(message) } });
    await fanout.start(() => io);
    await store.publish(CHANNEL, 'not json');
    expect(io.emitted).toEqual([]);
    expect(warnings).toEqual(['realtime: dropped a message that was not JSON']);
  });

  test('a message with no room is ignored', async () => {
    const io = fakeIO();
    const store = loopbackStore();
    const fanout = createFanout({ store });
    await fanout.start(() => io);
    await store.publish(CHANNEL, JSON.stringify({ event: 'x', payload: {} }));
    expect(io.emitted).toEqual([]);
  });
});
