const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const quotationItemSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
  name: { type: String, required: true },
  qty: { type: Number, required: true, default: 0 },
  boxes: { type: Number, required: true, default: 0 },
  packing: { type: Number, required: true, default: 1 },
  rate: { type: Number, required: true, default: 0 },
  hsnCode: { type: String, default: '' },
  gstRate: { type: Number, default: 0 },
  mrp: { type: Number, default: 0 },
  discountPercent: { type: Number, default: 0 },
  discountAmount: { type: Number, default: 0 },
  batchNo: { type: String, default: '' },
  expiryDate: { type: Date }
}, { _id: false });

const quotationSchema = new mongoose.Schema({
  quotationNo: { type: String, required: true, trim: true },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer' },
  customerName: { type: String, default: '', trim: true },
  partyAddress: { type: String, default: '', trim: true },
  shippingAddress: { type: String, default: '', trim: true },
  date: { type: Date, default: Date.now },
  amount: { type: Number, required: true, default: 0 },
  status: { type: String, default: 'draft', enum: ['draft', 'sent', 'approved', 'rejected', 'converted', 'lost'] },
  mode: { type: String, enum: ['regular', 'pakka', 'cash'], default: 'pakka' },
  baseAmount: { type: Number },
  gstRate: { type: Number },
  cgst: { type: Number },
  sgst: { type: Number },
  igst: { type: Number },
  roundOff: { type: Number, default: 0 },
  freightAmount: { type: Number, default: 0 },
  stateOfSupply: { type: String, default: '' },
  gstin: { type: String, default: '', trim: true },
  items: [quotationItemSchema],
  warehouseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse' },
  warehouseName: { type: String, default: '', trim: true },
  isFinalized: { type: Boolean, default: false },
  convertedToChallan: { type: Boolean, default: false },
  convertedToOrder: { type: Boolean, default: false },
  salesOrderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
  orderNo: { type: String, default: '' },
  challanId: { type: mongoose.Schema.Types.ObjectId, ref: 'Challan' },
  challanNo: { type: String, default: '' },
  convertedToInvoice: { type: Boolean, default: false },
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice' },
  invoiceNo: { type: String, default: '' },
  winLossReason: { type: String, default: '', trim: true },
  convertedAt: { type: Date, default: null }
}, { timestamps: true });

quotationSchema.index({ quotationNo: 'text', customerName: 'text', status: 'text' });
quotationSchema.index({ createdAt: -1 });

quotationSchema.index({ quotationNo: 1 }, { unique: true });
quotationSchema.plugin(tenantPlugin);
module.exports = mongoose.model('Quotation', quotationSchema);
