const z = require('zod');

// Optional reference: a form that has not picked a record yet sends '' or null,
// which means "no reference" rather than "invalid id".
const objectId = z.union([
  z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId'),
  z.literal(''),
  z.null()
]).transform(val => (val === '' || val === null) ? undefined : val);

// Required reference: an empty value is a missing id, not an absent field, so it
// is rejected here instead of failing later inside a database call.
const requiredObjectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId');

// ── Shared field types ──────────────────────────────────────
const phone = z.string().max(20).default('');
const email = z.string().email().toLowerCase().or(z.literal('')).default('');
const gstin = z.string().max(15).or(z.literal('')).default('');

// ── Product ──────────────────────────────────────────────────
const productItem = z.object({
  productId: objectId.optional(),
  name: z.string().min(1, 'Item name required'),
  qty: z.number().min(0),
  boxes: z.number().min(0).optional(),
  packing: z.number().min(1).default(1),
  rate: z.number().min(0).default(0),
  hsnCode: z.string().default(''),
  gstRate: z.number().default(0),
  batchNo: z.string().default(''),
  mrp: z.number().default(0),
  size: z.string().default(''),
  amount: z.number().optional(),
  productName: z.string().optional(),
  vendorId: z.string().default(''),
  vendorName: z.string().default(''),
  deductedBoxes: z.number().default(0),
});

const productSchema = z.object({
  name: z.string().min(1, 'Name required'),
  sku: z.string().optional(),
  price: z.number().default(0),
  mrp: z.number().default(0),
  discount: z.number().min(0).max(100).default(0),
  discountLabel: z.string().default(''),
  websitePromoActive: z.boolean().default(false),
  stockLevel: z.number().int().min(0).default(0),
  category: z.string().default('General'),
  minReorder: z.number().int().min(0).default(5),
  hsnCode: z.string().default('70109000'),
  gstRate: z.number().default(18),
  productType: z.string().default(''),
  size: z.string().default(''),
  colour: z.string().default(''),
  shape: z.string().default(''),
  weight: z.string().default(''),
  vendorId: z.string().default(''),
  vendorName: z.string().default(''),
  image: z.string().default(''),
  description: z.string().default(''),
  disease: z.string().default(''),
  ingredients: z.string().default(''),
  suggestedDosage: z.string().optional().default(''),
  benefits: z.string().optional().default(''),
  rating: z.number().default(0),
  ratingCount: z.number().int().default(0),
  parentId: objectId.optional().nullable(),
});

// ── Customer ─────────────────────────────────────────────────
const addressObj = z.object({
  street: z.string().default(''),
  pin: z.string().default(''),
  city: z.string().default(''),
  state: z.string().default(''),
});

const customerSchema = z.object({
  name: z.string().min(1, 'Customer name required'),
  company: z.string().default(''),
  email,
  phone,
  regularBalance: z.number().default(0),
  cashBalance: z.number().default(0),
  outstandingInvoices: z.number().default(0),
  salesVolume: z.number().default(0),
  gstin,
  state: z.string().default('Maharashtra'),
  contactPerson: z.string().default(''),
  pan: z.string().default(''),
  placeOfSupply: z.string().default(''),
  paymentTerms: z.string().default('Net 30'),
  billingAddress: addressObj.default({}),
  shippingAddress: addressObj.default({}),
  shippingSameAsBilling: z.boolean().default(false),
  customerType: z.enum(['gst', 'cash']).default('gst'),
  customerSegment: z.enum(['b2c', 'b2b', 'doctor']).default('b2b'),
  linkedDoctorId: objectId.optional(),
  partySubType: z.enum(['individual', 'retailer', 'pharmacy', 'distributor', 'super_stockist', 'wholesaler', 'stockist', 'hospital', 'clinic', 'institution', 'doctor', 'other']).default('distributor'),
  salesTerritory: z.string().default(''),

  recordTracking: z.enum(['invoice_ledger', 'cash_ledger']).default('invoice_ledger'),
  discountPercent: z.number().min(0).max(100).default(0),
  drugLicenseNo: z.string().optional().default(''),
  drugLicenseExpiry: z.string().or(z.date()).nullable().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});

// ── Invoice ──────────────────────────────────────────────────
const invoiceItem = z.object({
  productId: objectId.optional(),
  rawMaterialId: objectId.optional(),
  itemType: z.enum(['product', 'raw_material', 'packaging', 'consumable', 'excipient', 'semi_finished', 'other']).optional(),
  name: z.string().min(1),
  qty: z.number().default(0),
  boxes: z.number().default(0),
  packing: z.number().default(1),
  rate: z.number().default(0),
  hsnCode: z.string().default(''),
  gstRate: z.number().default(0),
  batchNo: z.string().default(''),
  mfgDate: z.string().or(z.date()).optional().nullable(),
  expiryDate: z.string().or(z.date()).optional().nullable(),
  unit: z.string().default(''),
  amount: z.number().optional(),
  size: z.string().optional(),
  mrp: z.number().default(0),
  discountPercent: z.number().default(0),
  discountAmount: z.number().default(0),
});

const invoiceSchema = z.object({
  type: z.enum(['sale', 'purchase']).default('sale'),
  invoiceNo: z.string().optional(),
  customerName: z.string().default(''),
  supplierName: z.string().default(''),
  partyAddress: z.string().default(''),
  shippingAddress: z.string().default(''),
  date: z.string().or(z.date()).optional(),
  amount: z.number().default(0),
  dueDate: z.string().or(z.date()).optional(),
  status: z.string().default('unpaid'),
  mode: z.enum(['regular', 'cash', 'pakka', 'non_gst']).default('regular'),
  baseAmount: z.number().optional(),
  totalMrp: z.number().optional(),
  totalDiscount: z.number().optional(),
  gstRate: z.number().optional(),
  cgst: z.number().optional(),
  sgst: z.number().optional(),
  igst: z.number().optional(),
  roundOff: z.number().default(0),
  freightAmount: z.number().default(0),
  internalFreightExpense: z.number().default(0),
  stateOfSupply: z.string().default(''),
  gstin: z.string().default(''),
  ewayBillNo: z.string().default(''),
  vehicleNo: z.string().default(''),
  transport: z.string().default(''),
  irn: z.string().default(''),
  warehouseId: objectId.optional(),
  warehouseName: z.string().default(''),
  deductInventory: z.boolean().default(false),
  isFinalized: z.boolean().default(false),
  items: z.array(invoiceItem).default([]),
  paymentTransactionId: z.string().default(''),
  paymentGatewayData: z.any().optional(),
  cartageAmount: z.number().default(0),
  // models/Invoice.js keeps a free-text reference (a supplier's bill number), not an id.
  reference: z.string().trim().max(200).default(''),
}).passthrough();

// ── Quote ────────────────────────────────────────────────────
const quotationItem = z.object({
  productId: objectId.optional(),
  name: z.string().min(1),
  qty: z.number().default(0),
  boxes: z.number().default(0),
  packing: z.number().default(1),
  rate: z.number().default(0),
  hsnCode: z.string().default(''),
  gstRate: z.number().default(0),
  mrp: z.number().default(0),
  discountPercent: z.number().default(0),
  discountAmount: z.number().default(0),
  batchNo: z.string().default(''),
  expiryDate: z.string().or(z.date()).optional(),
});

