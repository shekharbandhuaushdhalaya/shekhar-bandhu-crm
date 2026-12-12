const { BusinessError, respondWithError } = require('../utils/httpErrors');

function fakeRes() {
  const res = { statusCode: 200, body: null };
  res.status = code => { res.statusCode = code; return res; };
  res.json = body => { res.body = body; return res; };
  return res;
}

describe('respondWithError', () => {
  const req = { method: 'POST', originalUrl: '/api/test', user: { id: 'u1' } };

  test('sends a business error with its own status, message and code', () => {
    const res = fakeRes();
    respondWithError(res, new BusinessError('Challan already converted', { status: 409, code: 'ALREADY_CONVERTED' }), req);

    expect(res.statusCode).toBe(409);
    expect(res.body).toEqual({ error: 'Challan already converted', code: 'ALREADY_CONVERTED' });
  });

  test('keeps a mongoose validation failure as a 400 with the field message', () => {
    const res = fakeRes();
    const err = Object.assign(new Error('Customer validation failed: name: Path `name` is required.'), { name: 'ValidationError' });
    respondWithError(res, err, req);

    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.error).toContain('name');
  });

  test('turns a duplicate key into a 409 without echoing the index name', () => {
    const res = fakeRes();
    const err = Object.assign(new Error('E11000 duplicate key error collection: crm.customers index: gstin_1'), { code: 11000 });
    respondWithError(res, err, req);

    expect(res.statusCode).toBe(409);
    expect(res.body.code).toBe('DUPLICATE_KEY');
    expect(res.body.error).not.toContain('crm.customers');
  });

  test('reports an unexpected failure as a 500 without leaking its message', () => {
    const res = fakeRes();
    const err = new Error('connect ECONNREFUSED 10.0.0.5:27017');
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});

    respondWithError(res, err, req, { message: 'Unable to save customer' });

    expect(res.statusCode).toBe(500);
    expect(res.body.error).toBe('Unable to save customer');
    expect(JSON.stringify(res.body)).not.toContain('27017');
    spy.mockRestore();
  });
});
