const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const User = require('../models/User');
const Invoice = require('../models/Invoice');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Firm = require('../models/Firm');
const UserFirm = require('../models/UserFirm');
const { sendDailyDigest } = require('../utils/digestScheduler');
const { sendWhatsAppNotification } = require('../utils/whatsappService');

jest.mock('../utils/whatsappService', () => ({
  sendWhatsAppNotification: jest.fn().mockResolvedValue({ success: true, messageId: 'MSG-MOCK-123' })
}));

let mongoServer;

// The hooks below do real database work (create a memory server, then clear it before
// every test). On a loaded CI runner that exceeds Jest's 5s default hook budget and the
// suite fails as a timeout with no assertion involved, which is how these two suites
// came to look flaky. The work is bounded, so the budget is what changes.
jest.setTimeout(30000);

describe('Task 1 — Daily Executive Digest Scheduler Suite', () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  }, 30000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await User.deleteMany({});
    await Invoice.deleteMany({});
    await Order.deleteMany({});
    await Product.deleteMany({});
    await UserFirm.deleteMany({});
    await Firm.deleteMany({});
    jest.clearAllMocks();
  });

  it('fetches admin/owner users with phone and dispatches formatted WhatsApp digest', async () => {
    // Each digest is dispatched per active firm using active firm memberships.
    const firm = await Firm.create({ name: 'Digest Test Firm' });

    // 1. Seed admin user with phone number
    const adminUser = await User.create({
      name: 'Admin User',
      email: 'admin@shekharbandhu.com',
      password: 'Password123!',
      role: 'admin',
      firmId: firm._id,
      phone: '+919876543210'
    });
    await UserFirm.create({ userId: adminUser._id, firmId: firm._id, role: 'admin', active: true });

    // Seed agent user (should NOT receive digest)
    await User.create({
      name: 'Agent User',
      email: 'agent@shekharbandhu.com',
      password: 'Password123!',
      role: 'agent',
      phone: '+919999999999'
    });

    // 2. Seed invoice & order data
    await Invoice.create({
      invoiceNo: 'VP/26-27/101',
      type: 'sale',
      isFinalized: true,
      amount: 15000,
      nettTotal: 15000,
      customerName: 'Test Ayurveda Pharmacy',
      firmId: firm._id,
      date: new Date()
    });

    await Order.create({
      name: 'Test Customer',
      email: 'test@pharmacy.com',
      phone: '+919876543210',
      shippingAddress: 'Varanasi, UP',
      totalAmount: 5000,
      firmId: firm._id,
      status: 'pending'
    });

    await Product.create({
      name: 'Ashwagandha Churna',
      sku: 'ASH-001',
      stockLevel: 5,
      firmId: firm._id,
      mrp: 200,
      rate: 150
    });

    // 3. Trigger sendDailyDigest()
    const results = await sendDailyDigest();
    expect(results).toHaveLength(1);
    const result = results[0];

    expect(result.sentCount).toBe(1);
    expect(sendWhatsAppNotification).toHaveBeenCalledTimes(1);
    expect(sendWhatsAppNotification).toHaveBeenCalledWith(
      '+919876543210',
      expect.stringContaining('Daily Executive Sales & Inventory Digest'),
      { purpose: 'service', partyType: 'User', source: 'digest' },
    );
    expect(result.failedCount).toBe(0);
    expect(result.digestText).toContain('Finalized invoice value (INR; before returns)');
    expect(result.digestText).toContain('15,000');
    expect(result.digestText).toContain('returns and credit notes are not deducted');
  });
  it('keeps invoice values separated by currency and does not report them as net sales', async () => {
    const firm = await Firm.create({ name: 'Multi Currency Digest Firm' });
    const admin = await User.create({
      name: 'Multi Currency Admin',
      email: 'multi-currency-admin@shekharbandhu.com',
      password: 'Password123!',
      role: 'admin',
      phone: '+919876543211'
    });
    await UserFirm.create({ userId: admin._id, firmId: firm._id, role: 'admin', active: true });
    await Invoice.create([
      { invoiceNo: 'MC/INR/1', type: 'sale', isFinalized: true, amount: 1000, currency: 'INR', firmId: firm._id, date: new Date() },
      { invoiceNo: 'MC/USD/1', type: 'sale', isFinalized: true, amount: 100, currency: 'USD', firmId: firm._id, date: new Date() }
    ]);

    const results = await sendDailyDigest();
    expect(results).toHaveLength(1);
    expect(results[0].digestText).toContain('Finalized invoice value (INR; before returns)');
    expect(results[0].digestText).toContain('Finalized invoice value (USD; before returns)');
    expect(results[0].digestText).not.toContain('Total Sales Revenue Today');
    expect(results[0].digestText).toContain('not net sales');
  });

  it('continues to later recipients and firms when a WhatsApp provider call fails', async () => {
    const firmA = await Firm.create({ name: 'Digest Failure Firm A' });
    const firmB = await Firm.create({ name: 'Digest Failure Firm B' });
    const admins = await User.create([
      { name: 'A Admin 1', email: 'a1@shekharbandhu.com', password: 'Password123!', role: 'admin', phone: '+919876543212' },
      { name: 'A Admin 2', email: 'a2@shekharbandhu.com', password: 'Password123!', role: 'admin', phone: '+919876543213' },
      { name: 'B Admin', email: 'b@shekharbandhu.com', password: 'Password123!', role: 'admin', phone: '+919876543214' }
    ]);
    await UserFirm.insertMany([
      { userId: admins[0]._id, firmId: firmA._id, role: 'admin', active: true },
      { userId: admins[1]._id, firmId: firmA._id, role: 'admin', active: true },
      { userId: admins[2]._id, firmId: firmB._id, role: 'admin', active: true }
    ]);
    sendWhatsAppNotification
      .mockRejectedValueOnce(new Error('simulated provider outage'))
      .mockResolvedValue({ success: true, messageId: 'MSG-OK' });

    const results = await sendDailyDigest();
    expect(results).toHaveLength(2);
    const firmAResult = results.find(result => result.recipients?.some(item => item.phone === '+919876543212'));
    const firmBResult = results.find(result => result.recipients?.some(item => item.phone === '+919876543214'));
    expect(firmAResult.failedCount).toBe(1);
    expect(firmAResult.sentCount).toBe(1);
    expect(firmAResult.recipients.some(item => item.status === 'failed')).toBe(true);
    expect(firmBResult.sentCount).toBe(1);
    expect(sendWhatsAppNotification).toHaveBeenCalledTimes(3);
  });

});
