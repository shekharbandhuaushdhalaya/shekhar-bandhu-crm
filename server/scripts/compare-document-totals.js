#!/usr/bin/env node
/**
 * How far apart are the two calculators, on baskets like the ones a firm actually sells?
 *
 * This is the number decision D-A asked for before the engine could be trusted: not "do they
 * differ" but "on how many documents, and by how much". It needs no database - it generates the
 * baskets, which is the point of being able to run it on a laptop before a deploy.
 *
 *   node server/scripts/compare-document-totals.js            # 20000 baskets
 *   node server/scripts/compare-document-totals.js --baskets 5000
 */
const { calculateDocumentTotals, MODE_LINE, MODE_DOCUMENT, SUPPLY_INTRA, SUPPLY_INTER } = require('../utils/documentTotals');

const args = process.argv.slice(2);
const basketsArg = args.indexOf('--baskets');
const BASKETS = basketsArg === -1 ? 20000 : Math.max(1, Number(args[basketsArg + 1]) || 20000);

// A small deterministic generator: the same run produces the same baskets, so a number quoted in a
// document can be reproduced.
let seed = 20261210;
const random = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const pick = values => values[Math.floor(random() * values.length)];

const RATES = [0, 5, 12, 18, 28];
const PACKINGS = [1, 10, 12, 15, 30, 60, 100];

function basket() {
  const lines = 1 + Math.floor(random() * 6);
  return Array.from({ length: lines }, () => ({
    qty: 1 + Math.floor(random() * 40),
    rate: Number((random() * 900 + 0.5).toFixed(2)),
    packing: pick(PACKINGS),
    gstRate: pick(RATES),
    discount: random() < 0.25 ? Number((random() * 40).toFixed(2)) : 0,
  }));
}

const summary = {
  baskets: 0,
  differing: 0,
  byField: {},
  worstPaise: 0,
  worstBasket: null,
};

for (let index = 0; index < BASKETS; index += 1) {
  const items = basket();
  const supplyType = random() < 0.7 ? SUPPLY_INTRA : SUPPLY_INTER;
  const line = calculateDocumentTotals({ items, supplyType, mode: MODE_LINE });
  const document = calculateDocumentTotals({ items, supplyType, mode: MODE_DOCUMENT });

  summary.baskets += 1;
  const differing = ['baseAmount', 'cgst', 'sgst', 'igst', 'grandTotal']
    .filter(field => Math.abs(line[field] - document[field]) > 0.005);

  if (differing.length) {
    summary.differing += 1;
    for (const field of differing) summary.byField[field] = (summary.byField[field] || 0) + 1;
    const paise = Math.round(Math.abs(line.grandTotal - document.grandTotal) * 100);
    if (paise > summary.worstPaise) {
      summary.worstPaise = paise;
      summary.worstBasket = { items, supplyType, line: line.grandTotal, document: document.grandTotal };
    }
  }
}

const share = ((summary.differing / summary.baskets) * 100).toFixed(2);
console.log(`baskets: ${summary.baskets}`);
console.log(`differ: ${summary.differing} (${share}%)`);
console.log(`by field: ${JSON.stringify(summary.byField)}`);
console.log(`worst difference: ${summary.worstPaise} paise`);
if (summary.worstBasket) console.log(`worst basket: ${JSON.stringify(summary.worstBasket)}`);
