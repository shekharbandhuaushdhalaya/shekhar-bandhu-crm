const PurchaseRequisition = require('../models/PurchaseRequisition');
const PurchaseOrder = require('../models/PurchaseOrder');
const Order = require('../models/Order');
const ProductQualitySpecification = require('../models/ProductQualitySpecification');
const RawMaterialQualitySpecification = require('../models/RawMaterialQualitySpecification');
const SupplierReturn = require('../models/SupplierReturn');

/**
 * Record-level approval queue.
 *
 * This is a read-only aggregator over the canonical domain models. It does not
 * approve, reject or post anything: every decision is made by the existing
 * domain endpoint (which owns authority checks, maker-checker, atomic state
 * transitions and audit logging). Each record therefore carries the exact
 * domain action(s) the UI may call, and whether the requesting user is
 * permitted and independent enough to use them.
 */

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 25;

const text = value => (value === undefined || value === null ? '' : String(value));

const SOURCES = [
  {
    type: 'purchase_requisition',
    label: 'Purchase requisitions',
    permission: 'vendor:edit',
    model: PurchaseRequisition,
    filter: { status: 'pending_approval' },
    select: 'requisitionNo department requestedByUserId requestedByName submittedAt createdAt updatedAt items',
    makerField: 'requestedByUserId',
    sortField: 'submittedAt',
    route: '/purchase-requisitions',
    describe: doc => ({
      reference: text(doc.requisitionNo),
      title: `Requisition from ${text(doc.department) || 'department'}`,
      subtitle: `${Array.isArray(doc.items) ? doc.items.length : 0} line item(s)`,
      requestedBy: text(doc.requestedByName),
      requestedAt: doc.submittedAt || doc.createdAt
    }),
    actions: id => [
      { key: 'approve', label: 'Approve', method: 'PATCH', path: `/purchase-requisitions/${id}/approve` },
      { key: 'reject', label: 'Reject', method: 'PATCH', path: `/purchase-requisitions/${id}/reject`, reasonField: 'reason', minReasonLength: 1 }
    ]
  },
  {
    type: 'purchase_order',
    label: 'Purchase orders',
    permission: 'vendor:edit',
    model: PurchaseOrder,
    filter: { status: 'draft' },
    select: 'poNo vendorName totalAmount createdBy createdByUserId createdAt updatedAt',
    makerField: 'createdByUserId',
    sortField: 'createdAt',
    route: '/purchase-orders',
    describe: doc => ({
      reference: text(doc.poNo),
      title: `Purchase order for ${text(doc.vendorName)}`,
      subtitle: '',
      amount: Number.isFinite(Number(doc.totalAmount)) ? Number(doc.totalAmount) : null,
      requestedBy: text(doc.createdBy),
      requestedAt: doc.createdAt
    }),
    // The purchase-order workflow has no reject transition; the UI must not offer one.
    actions: id => [
      { key: 'approve', label: 'Approve', method: 'PATCH', path: `/purchase-orders/${id}/approve` }
    ]
  },
  {
    type: 'sales_order',
    label: 'Sales orders',
    permission: 'order:approve',
    model: Order,
    filter: { approvalStatus: 'pending_approval', status: { $ne: 'cancelled' } },
    select: 'orderNo customerName totalAmount createdByUserId createdBy createdAt updatedAt',
    makerField: 'createdByUserId',
    sortField: 'createdAt',
    route: '/orders',
    describe: doc => ({
      reference: text(doc.orderNo),
      title: `Order for ${text(doc.customerName)}`,
      subtitle: '',
      amount: Number.isFinite(Number(doc.totalAmount)) ? Number(doc.totalAmount) : null,
      requestedBy: text(doc.createdBy),
      requestedAt: doc.createdAt
    }),
    actions: id => [
      { key: 'approve', label: 'Approve', method: 'PATCH', path: `/orders/${id}/approve` },
      { key: 'reject', label: 'Reject', method: 'PATCH', path: `/orders/${id}/reject`, reasonField: 'reason', minReasonLength: 10 }
    ]
  },
  {
    type: 'product_quality_specification',
    label: 'Product quality specifications',
    permission: 'quality:approve',
    model: ProductQualitySpecification,
    filter: { status: 'draft' },
    select: 'productId specificationVersion dosageForm createdByUserId createdByName createdAt updatedAt',
    populate: { path: 'productId', select: 'name' },
    makerField: 'createdByUserId',
    sortField: 'createdAt',
    route: '/compliance',
    describe: doc => ({
      reference: `v${text(doc.specificationVersion)}`,
      title: `${(doc.productId && doc.productId.name) || 'Product'} specification`,
      subtitle: text(doc.dosageForm),
      requestedBy: text(doc.createdByName),
      requestedAt: doc.createdAt
    }),
    // No reject transition exists for specifications; they remain draft until corrected.
    actions: id => [
      { key: 'approve', label: 'Approve', method: 'PATCH', path: `/manufacturing/quality-specifications/${id}/approve` }
    ]
  },
  {
    type: 'raw_material_quality_specification',
    label: 'Incoming material specifications',
    permission: 'quality:approve',
    model: RawMaterialQualitySpecification,
    filter: { status: 'draft' },
    select: 'materialName specificationVersion createdByUserId createdByName createdAt updatedAt',
    makerField: 'createdByUserId',
    sortField: 'createdAt',
    route: '/incoming-qc',
    describe: doc => ({
      reference: `v${text(doc.specificationVersion)}`,
      title: `${text(doc.materialName)} incoming specification`,
      subtitle: '',
      requestedBy: text(doc.createdByName),
      requestedAt: doc.createdAt
    }),
    actions: id => [
      { key: 'approve', label: 'Approve', method: 'PATCH', path: `/manufacturing/raw-material-quality-specifications/${id}/approve` }
    ]
  },
  {
    type: 'supplier_return',
    label: 'Supplier returns',
    permission: 'vendor:approve',
    model: SupplierReturn,
    filter: { status: 'pending_approval' },
    select: 'returnNo vendorName itemName qty unit requestedByUserId requestedByName createdAt updatedAt',
    makerField: 'requestedByUserId',
    sortField: 'createdAt',
    route: '/grn',
    describe: doc => ({
      reference: text(doc.returnNo),
      title: `Return to ${text(doc.vendorName)}`,
      subtitle: `${text(doc.itemName)} — ${Number(doc.qty || 0)} ${text(doc.unit)}`.trim(),
      requestedBy: text(doc.requestedByName),
      requestedAt: doc.createdAt
    }),
    actions: id => [
      { key: 'approve', label: 'Approve', method: 'PATCH', path: `/purchase-orders/supplier-returns/${id}/approve`, fixedBody: { decision: 'approved' }, reasonField: 'reviewNotes', minReasonLength: 10 },
      // The domain endpoint also requires reviewNotes (>= 10 chars) when rejecting; the UI sends the same text in both fields.
      { key: 'reject', label: 'Reject', method: 'PATCH', path: `/purchase-orders/supplier-returns/${id}/approve`, fixedBody: { decision: 'rejected' }, reasonField: 'rejectionReason', mirrorReasonTo: 'reviewNotes', minReasonLength: 10 }
    ]
  }
];

