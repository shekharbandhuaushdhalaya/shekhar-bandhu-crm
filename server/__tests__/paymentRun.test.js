process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-payment-run-jwt-secret-123456789';
// These tests exercise the endpoints themselves; the flag that guards the mount is
// tested in the last block of this file.
process.env.PAYMENT_RUN_ENABLED = 'true';

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const { runWithTenant } = require('../utils/tenantContext');
const { clearPermissionCache } = require('../middleware/authorize');

const Firm = require('../models/Firm');
const Vendor = require('../models/Vendor');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const PaymentRun = require('../models/PaymentRun');

const paymentRunsRouter = require('../routes/finance/paymentRuns');

const MAKER_ID = '507f1f77bcf86cd799439011';
const CHECKER_ID = '507f1f77bcf86cd799439012';

let replSet;
let app;
let firm;
let vendorA;
let vendorB;

function buildApp() {
  const instance = express();
  instance.use(express.json());
  instance.use((req, res, next) => {
    const firmId = req.headers['x-test-firm'];
    if (!firmId) return res.status(401).json({ error: 'x-test-firm header is required' });
    const role = req.headers['x-test-role'] || 'admin';
    const id = req.headers['x-test-user'] || MAKER_ID;
    req.user = { id, name: id === CHECKER_ID ? 'Finance Reviewer' : 'Finance Maker', role, firmRole: role, firmId, canAccessCash: true };
    return runWithTenant({ firmId, userId: id }, next);
  });
  instance.use('/api/payment-runs', paymentRunsRouter);
  return instance;
}

function asFirm(firmId, work) {
  return runWithTenant({ firmId: String(firmId), userId: MAKER_ID }, work);
}

async function bill(vendor, { invoiceNo, amount, amountPaid = 0, dueDate, mode = 'regular', isFinalized = true, status = 'unpaid' }) {
  return Invoice.create({
    type: 'purchase',
    invoiceNo,
    supplierName: vendor.company || vendor.name,
    vendorId: vendor._id,
    amount,
    amountPaid,
    dueDate: new Date(dueDate),
    date: new Date('2026-01-01'),
    mode,
    isFinalized,
    status,
  });
}

function createRun(body = {}, user = MAKER_ID) {
  return request(app)
    .post('/api/payment-runs')
    .set('x-test-firm', String(firm._id))
    .set('x-test-user', user)
    .send({ dueOnOrBefore: '2026-03-31', ...body });
}

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replSet.getUri());
  app = buildApp();
}, 90000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

beforeEach(async () => {
  await mongoose.connection.dropDatabase();
  await Invoice.syncIndexes();
  await PaymentRun.syncIndexes();
  clearPermissionCache();

  firm = await Firm.create({ name: 'Shekhar Bandhu', active: true });
  await asFirm(firm._id, async () => {
    vendorA = await Vendor.create({ name: 'Herb Traders', company: 'Herb Traders', regularBalance: 5000, cashBalance: 1000 });
    vendorB = await Vendor.create({ name: 'Packwell', company: 'Packwell', regularBalance: 3000, cashBalance: 0 });
  });
});

