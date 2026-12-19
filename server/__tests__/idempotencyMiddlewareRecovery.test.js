jest.mock('../models/IdempotencyKey', () => ({
  findOne: jest.fn(),
  findOneAndUpdate: jest.fn(),
  create: jest.fn(),
  updateOne: jest.fn(),
  deleteOne: jest.fn()
}));
jest.mock('../utils/tenantContext', () => ({ getFirmId: () => 'firm-a' }));

const IdempotencyKey = require('../models/IdempotencyKey');
const idempotency = require('../middleware/idempotency');

function makeRequest(key = 'request-key-123') {
  return {
    headers: key === null ? {} : { 'idempotency-key': key },
    body: { amount: 125 },
    query: {},
    method: 'POST',
    path: '/api/payments'
  };
}

function makeResponse() {
  const response = {
    statusCode: 200,
    status: jest.fn(function status(code) { this.statusCode = code; return this; }),
    json: jest.fn(function json(body) { this.body = body; return this; }),
    send: jest.fn(function send(body) { this.body = body; return this; }),
    end: jest.fn(function end() { return this; })
  };
  return response;
}

function findOneResult(value) {
  return { lean: jest.fn().mockResolvedValue(value) };
}

describe('idempotency middleware recovery behavior', () => {
  beforeEach(() => jest.resetAllMocks());

  test('does not create a record when no idempotency key is supplied', async () => {
    const next = jest.fn();
    await idempotency(makeRequest(null), makeResponse(), next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(IdempotencyKey.create).not.toHaveBeenCalled();
  });

  test('rejects malformed keys instead of silently bypassing idempotency', async () => {
    const res = makeResponse();
    await idempotency(makeRequest('short'), res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.code).toBe('INVALID_IDEMPOTENCY_KEY');
    expect(IdempotencyKey.create).not.toHaveBeenCalled();
  });

  test('keeps a recent processing request locked', async () => {
    const req = makeRequest();
    IdempotencyKey.findOne.mockReturnValue(findOneResult({
      _id: 'record-1',
      fingerprint: idempotency.createFingerprint(req),
      status: 'processing',
      processingStartedAt: new Date()
    }));
    const res = makeResponse();
    await idempotency(req, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.body.code).toBe('IDEMPOTENCY_REQUEST_IN_PROGRESS');
    expect(IdempotencyKey.create).not.toHaveBeenCalled();
  });

  test('moves an abandoned processing request to outcome-unknown instead of replaying its mutation', async () => {
    const req = makeRequest();
    const stale = new Date(Date.now() - idempotency.PROCESSING_STALE_AFTER_MS - 1000);
    IdempotencyKey.findOne.mockReturnValue(findOneResult({
      _id: 'record-stale',
      fingerprint: idempotency.createFingerprint(req),
      status: 'processing',
      processingStartedAt: stale
    }));
    IdempotencyKey.findOneAndUpdate.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ status: 'needs_review' })
    });
    const res = makeResponse();
    await idempotency(req, res, jest.fn());
    expect(IdempotencyKey.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'record-stale', status: 'processing' },
      expect.objectContaining({ $set: expect.objectContaining({ status: 'needs_review' }) }),
      { returnDocument: 'after' }
    );
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.body.code).toBe('IDEMPOTENCY_OUTCOME_UNKNOWN');
    expect(IdempotencyKey.create).not.toHaveBeenCalled();
  });

  test('persists a new request and completes the record before sending the JSON response', async () => {
    IdempotencyKey.findOne.mockReturnValue(findOneResult(null));
    IdempotencyKey.create.mockResolvedValue({ _id: 'new-record' });
    IdempotencyKey.updateOne.mockResolvedValue({ modifiedCount: 1 });
    const next = jest.fn();
    const res = makeResponse();

    await idempotency(makeRequest(), res, next);
    expect(next).toHaveBeenCalledTimes(1);
    await res.json({ accepted: true });

    expect(IdempotencyKey.create).toHaveBeenCalledWith(expect.objectContaining({
      firmId: 'firm-a',
      key: 'request-key-123',
      status: 'processing',
      processingStartedAt: expect.any(Date)
    }));
    expect(IdempotencyKey.updateOne).toHaveBeenCalledWith(
      { _id: 'new-record', status: 'processing' },
      expect.objectContaining({ $set: expect.objectContaining({ status: 'completed', response: { accepted: true } }) })
    );
  });

  test('releases the key after a 5xx so a transient failure is not permanent', async () => {
    IdempotencyKey.findOne.mockReturnValue(findOneResult(null));
    IdempotencyKey.create.mockResolvedValue({ _id: 'failed-record' });
    IdempotencyKey.deleteOne.mockResolvedValue({ deletedCount: 1 });
    const res = makeResponse();
    res.status(500);

    await idempotency(makeRequest(), res, jest.fn());
    await res.json({ error: 'Internal server error' });

    expect(IdempotencyKey.deleteOne).toHaveBeenCalledWith({ _id: 'failed-record', status: 'processing' });
    expect(IdempotencyKey.updateOne).not.toHaveBeenCalled();
  });

  test('replays a 4xx instead of releasing it, because the failure is deterministic', async () => {
    IdempotencyKey.findOne.mockReturnValue(findOneResult(null));
    IdempotencyKey.create.mockResolvedValue({ _id: 'rejected-record' });
    IdempotencyKey.updateOne.mockResolvedValue({ modifiedCount: 1 });
    const res = makeResponse();
    res.status(400);

    await idempotency(makeRequest(), res, jest.fn());
    await res.json({ error: 'Validation failed' });

    expect(IdempotencyKey.updateOne).toHaveBeenCalledWith(
      { _id: 'rejected-record', status: 'processing' },
      expect.objectContaining({ $set: expect.objectContaining({ status: 'completed', statusCode: 400 }) })
    );
    expect(IdempotencyKey.deleteOne).not.toHaveBeenCalled();
  });

  test('completes a bodyless response so a 204 does not strand the key in processing', async () => {
    IdempotencyKey.findOne.mockReturnValue(findOneResult(null));
    IdempotencyKey.create.mockResolvedValue({ _id: 'bodyless-record' });
    IdempotencyKey.updateOne.mockResolvedValue({ modifiedCount: 1 });
    const res = makeResponse();
    res.status(204);

    await idempotency(makeRequest(), res, jest.fn());
    res.end();
    await new Promise(resolve => setImmediate(resolve));

    expect(IdempotencyKey.updateOne).toHaveBeenCalledWith(
      { _id: 'bodyless-record', status: 'processing' },
      expect.objectContaining({ $set: expect.objectContaining({ status: 'completed', statusCode: 204, bodyless: true, response: null }) })
    );
  });

  test('replays a recorded bodyless response as an empty body, not JSON', async () => {
    const req = makeRequest();
    IdempotencyKey.findOne.mockReturnValue(findOneResult({
      fingerprint: idempotency.createFingerprint(req),
      status: 'completed',
      statusCode: 204,
      bodyless: true,
      response: null
    }));
    const res = makeResponse();

    await idempotency(req, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(204);
    expect(res.end).toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  test('a bookkeeping failure does not turn a committed write into a 500', async () => {
    IdempotencyKey.findOne.mockReturnValue(findOneResult(null));
    IdempotencyKey.create.mockResolvedValue({ _id: 'bookkeeping-record' });
    IdempotencyKey.updateOne.mockRejectedValue(new Error('write concern failed'));
    const next = jest.fn();
    const res = makeResponse();

    await idempotency(makeRequest(), res, next);
    await res.json({ accepted: true });

    expect(res.body).toEqual({ accepted: true });
    expect(next).not.toHaveBeenCalledWith(expect.any(Error));
  });
});
