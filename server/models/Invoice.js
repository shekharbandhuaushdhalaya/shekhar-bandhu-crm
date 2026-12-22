const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const invoiceItemSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
  rawMaterialId: { type: mongoose.Schema.Types.ObjectId, ref: 'RawMaterial' },
  itemType: { type: String, enum: ['product', 'raw_material', 'packaging', 'consumable', 'excipient', 'semi_finished', 'other'], default: 'product' },
  name: { type: String, required: true },
  unit: { type: String, default: '' },
  mrp: { type: Number, default: 0 },
  discountPercent: { type: Number, default: 0 },
  discountAmount: { type: Number, default: 0 },
  freeQty: { type: Number, default: 0, min: 0 },
  qty: { 
    type: Number, 
    required: true, 
    default: 0,
    min: [0, 'Quantity cannot be negative']
  },
  boxes: { 
    type: Number, 
    required: true, 
    default: 0,
    min: [0, 'Boxes cannot be negative']
  },
  packing: { 
    type: Number, 
    required: true, 
    default: 1,
    min: [1, 'Packing must be at least 1']
  },
  rate: { 
    type: Number, 
    required: true, 
    default: 0,
    min: [0, 'Rate cannot be negative']
  },
  hsnCode: { type: String, default: '' },
  gstRate: { 
    type: Number, 
    default: 0,
    min: [0, 'GST rate cannot be negative'],
    max: [100, 'GST rate cannot exceed 100%']
  },
  // Batch traceability — required for pharma/AYUSH compliance
  batchNo:    { type: String, default: '', trim: true },
  mfgDate:    { type: Date, default: null },
  expiryDate: { type: Date, default: null }
}, { _id: false });

const invoiceSchema = new mongoose.Schema({
  invoiceNo: { type: String, required: true, trim: true },
  firmDetails: {
    name: { type: String },
    address: { type: String },
    email: { type: String },
    phone: { type: String },
    gstin: { type: String },
    bankName: { type: String },
    bankAccountNo: { type: String },
    bankIfsc: { type: String },
    bankBranch: { type: String }
  },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer' },
  vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', default: null },
  customerName: { type: String, default: '', trim: true },
  supplierName: { type: String, default: '', trim: true },
  partyAddress: { type: String, default: '', trim: true },
  shippingAddress: { type: String, default: '', trim: true },
  date: { type: Date, default: Date.now },
  tcsApplicable: { type: Boolean, default: false },
  tcsRate: { type: Number, default: 0.1 },
  tcsAmount: { type: Number, default: 0 },
  amount: { type: Number, required: true, default: 0, min: [0, 'Amount cannot be negative'] },
  dueDate: { type: Date },
  status: { type: String, default: 'unpaid' },
  amountPaid: { type: Number, default: 0, min: [0, 'Amount paid cannot be negative'] },
  mode: { type: String, enum: ['regular', 'cash', 'pakka', 'non_gst'], default: 'regular' },
  baseAmount: { type: Number },
  totalMrp: { type: Number, default: 0 },
  totalDiscount: { type: Number, default: 0 },
  gstRate: { type: Number },
  cgst: { type: Number },
  sgst: { type: Number },
  igst: { type: Number },
  roundOff: { type: Number, default: 0 },
  freightAmount: { type: Number, default: 0 },
  cartageAmount: { type: Number, default: 0 },
  internalFreightExpense: { type: Number, default: 0 },
  stateOfSupply: { type: String, default: '' },
  gstin: { type: String, default: '', trim: true },
  ewayBillNo: { type: String, default: '', trim: true },
  vehicleNo: { type: String, default: '', trim: true },
  currency: { type: String, enum: ['INR', 'USD', 'EUR', 'AED', 'GBP'], default: 'INR' },
  exchangeRate: { type: Number, default: 1.0 },
  foreignAmount: { type: Number, default: 0 },
  transport: { type: String, default: '', trim: true },
  irn: { type: String, default: '', trim: true },
  type: { type: String, enum: ['sale', 'purchase'], required: true },
  warehouseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse' },
  warehouseName: { type: String, default: '', trim: true },
  deductInventory: { type: Boolean, default: false },
  isFinalized: { type: Boolean, default: false },
  saleType: { type: String, enum: ['b2b', 'b2c_physical', 'b2c_website', 'doctor_sampling', 'damage'], default: 'b2b' },
  websiteOrderRef: { type: String, default: '', trim: true },
  mrId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRepresentative' },
  assignedMrId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRepresentative' },
  medicalRepName: { type: String, default: '', trim: true },
  prescribingDoctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', default: null },
  doctorName: { type: String, default: '', trim: true },
  damageReason: { type: String, default: '', trim: true },
  reference: { type: String, default: '', trim: true },
  paymentTransactionId: { type: String, default: '', trim: true },
  gatewayOrderId: { type: String, default: '', trim: true },
  paymentGatewayData: { type: mongoose.Schema.Types.Mixed, default: null },
  sourceDocType: { type: String, default: '', trim: true },
  sourceDocId: { type: mongoose.Schema.Types.ObjectId, refPath: 'sourceDocType' },
  // The receipt and order a purchase invoice is matched against. Optional: a bill that
  // names no receipt is not matched, and the three-way rule stays quiet rather than
  // guessing which delivery it belonged to.
  grnId: { type: mongoose.Schema.Types.ObjectId, ref: 'GoodsReceivedNote', default: null },
  grnNo: { type: String, default: '', trim: true },
  poId: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseOrder', default: null },
  poNo: { type: String, default: '', trim: true },
  supportingDocuments: [
    {
      name: { type: String, required: true },
      url: { type: String, required: true },
      uploadedAt: { type: Date, default: Date.now }
    }
  ],
  payments: [
    {
      paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
      amountAllocated: { type: Number },
      amountApplied: { type: Number },
      allocatedAt: { type: Date, default: Date.now }
    }
  ],
  items: [invoiceItemSchema]
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

invoiceSchema.virtual('balanceDue').get(function () {
  return Math.max(0, (this.amount || 0) - (this.amountPaid || 0));
});

invoiceSchema.index({ invoiceNo: 'text', customerName: 'text', supplierName: 'text', status: 'text' });
invoiceSchema.index({ createdAt: -1 });
// Compound indexes for date-range report queries and aging filter
invoiceSchema.index({ type: 1, date: -1 });
invoiceSchema.index({ type: 1, isFinalized: 1, status: 1 });
invoiceSchema.index({ isFinalized: 1, status: 1 });
invoiceSchema.index({ invoiceNo: 1 }, { unique: true, partialFilterExpression: { type: 'sale' } });
invoiceSchema.index({ invoiceNo: 1, supplierName: 1 }, { unique: true, partialFilterExpression: { type: 'purchase' } });

invoiceSchema.plugin(tenantPlugin);
module.exports = mongoose.model('Invoice', invoiceSchema);
