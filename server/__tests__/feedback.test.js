const router = require('../routes/system/feedback');
const Feedback = require('../models/Feedback');
const { logAction } = require('../utils/auditLogger');

jest.mock('../models/Feedback', () => ({
  create: jest.fn(),
  find: jest.fn(),
  findById: jest.fn(),
}));
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn() }));

const handlerFor = (path, method) => {
  const route = router.stack.find((layer) => layer.route?.path === path && layer.route.methods[method]);
  return route.route.stack[0].handle;
};

const makeRes = () => {
  const res = { statusCode: 200, body: undefined };
  res.status = jest.fn((code) => { res.statusCode = code; return res; });
  res.json = jest.fn((body) => { res.body = body; return res; });
  return res;
};

const staff = { id: '64b000000000000000000001', name: 'Asha', role: 'staff', email: 'asha@example.com' };
const admin = { id: '64b000000000000000000002', name: 'Ravi', role: 'admin', email: 'ravi@example.com' };

afterEach(() => jest.clearAllMocks());

describe('POST /api/feedback', () => {
  const post = handlerFor('/', 'post');

  test('a message too short to act on is refused before anything is written', async () => {
    const res = makeRes();
    await post({ user: staff, body: { screen: '/parties/customers', category: 'bug', message: 'broken' } }, res);

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toMatch(/at least 10 characters/);
    expect(Feedback.create).not.toHaveBeenCalled();
  });

  test('an unknown category is refused', async () => {
    const res = makeRes();
    await post({ user: staff, body: { screen: '/sales', category: 'rant', message: 'The totals are wrong again' } }, res);

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toMatch(/Invalid option|category/i);
    expect(Feedback.create).not.toHaveBeenCalled();
  });

  test('a report without a screen is refused', async () => {
    const res = makeRes();
    await post({ user: staff, body: { category: 'bug', message: 'The totals are wrong again' } }, res);

    expect(res.statusCode).toBe(400);
    expect(res.body.fields.screen.length).toBeGreaterThan(0);
    expect(Feedback.create).not.toHaveBeenCalled();
  });

  test('the report carries who wrote it and where they were', async () => {
    Feedback.create.mockImplementation(async (doc) => ({ _id: 'f1', ...doc }));
    const res = makeRes();
    await post({ user: staff, body: { screen: '/parties/customers', category: 'bug', message: '  The ledger total is short by one invoice.  ' } }, res);

    expect(Feedback.create).toHaveBeenCalledWith({
      userId: staff.id,
      userName: 'Asha',
      role: 'staff',
      screen: '/parties/customers',
      category: 'bug',
      severity: 'medium',
      message: 'The ledger total is short by one invoice.',
    });
    expect(res.statusCode).toBe(201);
    expect(res.body._id).toBe('f1');
  });
});

describe('GET /api/feedback', () => {
  const get = handlerFor('/', 'get');

  const list = (items) => ({
    sort: () => ({ limit: () => ({ lean: async () => items }) }),
  });

  test('a staff member reads only their own reports', async () => {
    Feedback.find.mockReturnValue(list([{ _id: 'f1' }]));
    const res = makeRes();
    await get({ user: staff, query: {} }, res);

    expect(Feedback.find).toHaveBeenCalledWith({ userId: staff.id });
    expect(res.body).toEqual({ items: [{ _id: 'f1' }], total: 1 });
  });

  test('a staff member cannot ask for every report', async () => {
    const res = makeRes();
    await get({ user: staff, query: { scope: 'all' } }, res);

    expect(res.statusCode).toBe(403);
    expect(Feedback.find).not.toHaveBeenCalled();
  });

  test('an admin asking for scope=all reads every report', async () => {
    Feedback.find.mockReturnValue(list([]));
    const res = makeRes();
    await get({ user: admin, query: { scope: 'all' } }, res);

    expect(Feedback.find).toHaveBeenCalledWith({});
    expect(res.body).toEqual({ items: [], total: 0 });
  });
});

describe('PATCH /api/feedback/:id', () => {
  const patch = handlerFor('/:id', 'patch');

  test('a staff member cannot change a report', async () => {
    const res = makeRes();
    await patch({ user: staff, params: { id: 'f1' }, body: { status: 'closed' } }, res);

    expect(res.statusCode).toBe(403);
    expect(Feedback.findById).not.toHaveBeenCalled();
  });

  test('an admin closes a report with a reply, and the change is audited', async () => {
    const doc = { _id: 'f1', status: 'open', save: jest.fn().mockResolvedValue(undefined) };
    Feedback.findById.mockResolvedValue(doc);
    const res = makeRes();

    await patch({ user: admin, params: { id: 'f1' }, body: { status: 'resolved', reply: 'Fixed in today build.' } }, res);

    expect(doc.status).toBe('resolved');
    expect(doc.reply).toBe('Fixed in today build.');
    expect(doc.handledBy).toBe('Ravi');
    expect(doc.handledAt).toBeInstanceOf(Date);
    expect(doc.save).toHaveBeenCalled();
    expect(logAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'FEEDBACK_UPDATED' }));
    expect(res.body.status).toBe('resolved');
  });

  test('an unknown status is refused', async () => {
    const res = makeRes();
    await patch({ user: admin, params: { id: 'f1' }, body: { status: 'done' } }, res);

    expect(res.statusCode).toBe(400);
    expect(Feedback.findById).not.toHaveBeenCalled();
  });

  test('a missing report is a 404, not a crash', async () => {
    Feedback.findById.mockResolvedValue(null);
    const res = makeRes();
    await patch({ user: admin, params: { id: 'nope' }, body: { status: 'closed' } }, res);

    expect(res.statusCode).toBe(404);
  });
});
