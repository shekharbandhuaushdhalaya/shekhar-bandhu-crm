function assertCanRejectStockTransfer(transfer) {
  if (!transfer || transfer.status !== 'pending') {
    const error = new Error(
      'Only pending stock transfers can be rejected. Transfers already in transit must use the Challan reversal workflow, and completed transfers cannot be rejected.'
    );
    error.code = 'TRANSFER_REJECTION_STATE_CONFLICT';
    error.statusCode = 409;
    throw error;
  }
  return true;
}

function assertCanApproveStockTransfer(transfer) {
  if (!transfer || transfer.status !== 'pending') {
    const error = new Error('Only pending stock transfers can be approved.');
    error.code = 'TRANSFER_APPROVAL_STATE_CONFLICT';
    error.statusCode = 409;
    throw error;
  }
  return true;
}

function getStockTransferRejectionReason(body = {}) {
  return String(body.rejectionReason ?? body.reason ?? '').trim();
}

module.exports = { assertCanApproveStockTransfer, assertCanRejectStockTransfer, getStockTransferRejectionReason };