const quotationSchema = z.object({
  quotationNo: z.string().optional(),
  customerId: objectId.optional().nullable(),
  customerName: z.string().default(''),
  partyAddress: z.string().default(''),
  shippingAddress: z.string().default(''),
  date: z.string().or(z.date()).optional(),
  amount: z.number().default(0),
  status: z.enum(['draft', 'sent', 'approved', 'rejected', 'converted', 'lost']).default('draft'),
  mode: z.enum(['regular', 'pakka', 'cash']).default('pakka'),
  baseAmount: z.number().optional(),
  gstRate: z.number().optional(),
  cgst: z.number().optional(),
  sgst: z.number().optional(),
  igst: z.number().optional(),
  roundOff: z.number().default(0),
  freightAmount: z.number().default(0),
  stateOfSupply: z.string().default(''),
  gstin: z.string().default(''),
  items: z.array(quotationItem).default([]),
  warehouseId: objectId.optional(),
  warehouseName: z.string().default(''),
  isFinalized: z.boolean().default(false),
});

// ── StockMovement ────────────────────────────────────────────
const smItem = z.object({
  productId: objectId.optional(),
  productName: z.string().min(1),
  qty: z.number(),
  packing: z.number().default(1),
  rate: z.number().default(0),
  discountPercent: z.number().default(0),
  gstRate: z.number().default(0),
  batchNo: z.string().default(''),
  mfgDate: z.string().or(z.date()).optional().default(''),
  expiryDate: z.string().or(z.date()).optional().default(''),
  mrp: z.number().default(0),
  size: z.string().optional().default(''),
});

const stockMovementSchema = z.object({
  docNo: z.string().optional(),
  direction: z.enum(['in', 'out']),
  type: z.enum(['sale', 'sample', 'order', 'return', 'purchase', 'transfer_out', 'transfer_in', 'damage']),
  billingMode: z.enum(['cash', 'regular']).optional().default('regular'),
  date: z.string().or(z.date()).optional(),
  warehouseId: objectId.optional(),
  warehouseName: z.string().default(''),
  partyType: z.enum(['customer', 'mr', 'vendor', '']).default(''),
  partyId: objectId.optional(),
  partyName: z.string().default(''),
  partyGstin: z.string().default(''),
  partyAddress: z.string().default(''),
  items: z.array(smItem).min(1, 'At least one item required'),
  baseAmount: z.number().default(0),
  cgst: z.number().default(0),
  sgst: z.number().default(0),
  igst: z.number().default(0),
  roundOff: z.number().default(0),
  totalAmount: z.number().default(0),
  isFree: z.boolean().default(false),
  status: z.enum(['draft', 'dispatched', 'received', 'cancelled']).default('draft'),
  convertedToInvoice: z.boolean().optional().default(false),
  invoiceId: objectId.optional(),
  invoiceNo: z.string().optional().default(''),
  medicalRepName: z.string().optional().default(''),
  doctorName: z.string().optional().default(''),
  damageReason: z.string().optional().default(''),
  notes: z.string().default(''),
  createdBy: z.string().default(''),
  sourceDocType: z.string().optional().default(''),
  sourceDocId: objectId.optional(),
  transporter: z.string().optional().default(''),
  lrNo: z.string().optional().default(''),
  vehicleNo: z.string().optional().default(''),
  courierName: z.string().optional().default(''),
  trackingId: z.string().optional().default(''),
  totalBoxes: z.string().optional().default('1'),
});

// ── Order ────────────────────────────────────────────────────
const orderItem = z.object({
  productId: requiredObjectId,
  name: z.string().min(1),
  qty: z.number().int().min(1),
  price: z.number().min(0),
  size: z.string().default(''),
  deductedBoxes: z.number().default(0),
});

const orderSchema = z.object({
  name: z.string().min(1, 'Name required'),
  email: z.string().email('Valid email required'),
  phone: z.string().min(1, 'Phone required'),
  shippingAddress: z.string().min(1, 'Shipping address required'),
  items: z.array(orderItem).min(1, 'At least one item required'),
  totalAmount: z.number().min(0).optional(),
  status: z.enum(['pending', 'processing', 'shipped', 'delivered', 'cancelled']).default('pending'),
  courierName: z.string().default(''),
  trackingId: z.string().default(''),
  courierLink: z.string().default(''),
  adminNotes: z.string().default(''),
});

// ── Warehouse ────────────────────────────────────────────────
const warehouseSchema = z.object({
  name: z.string().min(1, 'Warehouse name required'),
  addressLine1: z.string().default(''),
  addressLine2: z.string().default(''),
  city: z.string().default(''),
  state: z.string().default(''),
  pincode: z.string().default(''),
  contactPerson: z.string().default(''),
  phone: z.string().default(''),
  type: z.enum(['main', 'manufacturing', 'dealer_consignment']).optional(),
  manufacturingUnitId: z.string().regex(/^[a-fA-F0-9]{24}$/, 'Valid manufacturing unit required').nullable().optional(),
});

// ── User ─────────────────────────────────────────────────────
const userSchema = z.object({
  name: z.string().min(1, 'Name required'),
  email: z.string().email('Valid email required'),
  password: z.string().min(12, 'Password must be at least 12 characters'),
  role: z.string().regex(/^[a-z0-9_]+$/, 'Invalid role format').default('agent'),
  canAccessCash: z.boolean().default(false),
});

const loginSchema = z.object({
  email: z.string().email('Valid email required'),
  password: z.string().min(1, 'Password required'),
  // A user in more than one firm can name the one to sign in to; the handler reads this.
  firmId: z.string().optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(12, 'New password must be at least 12 characters'),
});

const updateProfileSchema = z.object({
  name: z.string().min(1).optional(),
  email: z.string().email().optional(),
  role: z.string().regex(/^[a-z0-9_]+$/, 'Invalid role format').optional(),
  canAccessCash: z.boolean().optional(),
});

// ── Vendor ───────────────────────────────────────────────────
const vendorSchema = z.object({
  name: z.string().default(''),
  company: z.string().default(''),
  email,
  phone,
  productCategory: z.string().default('General'),
  regularBalance: z.number().default(0),
  cashBalance: z.number().default(0),
  paymentTerms: z.string().default('Net 30'),
  gstin,
  state: z.string().default('Maharashtra'),
  registeredName: z.string().default(''),
  displayName: z.string().default(''),
  contactPerson: z.string().default(''),
  addressPin: z.string().default(''),
  addressCity: z.string().default(''),
  pan: z.string().default(''),
  bankAccountNumber: z.string().default(''),
  bankIfsc: z.string().default(''),
  bankName: z.string().default(''),
  bankBranch: z.string().default(''),
  recordTracking: z.enum(['invoice_ledger', 'cash_ledger']).default('invoice_ledger'),
  tdsSection: z.enum(['', '194C', '194J', '194J_TECH', '194Q']).default(''),
  deducteeType: z.enum(['company', 'non_company']).default('company'),
  manufacturingLicenseNo: z.string().optional().default(''),
  manufacturingLicenseExpiry: z.string().or(z.date()).nullable().optional()
});

