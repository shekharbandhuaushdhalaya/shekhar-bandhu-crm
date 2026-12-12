const PROTECTED_DRAFT_FIELDS = new Set([
  '_id', '__v', 'createdAt', 'updatedAt', 'firmId', 'tenantId',
  'type', 'invoiceNo', 'firmDetails', 'isFinalized', 'status', 'amountPaid',
  'payments', 'sourceDocType', 'sourceDocId'
]);

// `invoiceNo` is the supplier's own number on a purchase draft, so it is the one
// protected field a create request may set. Everything else describes state the
// server owns.
const PROTECTED_DRAFT_CREATE_FIELDS = new Set(
  [...PROTECTED_DRAFT_FIELDS].filter(field => field !== 'invoiceNo')
);

function isUnsafeKey(field) {
  return field.startsWith('$') || field.includes('.') || ['__proto__', 'prototype', 'constructor'].includes(field);
}

function sanitizeFields(data, protectedFields) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  return Object.fromEntries(
    Object.entries(data).filter(([field]) => !isUnsafeKey(field) && !protectedFields.has(field))
  );
}

function sanitizeInvoiceDraftUpdate(updateData = {}) {
  return sanitizeFields(updateData, PROTECTED_DRAFT_FIELDS);
}

function sanitizeInvoiceDraftCreate(createData = {}) {
  return sanitizeFields(createData, PROTECTED_DRAFT_CREATE_FIELDS);
}

module.exports = {
  sanitizeInvoiceDraftUpdate,
  sanitizeInvoiceDraftCreate,
  PROTECTED_DRAFT_FIELDS,
  PROTECTED_DRAFT_CREATE_FIELDS,
};
