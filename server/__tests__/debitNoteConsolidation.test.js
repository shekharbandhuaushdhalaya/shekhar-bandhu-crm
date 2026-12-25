const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const CreditNote = require('../models/CreditNote');
const { getCustomerReferenceCounts, getVendorReferenceCounts } = require('../utils/partyReferenceCounts');
const { summarise, render } = require('../scripts/legacy-debit-notes-report');

const ROOT = path.resolve(__dirname, '..', '..');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await mongoose.connection.db.collection('debitnotes').deleteMany({});
  await CreditNote.deleteMany({});
});

describe('debit notes have one representation', () => {
  test('the standalone model and router are gone', () => {
    expect(fs.existsSync(path.join(ROOT, 'server', 'models', 'DebitNote.js'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'server', 'routes', 'finance', 'debitNotes.js'))).toBe(false);
  });

  test('the app mounts no /api/debit-notes route', () => {
    const app = fs.readFileSync(path.join(ROOT, 'server', 'src', 'app.js'), 'utf8');
    expect(app).not.toMatch(/\/api\/debit-notes/);
    expect(app).not.toMatch(/routes\/finance\/debitNotes/);
  });

  test('a debit note is counted through CreditNote, not a second model', async () => {
    const partyId = new mongoose.Types.ObjectId();
    await CreditNote.create({
      noteNo: 'DN/26-27/0001',
      type: 'debit_note',
      partyType: 'Customer',
      partyId,
      partyName: 'Kavita Traders',
      baseAmount: 1000,
      totalAmount: 1180,
      status: 'finalized',
    });

    const counts = await getCustomerReferenceCounts(partyId);
    expect(counts.creditNotes).toBe(1);
    expect(counts.debitNotes).toBe(0);
  });

  test('legacy debit-note rows still block a party delete', async () => {
    const partyId = new mongoose.Types.ObjectId();
    await mongoose.connection.db.collection('debitnotes').insertOne({
      debitNoteNo: 'DN/24-25/0007',
      partyType: 'customer',
      partyId,
      partyName: 'Legacy Party',
      totalAmount: 590,
      status: 'finalized',
    });

    expect((await getCustomerReferenceCounts(partyId)).debitNotes).toBe(1);
    expect((await getVendorReferenceCounts(partyId)).debitNotes).toBe(0);
  });

  test('the report counts what is there without converting it', async () => {
    await mongoose.connection.db.collection('debitnotes').insertMany([
      { debitNoteNo: 'DN/1', partyType: 'customer', totalAmount: 100, status: 'finalized' },
      { debitNoteNo: 'DN/2', partyType: 'vendor', totalAmount: 250.5, status: 'draft' },
    ]);

    const docs = await mongoose.connection.db.collection('debitnotes').find({}).toArray();
    const summary = summarise(docs);
    expect(summary).toEqual({
      total: 2,
      totalAmount: 350.5,
      byStatus: { finalized: 1, draft: 1 },
      byPartyType: { customer: 1, vendor: 1 },
    });
    expect(render(summary, docs)).toContain('needs a decision on tax split');
    expect(summarise([]).total).toBe(0);
    expect(render(summarise([]), [])).toContain('Nothing to migrate');
  });
});