// ── InventoryEntry ───────────────────────────────────────────
// Mirrors models/InventoryEntry.js and the receipt/adjustment handlers. warehouseName is
// resolved from the Warehouse document, so it is not required from the caller; reference,
// note, createdBy, createdAt and type are what the handlers read, and a closed schema used to
// strip them, so every manual receipt and adjustment answered 400 for a missing reason.
const inventoryEntrySchema = z.object({
  warehouseId: requiredObjectId,
  warehouseName: z.string().optional().default(''),
  productId: requiredObjectId,
  reference: z.string().max(200).optional().default(''),
  note: z.string().max(2000).optional().default(''),
  createdBy: z.string().max(160).optional().default(''),
  createdAt: z.string().or(z.date()).optional(),
  type: z.enum(['IN', 'OUT', 'ADJUSTMENT']).optional(),
  productType: z.string().default(''),
  size: z.string().default(''),
  colour: z.string().default(''),
  shape: z.string().default(''),
  weight: z.string().default(''),
  hsnCode: z.string().default(''),
  vendorId: z.string().default(''),
  vendorName: z.string().default(''),
  qtyBoxes: z.number().int().default(0),
  packing: z.number().int().min(1).default(1),
  batchNo: z.string().default(''),
  mfgDate: z.string().or(z.date()).optional(),
  expiryDate: z.string().or(z.date()).optional(),
  purchaseRate: z.number().default(0),
  qcStatus: z.enum(['under_test', 'approved', 'rejected']).optional().default('under_test'),
});

// ── Payment & Allocation ──────────────────────────────────────
const allocationItemSchema = z.object({
  invoiceId: requiredObjectId,
  amount: z.number().nonnegative().optional(),
  amountAllocated: z.number().nonnegative().optional(),
  amountApplied: z.number().nonnegative().optional(),
});

const paymentSchema = z.object({
  type: z.enum(['receive', 'make']),
  partyType: z.enum(['Customer', 'Vendor', 'Clearing']),
  partyId: objectId.optional(),
  partyName: z.string().min(1),
  amount: z.number().min(0),
  mode: z.enum(['regular', 'cash']).default('regular'),
  paymentMethod: z.enum(['Cash', 'Bank Transfer', 'Cheque', 'UPI']).default('Cash'),
  referenceNo: z.string().default(''),
  notes: z.string().default(''),
  date: z.string().or(z.date()).optional(),
  allocations: z.array(allocationItemSchema).optional().default([]),
}).refine(
  value => value.partyType === 'Clearing' || Boolean(value.partyId),
  { path: ['partyId'], message: 'partyId is required unless partyType is Clearing' },
);

// ── Credit / Debit Note ──────────────────────────────────────
const creditNoteItem = z.object({
  productId: objectId.optional(),
  name: z.string().min(1),
  qty: z.number().min(0).default(0),
  boxes: z.number().min(0).default(0),
  packing: z.number().min(1).default(1),
  rate: z.number().min(0).default(0),
  amount: z.number().min(0).default(0),
});

const creditNoteSchema = z.object({
  noteNo: z.string().optional(),
  type: z.enum(['credit_note', 'debit_note']),
  invoiceId: objectId.optional(),
  invoiceNo: z.string().default(''),
  partyType: z.enum(['Customer', 'Vendor']),
  partyId: requiredObjectId,
  partyName: z.string().min(1),
  date: z.string().or(z.date()).optional(),
  reason: z.string().default(''),
  baseAmount: z.number().min(0).default(0),
  gstRate: z.number().min(0).default(0),
  cgst: z.number().min(0).default(0),
  sgst: z.number().min(0).default(0),
  igst: z.number().min(0).default(0),
  totalAmount: z.number().min(0).default(0),
  items: z.array(creditNoteItem).default([]),
});

// ── Sample ───────────────────────────────────────────────────
const sampleItem = z.object({
  productId: objectId.optional(),
  productName: z.string().min(1),
  qty: z.number().int().min(1),
  batchNo: z.string().optional().default(''),
  size: z.string().default(''),
  mrp: z.number().default(0),
});

const sampleSchema = z.object({
  sampleNo: z.string().optional(),
  givenTo: z.string().min(1, 'Recipient name required'),
  designation: z.string().default(''),
  phone: z.string().default(''),
  location: z.string().default(''),
  purpose: z.string().default(''),
  items: z.array(sampleItem).min(1),
  warehouseId: objectId.optional().nullable(),
  totalMrpValue: z.number().default(0),
  givenBy: z.string().default(''),
  date: z.string().or(z.date()).optional(),
  followUpDate: z.string().or(z.date()).optional(),
  notes: z.string().default(''),
  status: z.enum(['given', 'follow_up_done', 'converted', 'no_response']).default('given'),
});

// ── BatchProduction ──────────────────────────────────────────
const plannedYieldSchema = z.object({
  productId: requiredObjectId,
  plannedQty: z.number().int().positive(),
  size: z.string().optional().default('')
});

const batchProductionSchema = z.object({
  batchNo: z.string().min(1),
  productionPlanId: objectId.optional(),
  plannedBatchIndex: z.number().int().nonnegative().optional(),
  productId: requiredObjectId,
  bomId: objectId.optional().nullable(),
  plannedQty: z.number().int().positive(),
  manufacturingUnitId: requiredObjectId,
  startDate: z.string().or(z.date()).optional(),
  productionType: z.enum(['in_house', 'job_work']).default('in_house'),
  jobWorkMode: z.enum(['raw_materials_supplied', 'direct_purchase', 'none']).default('none'),
  packagingMode: z.enum(['packed_by_vendor', 'self_packed']).default('packed_by_vendor'),
  jobWorkerId: objectId.nullable().optional(),
  jobWorkerName: z.string().optional().default(''),
  jobWorkerChallanRef: z.string().optional().default(''),
  expiryDate: z.string().or(z.date()).optional().nullable(),
  plannedYields: z.array(plannedYieldSchema).optional()
});

const yieldItemSchema = z.object({
  productId: requiredObjectId,
  actualYieldQty: z.number().int().min(0),
  packing: z.number().int().min(1).default(1),
  size: z.string().optional(),
});

const batchCompleteSchema = z.object({
  actualYieldQty: z.number().int().min(0),
  wasteQty: z.number().int().min(0).default(0),
  wasteReason: z.string().default(''),
  qcNotes: z.string().default(''),
  packing: z.number().int().min(1).default(1),
  yields: z.array(yieldItemSchema).optional(),
  qcStatus: z.enum(['pending', 'approved', 'rejected']).default('pending'),
  warehouseId: requiredObjectId,
  jobWorkerCertificateRef: z.string().optional().default(''),
  coaDocumentRef: z.string().optional().default(''),
  jobWorkCharges: z.number().nonnegative().optional().default(0)
});

// ── Challan ──────────────────────────────────────────────────
const challanItem = z.object({
  productId: objectId.optional(),
  name: z.string().min(1),
  qty: z.number().default(0),
  billableQty: z.number().min(0).nullable().optional(),
  freeQty: z.number().min(0).default(0),
  rate: z.number().default(0),
  packing: z.number().default(1),
  hsnCode: z.string().default(''),
  gstRate: z.number().default(0),
  vendorId: z.string().default(''),
  vendorName: z.string().default(''),
  batchNo: z.string().default(''),
});