describe('building a run', () => {
  test('selects what is due, and only what is due', async () => {
    await asFirm(firm._id, async () => {
      await bill(vendorA, { invoiceNo: 'A-DUE', amount: 1000, dueDate: '2026-03-01' });
      await bill(vendorA, { invoiceNo: 'A-LATER', amount: 2000, dueDate: '2026-04-30' });
      await bill(vendorA, { invoiceNo: 'A-DRAFT', amount: 500, dueDate: '2026-03-02', isFinalized: false });
      await bill(vendorA, { invoiceNo: 'A-PAID', amount: 400, amountPaid: 400, dueDate: '2026-03-03' });
      await bill(vendorA, { invoiceNo: 'A-PART', amount: 700, amountPaid: 200, dueDate: '2026-03-04' });
      await bill(vendorB, { invoiceNo: 'B-DUE', amount: 900, dueDate: '2026-02-20' });
    });

    const response = await createRun();

    expect(response.status).toBe(201);
    const { run } = response.body;
    expect(run.status).toBe('draft');
    expect(run.runNo).toMatch(/^PAYRUN-\d{4}$/);
    expect(run.lines.map(line => line.invoiceNo)).toEqual(['B-DUE', 'A-DUE', 'A-PART']);
    expect(run.lines.find(line => line.invoiceNo === 'A-PART').amount).toBe(500);
    expect(run.totals).toMatchObject({ amount: 2400, invoices: 3, vendors: 2 });
  });

  test('counts how overdue each bill is, on the day the run is built', async () => {
    await asFirm(firm._id, () => bill(vendorA, { invoiceNo: 'LATE', amount: 100, dueDate: '2026-03-01' }));

    const response = await createRun({ asOfDate: '2026-03-11' });

    expect(response.body.run.lines[0].overdueDays).toBe(10);
  });

  test('a cash run never picks up a regular bill', async () => {
    await asFirm(firm._id, async () => {
      await bill(vendorA, { invoiceNo: 'REG', amount: 100, dueDate: '2026-03-01' });
      await bill(vendorA, { invoiceNo: 'CASH', amount: 250, dueDate: '2026-03-01', mode: 'cash' });
    });

    const cash = await createRun({ mode: 'cash' });
    expect(cash.body.run.lines.map(line => line.invoiceNo)).toEqual(['CASH']);

    const regular = await createRun({ dueOnOrBefore: '2026-03-31' });
    expect(regular.body.run.lines.map(line => line.invoiceNo)).toEqual(['REG']);
  });

  test('a draft holds its bills, and the next run reports what it could not take', async () => {
    await asFirm(firm._id, async () => {
      await bill(vendorA, { invoiceNo: 'HELD', amount: 100, dueDate: '2026-03-01' });
      await bill(vendorA, { invoiceNo: 'FREE', amount: 200, dueDate: '2026-03-02' });
    });

    const first = await createRun();
    expect(first.body.run.lines).toHaveLength(2);
    expect(first.body.skippedClaimed).toBe(0);

    // A bill that arrives after the run was built is still free to be paid.
    await asFirm(firm._id, () => bill(vendorA, { invoiceNo: 'NEW', amount: 300, dueDate: '2026-03-03' }));

    const second = await createRun();
    expect(second.status).toBe(201);
    expect(second.body.run.lines.map(line => line.invoiceNo)).toEqual(['NEW']);
    expect(second.body.skippedClaimed).toBe(2);

    const third = await createRun();
    expect(third.status).toBe(400);
    expect(third.body.error).toContain('already held by another open run');
  });

  test('refuses to build an empty run, and says which reason applies', async () => {
    await asFirm(firm._id, () => bill(vendorA, { invoiceNo: 'FUTURE', amount: 100, dueDate: '2026-12-01' }));

    const nothingDue = await createRun();
    expect(nothingDue.status).toBe(400);
    expect(nothingDue.body.code).toBe('PAYMENT_RUN_EMPTY');
    expect(nothingDue.body.error).toContain('due on or before that date');

    await asFirm(firm._id, async () => {
      await bill(vendorA, { invoiceNo: 'DUE-NOW', amount: 100, dueDate: '2026-03-01' });
    });
    await createRun();

    const allHeld = await createRun();
    expect(allHeld.status).toBe(400);
    expect(allHeld.body.error).toContain('already held by another open run');
  });
});

describe('approval', () => {
  test('the person who built the run cannot approve it', async () => {
    await asFirm(firm._id, () => bill(vendorA, { invoiceNo: 'MK', amount: 100, dueDate: '2026-03-01' }));
    const { body } = await createRun();

    const selfApproval = await request(app)
      .patch(`/api/payment-runs/${body.run._id}/approve`)
      .set('x-test-firm', String(firm._id))
      .set('x-test-user', MAKER_ID)
      .send({});

    expect(selfApproval.status).toBe(400);
    expect(selfApproval.body.code).toBe('PAYMENT_RUN_MAKER_CHECKER_REQUIRED');
  });

  test('a second person approves, and the run records who', async () => {
    await asFirm(firm._id, () => bill(vendorA, { invoiceNo: 'MK2', amount: 100, dueDate: '2026-03-01' }));
    const { body } = await createRun();

    const approval = await request(app)
      .patch(`/api/payment-runs/${body.run._id}/approve`)
      .set('x-test-firm', String(firm._id))
      .set('x-test-user', CHECKER_ID)
      .send({});

    expect(approval.status).toBe(200);
    expect(approval.body.status).toBe('approved');
    expect(approval.body.approvedByName).toBe('Finance Reviewer');
    expect(approval.body.approvedAt).toBeTruthy();
  });

  test('a run that has not been approved cannot be paid', async () => {
    await asFirm(firm._id, () => bill(vendorA, { invoiceNo: 'NA', amount: 100, dueDate: '2026-03-01' }));
    const { body } = await createRun();

    const posting = await request(app)
      .post(`/api/payment-runs/${body.run._id}/post`)
      .set('x-test-firm', String(firm._id))
      .set('x-test-user', CHECKER_ID)
      .send({});

    expect(posting.status).toBe(400);
    expect(posting.body.code).toBe('PAYMENT_RUN_NOT_APPROVED');
    expect(posting.body.error).toContain('second approver');
  });
});

