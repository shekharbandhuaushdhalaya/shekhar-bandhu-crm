const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../models/PharmacopoeiaEntry');
jest.mock('../models/RetentionSample');

const PharmacopoeiaEntry = require('../models/PharmacopoeiaEntry');
const RetentionSample = require('../models/RetentionSample');
const pharmacopoeiaRouter = require('../routes/manufacturing/pharmacopoeia');
const retentionRouter = require('../routes/manufacturing/retentionSamples');
const { LIST_CAP } = require('../utils/queryLimits');

const ROOT = path.resolve(__dirname, '..');

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = { id: 'actor', role: 'admin' }; next(); });
app.use('/api/pharmacopoeia', pharmacopoeiaRouter);
app.use('/api/retention-samples', retentionRouter);

function chain(result) {
  const query = {};
  for (const method of ['select', 'sort', 'populate', 'session', 'lean']) query[method] = jest.fn(() => query);
  query.limit = jest.fn(() => query);
  query.then = (resolve, reject) => Promise.resolve(result).then(resolve, reject);
  return query;
}

/**
 * Every read bounded in this phase, pinned by the text of the call. Line numbers move, so
 * the pin is the query itself: if the limit is removed the statement stops matching.
 */
const PINNED = [
  ['routes/crm/medicalReps/fieldOps.js', 'Doctor.find({ _id: { $in: uniqueDoctorIds } })'],
  ['routes/crm/medicalReps/fieldOps.js', 'Doctor.find(filter)'],
  ['routes/crm/mrFieldIntelligence.js', 'Doctor.find({_id:{$in:assignedDoctorIds},isActive:true,approvalStatus:\'approved\'})'],
  ['routes/finance/financialReports.js', 'Challan.find({ invoiceId: { $in: invoiceIds } })'],
  ['routes/finance/gstReturns.js', 'GstFiling.find({ period: { $in: periods } })'],
  ['routes/inventory/inventories.js', 'InventoryEntry.find({ warehouseId: { $in: dealerWhIds }'],
  ['routes/inventory/reconciliation.js', 'BatchProduction.find({ _id: { $in: batchIds }, \'recallHold.active\': true })'],
  ['routes/manufacturing/batchProductions/create.js', 'Product.find({ _id: { $in: yieldIds }'],
  ['routes/manufacturing/batchProductions/create.js', 'RawMaterialEntry.find({ _id: { $in: reservationEntryIds } })'],
  ['routes/manufacturing/batchProductions/lifecycle.js', 'RawMaterial.find({ _id: { $in: Array.from(rmIds) } })'],
  ['routes/manufacturing/batchProductions/lifecycle.js', 'Product.find({ _id: { $in: productIds } })'],
  ['routes/manufacturing/batchProductions/planning.js', 'MaterialDispensing.find({ batchId: { $in: batches.map(batch => batch._id) } })'],
  ['routes/manufacturing/batchProductions/readViews.js', 'Product.find({ _id: { $in: [...yieldProdIds] } })'],
  ['routes/manufacturing/bom.js', 'RawMaterial.find({ _id: { $in: materialIds } })'],
  ['routes/manufacturing/productionPlans.js', 'BatchProduction.find({ _id: { $in: batchIds } })'],
  ['routes/manufacturing/productionPlans.js', 'BatchProduction.find({ _id: { $in: plan.batchIds } })'],
  ['routes/manufacturing/retentionSamples.js', 'RetentionSample.find(filter)'],
  ['routes/manufacturing/pharmacopoeia.js', "PharmacopoeiaEntry.find({}, 'ayurvedicName')"],
  ['routes/manufacturing/pharmacopoeia.js', 'PharmacopoeiaEntry.find({ verified: false })'],
  ['routes/portal/portal.js', 'Dispatch.find({ challanId: { $in: challans.map('],
  ['routes/portal/portal.js', 'InventoryEntry.find({ productId: { $in: ids }'],
  ['routes/public/products.js', 'InventoryEntry.find(sellableFilter({ productId: { $in: productIds }'],
  ['routes/sales/invoices.js', 'Dispatch.find({ invoiceId: { $in: invoiceIds } })'],
  ['routes/sales/orders.js', 'Challan.find({ salesOrderId: { $in: orderIds } })'],
  ['routes/system/notifications.js', 'Notification.find({ isRead: false, title: { $in: titles } })'],
  ['services/batchProductionPreviewReadService.js', 'RawMaterial.find({ _id: { $in: rawMaterialIds } })'],
  ['services/batchProductionService.js', 'BatchProduction.find({ _id: { $in: batchIds } })'],
  ['services/batchProductionService.js', 'RawMaterial.find({ _id: { $in: rmIds } })'],
  ['services/batchProductionService.js', 'RawMaterialEntry.find({ rawMaterialId: { $in: rmIds }'],
  ['services/bmrTraceabilityReadService.js', 'RawMaterialEntry.find({ _id: { $in: ids } })'],
];

describe('bounded reads added in Phase B', () => {
  test.each(PINNED)('%s bounds %s', (file, marker) => {
    const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const start = source.indexOf(marker);
    expect(start).toBeGreaterThan(-1);
    const statement = source.slice(start, source.indexOf(';', start));
    expect(statement).toMatch(/\.limit\(/);
  });

  test('an $in read is bounded by the array the caller sent, not by a constant', () => {
    const source = fs.readFileSync(path.join(ROOT, 'routes/sales/invoices.js'), 'utf8');
    const start = source.indexOf('Dispatch.find({ invoiceId: { $in: invoiceIds } })');
    expect(source.slice(start, source.indexOf(';', start))).toContain('.limit(invoiceIds.length)');
  });
});

describe('the capped list endpoints keep their shape', () => {
  beforeEach(() => jest.clearAllMocks());

  test('GET /api/pharmacopoeia/unverified returns an array and caps the read', async () => {
    const query = chain([{ _id: 'p1', name: 'Ashwagandha', verified: false }]);
    PharmacopoeiaEntry.find.mockReturnValue(query);

    const res = await request(app).get('/api/pharmacopoeia/unverified');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body[0]).toMatchObject({ name: 'Ashwagandha', verified: false });
    expect(query.limit).toHaveBeenCalledWith(LIST_CAP);
  });

  test('GET /api/retention-samples returns an array and caps the read', async () => {
    const query = chain([{ _id: 'r1', batchNo: 'B-1', retentionUntil: '2027-01-01' }]);
    RetentionSample.find.mockReturnValue(query);

    const res = await request(app).get('/api/retention-samples');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(query.limit).toHaveBeenCalledWith(LIST_CAP);
  });
});