const challanSchema = z.object({
  challanNo: z.string().optional(),
  date: z.string().or(z.date()).optional(),
  partyName: z.string().default(''),
  partyAddress: z.string().default(''),
  partyCity: z.string().default(''),
  stateOfSupply: z.string().default(''),
  gstin: z.string().default(''),
  shippingAddress: z.string().default(''),
  warehouseId: objectId.optional(),
  warehouseName: z.string().default(''),
  customerId: objectId.nullable().optional(),
  salesOrderId: objectId.nullable().optional(),
  fulfillmentSequence: z.number().int().positive().optional(),
  challanType: z.enum(['sale', 'transfer', 'production_transfer']).default('sale'),
  destinationWarehouseId: objectId.nullable().optional(),
  destinationWarehouseName: z.string().default(''),
  sourceManufacturingUnitId: objectId.nullable().optional(),
  sourceManufacturingUnitName: z.string().default(''),
  items: z.array(challanItem).default([]),
  status: z.string().default('draft'),
  mode: z.enum(['regular', 'pakka', 'cash']).default('pakka'),
  baseAmount: z.number().default(0),
  cgst: z.number().default(0),
  sgst: z.number().default(0),
  igst: z.number().default(0),
  roundOff: z.number().default(0),
  nettTotal: z.number().default(0),
  deductInventory: z.boolean().default(true),
});

// ── RawMaterial ──────────────────────────────────────────────
const rawMaterialSchema = z.object({
  materialType: z.enum(['raw_material', 'packaging', 'consumable', 'excipient', 'semi_finished', 'other']).optional().default('raw_material'),
  packagingType: z.enum(['bottle', 'cap', 'label', 'carton', 'corrugated_box', 'pouch', 'sachet', 'foil', 'shrink_wrap', 'insert', 'tape', 'other', '']).optional().default(''),
  materialGrade: z.string().optional().default(''),
  specification: z.string().optional().default(''),
  name: z.string().min(1),
  sku: z.string().optional(),
  unit: z.string().min(1),
  category: z.string().default('Herb'),
  minReorder: z.number().default(0),
  cleaningLossPercent: z.number().min(0).max(100).default(0),
  botanicalName: z.string().optional().default(''),
  acceptedScientificName: z.string().optional().default(''),
  family: z.string().optional().default(''),
  genus: z.string().optional().default(''),
  species: z.string().optional().default(''),
  botanicalAuthority: z.string().optional().default(''),
  taxonomicRank: z.string().optional().default(''),
  taxonomicStatus: z.string().optional().default(''),
  botanicalSynonyms: z.array(z.string()).optional().default([]),
  commonNames: z.array(z.string()).optional().default([]),
  taxonomySource: z.string().optional().default(''),
  taxonomyVerifiedAt: z.string().or(z.date()).optional().nullable(),
  therapeuticUses: z.array(z.string()).optional().default([]),
  rasa: z.array(z.string()).optional().default([]),
  virya: z.string().optional().default(''),
  vipaka: z.string().optional().default(''),
  guna: z.array(z.string()).optional().default([]),
  dosage: z.string().optional().default(''),
  botanicalDescription: z.string().optional().default(''),
  partUsed: z.string().optional().default(''),
  pharmacopoeialStandard: z.enum(['API', 'AFI', 'IP', 'BP', 'USP', 'House Standard']).optional().default('API'),
  monographRef: z.string().optional().default(''),
});

const rawMaterialEntrySchema = z.object({
  rawMaterialId: requiredObjectId,
  batchNo: z.string().min(1),
  qty: z.number().positive(),
  purchaseRate: z.number().min(0),
  vendorId: objectId.optional().nullable(),
  vendorName: z.string().default(''),
  warehouseId: objectId.optional().nullable(),
  manufacturingUnitId: objectId.optional().nullable(),
  expiryDate: z.string().or(z.date()).optional(),
});

// ── BOM ──────────────────────────────────────────────────────
const bomIngredient = z.object({
  rawMaterialId: requiredObjectId,
  qtyRequired: z.number().positive(),
  itemType: z.enum(['formulation', 'packaging']).default('formulation').optional(),
  stageName: z.string().optional().default(''),
});

const bomStage = z.object({
  name: z.string().min(1),
  targetDurationDays: z.number().positive().default(1),
});

const bomSchema = z.object({
  productId: requiredObjectId,
  recipeName: z.string().default('Standard Recipe'),
  isDefault: z.boolean().default(false),
  batchYieldSize: z.number().int().positive(),
  ingredients: z.array(bomIngredient).min(1),
  isActive: z.boolean().optional(),
  productionNotes: z.string().optional(),
  formulationStandardRef: z.string().optional().default(''),
  overheadCost: z.number().nonnegative().optional(),
  stages: z.array(bomStage).optional(),
  defaultProductionType: z.enum(['in_house', 'job_work']).default('in_house'),
  defaultJobWorkMode: z.enum(['raw_materials_supplied', 'direct_purchase', 'none']).default('none'),
  defaultPackagingMode: z.enum(['packed_by_vendor', 'self_packed']).default('self_packed'),
  defaultJobWorkerId: objectId.nullable().optional(),
  formulationBasis: z.number().positive().optional().default(100),
  formulationBasisUnit: z.string().optional().default('ml'),
});

// ── Contact ──────────────────────────────────────────────────
// Mirrors models/Contact.js. The contact form sends stage, dealValue, city, leadSource,
// estimatedVolume and productInterest; the closed schema named none of them, so a new contact
// arrived as a lead with no value and a stage change through PUT changed nothing at all.
const contactSchema = z.object({
  name: z.string().min(1),
  email,
  phone,
  company: z.string().default(''),
  stage: z.enum(['lead', 'contacted', 'proposal', 'negotiation', 'won', 'lost']).optional(),
  dealValue: z.number().min(0).optional(),
  productInterest: z.array(z.string()).optional(),
  estimatedVolume: z.string().optional(),
  city: z.string().optional(),
  leadSource: z.enum(['IndiaMart', 'JustDial', 'TradeIndia', 'WhatsApp', 'Reference', 'Website', 'Direct Walk-in', 'Cold Call']).optional(),
  areaName: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});

// The model's interaction subdocument stores note; the handler reads note.
const interactionSchema = z.object({
  type: z.string().min(1),
  note: z.string().default(''),
  date: z.string().or(z.date()).optional(),
});

// ── MedicalRep ───────────────────────────────────────────────
const medicalRepSchema = z.object({
  code: z.string().trim().optional().default(''),
  name: z.string().trim().min(1, 'Name is required'),
  email,
  phone: z.string().trim().min(1, 'Phone number is required'),
  territory: z.string().trim().optional().default(''),
  territories: z.array(z.string().trim()).optional().default([]),
  division: z.string().trim().optional().default(''),
  team: z.string().trim().optional().default(''),
  designation: z.string().trim().optional().default('Medical Representative'),
  employmentType: z.enum(['full_time', 'part_time', 'contract', 'other']).optional().default('full_time'),
  backupMrId: objectId.optional().nullable(),
  defaultVisitTypes: z.array(z.string().trim()).optional().default([]),
  targetConfig: z.object({
    sales: z.coerce.number().finite().min(0).optional().default(0),
    visits: z.coerce.number().finite().min(0).optional().default(0),
    newDoctors: z.coerce.number().finite().min(0).optional().default(0),
    followUps: z.coerce.number().finite().min(0).optional().default(0),
    orders: z.coerce.number().finite().min(0).optional().default(0),
  }).optional(),
  dateOfJoining: z.string().or(z.date()).optional(),
  monthlyTarget: z.coerce.number().finite().min(0).optional().default(0),
  address: z.string().trim().optional().default(''),
  alternatePhone: z.string().trim().optional().default(''),
  notes: z.string().trim().optional().default(''),
  isActive: z.boolean().optional().default(true),
  reportingTo: objectId.optional().nullable(),
});