function clampLimit(value) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_LIMIT;
  return Math.min(parsed, MAX_LIMIT);
}

function sourceTypes() {
  return SOURCES.map(source => source.type);
}

/**
 * Builds the pending-approval queue for one user.
 * @param {{ canSee: (permission: string) => boolean, userId: string, type?: string, limit?: number|string }} options
 */
async function buildApprovalQueue({ canSee, userId, type, limit }) {
  const perSourceLimit = clampLimit(limit);
  const selected = SOURCES.filter(source => (!type || source.type === type) && canSee(source.permission));

  const settled = await Promise.allSettled(selected.map(async source => {
    let query = source.model.find(source.filter).select(source.select).sort({ [source.sortField]: -1, _id: -1 }).limit(perSourceLimit);
    if (source.populate) query = query.populate(source.populate.path, source.populate.select);
    const [docs, total] = await Promise.all([query.lean(), source.model.countDocuments(source.filter)]);
    return { source, docs, total };
  }));

  const items = [];
  const sources = [];
  let partial = false;
  settled.forEach((result, index) => {
    const source = selected[index];
    if (result.status === 'rejected') {
      partial = true;
      sources.push({ type: source.type, label: source.label, total: null, returned: 0, truncated: false, unavailable: true });
      return;
    }
    const { docs, total } = result.value;
    docs.forEach(doc => {
      const id = String(doc._id);
      const makerId = doc[source.makerField] ? String(doc[source.makerField]) : '';
      const independent = !makerId || makerId !== String(userId);
      items.push({
        sourceType: source.type,
        sourceLabel: source.label,
        id,
        ...source.describe(doc),
        status: 'pending',
        // Concurrency token: domain endpoints re-check state atomically, and
        // the UI re-reads the queue on any 409 conflict.
        version: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
        canDecide: independent,
        blockedReason: independent ? null : 'MAKER_CHECKER_SELF',
        route: source.route,
        actions: independent ? source.actions(id) : []
      });
    });
    sources.push({
      type: source.type,
      label: source.label,
      total,
      returned: docs.length,
      truncated: total > docs.length,
      unavailable: false
    });
  });

  items.sort((a, b) => new Date(b.requestedAt || 0) - new Date(a.requestedAt || 0));
  return { items, sources, partial, generatedAt: new Date().toISOString() };
}

module.exports = { buildApprovalQueue, sourceTypes, MAX_LIMIT, DEFAULT_LIMIT };
