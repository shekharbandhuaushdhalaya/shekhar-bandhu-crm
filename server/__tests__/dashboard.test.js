const request = require('supertest');
const express = require('express');
const dashboardRouter = require('../routes/analytics/dashboard');
const Contact = require('../models/Contact');
const Task = require('../models/Task');
const Order = require('../models/Order');
const ProductQuery = require('../models/ProductQuery');
const Activity = require('../models/Activity');
const Product = require('../models/Product');
const InventoryEntry = require('../models/InventoryEntry');
const Customer = require('../models/Customer');
const Vendor = require('../models/Vendor');
const Challan = require('../models/Challan');
const RolePermission = require('../models/RolePermission');

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  req.user = { id: 'test-user', role: 'admin', permissions: ['analytics:query'] };
  next();
});
app.use('/api/dashboard', dashboardRouter);

describe('Dashboard Analytics Aggregation API', () => {
  beforeEach(() => {
    jest.spyOn(RolePermission, 'getEffectivePermissions').mockResolvedValue({ permissions: ['*'] });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('GET /api/dashboard/stats returns accurate aggregated metrics via Mongoose aggregation', async () => {
    jest.spyOn(Contact, 'aggregate').mockResolvedValue([
      { _id: 'lead', totalValue: 5000, count: 1 },
      { _id: 'contacted', totalValue: 10000, count: 1 },
      { _id: 'won', totalValue: 50000, count: 1 },
      { _id: 'lost', totalValue: 20000, count: 1 },
    ]);

    jest.spyOn(Task, 'countDocuments').mockResolvedValue(1);

    jest.spyOn(Order, 'aggregate').mockResolvedValue([
      { _id: null, totalSales: 5000 }
    ]);

    jest.spyOn(Order, 'countDocuments')
      .mockResolvedValueOnce(1)  // active
      .mockResolvedValueOnce(1); // completed

    jest.spyOn(ProductQuery, 'countDocuments').mockResolvedValue(1);

    const res = await request(app).get('/api/dashboard/stats');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      totalPipeline: 15000,
      closedWon: 50000,
      activeLeadsCount: 2,
      pendingTasksCount: 1,
      totalWebSales: 5000,
      activeWebOrdersCount: 1,
      completedWebOrdersCount: 1,
      webQueriesCount: 1,
    });

    expect(Contact.aggregate).toHaveBeenCalledWith([
      {
        $group: {
          _id: '$stage',
          totalValue: { $sum: { $ifNull: ['$dealValue', 0] } },
          count: { $sum: 1 },
        },
      },
    ]);
    expect(ProductQuery.countDocuments).toHaveBeenCalledWith();
    expect(Contact.aggregate).toHaveBeenCalled();
    expect(Order.aggregate).toHaveBeenCalledWith([
      { $match: { orderChannel: 'website', status: { $nin: ['draft', 'cancelled'] } } },
      { $group: { _id: null, totalSales: { $sum: { $ifNull: ['$totalAmount', 0] } } } },
    ]);
    expect(Order.countDocuments).toHaveBeenNthCalledWith(1, {
      orderChannel: 'website',
      status: { $in: ['pending', 'processing', 'partially_fulfilled'] },
    });
    expect(Order.countDocuments).toHaveBeenNthCalledWith(2, {
      orderChannel: 'website',
      status: 'delivered',
    });
    expect(Task.countDocuments).toHaveBeenCalledWith({ completed: { $ne: true } });
  }, 15000);

  it('GET /api/dashboard/activities returns sorted recent activities with bounded limit', async () => {
    const mockQuery = {
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([
        { _id: 'act_1', type: 'note', text: 'Activity 1', createdAt: new Date() },
        { _id: 'act_2', type: 'call', text: 'Activity 2', createdAt: new Date() }
      ])
    };
    jest.spyOn(Activity, 'find').mockReturnValue(mockQuery);

    const res = await request(app).get('/api/dashboard/activities');
    expect(res.status).toBe(200);
    expect(res.body.length).toBe(2);
    expect(mockQuery.sort).toHaveBeenCalledWith({ createdAt: -1 });
    expect(mockQuery.limit).toHaveBeenCalledWith(20);
  }, 15000);

  it('returns a generic error response when dashboard aggregation fails', async () => {
    jest.spyOn(Contact, 'aggregate').mockRejectedValue(new Error('sensitive database detail'));
    jest.spyOn(Task, 'countDocuments').mockResolvedValue(0);
    jest.spyOn(Order, 'aggregate').mockResolvedValue([]);
    jest.spyOn(Order, 'countDocuments').mockResolvedValue(0);
    jest.spyOn(ProductQuery, 'countDocuments').mockResolvedValue(0);
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(app).get('/api/dashboard/stats');

    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
    expect(JSON.stringify(res.body)).not.toContain('sensitive database detail');
  }, 15000);

});