const mrCheckinSchema = z.object({
  location: z.string().max(300).default(''),
  notes: z.string().max(1000).default(''),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  startKmReading: z.number().finite().min(0).optional(),
}).superRefine((value, context) => {
  if ((value.latitude === undefined) !== (value.longitude === undefined)) context.addIssue({ code: z.ZodIssueCode.custom, path: ['latitude'], message: 'Latitude and longitude must be supplied together' });
});

const mrAssignmentUpdateSchema = z.object({
  entityType: z.enum(['doctor', 'chemist', 'stockist', 'institution', 'distributor', 'other']).optional(),
  entityId: objectId.optional().nullable(),
  entityName: z.string().trim().min(1).optional(),
  entityPhone: z.string().trim().max(30).optional(),
  territory: z.string().trim().max(120).optional(),
  area: z.string().trim().max(120).optional(),
  role: z.enum(['primary', 'secondary', 'temporary']).optional(),
  priority: z.enum(['A', 'B', 'C', 'normal']).optional(),
  preferredVisitDays: z.array(z.string().max(20)).optional(),
  preferredVisitTime: z.string().max(40).optional(),
  startDate: z.string().or(z.date()).optional(),
  endDate: z.string().or(z.date()).nullable().optional(),
  notes: z.string().max(2000).optional(),
  isActive: z.boolean().optional(),
});

const mrAssignmentSchema = mrAssignmentUpdateSchema.extend({
  entityType: z.enum(['doctor', 'chemist', 'stockist', 'institution', 'distributor', 'other']),
  entityName: z.string().trim().min(1),
});

const mrVisitSchema = z.object({
  doctorId: objectId.optional().nullable(),
  doctorRefModel: z.enum(['Contact', 'Customer', 'Doctor']).optional().default('Contact'),
  doctorName: z.string().min(1),
  clinicName: z.string().optional().default(''),
  specialization: z.string().optional().default(''),
  city: z.string().optional().default(''),
  notes: z.string().default(''),
  purpose: z.enum(['promotion','sampling','collection','followup','meeting','chemist','stockist','institution','other']).optional().default('promotion'),
  visitType: z.enum(['doctor','chemist','stockist','hospital','distributor','followup','collection','other']).optional().default('doctor'),
  outcome: z.enum(['interested','follow_up','prescribing','order','not_interested','competitor','no_meeting','other']).optional().default('other'),
  followUpAt: z.string().or(z.date()).nullable().optional(),
  // The model stores these; without them a logged order was silently dropped
  // before it reached Mongoose.
  orderTaken: z.boolean().optional().default(false),
  orderAmount: z.number().min(0).optional().default(0),
  feedback: z.string().optional().default(''),
  jointWithMrId: objectId.optional().nullable(),
  jointWithName: z.string().optional().default(''),
  promotedProducts: z.array(z.object({ productId: objectId.optional(), name: z.string().optional().default(''), response: z.string().optional().default('') })).optional().default([]),
  date: z.string().or(z.date()).optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  doctorSignature: z.string().optional().default(''),
  sampleAckOtp: z.string().optional().default(''),
  sampleOtpVerified: z.boolean().optional().default(false),
  sampleDetails: z.array(z.object({
    productId: objectId.optional(),
    name: z.string().optional(),
    qty: z.number().default(1),
    batchNo: z.string().optional().default('')
  })).optional()
});

const mrExpenseSchema = z.object({
  category: z.string().min(1),
  amount: z.number().positive(),
  // models/MrExpense.js stores description, and it is what the field app's form sends; the
  // schema used to name notes, so validate() stripped the note off every claim.
  description: z.string().max(5000).default(''),
  date: z.string().or(z.date()).optional(),
});

const mrTourPlanEntrySchema = z.object({
  date: z.string().or(z.date()),
  territory: z.string().optional().default(''),
  targetDoctorNames: z.array(z.string()).optional().default([]),
  targetChemistNames: z.array(z.string()).optional().default([]),
  notes: z.string().optional().default(''),
});

const mrTourPlanSchema = z.object({
  month: z.string().min(1),
  year: z.number().int().positive(),
  entries: z.array(mrTourPlanEntrySchema).default([]),
});

const mrSampleIssueSchema = z.object({
  productId: requiredObjectId,
  warehouseId: objectId.optional().nullable(),
  batchNo: z.string().optional().default(''),
  expiryDate: z.string().or(z.date()).optional().nullable(),
  qty: z.number().int().positive(),
});

const mrLeaveSchema = z.object({
  mrId: requiredObjectId,
  startDate: z.string().or(z.date()),
  endDate: z.string().or(z.date()),
  leaveType: z.enum(['casual', 'sick', 'earned', 'off_territory']).default('casual'),
  reason: z.string().optional().default('')
});

// ── Customer Pricing & Volume Tiers ───────────────────────────
const volumeTierSchema = z.object({
  minQty: z.number().positive(),
  discountPercent: z.number().min(0).max(100).optional().default(0),
  fixedRate: z.number().nonnegative().nullable().optional()
});

const customerPricingSchema = z.object({
  productId: objectId.optional().nullable(),
  rawMaterialId: objectId.optional().nullable(),
  customRate: z.number().nonnegative().nullable().optional(),
  discountPercent: z.number().min(0).max(100).optional().default(0),
  volumeTiers: z.array(volumeTierSchema).optional().default([]),
  validUntil: z.string().or(z.date()).nullable().optional()
});

const pricingResolveItemSchema = z.object({
  productId: objectId.optional().nullable(),
  rawMaterialId: objectId.optional().nullable(),
  qty: z.number().positive().default(1)
});

const pricingResolveSchema = z.object({
  customerId: requiredObjectId,
  items: z.array(pricingResolveItemSchema).min(1, 'At least one item required')
});

// ── Dealer Consignment Stock & Settlement ───────────────────────
const consignmentDispatchItemSchema = z.object({
  productId: requiredObjectId,
  qtyBoxes: z.number().int().positive(),
  packing: z.number().int().min(1).default(1),
  batchNo: z.string().optional().default(''),
  vendorId: z.string().optional().default(''),
});

const consignmentDispatchSchema = z.object({
  sourceWarehouseId: requiredObjectId,
  customerId: requiredObjectId,
  dealerName: z.string().optional().default(''),
  items: z.array(consignmentDispatchItemSchema).min(1, 'At least one item required'),
  notes: z.string().optional().default(''),
});

const consignmentSettleSoldItemSchema = z.object({
  productId: requiredObjectId,
  qtyBoxes: z.number().int().positive(),
  rate: z.number().nonnegative(),
  packing: z.number().int().min(1).default(1),
  batchNo: z.string().optional().default(''),
  hsnCode: z.string().optional().default(''),
  gstRate: z.number().optional().default(0),
});

