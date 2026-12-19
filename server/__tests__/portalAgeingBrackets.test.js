const express = require('express');
const request = require('supertest');

jest.mock('../models/Invoice');
jest.mock('../models/Order');
jest.mock('../models/Dispatch');
jest.mock('../models/Challan');
jest.mock('../models/Complaint');
jest.mock('../models/DeviationCapa');
jest.mock('../models/SalesReturn');
jest.mock('../models/Recall');
jest.mock('../models/RetentionSample');
jest.mock('../models/BatchProduction');
jest.mock('../models/InventoryEntry');
jest.mock('../models/RolePermission');
jest.mock('../models/SystemSettings');
jest.mock('../middleware/authenticatePortalCustomer', () => ({
  authenticatePortalCustomer: (req, res, next) => {
    req.customer = req.customer || { _id: 'cust_999', name: 'Sharma Pharmacy', phone: '9876543210' };
    next();
  }
}));
jest.mock('../utils/withTransaction', () => ({ withTransaction: jest.fn(async callback => callback({})) }));
jest.mock('../utils/documentCounter', () => ({ generateAtomicDocumentNumber: jest.fn().mockResolvedValue('X/1') }));
jest.mock('../utils/whatsappService', () => ({
  safeEscapeRegex: value => String(value || ''),
  sendWhatsAppNotification: jest.fn().mockResolvedValue({ success: true })
}));
jest.mock('../services/smsFallbackService', () => ({
  sendMultiChannelNotification: jest.fn().mockResolvedValue({ success: true })
}));

const Invoice = require('../models/Invoice');
const portalRouter = require('../routes/portal/portal');

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = days => new Date(Date.now() - days * DAY);

// The portal used to report a not-yet-due invoice under "current", alongside
// invoices that were genuinely overdue. The two headings now mean what they say,
// and they come from the same helper the finance report uses.
describe('portal receivables ageing', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use('/api/portal', portalRouter);
  });

  const stub = invoices => {
    Invoice.find.mockReturnValue({ lean: jest.fn().mockResolvedValue(invoices) });
  };

  const invoice = (overrides = {}) => ({
    _id: 'inv-1',
    invoiceNo: 'INV/1',
    amount: 1000,
    amountPaid: 0,
    date: daysAgo(40),
    dueDate: daysAgo(40),
    ...overrides,
  });

  beforeEach(() => jest.clearAllMocks());

  test('an invoice that is not yet due is reported as not due, not as current', async () => {
    stub([invoice({ dueDate: daysAgo(-7) })]);

    const response = await request(app).get('/api/portal/receivables-ageing');

    expect(response.status).toBe(200);
    expect(response.body.brackets.notDue).toBe(1000);
    expect(response.body.brackets.current).toBe(0);
    expect(response.body.invoices[0].bracket).toBe('notDue');
    expect(response.body.invoices[0].daysOverdue).toBe(0);
  });

  test('each bracket holds the invoice whose due date puts it there', async () => {
    stub([
      invoice({ _id: 'a', invoiceNo: 'A', dueDate: daysAgo(10) }),
      invoice({ _id: 'b', invoiceNo: 'B', dueDate: daysAgo(45) }),
      invoice({ _id: 'c', invoiceNo: 'C', dueDate: daysAgo(75) }),
      invoice({ _id: 'd', invoiceNo: 'D', dueDate: daysAgo(200) }),
    ]);

    const response = await request(app).get('/api/portal/receivables-ageing');
    const { brackets, invoices } = response.body;

    expect(brackets).toEqual({ notDue: 0, current: 1000, days31To60: 1000, days61To90: 1000, days90Plus: 1000 });
    expect(invoices.map(row => row.bracket)).toEqual(['current', 'days31To60', 'days61To90', 'days90Plus']);
  });

  test('the total is the sum of the brackets, part payments included', async () => {
    stub([
      invoice({ _id: 'a', amount: 1000, amountPaid: 400, dueDate: daysAgo(-3) }),
      invoice({ _id: 'b', amount: 500, amountPaid: 0, dueDate: daysAgo(120) }),
    ]);

    const response = await request(app).get('/api/portal/receivables-ageing');

    expect(response.body.totalOutstanding).toBe(1100);
    expect(response.body.brackets.notDue).toBe(600);
    expect(response.body.brackets.days90Plus).toBe(500);
    expect(response.body.invoices[0].balanceDue).toBe(600);
  });
});
