const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const finance = read('utils/api/domains/finance.ts');
const customerLedger = read('features/parties/customers/modals/CustomerLedgerModal.tsx');
const vendorLedger = read('features/parties/vendors/modals/VendorLedgerModal.tsx');

test('the party payment read walks every page, up to a stated cap', () => {
  assert.match(finance, /PARTY_PAYMENT_PAGE_SIZE = 100/);
  assert.match(finance, /PARTY_PAYMENT_MAX_PAGES = 10/);
  assert.match(finance, /for \(let page = 2; page <= lastPage; page \+= 1\)/);
  assert.match(finance, /truncated: first\.totalPages > PARTY_PAYMENT_MAX_PAGES/);
});

test('a statement does not read a single page of payments and call it complete', () => {
  for (const [name, source] of [['customer', customerLedger], ['vendor', vendorLedger]]) {
    assert.match(source, /api\.getPartyPayments\(/, `${name} ledger must use the paged read`);
    assert.doesNotMatch(
      source,
      /api\.getPayments\(\s*(customer|vendor)\._id,\s*'all'/,
      `${name} ledger still reads one page of payments`,
    );
  }
});

test('a truncated statement says so instead of showing a wrong opening balance', () => {
  for (const [name, source] of [['customer', customerLedger], ['vendor', vendorLedger]]) {
    assert.match(
      source,
      /setStatementTruncated\(paymentStatement\.truncated \|\| invoicesTruncated\)/,
      `${name} ledger ignores the truncation flag, from payments or from invoices`,
    );
    assert.match(source, /statementTruncated \? \(/, `${name} ledger does not render the warning`);
    assert.match(source, /more payments than one statement can show/, `${name} ledger warning has no text`);
  }
});
