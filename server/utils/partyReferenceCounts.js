const Invoice = require('../models/Invoice');
const Order = require('../models/Order');
const Challan = require('../models/Challan');
const Quotation = require('../models/Quotation');
const Payment = require('../models/Payment');
const CreditNote = require('../models/CreditNote');
const DebitNote = require('../models/DebitNote');
const SalesReturn = require('../models/SalesReturn');
const PurchaseOrder = require('../models/PurchaseOrder');
const GoodsReceivedNote = require('../models/GoodsReceivedNote');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const SupplierReturn = require('../models/SupplierReturn');
const SupplierQuotation = require('../models/SupplierQuotation');
const VendorQualification = require('../models/VendorQualification');

async function getCustomerReferenceCounts(customerId) {
  const entries = await Promise.all([
    ['invoices', Invoice.countDocuments({ customerId })],
    ['orders', Order.countDocuments({ customerId })],
    ['challans', Challan.countDocuments({ customerId })],
    ['quotations', Quotation.countDocuments({ customerId })],
    ['payments', Payment.countDocuments({ partyType: 'Customer', partyId: customerId })],
    ['creditNotes', CreditNote.countDocuments({ partyType: 'Customer', partyId: customerId })],
    ['debitNotes', DebitNote.countDocuments({ partyType: 'customer', partyId: customerId })],
    ['salesReturns', SalesReturn.countDocuments({ customerId })],
  ].map(async ([key, query]) => [key, await query]));
  return Object.fromEntries(entries);
}

async function getVendorReferenceCounts(vendorId) {
  const entries = await Promise.all([
    ['purchaseInvoices', Invoice.countDocuments({ vendorId })],
    ['payments', Payment.countDocuments({ partyType: 'Vendor', partyId: vendorId })],
    ['creditNotes', CreditNote.countDocuments({ partyType: 'Vendor', partyId: vendorId })],
    ['debitNotes', DebitNote.countDocuments({ partyType: 'vendor', partyId: vendorId })],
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

module.exports = { getCustomerReferenceCounts, getVendorReferenceCounts, hasReferences };
