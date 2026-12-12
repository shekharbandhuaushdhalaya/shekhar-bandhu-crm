const express = require('express');
const request = require('supertest');

jest.mock('../models/RawMaterial');
jest.mock('../models/RawMaterialEntry');
jest.mock('../middleware/requiredIdempotency', () => (req, res, next) => next());
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn() }));
jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => { req.user = { id: 'usr1', role: 'admin' }; next(); },
}));

const RawMaterial = require('../models/RawMaterial');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const router = require('../routes/manufacturing/rawMaterials');

// Chainable stand-in for the Mongoose query used by the list endpoint.
function listQuery(rows) {
  const q = {
    select: jest.fn(() => q), sort: jest.fn(() => q), skip: jest.fn(() => q),
    limit: jest.fn(() => q), lean: jest.fn(() => Promise.resolve(rows)),
  };
  return q;
}

describe('GET /api/raw-materials list pagination and search', () => {
  let app; let q;
  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/raw-materials', router);
  });
  beforeEach(() => {
    jest.clearAllMocks();
    q = listQuery([{ _id: 'm1', name: 'Ashwagandha' }]);
    RawMaterial.find.mockReturnValue(q);
    RawMaterial.countDocuments.mockResolvedValue(95);
    RawMaterialEntry.aggregate.mockResolvedValue([]);
  });

  test('page + limit return the paginated envelope and skip the right number of rows', async () => {
    const res = await request(app).get('/api/raw-materials?simple=true&page=3&limit=20');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ data: [{ _id: 'm1' }], total: 95, page: 3, limit: 20, totalPages: 5 });
    expect(q.skip).toHaveBeenCalledWith(40);
    expect(q.limit).toHaveBeenCalledWith(20);
    expect(RawMaterial.countDocuments).toHaveBeenCalledWith({});
  });

  test('stock enrichment aggregates only the raw materials on the requested page and counts concurrently', async () => {
    RawMaterialEntry.aggregate.mockResolvedValue([
      { _id: 'm1', totalQty: 18, totalReserved: 3 }
    ]);

    const res = await request(app).get('/api/raw-materials?page=2&limit=10&warehouseId=warehouse-1');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      data: [{ _id: 'm1', stockLevel: 18, blockedQty: 3, availableQty: 15 }],
      total: 95,
      page: 2,
      limit: 10,
      totalPages: 10
    });
    expect(RawMaterial.countDocuments).toHaveBeenCalledWith({});
    expect(RawMaterialEntry.aggregate).toHaveBeenCalledWith([
      { $match: { rawMaterialId: { $in: ['m1'] }, warehouseId: 'warehouse-1' } },
      {
        $group: {
          _id: '$rawMaterialId',
          totalQty: { $sum: '$qty' },
          totalReserved: { $sum: { $ifNull: ['$reservedQty', 0] } }
        }
      }
    ]);
  });

  test('skips the stock aggregation when the requested page contains no materials', async () => {
    q = listQuery([]);
    RawMaterial.find.mockReturnValue(q);

    const res = await request(app).get('/api/raw-materials?page=8&limit=10');

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(RawMaterialEntry.aggregate).not.toHaveBeenCalled();
  });

  test('without page the response stays a plain array and nothing is skipped or limited', async () => {
    const res = await request(app).get('/api/raw-materials?simple=true');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(q.skip).not.toHaveBeenCalled();
    expect(q.limit).not.toHaveBeenCalled();
    expect(RawMaterial.countDocuments).not.toHaveBeenCalled();
  });

  test.each([
    ['above the maximum is clamped to 100', 'limit=500', 100],
    ['zero falls back to the default of 50', 'limit=0', 50],
    ['non-numeric falls back to the default of 50', 'limit=abc', 50],
    ['negative is clamped up to 1', 'limit=-7', 1],
  ])('limit %s', async (label, qs, expected) => {
    const res = await request(app).get(`/api/raw-materials?simple=true&page=1&${qs}`);
    expect(res.body.limit).toBe(expected);
    expect(q.limit).toHaveBeenCalledWith(expected);
  });

  test.each(['page=0', 'page=-2', 'page=abc'])('invalid %s is not treated as pagination', async qs => {
    const res = await request(app).get(`/api/raw-materials?simple=true&${qs}`);
    expect(Array.isArray(res.body)).toBe(true);
    expect(q.skip).not.toHaveBeenCalled();
  });

  test('search text is matched literally: regex characters are escaped', async () => {
    await request(app).get(`/api/raw-materials?simple=true&search=${encodeURIComponent('a.b(c)*')}`);
    const filter = RawMaterial.find.mock.calls[0][0];
    const patterns = filter.$or.map(clause => Object.values(clause)[0].$regex);
    expect(patterns.length).toBeGreaterThan(0);
    for (const pattern of patterns) expect(pattern).toBe('a\\.b\\(c\\)\\*');
  });

  test('search is trimmed, bounded to 100 characters, and ignored when not a plain string', async () => {
    await request(app).get(`/api/raw-materials?simple=true&search=${'x'.repeat(250)}`);
    expect(Object.values(RawMaterial.find.mock.calls[0][0].$or[0])[0].$regex).toHaveLength(100);

    await request(app).get('/api/raw-materials?simple=true&search[$ne]=x');
    expect(RawMaterial.find.mock.calls[1][0]).toEqual({});
  });
});