const consignmentSettleReturnedItemSchema = z.object({
  productId: requiredObjectId,
  qtyBoxes: z.number().int().positive(),
  packing: z.number().int().min(1).default(1),
  batchNo: z.string().optional().default(''),
});

const consignmentSettleSchema = z.object({
  dealerWarehouseId: requiredObjectId,
  destinationWarehouseId: requiredObjectId,
  soldItems: z.array(consignmentSettleSoldItemSchema).optional().default([]),
  returnedItems: z.array(consignmentSettleReturnedItemSchema).optional().default([]),
  notes: z.string().optional().default(''),
});

// ── Bill-Wise Payment Allocation ─────────────────────────────
const paymentAllocateSchema = z.object({
  paymentId: requiredObjectId,
  allocations: z.array(allocationItemSchema).min(1, 'At least one allocation required')
});

// ── Procurement PO & GRN ─────────────────────────────────────
const poItemInputSchema = z.object({
  rawMaterialId: objectId.optional().nullable(),
  productId: objectId.optional().nullable(),
  name: z.string().min(1),
  qtyOrdered: z.number().positive(),
  unitPrice: z.number().nonnegative(),
  unit: z.string().optional().default('kg'),
  hsnCode: z.string().optional().default(''),
  gstRate: z.number().optional().default(0)
});

const purchaseOrderSchema = z.object({
  requisitionId: objectId.optional(),
  procurementExceptionReason: z.string().optional().default(''),
  vendorId: requiredObjectId,
  vendorName: z.string().optional().default(''),
  items: z.array(poItemInputSchema).min(1, 'At least one item required'),
  notes: z.string().optional().default('')
});

const grnItemInputSchema = z.object({
  rawMaterialId: objectId.optional().nullable(),
  productId: objectId.optional().nullable(),
  name: z.string().min(1),
  qtyReceived: z.number().positive(),
  qtyAccepted: z.number().nonnegative(),
  qtyRejected: z.number().nonnegative().optional().default(0),
  batchNo: z.string().min(1, 'Supplier batch number is required'),
  supplierCoaRef: z.string().trim().max(500).optional().default(''),
  supplierCoaNo: z.string().trim().max(120).optional().default(''),
  supplierCoaDate: z.string().or(z.date()).optional(),
  supplierCoaLabName: z.string().trim().max(200).optional().default(''),
  supplierCoaBatchNo: z.string().trim().max(120).optional().default(''),
  supplierCoaDocumentRef: z.string().trim().max(500).optional().default(''),
  mfgDate: z.string().or(z.date()).optional(),
  expiryDate: z.string().or(z.date()).optional(),
  rejectionReason: z.string().optional().default('')
});

const grnSchema = z.object({
  poId: requiredObjectId,
  warehouseId: requiredObjectId,
  items: z.array(grnItemInputSchema).min(1, 'At least one GRN item required'),
  notes: z.string().optional().default(''),
  gateEntryNo: z.string().trim().max(80).optional().default(''),
  vehicleNo: z.string().trim().max(40).optional().default(''),
  driverName: z.string().trim().max(120).optional().default(''),
  transporterName: z.string().trim().max(160).optional().default(''),
  eWayBillNo: z.string().trim().max(80).optional().default(''),
  gateInAt: z.string().or(z.date()).optional(),
  grossWeight: z.number().nonnegative().optional(),
  tareWeight: z.number().nonnegative().optional(),
  netWeight: z.number().nonnegative().optional(),
  weightUnit: z.enum(['kg', 'g', 'mt']).optional().default('kg'),
  weighmentSlipRef: z.string().trim().max(500).optional().default('')
}).superRefine((value, ctx) => {
  const weights = [value.grossWeight, value.tareWeight, value.netWeight];
  const hasAnyWeight = weights.some(weight => weight !== undefined);
  if (hasAnyWeight && weights.some(weight => weight === undefined)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['grossWeight'], message: 'Gross, tare and net weights must be supplied together' });
    return;
  }
  if (hasAnyWeight) {
    if (value.grossWeight < value.tareWeight) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['grossWeight'], message: 'Gross weight cannot be less than tare weight' });
    }
    if (Math.abs((value.grossWeight - value.tareWeight) - value.netWeight) > 0.001) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['netWeight'], message: 'Net weight must equal gross weight minus tare weight' });
    }
    if (!value.weighmentSlipRef.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['weighmentSlipRef'], message: 'Weighment slip reference is required when weights are recorded' });
    }
  }
});

// ── Manufacturing Structural & GMP Compliance Schemas ─────────
const productionPlanSchema = z.object({
  name: z.string().min(1),
  startDate: z.string().or(z.date()),
  endDate: z.string().or(z.date()),
  manufacturingUnitId: requiredObjectId,
  batchIds: z.array(objectId).optional().default([]),
  notes: z.string().optional().default('')
});

const equipmentSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  category: z.enum(['mixer', 'drier', 'pulverizer', 'tableting', 'filling', 'packaging', 'qc_instrument', 'other']),
  manufacturingUnitId: requiredObjectId,
  calibrationFrequencyDays: z.number().int().positive().optional(),
  notes: z.string().optional().default('')
});

const deviationCapaSchema = z.object({
  batchId: requiredObjectId,
  batchNo: z.string().optional().default(''),
  stageId: z.string().optional().default(''),
  stageName: z.string().optional().default(''),
  deviationType: z.enum(['qc_failure', 'abnormal_loss', 'equipment_breakdown', 'temp_excursion', 'material_mismatch', 'other']),
  description: z.string().min(1),
  rootCause: z.string().optional().default(''),
  correctiveAction: z.string().optional().default(''),
  preventiveAction: z.string().optional().default('')
});

// ── Lead ─────────────────────────────────────────────────────
const LEAD_STAGES = ['lead', 'qualification', 'proposal', 'negotiation', 'won', 'lost'];

const leadSchema = z.object({
  title: z.string().trim().min(1, 'title and customerName are required').max(200, 'title must be at most 200 characters'),
  customerName: z.string().trim().min(1, 'title and customerName are required').max(160, 'customerName must be at most 160 characters'),
  stage: z.enum(LEAD_STAGES, { message: 'Invalid lead stage' }).default('lead'),
  dealValue: z.coerce.number().finite('dealValue must be a finite non-negative number').min(0, 'dealValue must be a finite non-negative number').optional().default(0),
  winProbability: z.coerce.number().min(0, 'winProbability must be between 0 and 100').max(100, 'winProbability must be between 0 and 100').optional(),
  expectedCloseDate: z.union([z.coerce.date({ message: 'expectedCloseDate must be a valid date' }), z.literal(''), z.null()])
    .optional()
    .transform(value => (value === '' || value === null ? undefined : value)),
  notes: z.string().max(5000, 'notes is too long').optional().default(''),
  source: z.string().max(200, 'source is too long').optional().default('Direct'),
  contactPhone: z.string().max(200, 'contactPhone is too long').optional().default(''),
  contactEmail: z.string().max(200, 'contactEmail is too long').optional().default('')
});

const leadStageSchema = z.object({
  stage: z.enum(LEAD_STAGES, { message: 'Invalid lead stage' }),
  lostReason: z.string().max(1000, 'lostReason must be a string of at most 1000 characters').optional()
});

