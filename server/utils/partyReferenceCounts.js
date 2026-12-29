const mongoose = require('mongoose');
const Invoice = require('../models/Invoice');
const Order = require('../models/Order');
const Challan = require('../models/Challan');
const Quotation = require('../models/Quotation');
const Payment = require('../models/Payment');
const CreditNote = require('../models/CreditNote');
const SalesReturn = require('../models/SalesReturn');
const PurchaseOrder = require('../models/PurchaseOrder');
const GoodsReceivedNote = require('../models/GoodsReceivedNote');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const SupplierReturn = require('../models/SupplierReturn');
const SupplierQuotation = require('../models/SupplierQuotation');
const VendorQualification = require('../models/VendorQualification');

class ReferenceCountUnavailable extends Error {
  constructor(detail) {
    super(`Could not count references: ${detail}`);
    this.name = 'ReferenceCountUnavailable';
    this.code = 'REFERENCE_COUNT_UNAVAILABLE';
  }
}

// Debit notes were a collection of their own until the model and router were removed in
// favour of CreditNote.type === 'debit_note'. Nothing can write one now, but rows from
// before that retirement still name a party, so a party delete has to keep seeing them.
async function countLegacyDebitNotes(partyType, partyId) {
  const db = mongoose.connection.db;
  // A count that could not be taken is not a count of zero. The delete handlers treat a zero as
  // permission, so an unreadable collection has to refuse the delete rather than wave it through.
  if (!db) throw new ReferenceCountUnavailable('no database connection');
  const id = mongoose.Types.ObjectId.isValid(String(partyId))
    ? new mongoose.Types.ObjectId(String(partyId))
    : partyId;
  try {
    return await db.collection('debitnotes').countDocuments({ partyType, partyId: id });
  } catch (err) {
    throw new ReferenceCountUnavailable(err.message);
  }
}

async function getCustomerReferenceCounts(customerId) {
  const entries = await Promise.all([
    ['invoices', Invoice.countDocuments({ customerId })],
    ['orders', Order.countDocuments({ customerId })],
    ['challans', Challan.countDocuments({ customerId })],
    ['quotations', Quotation.countDocuments({ customerId })],
    ['payments', Payment.countDocuments({ partyType: 'Customer', partyId: customerId })],
    ['creditNotes', CreditNote.countDocuments({ partyType: 'Customer', partyId: customerId })],
    ['debitNotes', countLegacyDebitNotes('customer', customerId)],
    ['salesReturns', SalesReturn.countDocuments({ customerId })],
  ].map(async ([key, query]) => [key, await query]));
  return Object.fromEntries(entries);
}

async function getVendorReferenceCounts(vendorId) {
  const entries = await Promise.all([
    ['purchaseInvoices', Invoice.countDocuments({ vendorId })],
    ['payments', Payment.countDocuments({ partyType: 'Vendor', partyId: vendorId })],
    ['creditNotes', CreditNote.countDocuments({ partyType: 'Vendor', partyId: vendorId })],
    ['debitNotes', countLegacyDebitNotes('vendor', vendorId)],
    ['purchaseOrders', PurchaseOrder.countDocuments({ vendorId })],
    ['goodsReceivedNotes', GoodsReceivedNote.countDocuments({ vendorId })],
    ['rawMaterialLots', RawMaterialEntry.countDocuments({ vendorId })],
    ['supplierReturns', SupplierReturn.countDocuments({ vendorId })],
    ['supplierQuotations', SupplierQuotation.countDocuments({ vendorId })],
    ['qualifications', VendorQualification.countDocuments({ vendorId })],
  ].map(async ([key, query]) => [key, await query]));
  return Object.fromEntries(entries);
}

function hasReferences(counts) {
  return Object.values(counts).some(count => count > 0);
}

module.exports = { getCustomerReferenceCounts, getVendorReferenceCounts, hasReferences, ReferenceCountUnavailable };
