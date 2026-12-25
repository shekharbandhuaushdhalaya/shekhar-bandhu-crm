require('dotenv').config();
const mongoose = require('mongoose');
const config = require('../src/config');

// Debit notes lived in their own collection until the model and router were removed in
// favour of CreditNote.type === 'debit_note'. No code reads this collection any more, but
// rows written before the retirement still exist and still name a party. This reports them
// without changing anything: nothing in the application can convert them safely, because
// the old documents carry a single taxTotal where the unified model carries cgst/sgst/igst.
const COLLECTION = 'debitnotes';

function summarise(docs) {
  const byStatus = {};
  const byPartyType = {};
  let totalAmount = 0;
  for (const doc of docs) {
    const status = doc.status || 'unknown';
    const partyType = doc.partyType || 'unknown';
    byStatus[status] = (byStatus[status] || 0) + 1;
    byPartyType[partyType] = (byPartyType[partyType] || 0) + 1;
    totalAmount += Number(doc.totalAmount) || 0;
  }
  return {
    total: docs.length,
    totalAmount: Math.round(totalAmount * 100) / 100,
    byStatus,
    byPartyType,
  };
}

function render(summary, samples) {
  const lines = [
    '# Legacy debit notes',
    '',
    'Collection: `' + COLLECTION + '`',
    '',
    '| Measure | Value |',
    '|---|---:|',
    '| Documents | ' + summary.total + ' |',
    '| Total amount | ' + summary.totalAmount + ' |',
    ...Object.entries(summary.byStatus).map(([status, count]) => '| Status: ' + status + ' | ' + count + ' |'),
    ...Object.entries(summary.byPartyType).map(([partyType, count]) => '| Party type: ' + partyType + ' | ' + count + ' |'),
    '',
  ];
  if (summary.total === 0) {
    lines.push('Nothing to migrate: the collection is empty.');
    return lines.join('\n');
  }
  lines.push('## Newest documents', '', '| Note | Date | Party | Type | Status | Amount |', '|---|---|---|---|---:|---:|');
  for (const doc of samples) {
    const date = doc.date ? new Date(doc.date).toISOString().slice(0, 10) : '';
    lines.push('| ' + (doc.debitNoteNo || '') + ' | ' + date + ' | ' + (doc.partyName || '')
      + ' | ' + (doc.partyType || '') + ' | ' + (doc.status || '') + ' | ' + (doc.totalAmount || 0) + ' |');
  }
  lines.push('', 'Converting these to `CreditNote` with `type: "debit_note"` needs a decision on tax split:',
    'the old documents carry one `taxTotal`, the unified model carries `cgst`, `sgst` and `igst`.');
  return lines.join('\n');
}

async function main() {
  await mongoose.connect(config.mongoUri);
  try {
    const collection = mongoose.connection.db.collection(COLLECTION);
    const docs = await collection
      .find({}, { projection: { debitNoteNo: 1, date: 1, partyName: 1, partyType: 1, status: 1, totalAmount: 1 } })
      .sort({ date: -1 })
      .toArray();
    const summary = summarise(docs);
    if (process.argv.includes('--json')) {
      process.stdout.write(JSON.stringify({ ...summary, samples: docs.slice(0, 20) }, null, 2) + '\n');
    } else {
      process.stdout.write(render(summary, docs.slice(0, 20)) + '\n');
    }
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { summarise, render };
