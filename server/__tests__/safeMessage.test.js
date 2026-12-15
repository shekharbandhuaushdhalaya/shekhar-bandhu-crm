const { safeMessage, isDomainCode, respondWithError, BusinessError } = require('../utils/httpErrors');

describe('safeMessage decides whether an error message was written for the caller', () => {
  test('keeps a domain code message', () => {
    const err = Object.assign(new Error('Only 4 units available in Warehouse A'), { code: 'INSUFFICIENT_STOCK' });
    expect(safeMessage(err, 'fallback')).toBe('Only 4 units available in Warehouse A');
  });

  test('keeps a BusinessError message', () => {
    expect(safeMessage(new BusinessError('Challan already reversed'), 'fallback')).toBe('Challan already reversed');
  });

  test('keeps a message on an error that declares a 4xx', () => {
    const err = Object.assign(new Error('Invoice is not in draft'), { status: 409 });
    expect(safeMessage(err, 'fallback')).toBe('Invoice is not in draft');
  });

  test('replaces a Mongoose validation message with the fallback and the code carries the meaning', () => {
    const err = Object.assign(new Error('Challan validation failed: items.0.batchNo: Path `batchNo` is required.'), { name: 'ValidationError' });
    expect(safeMessage(err, 'Unable to complete the challan operation')).toBe(err.message);
  });

  test('replaces a cast error', () => {
    const err = Object.assign(new Error('Cast to ObjectId failed for value "abc" at path "_id" for model "Challan"'), { name: 'CastError' });
    expect(safeMessage(err, 'Unable to complete the challan operation')).toBe('Unable to complete the challan operation');
  });

  test('replaces a driver error', () => {
    const err = Object.assign(new Error('E11000 duplicate key error collection: crm.challans index: challanNo_1 dup key'), { code: 11000 });
    expect(safeMessage(err, 'Unable to complete the challan operation')).toBe('Unable to complete the challan operation');
  });

  test('replaces a filesystem error even though its code looks like a domain code', () => {
    for (const code of ['ENOENT', 'EACCES', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'MODULE_NOT_FOUND', 'ERR_ASSERTION']) {
      const err = Object.assign(new Error(`${code}: no such file or directory, open '/srv/app/secrets.json'`), { code });
      expect(safeMessage(err, 'Request failed')).toBe('Request failed');
    }
  });

  test('replaces an untyped Error, which is a bug rather than a message', () => {
    expect(safeMessage(new Error("Cannot read properties of undefined (reading 'firmId')"), 'Request failed')).toBe('Request failed');
  });

  test('classifies codes', () => {
    expect(isDomainCode('INSUFFICIENT_STOCK')).toBe(true);
    expect(isDomainCode('BATCH_RECALL_HOLD')).toBe(true);
    expect(isDomainCode('ENOENT')).toBe(false);
    expect(isDomainCode('ERR_ASSERTION')).toBe(false);
    expect(isDomainCode(11000)).toBe(false);
    expect(isDomainCode(undefined)).toBe(false);
    expect(isDomainCode('')).toBe(false);
  });
});

describe('respondWithError', () => {
  const makeRes = () => {
    const res = { statusCode: 0, body: null };
    res.status = code => { res.statusCode = code; return res; };
    res.json = body => { res.body = body; return res; };
    res.headersSent = false;
    return res;
  };

  test('answers a coded domain error with 400 and its message', () => {
    const res = makeRes();
    respondWithError(res, Object.assign(new Error('Batch is on recall hold'), { code: 'BATCH_RECALL_HOLD' }), { requestId: 'r' });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('Batch is on recall hold');
    expect(res.body.code).toBe('BATCH_RECALL_HOLD');
  });

  test('answers an untyped error with 500, a fixed message and the request id', () => {
    const res = makeRes();
    respondWithError(res, new Error('connect ECONNREFUSED 10.0.0.5:27017'), { requestId: 'r-1', path: '/x', method: 'POST' });
    expect(res.statusCode).toBe(500);
    expect(res.body.error).toBe('Request failed');
    expect(res.body.requestId).toBe('r-1');
    expect(res.body.code).toBe('INTERNAL_ERROR');
  });
});