// ── Training record ──────────────────────────────────────────
const trainingRecordSchema = z.object({
  userId: requiredObjectId,
  userName: z.string().max(160).optional().default(''),
  topic: z.string().trim().min(1, 'Training topic is required').max(160, 'Training topic must be 1–160 characters'),
  trainedOn: z.coerce.date({ message: 'Training date must be a valid date' }),
  validUntil: z.coerce.date({ message: 'Validity date must be a valid date' }),
  certificateRef: z.string().trim().min(1, 'Certificate evidence reference is required').max(500, 'Certificate evidence reference must be 1–500 characters')
});

const trainingVerificationSchema = z.object({
  status: z.enum(['verified', 'rejected'], { message: 'Reviewer disposition must be verified or rejected' }).default('verified'),
  notes: z.string().max(2000, 'Verification notes must be 2000 characters or fewer').optional().default('')
});

// ── Task ─────────────────────────────────────────────────────
const taskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(5000).default(''),
  dueDate: z.string().or(z.date()),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  status: z.enum(['pending', 'in_progress', 'completed']).default('pending'),
  assignedTo: objectId.optional().nullable(),
  contactId: objectId.optional().nullable(),
  leadId: objectId.optional().nullable(),
});

// ── Campaign ─────────────────────────────────────────────────
// Mirrors models/Campaign.js: the same platform and status sets, and every field the create
// form sends. `description` and `type` used to sit here and the model never had them, while
// `platform`, `targetAudience`, `content` and `notes` were stripped on the way in — so a
// campaign created through the API always came out social_media with empty copy. A null date is
// what an empty date field sends. `spent` stays out: it is the sum of the campaign's spend
// lines, never a number a caller types.
const campaignAnalyticsSchema = z.object({
  impressions: z.coerce.number().min(0).optional(),
  clicks: z.coerce.number().min(0).optional(),
  leads: z.coerce.number().min(0).optional(),
  conversions: z.coerce.number().min(0).optional(),
  revenue: z.coerce.number().min(0).optional(),
});

const campaignSchema = z.object({
  name: z.string().trim().min(1).max(200),
  platform: z.enum(['social_media', 'email', 'sms', 'whatsapp', 'google', 'other']).optional(),
  status: z.enum(['draft', 'scheduled', 'running', 'paused', 'completed', 'cancelled']).optional(),
  startDate: z.string().or(z.date()).nullable().optional(),
  endDate: z.string().or(z.date()).nullable().optional(),
  budget: z.coerce.number().min(0).max(1000000000).optional(),
  targetAudience: z.string().max(2000).optional(),
  content: z.string().max(20000).optional(),
  notes: z.string().max(5000).optional(),
  analytics: campaignAnalyticsSchema.optional(),
});

// ── Complaint ────────────────────────────────────────────────
const complaintSchema = z.object({
  customerId: objectId.optional().nullable(),
  customerName: z.string().trim().min(1).max(200),
  customerPhone: z.string().trim().max(40).optional().default(''),
  phone: z.string().trim().max(40).optional().default(''),
  invoiceId: objectId.optional().nullable(),
  invoiceNo: z.string().trim().max(80).optional().default(''),
  productId: objectId.optional().nullable(),
  productName: z.string().trim().max(200).optional().default(''),
  batchNo: z.string().trim().max(100).optional().default(''),
  batchId: objectId.optional().nullable(),
  description: z.string().trim().max(4000).optional(),
  issue: z.string().trim().max(4000).optional(),
  status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional().default('open'),
  priority: z.enum(['low', 'medium', 'high']).optional().default('medium'),
  resolution: z.string().trim().max(4000).optional().default(''),
  assignedTo: z.string().trim().max(160).optional().default(''),
});

// ── Dispatch ─────────────────────────────────────────────────
const dispatchSchema = z.object({
  dispatchNo: z.string().optional(),
  invoiceId: objectId.optional(),
  invoiceNo: z.string().default(''),
  challanId: objectId.optional(),
  challanNo: z.string().default(''),
  customerName: z.string().default(''),
  customerPhone: z.string().default(''),
  shippingAddress: z.string().default(''),
  items: z.array(z.object({
    productId: objectId.optional(),
    name: z.string().min(1, 'Item name required'),
    qty: z.number().nonnegative(),
    packing: z.number().int().min(1).default(1),
    batchNo: z.string().default(''),
  })).default([]),
  transporter: z.string().default(''),
  lrNo: z.string().default(''),
  vehicleNo: z.string().default(''),
  courierName: z.string().default(''),
  trackingId: z.string().default(''),
  trackingUrl: z.string().default(''),
  // logisticsFields() copies dispatchDate and the model stores it; the schema named neither
  // it nor anything else the date could arrive in, so a supplied date was always dropped.
  dispatchDate: z.string().or(z.date()).optional(),
  notes: z.string().default(''),
  totalBoxes: z.number().default(0),
  totalWeight: z.string().default(''),
  freightCharge: z.number().default(0),
  proofOfDelivery: z.object({
    recipientName: z.string().trim().min(1).max(160),
    receivedAt: z.string().or(z.date()),
    condition: z.enum(['accepted', 'damaged', 'shortage', 'refused']),
    notes: z.string().max(2000).optional().default(''),
    signatureUrl: z.string().url().or(z.literal('')).optional().default(''),
    photoUrl: z.string().url().or(z.literal('')).optional().default(''),
    latitude: z.number().min(-90).max(90).optional().nullable(),
    longitude: z.number().min(-180).max(180).optional().nullable()
  }).optional(),
  status: z.enum(['pending', 'dispatched', 'in_transit', 'out_for_delivery', 'delivered', 'returned']).default('dispatched'),
});

// PATCH /api/dispatches/:id — no defaults on partial updates. In particular,
// source fields stay visible to the route's immutable-source guard.
const dispatchUpdateSchema = z.object({
  dispatchNo: z.string().optional(),
  invoiceId: objectId.optional(),
  invoiceNo: z.string().optional(),
  challanId: objectId.optional(),
  challanNo: z.string().optional(),
  customerName: z.string().optional(),
  customerPhone: z.string().optional(),
  shippingAddress: z.string().optional(),
  items: z.array(z.object({
    productId: objectId.optional(),
    name: z.string().min(1),
    qty: z.number().nonnegative(),
    packing: z.number().int().min(1).optional(),
    batchNo: z.string().optional(),
  })).optional(),
  transporter: z.string().optional(),
  lrNo: z.string().optional(),
  vehicleNo: z.string().optional(),
  courierName: z.string().optional(),
  trackingId: z.string().optional(),
  trackingUrl: z.string().optional(),
  totalBoxes: z.number().nonnegative().optional(),
  totalWeight: z.string().optional(),
  freightCharge: z.number().nonnegative().optional(),
  status: z.enum(['pending', 'dispatched', 'in_transit', 'out_for_delivery', 'delivered', 'returned']).optional(),
  notes: z.string().optional(),
  dispatchDate: z.string().or(z.date()).optional(),
  proofOfDelivery: dispatchSchema.shape.proofOfDelivery,
}).strict();

// ── ManufacturingUnit ────────────────────────────────────────
const manufacturingUnitSchema = z.object({
  name: z.string().min(1, 'Manufacturing unit name required'),
  code: z.string().min(1, 'Manufacturing unit code required'),
  addressLine1: z.string().default(''),
  city: z.string().default(''),
  state: z.string().default(''),
  pincode: z.string().default(''),
  contactPerson: z.string().default(''),
  phone: z.string().default(''),
  isActive: z.boolean().default(true),
});

