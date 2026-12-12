const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (request === 'react-native') return { Platform: { OS: 'web' } };
  if (request === '@react-native-async-storage/async-storage') {
    return { getItem: async () => null, setItem: async () => {} };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const {
  createOfflineQueue,
  createSubmitOrQueue,
  isRetryableWrite,
  MAX_ATTEMPTS,
  MAX_QUEUED_WRITES,
} = require('../.test-dist/utils/offlineQueue.js');
Module._load = originalLoad;

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: async key => (data.has(key) ? data.get(key) : null),
    setItem: async (key, value) => { data.set(key, value); },
    dump: () => data,
  };
}

function queuedWrite(overrides = {}) {
  return {
    label: 'Dr. Rao',
    path: '/medical-reps/abc/visits',
    method: 'POST',
    body: { doctorName: 'Dr. Rao' },
    idempotencyKey: 'key-1',
    ...overrides,
  };
}

test('a write survives a reload of the queue', async () => {
  const storage = memoryStorage();
  const queue = createOfflineQueue({ storage });
  await queue.enqueue(queuedWrite());

  const reopened = createOfflineQueue({ storage });
  const items = await reopened.list();
  assert.equal(items.length, 1);
  assert.equal(items[0].label, 'Dr. Rao');
  assert.equal(items[0].attempts, 0);
});

test('flush sends oldest first and clears what it sent', async () => {
  const queue = createOfflineQueue({ storage: memoryStorage() });
  await queue.enqueue(queuedWrite({ idempotencyKey: 'first' }));
  await queue.enqueue(queuedWrite({ idempotencyKey: 'second' }));

  const sent = [];
  const result = await queue.flush(async write => { sent.push(write.idempotencyKey); });

  assert.deepEqual(sent, ['first', 'second']);
  assert.equal(result.sent, 2);
  assert.deepEqual(await queue.list(), []);
});

test('an unreachable server keeps the write and stops the run in order', async () => {
  const queue = createOfflineQueue({ storage: memoryStorage() });
  await queue.enqueue(queuedWrite({ idempotencyKey: 'first' }));
  await queue.enqueue(queuedWrite({ idempotencyKey: 'second' }));

  const result = await queue.flush(async () => { throw new Error('Connection Error: Unable to reach backend server'); });

  assert.equal(result.sent, 0);
  assert.equal(result.pending.length, 2);
  assert.equal(result.pending[0].attempts, 1);
  assert.match(result.pending[0].lastError, /Connection Error/);
  assert.equal(result.pending[1].attempts, 0, 'later writes must wait so order is kept');
});

test('a rejected write is discarded instead of blocking the queue', async () => {
  const queue = createOfflineQueue({ storage: memoryStorage() });
  await queue.enqueue(queuedWrite({ idempotencyKey: 'bad' }));
  await queue.enqueue(queuedWrite({ idempotencyKey: 'good' }));

  const rejected = Object.assign(new Error('Validation failed'), { status: 400 });
  const sent = [];
  const result = await queue.flush(async write => {
    if (write.idempotencyKey === 'bad') throw rejected;
    sent.push(write.idempotencyKey);
  });

  assert.deepEqual(sent, ['good']);
  assert.equal(result.discarded.length, 1);
  assert.equal(result.discarded[0].write.idempotencyKey, 'bad');
  assert.deepEqual(await queue.list(), []);
});

test('a write is dropped after the attempt cap instead of retrying forever', async () => {
  const queue = createOfflineQueue({ storage: memoryStorage() });
  await queue.enqueue(queuedWrite());

  for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt += 1) {
    const result = await queue.flush(async () => { throw new Error('offline'); });
    assert.equal(result.pending.length, 1);
    assert.equal(result.pending[0].attempts, attempt);
  }

  const last = await queue.flush(async () => { throw new Error('offline'); });
  assert.equal(last.pending.length, 0);
  assert.equal(last.discarded.length, 1);
});

test('retryable means no answer, a timeout or a server-side failure', () => {
  assert.equal(isRetryableWrite(new Error('Connection Error')), true);
  assert.equal(isRetryableWrite(Object.assign(new Error('timeout'), { status: 408 })), true);
  assert.equal(isRetryableWrite(Object.assign(new Error('slow down'), { status: 429 })), true);
  assert.equal(isRetryableWrite(Object.assign(new Error('boom'), { status: 503 })), true);
  assert.equal(isRetryableWrite(Object.assign(new Error('bad request'), { status: 400 })), false);
  assert.equal(isRetryableWrite(Object.assign(new Error('forbidden'), { status: 403 })), false);
});

test('corrupt storage reads as an empty queue instead of throwing', async () => {
  const storage = memoryStorage({ vp_crm_offline_writes: 'not json' });
  const queue = createOfflineQueue({ storage });
  assert.deepEqual(await queue.list(), []);
});

test('the queue refuses to grow past its cap', async () => {
  const storage = memoryStorage({
    vp_crm_offline_writes: JSON.stringify(
      Array.from({ length: MAX_QUEUED_WRITES }, (_, index) => ({
        ...queuedWrite(),
        id: `w_${index}`,
        createdAt: index,
        attempts: 0,
      })),
    ),
  });
  const queue = createOfflineQueue({ storage });
  await assert.rejects(() => queue.enqueue(queuedWrite()), /Too many visits/);
});

test('submitOrQueue sends straight through and never queues a success', async () => {
  const enqueued = [];
  const submit = createSubmitOrQueue({ enqueue: async (write) => { enqueued.push(write); } });

  const outcome = await submit(
    { label: 'Adjust', path: '/inventory-entries/1', method: 'PUT', body: {}, idempotencyKey: 'k1' },
    async () => ({ _id: '1' }),
  );

  assert.deepEqual(outcome, { queued: false, value: { _id: '1' } });
  assert.equal(enqueued.length, 0);
});

test('submitOrQueue parks the write when the server never answered', async () => {
  const enqueued = [];
  const submit = createSubmitOrQueue({ enqueue: async (write) => { enqueued.push(write); } });
  const write = { label: 'Return', path: '/sales-returns', method: 'POST', body: { qty: 2 }, idempotencyKey: 'k2' };

  const outcome = await submit(write, async () => { throw new TypeError('Network request failed'); });

  assert.deepEqual(outcome, { queued: true });
  assert.deepEqual(enqueued, [write]);
});

test('submitOrQueue rethrows a rejection so the operator sees the real reason', async () => {
  const enqueued = [];
  const submit = createSubmitOrQueue({ enqueue: async (write) => { enqueued.push(write); } });

  await assert.rejects(
    () => submit(
      { label: 'Return', path: '/sales-returns', method: 'POST', body: {}, idempotencyKey: 'k3' },
      async () => { throw Object.assign(new Error('Quantity exceeds the challan'), { status: 422 }); },
    ),
    /Quantity exceeds the challan/,
  );
  assert.equal(enqueued.length, 0);
});

test('submitOrQueue surfaces a full queue instead of pretending the write is safe', async () => {
  const submit = createSubmitOrQueue({ enqueue: async () => { throw new Error('Too many visits are waiting to sync.'); } });

  await assert.rejects(
    () => submit(
      { label: 'Adjust', path: '/inventory-entries/1', method: 'PUT', body: {}, idempotencyKey: 'k4' },
      async () => { throw Object.assign(new Error('gateway'), { status: 503 }); },
    ),
    /Too many visits are waiting to sync/,
  );
});
