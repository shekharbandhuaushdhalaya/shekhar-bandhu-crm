const schemas = require('../validation/schemas');

describe('Product schema', () => {
  test('accepts valid product', () => {
    const r = schemas.productSchema.safeParse({
      name: 'Test Product',
      sku: 'TEST-001',
      price: 100,
    });
    expect(r.success).toBe(true);
    expect(r.data.name).toBe('Test Product');
  });

  test('rejects missing name', () => {
    const r = schemas.productSchema.safeParse({ sku: 'TEST-001' });
    expect(r.success).toBe(false);
  });

  test('applies defaults', () => {
    const r = schemas.productSchema.safeParse({
      name: 'Test',
      sku: 'TEST-001',
    });
    expect(r.success).toBe(true);
    expect(r.data.price).toBe(0);
    expect(r.data.category).toBe('General');
  });
});

describe('Customer schema', () => {
  test('accepts valid customer', () => {
    const r = schemas.customerSchema.safeParse({ name: 'Test Customer' });
    expect(r.success).toBe(true);
  });

  test('rejects empty name', () => {
    const r = schemas.customerSchema.safeParse({ name: '' });
    expect(r.success).toBe(false);
  });

  test('accepts cash_ledger', () => {
    const r = schemas.customerSchema.safeParse({
      name: 'Cash Customer',
      recordTracking: 'cash_ledger',
    });
    expect(r.success).toBe(true);
  });

  test('rejects invalid recordTracking', () => {
    const r = schemas.customerSchema.safeParse({
      name: 'Bad',
      recordTracking: 'invalid',
    });
    expect(r.success).toBe(false);
  });
});

describe('Invoice schema', () => {
  test('accepts sale invoice', () => {
    const r = schemas.invoiceSchema.safeParse({
      type: 'sale',
      items: [],
    });
    expect(r.success).toBe(true);
  });

  test('accepts new fields (cartageAmount, QR, etc.)', () => {
    const r = schemas.invoiceSchema.safeParse({
      type: 'sale',
      cartageAmount: 50,
      subTotal: 1000,
      grandTotal: 1180,
      partyGstin: '09ABCDE1234F1Z5',
      qrCode: 'upi://pay?pa=test@upi',
    });
    expect(r.success).toBe(true);
  });
});

describe('Order schema', () => {
  test('accepts valid order', () => {
    const r = schemas.orderSchema.safeParse({
      name: 'John Doe',
      email: 'john@example.com',
      phone: '9999999999',
      shippingAddress: '123 Main St',
      items: [{ productId: '507f1f77bcf86cd799439011', name: 'Item', qty: 1, price: 100 }],
      totalAmount: 100,
    });
    expect(r.success).toBe(true);
  });

  test('rejects missing email', () => {
    const r = schemas.orderSchema.safeParse({
      name: 'John',
      phone: '9999999999',
      shippingAddress: 'addr',
      items: [{ productId: '507f1f77bcf86cd799439011', name: 'Item', qty: 1, price: 100 }],
      totalAmount: 100,
    });
    expect(r.success).toBe(false);
  });
});

describe('StockMovement schema', () => {
  test('accepts with items', () => {
    const r = schemas.stockMovementSchema.safeParse({
      direction: 'out',
      type: 'sale',
      items: [{ productName: 'Test', qty: 10 }],
    });
    expect(r.success).toBe(true);
  });

  test('accepts damage type and new fields (billingMode, damageReason)', () => {
    const r = schemas.stockMovementSchema.safeParse({
      direction: 'out',
      type: 'damage',
      billingMode: 'cash',
      damageReason: 'Expired stock',
      items: [{ productName: 'Test', qty: 10 }],
    });
    expect(r.success).toBe(true);
    expect(r.data.type).toBe('damage');
    expect(r.data.billingMode).toBe('cash');
    expect(r.data.damageReason).toBe('Expired stock');
  });

  test('accepts empty/null objectIds and transforms them to undefined', () => {
    const r = schemas.stockMovementSchema.safeParse({
      direction: 'out',
      type: 'order',
      partyId: '',
      warehouseId: null,
      items: [{ productName: 'Test', qty: 10 }],
    });
    expect(r.success).toBe(true);
    expect(r.data.partyId).toBeUndefined();
    expect(r.data.warehouseId).toBeUndefined();
  });

  test('rejects empty items', () => {
    const r = schemas.stockMovementSchema.safeParse({
      direction: 'in',
      type: 'purchase',
      items: [],
    });
    expect(r.success).toBe(false);
  });
});

describe('validate middleware rejects bad data', () => {
  test('returns 400 on invalid body', async () => {
    const { validate } = require('../middleware/validate');
    const schema = schemas.productSchema;

    const req = { body: { name: '' } };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const next = jest.fn();

    await validate(schema)(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'Validation failed' })
    );
    expect(next).not.toHaveBeenCalled();
  });

  test('calls next on valid body', async () => {
    const { validate } = require('../middleware/validate');
    const schema = schemas.productSchema;

    const req = { body: { name: 'Test', sku: 'T-1' } };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn();

    await validate(schema)(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(req.body.price).toBe(0); // default applied
  });
});

describe('validate middleware partial updates', () => {
  const { validate } = require('../middleware/validate');
  const schema = schemas.productSchema;

  test.each(['PUT', 'PATCH'])('does not apply schema defaults to omitted fields on %s', async method => {
    const req = { method, body: { name: 'Renamed Product' } };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn();

    await validate(schema)(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(req.body).toEqual({ name: 'Renamed Product' });
    expect(req.body).not.toHaveProperty('price');
    expect(req.body).not.toHaveProperty('category');
  });

  test('keeps explicitly supplied values on partial updates', async () => {
    const req = { method: 'PATCH', body: { name: 'Updated Product', price: 25 } };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn();

    await validate(schema)(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(req.body).toEqual({ name: 'Updated Product', price: 25 });
  });

  test('continues applying defaults on create requests', async () => {
    const req = { method: 'POST', body: { name: 'New Product', sku: 'NEW-1' } };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn();

    await validate(schema)(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(req.body.price).toBe(0);
    expect(req.body.category).toBe('General');
  });

  test('exposes the parsed payload as validatedBody so a handler can forward it', async () => {
    const req = { method: 'POST', body: { name: 'New Product', sku: 'NEW-1', injected: 'field' } };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn();

    await validate(schema)(req, res, next);

    // A handler that spreads a whole payload into a model reads this, so the
    // mass-assignment ratchet can tell a parsed spread from an unparsed one.
    expect(req.validatedBody).toBe(req.body);
    expect(req.validatedBody).not.toHaveProperty('injected');
  });
});
