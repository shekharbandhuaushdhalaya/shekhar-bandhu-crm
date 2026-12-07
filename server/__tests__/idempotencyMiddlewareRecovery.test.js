jest.mock('../models/IdempotencyKey', () => ({
  findOne: jest.fn(),
  findOneAndUpdate: jest.fn(),
  create: jest.fn(),
  updateOne: jest.fn()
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
    json: jest.fn(function json(body) { this.body = body; return this; })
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
      { new: true }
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
});
