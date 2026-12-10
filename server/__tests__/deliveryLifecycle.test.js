const express = require('express');
const request = require('supertest');

jest.mock('../models/DoctorGreetingDelivery');
jest.mock('../middleware/authorize', () => ({ authorize: jest.fn(() => (req, _res, next) => next()) }));
jest.mock('../middleware/requiredIdempotency', () => (req, _res, next) => next());
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn().mockResolvedValue(undefined) }));

const DoctorGreetingDelivery = require('../models/DoctorGreetingDelivery');
const { logAction } = require('../utils/auditLogger');
const {
  MAX_ATTEMPTS, BASE_BACKOFF_MS, MAX_BACKOFF_MS, backoffMs, claimableFilter, failureSet, exhaustedStaleFilter, exhaustedStaleSet
} = require('../utils/deliveryLifecycle');
const router = require('../routes/system/reminderDeliveries');

const NOW = new Date('2026-12-10T06:00:00Z');

describe('delivery lifecycle rules', () => {
  test('backoff doubles per attempt and is capped', () => {
    expect(backoffMs(1)).toBe(BASE_BACKOFF_MS);
    expect(backoffMs(2)).toBe(BASE_BACKOFF_MS * 2);
    expect(backoffMs(3)).toBe(BASE_BACKOFF_MS * 4);
    expect(backoffMs(20)).toBe(MAX_BACKOFF_MS);
  });

  test('a failure below the attempt limit schedules a retry', () => {
    const set = failureSet(2, 'Provider unavailable', NOW);
    expect(set).toMatchObject({ status: 'failed', leaseExpiresAt: null, lastError: 'Provider unavailable' });
    expect(set.nextAttemptAt.getTime()).toBe(NOW.getTime() + BASE_BACKOFF_MS * 2);
  });

  test('the final failed attempt moves the delivery to dead letter with no further retry', () => {
    const set = failureSet(MAX_ATTEMPTS, 'x'.repeat(900), NOW);
    expect(set.status).toBe('dead_letter');
    expect(set.nextAttemptAt).toBeNull();
    expect(set.deadLetteredAt).toEqual(NOW);
    expect(set.lastError).toHaveLength(500);
  });

  test('claim filter excludes sent, dead-lettered, exhausted, leased and backed-off deliveries', () => {
    const filter = claimableFilter(NOW);
    expect(filter.status).toEqual({ $nin: ['sent', 'dead_letter'] });
    expect(filter.attempts).toEqual({ $lt: MAX_ATTEMPTS });
    const [lease, backoff] = filter.$and;
    expect(lease.$or).toContainEqual({ leaseExpiresAt: { $lte: NOW } });
    expect(backoff.$or).toContainEqual({ nextAttemptAt: { $lte: NOW } });
  });

  test('stale deliveries abandoned on the final attempt are recoverable to dead letter', () => {
    expect(exhaustedStaleFilter(NOW)).toEqual({ status: 'sending', attempts: { $gte: MAX_ATTEMPTS }, leaseExpiresAt: { $lte: NOW } });
    expect(exhaustedStaleSet(NOW)).toMatchObject({ status: 'dead_letter', nextAttemptAt: null });
  });
});

describe('reminder delivery review routes', () => {
  let app;
  const chain = value => { const c = { select: jest.fn(() => c), populate: jest.fn(() => c), sort: jest.fn(() => c), limit: jest.fn(() => c), lean: jest.fn(() => Promise.resolve(value)) }; return c; };
  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = { id: '507f1f77bcf86cd799439099' }; next(); });
    app.use('/api/workspace/reminder-deliveries', router);
  });
  beforeEach(() => jest.clearAllMocks());

  test('lists only failed and dead-lettered deliveries, without contact details', async () => {
    const find = chain([{ _id: 'd1', doctorId: { _id: 'doc1', name: 'Dr A' }, status: 'dead_letter', attempts: 5, eventType: 'Birthday' }]);
    DoctorGreetingDelivery.find.mockReturnValue(find);
    DoctorGreetingDelivery.countDocuments.mockResolvedValue(7);
    const res = await request(app).get('/api/workspace/reminder-deliveries');
    expect(res.status).toBe(200);
    expect(DoctorGreetingDelivery.find.mock.calls[0][0]).toEqual({ status: { $in: ['failed', 'dead_letter'] } });
    expect(res.body).toMatchObject({ total: 7, truncated: true });
    expect(res.body.items[0]).toMatchObject({ doctorName: 'Dr A', doctorId: 'doc1' });
    expect(find.select.mock.calls[0][0]).not.toMatch(/phone|message/);
  });

  test('rejects unsupported filters, statuses and oversized limits', async () => {
    expect((await request(app).get('/api/workspace/reminder-deliveries?phone=1')).status).toBe(400);
    expect((await request(app).get('/api/workspace/reminder-deliveries?status=sent')).status).toBe(400);
    expect((await request(app).get('/api/workspace/reminder-deliveries?limit=101')).status).toBe(400);
  });

  test('requeue requires a reason, only acts on review states and writes an audit record', async () => {
    expect((await request(app).patch('/api/workspace/reminder-deliveries/507f1f77bcf86cd799439011/requeue').send({ reason: 'short' })).status).toBe(400);
    expect((await request(app).patch('/api/workspace/reminder-deliveries/nope/requeue').send({ reason: 'long enough reason' })).status).toBe(400);

    DoctorGreetingDelivery.findOneAndUpdate.mockReturnValue(chain(null));
    const stale = await request(app).patch('/api/workspace/reminder-deliveries/507f1f77bcf86cd799439011/requeue').send({ reason: 'Provider restored' + '!' });
    expect(stale.status).toBe(409);
    expect(logAction).not.toHaveBeenCalled();

    DoctorGreetingDelivery.findOneAndUpdate.mockReturnValue(chain({ _id: 'd1', status: 'dead_letter', attempts: 5, lastError: 'boom', eventType: 'Birthday', eventYear: 2026 }));
    const ok = await request(app).patch('/api/workspace/reminder-deliveries/507f1f77bcf86cd799439011/requeue').send({ reason: 'Provider restored today' });
    expect(ok.status).toBe(200);
    const [query, update] = DoctorGreetingDelivery.findOneAndUpdate.mock.calls[1];
    expect(query.status).toEqual({ $in: ['failed', 'dead_letter'] });
    expect(update.$set).toMatchObject({ status: 'failed', attempts: 0, nextAttemptAt: null });
    expect(update.$inc).toEqual({ requeueCount: 1 });
    expect(logAction.mock.calls[0][0]).toMatchObject({ action: 'REMINDER_DELIVERY_REQUEUED', details: expect.objectContaining({ previousStatus: 'dead_letter', previousAttempts: 5, reason: 'Provider restored today' }) });
  });
});