describe('paying', () => {
  async function approvedRun() {
    await asFirm(firm._id, async () => {
      await bill(vendorA, { invoiceNo: 'A-1', amount: 1000, dueDate: '2026-03-01' });
      await bill(vendorA, { invoiceNo: 'A-2', amount: 500, dueDate: '2026-03-05' });
      await bill(vendorB, { invoiceNo: 'B-1', amount: 900, dueDate: '2026-03-10' });
    });
    const created = await createRun();
    const runId = created.body.run._id;
    await request(app)
      .patch(`/api/payment-runs/${runId}/approve`)
      .set('x-test-firm', String(firm._id))
      .set('x-test-user', CHECKER_ID)
      .send({});
    return runId;
  }

  test('makes one payment per vendor, settles every bill and moves the vendor balance', async () => {
    const runId = await approvedRun();

    const posting = await request(app)
      .post(`/api/payment-runs/${runId}/post`)
      .set('x-test-firm', String(firm._id))
      .set('x-test-user', CHECKER_ID)
      .send({});

    expect(posting.status).toBe(200);
    expect(posting.body.status).toBe('posted');
    expect(posting.body.paymentIds).toHaveLength(2);

    const payments = await asFirm(firm._id, () => Payment.find({ type: 'make' }).lean());
    expect(payments).toHaveLength(2);
    const toA = payments.find(payment => String(payment.partyId) === String(vendorA._id));
    expect(toA.amount).toBe(1500);
    expect(toA.allocations.map(a => a.invoiceNo)).toEqual(['A-1', 'A-2']);
    expect(toA.referenceNo).toBe(posting.body.runNo);

    const invoices = await asFirm(firm._id, () => Invoice.find({ type: 'purchase' }).lean());
    for (const invoice of invoices) {
      expect(invoice.amountPaid).toBe(invoice.amount);
      expect(invoice.status).toBe('paid');
    }

    const vendorAfter = await asFirm(firm._id, () => Vendor.findById(vendorA._id).lean());
    expect(vendorAfter.regularBalance).toBe(3500);
  });

  test('pays a run once, and refuses the second attempt', async () => {
    const runId = await approvedRun();

    const first = await request(app)
      .post(`/api/payment-runs/${runId}/post`)
      .set('x-test-firm', String(firm._id))
      .set('x-test-user', CHECKER_ID)
      .send({});
    expect(first.status).toBe(200);

    const second = await request(app)
      .post(`/api/payment-runs/${runId}/post`)
      .set('x-test-firm', String(firm._id))
      .set('x-test-user', CHECKER_ID)
      .send({});

    expect(second.status).toBe(400);
    expect(second.body.code).toBe('PAYMENT_RUN_ALREADY_POSTED');

    const payments = await asFirm(firm._id, () => Payment.find({ type: 'make' }).lean());
    expect(payments).toHaveLength(2);
  });

  test('refuses a bill somebody paid by another route after the run was approved', async () => {
    const runId = await approvedRun();
    const target = await asFirm(firm._id, () => Invoice.findOne({ invoiceNo: 'A-1' }));
    await asFirm(firm._id, async () => {
      target.amountPaid = target.amount;
      target.status = 'paid';
      await target.save();
    });

    const posting = await request(app)
      .post(`/api/payment-runs/${runId}/post`)
      .set('x-test-firm', String(firm._id))
      .set('x-test-user', CHECKER_ID)
      .send({});

    expect(posting.status).toBe(400);
    expect(posting.body.error).toContain('A-1');

    // The transaction rolled back: the other vendor's payment was not left behind.
    const payments = await asFirm(firm._id, () => Payment.find({}).lean());
    expect(payments).toHaveLength(0);
  });
});

describe('the advice', () => {
  test('groups the bills by vendor with a subtotal each', async () => {
    await asFirm(firm._id, async () => {
      await bill(vendorA, { invoiceNo: 'A-1', amount: 1000, dueDate: '2026-03-01' });
      await bill(vendorA, { invoiceNo: 'A-2', amount: 500, dueDate: '2026-03-05' });
      await bill(vendorB, { invoiceNo: 'B-1', amount: 900, dueDate: '2026-03-10' });
    });
    const { body } = await createRun();

    const advice = await request(app)
      .get(`/api/payment-runs/${body.run._id}/advice`)
      .set('x-test-firm', String(firm._id));

    expect(advice.status).toBe(200);
    expect(advice.body.vendors).toHaveLength(2);
    const herb = advice.body.vendors.find(vendor => vendor.vendorName === 'Herb Traders');
    expect(herb.amount).toBe(1500);
    expect(herb.lines.map(line => line.invoiceNo)).toEqual(['A-1', 'A-2']);
    expect(advice.body.totals.amount).toBe(2400);
  });
});