// ── SystemSettings ───────────────────────────────────────────
const systemSettingsSchema = z.object({}).passthrough();

// ── RBAC ─────────────────────────────────────────────────────
const rbacPermissionsSchema = z.object({
  role: z.string().min(1).optional(),
  permissions: z.array(z.string()).optional(),
  mfaPermissions: z.array(z.string()).optional(),
  label: z.string().optional(),
  description: z.string().optional(),
});

const workspaceProfileSchema = z.object({
  workspaceProfile: z.enum(['office', 'mr', 'factory', 'accounts']),
  reason: z.string().trim().min(3).max(500),
});

const workspacesFlagSchema = z.object({
  enabled: z.boolean(),
  reason: z.string().trim().min(3).max(500),
});

// ── Web Query ────────────────────────────────────────────────
const querySubmitSchema = z.object({
  name: z.string().trim().min(1),
  email: z.string().email(),
  phone: z.string().trim().min(1),
  productName: z.string().trim().min(1),
  productId: objectId.optional(),
  query: z.string().trim().min(1),
});

const queryConvertSchema = z.object({
  customerId: objectId.optional(),
  customerName: z.string().min(1),
  notes: z.string().default(''),
});

// ── Sales Target ─────────────────────────────────────────────
const salesTargetSchema = z.object({
  agentId: objectId.optional(),
  agentName: z.string().default(''),
  month: z.string().min(1),
  year: z.number().int(),
  targetAmount: z.number().positive(),
  notes: z.string().max(2000).optional().default(''),
});

// ── Feedback ──────────────────────────────────────────────────
const feedbackCreateSchema = z.object({
  screen: z.string().trim().min(1, 'Say which screen you were on.').max(200),
  category: z.enum(['bug', 'idea', 'question']).default('bug'),
  severity: z.enum(['low', 'medium', 'high']).default('medium'),
  message: z.string().trim().min(10, 'Tell us a little more — at least 10 characters.').max(4000, 'Keep it under 4000 characters.'),
});

const feedbackUpdateSchema = z.object({
  status: z.enum(['open', 'triaged', 'resolved', 'closed']).optional(),
  reply: z.string().trim().max(4000, 'Keep the reply under 4000 characters.').optional(),
});

// ── Verification ─────────────────────────────────────────────
const gstinVerifySchema = z.object({
  // Trim first so a padded value reaches the handler's uppercase/format check
  // instead of failing on length.
  gstin: z.string().trim().length(15),
});

// ── Batch Production Stage Advance ────────────────────────────
const batchStageUpdateSchema = z.object({
  status: z.enum(['pending', 'in_progress', 'completed', 'skipped', 'failed']).optional(),
  notes: z.string().optional(),
  completedBy: z.string().optional(),
  equipmentId: objectId.optional().nullable(),
  inputQty: z.number().min(0).optional(),
  outputQty: z.number().min(0).optional(),
  actualYieldQty: z.number().min(0).optional(),
  lossReason: z.string().optional(),
  stageIngredients: z.array(z.object({
    rawMaterialId: z.string(),
    qtyNeeded: z.number().min(0),
    wastage: z.number().min(0).optional(),
    itemType: z.string().optional(),
    lossReason: z.string().optional(),
  })).optional(),
  yields: z.array(yieldItemSchema).optional(),
});

const cleaningAdjustmentSchema = z.object({
  cleanedQty: z.number().min(0),
  notes: z.string().default(''),
});

const batchCancelSchema = z.object({
  reason: z.string().optional().default(''),
});

const batchDocumentAddSchema = z.object({
  name: z.string().min(1, 'Document name required'),
  url: z.string().url('Valid document URL required'),
});

const batchDocumentRemoveSchema = z.object({
  url: z.string().url('Valid document URL required'),
});

// ── Exports ──────────────────────────────────────────────────
// CSP reports arrive in whatever shape the browser's version of the spec sends:
// the legacy {"csp-report": {...}} object, or a Reporting API array. The shape is
// not ours to constrain; only the two envelopes are accepted so the handler can
// read a field without trusting an arbitrary body.
const cspReportSchema = z.union([z.record(z.string(), z.unknown()), z.array(z.unknown())]);

// What a crashed screen is allowed to say about itself. Every field is capped because the
// sender is a phone that may be offline, half-updated, or not ours at all.
const clientErrorSchema = z.object({
  name: z.string().trim().max(120).optional(),
  message: z.string().trim().min(1).max(500),
  stack: z.string().max(4000).optional(),
  componentStack: z.string().max(4000).optional(),
  screen: z.string().trim().max(200).optional(),
  appVersion: z.string().trim().max(60).optional(),
  platform: z.enum(['ios', 'android', 'web', 'windows', 'macos', 'unknown']).optional(),
  userId: z.string().trim().max(64).optional(),
  // The client computes this so the same failure groups across sessions; the server falls
  // back to its own fingerprint when a report predates the field.
  signature: z.string().trim().max(200).optional(),
}).strict();

module.exports = {
  cspReportSchema,
  clientErrorSchema,
  productSchema,
  customerSchema,
  invoiceSchema,
  quotationSchema,
  stockMovementSchema,
  orderSchema,
  warehouseSchema,
  manufacturingUnitSchema,
  userSchema,
  loginSchema,
  changePasswordSchema,
  updateProfileSchema,
  vendorSchema,
  inventoryEntrySchema,
  paymentSchema,
  creditNoteSchema,
  sampleSchema,
  batchProductionSchema,
  batchCompleteSchema,
  challanSchema,
  rawMaterialSchema,
  rawMaterialEntrySchema,
  bomSchema,
  contactSchema,
  interactionSchema,
  medicalRepSchema,
  mrCheckinSchema,
  mrVisitSchema,
  mrAssignmentUpdateSchema,
  mrAssignmentSchema,
  mrExpenseSchema,
  mrTourPlanSchema,
  mrSampleIssueSchema,
  mrLeaveSchema,
  customerPricingSchema,
  pricingResolveSchema,
  volumeTierSchema,
  consignmentDispatchSchema,
  consignmentSettleSchema,
  paymentAllocateSchema,
  purchaseOrderSchema,
  grnSchema,
  productionPlanSchema,
  equipmentSchema,
  deviationCapaSchema,
  leadSchema,
  leadStageSchema,
  trainingRecordSchema,
  trainingVerificationSchema,
  taskSchema,
  campaignSchema,
  complaintSchema,
  dispatchSchema,
  dispatchUpdateSchema,
  systemSettingsSchema,
  rbacPermissionsSchema,
  workspaceProfileSchema,
  workspacesFlagSchema,
  querySubmitSchema,
  queryConvertSchema,
  salesTargetSchema,
  feedbackCreateSchema,
  feedbackUpdateSchema,
  gstinVerifySchema,
  batchStageUpdateSchema,
  batchCancelSchema,
  batchDocumentAddSchema,
  batchDocumentRemoveSchema,
  cleaningAdjustmentSchema,
  objectId,
  productItem,
  orderItem,
  smItem,
  invoiceItem,
  challanItem,
  sampleItem,
  bomIngredient,
  addressObj,
};