describe('GET /api/dashboard/summary', () => {
  const limitedApp = express();
  limitedApp.use(express.json());
  limitedApp.use((req, res, next) => {
    req.user = { id: 'limited-user', role: 'warehouse-only' };
    next();
  });
  limitedApp.use('/api/dashboard', dashboardRouter);

  beforeEach(() => {
    jest.spyOn(RolePermission, 'getEffectivePermissions').mockResolvedValue({ permissions: ['*'] });
    jest.spyOn(Contact, 'countDocuments').mockResolvedValue(12);
    jest.spyOn(Product, 'countDocuments').mockResolvedValue(40);
    jest.spyOn(Customer, 'countDocuments').mockResolvedValue(7);
    jest.spyOn(Vendor, 'countDocuments').mockResolvedValue(3);
    jest.spyOn(Challan, 'countDocuments').mockResolvedValue(9);
    jest.spyOn(Customer, 'aggregate').mockResolvedValue([{ _id: null, total: 1200.005 }]);
    jest.spyOn(Vendor, 'aggregate').mockResolvedValue([{ _id: null, total: 450 }]);
    const productQuery = {
      select: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([
        { _id: 'p1', name: 'Ashwagandha 100g', sku: 'ASH-100', stockLevel: 999, minReorder: 10, packing: 1 },
        { _id: 'p2', name: 'Brahmi 50g', sku: 'BRH-50', stockLevel: 999, minReorder: 20, packing: 1 },
      ]),
    };
    jest.spyOn(Product, 'find').mockReturnValue(productQuery);
    // Stock comes from the approved lots, so the panel cannot report the legacy cache.
    const lotQuery = {
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([
        { productId: 'p1', qtyBoxes: 2, packing: 1 },
        { productId: 'p2', qtyBoxes: 4, packing: 10 },
      ]),
    };
    jest.spyOn(InventoryEntry, 'find').mockReturnValue(lotQuery);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('answers the counts, the low-stock rows and the party balances without reading whole collections', async () => {
    const res = await request(app).get('/api/dashboard/summary');

    expect(res.status).toBe(200);
    expect(res.body.counts).toEqual({ contacts: 12, products: 40, customers: 7, vendors: 3, challans: 9 });
    // p1 holds 2 pieces against a reorder point of 10; p2 holds 40 against 20, so only p1 is low.
    // The 999 on both products is the cache, and the answer ignores it.
    expect(res.body.lowStock).toEqual([
      { id: 'p1', name: 'Ashwagandha 100g', sku: 'ASH-100', stockLevel: 2, minReorder: 10 },
    ]);
    expect(res.body.receivables).toBe(1200.01);
    expect(res.body.payables).toBe(450);
    const contactFind = jest.spyOn(Contact, 'find');
    const customerFind = jest.spyOn(Customer, 'find');
    expect(contactFind).not.toHaveBeenCalled();
    expect(customerFind).not.toHaveBeenCalled();
  });

  it('answers null, not zero, for a block the caller may not see', async () => {
    RolePermission.getEffectivePermissions.mockResolvedValue({ permissions: ['contact:view'] });

    const res = await request(limitedApp).get('/api/dashboard/summary');

    expect(res.status).toBe(200);
    expect(res.body.counts).toEqual({ contacts: 12, products: null, customers: null, vendors: null, challans: null });
    expect(res.body.lowStock).toBeNull();
    expect(res.body.receivables).toBeNull();
    expect(res.body.payables).toBeNull();
    expect(Product.find).not.toHaveBeenCalled();
    expect(Customer.aggregate).not.toHaveBeenCalled();
  });

  it('keeps both reads bounded and counts stock from the lots the reorder rule reads', async () => {
    await request(app).get('/api/dashboard/summary');

    expect(Product.find).toHaveBeenCalledWith({ minReorder: { $gt: 0 } });
    expect(Product.find.mock.results[0].value.limit).toHaveBeenCalledWith(500);
    expect(Product.find.mock.results[0].value.select).toHaveBeenCalledWith('name sku stockLevel minReorder category');
    expect(InventoryEntry.find).toHaveBeenCalledWith({
      productId: { $in: ['p1', 'p2'] },
      qcStatus: 'approved',
      marketReleased: true,
    });
  });
});