describe('cancelling', () => {
  test('releases the bills so the next run can pick them up', async () => {
    await asFirm(firm._id, () => bill(vendorA, { invoiceNo: 'REL', amount: 100, dueDate: '2026-03-01' }));
    const first = await createRun();

    const cancelled = await request(app)
      .delete(`/api/payment-runs/${first.body.run._id}`)
      .set('x-test-firm', String(firm._id))
      .set('x-test-user', MAKER_ID)
      .send({ reason: 'Wrong cutoff date' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('cancelled');
    expect(cancelled.body.cancelledReason).toBe('Wrong cutoff date');

    const second = await createRun();
    expect(second.status).toBe(201);
    expect(second.body.run.lines.map(line => line.invoiceNo)).toEqual(['REL']);
  });

  test('refuses to cancel a run that has already been paid', async () => {
    await asFirm(firm._id, () => bill(vendorA, { invoiceNo: 'PAID', amount: 100, dueDate: '2026-03-01' }));
    const created = await createRun();
    const runId = created.body.run._id;
    await request(app)
      .patch(`/api/payment-runs/${runId}/approve`)
      .set('x-test-firm', String(firm._id))
      .set('x-test-user', CHECKER_ID)
      .send({});
    await request(app)
      .post(`/api/payment-runs/${runId}/post`)
      .set('x-test-firm', String(firm._id))
      .set('x-test-user', CHECKER_ID)
      .send({});

    const cancelled = await request(app)
      .delete(`/api/payment-runs/${runId}`)
      .set('x-test-firm', String(firm._id))
      .set('x-test-user', MAKER_ID)
      .send({ reason: 'Too late' });

    expect(cancelled.status).toBe(400);
    expect(cancelled.body.code).toBe('PAYMENT_RUN_ALREADY_POSTED');
  });
});

describe('PAYMENT_RUN_ENABLED', () => {
  const FLAG = 'PAYMENT_RUN_ENABLED';
  const DISABLED = { error: 'Payment runs are switched off', code: 'PAYMENT_RUN_DISABLED' };

  afterEach(() => { process.env[FLAG] = 'true'; });

  function withFlag(value, work) {
    if (value === undefined) delete process.env[FLAG];
    else process.env[FLAG] = value;
    return work();
  }

  test('is off when the variable is absent', async () => {
    await withFlag(undefined, async () => {
      const res = await request(app).get('/api/payment-runs').set('x-test-firm', String(firm._id));
      expect(res.status).toBe(404);
      expect(res.body).toEqual(DISABLED);
    });
  });

  test('is off when the variable is empty', async () => {
    await withFlag('', async () => {
      const res = await request(app).get('/api/payment-runs').set('x-test-firm', String(firm._id));
      expect(res.status).toBe(404);
      expect(res.body).toEqual(DISABLED);
    });
  });

  test('is off for a value that is not true', async () => {
    await withFlag('garbage', async () => {
      const res = await createRun();
      expect(res.status).toBe(404);
      expect(res.body).toEqual(DISABLED);
    });
  });

  test('is off for "false"', async () => {
    await withFlag('false', async () => {
      const res = await request(app).get('/api/payment-runs').set('x-test-firm', String(firm._id));
      expect(res.status).toBe(404);
      expect(res.body).toEqual(DISABLED);
    });
  });

  test('covers the advice and the approval as well', async () => {
    await withFlag(undefined, async () => {
      const advice = await request(app)
        .get('/api/payment-runs/507f1f77bcf86cd799439013/advice')
        .set('x-test-firm', String(firm._id));
      expect(advice.status).toBe(404);
      expect(advice.body).toEqual(DISABLED);

      const approval = await request(app)
        .patch('/api/payment-runs/507f1f77bcf86cd799439013/approve')
        .set('x-test-firm', String(firm._id))
        .send({});
      expect(approval.status).toBe(404);
      expect(approval.body).toEqual(DISABLED);
    });
  });

  test('is on when the variable is exactly true', async () => {
    await withFlag('true', async () => {
      const res = await request(app).get('/api/payment-runs').set('x-test-firm', String(firm._id));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ runs: [] });
    });
  });
});
