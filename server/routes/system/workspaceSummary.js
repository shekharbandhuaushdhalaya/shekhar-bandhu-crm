const express = require('express');
const { getRolePermissions } = require('../../middleware/authorize');
const { hasPermission } = require('../../utils/permissions');
const DoctorApprovalRequest = require('../../models/DoctorApprovalRequest');
const PurchaseRequisition = require('../../models/PurchaseRequisition');
const GoodsReceivedNote = require('../../models/GoodsReceivedNote');
const SalesReturn = require('../../models/SalesReturn');
const BankStatement = require('../../models/BankStatement');
const MrExpense = require('../../models/MrExpense');
const SupplierReturn = require('../../models/SupplierReturn');

const { buildApprovalQueue, sourceTypes } = require('../../services/approvalQueueService');
const { sendInternalError } = require('../../utils/sendInternalError');

const router = express.Router();
const QUEUE_PERMISSIONS = {
  mrExpenses: 'mr:approveExpenses',
  supplierReturns: 'vendor:approve',
  doctorOnboarding: 'mr:approveDoctors',
  purchaseRequisitions: 'vendor:edit',
  goodsReceipts: 'manufacturing:qcApprove',
  salesReturns: 'quality:approve',
  bankVerification: 'payment:create'
};

router.get('/approval-summary', async (req, res) => {
  try {
    const role = req.user?.firmRole || req.user?.role;
    if (!role) return res.status(401).json({ error: 'Unauthorized' });
    const permissions = await getRolePermissions(role, req.user?.firmId);
    const canSee = permission => permissions.includes('*') || hasPermission(permissions, permission);
    const userId = req.user?.id || req.user?._id;
    const counts = {};
    const jobs = [];

    // The source /expenses/all queue also requires requireMrOrganizationScope,
    // which is intentionally limited to firm admins and owners.
    if (['admin', 'owner'].includes(String(role).toLowerCase()) && canSee(QUEUE_PERMISSIONS.mrExpenses)) {
      jobs.push(MrExpense.countDocuments({ status: 'pending' })
        .then(value => { counts.mrExpenses = value; }));
    }
    if (canSee(QUEUE_PERMISSIONS.doctorOnboarding)) {
      jobs.push(DoctorApprovalRequest.countDocuments({
        status: 'pending',
        approvalChain: { $elemMatch: { $or: [{ approverUserId: userId }, { delegatedToUserId: userId }], status: 'pending' } }
      }).then(value => { counts.doctorOnboarding = value; }));
    }
    if (canSee(QUEUE_PERMISSIONS.purchaseRequisitions)) {
      jobs.push(PurchaseRequisition.countDocuments({ status: 'pending_approval' })
        .then(value => { counts.purchaseRequisitions = value; }));
    }
    if (canSee(QUEUE_PERMISSIONS.supplierReturns)) {
      jobs.push(SupplierReturn.countDocuments({ status: 'pending_approval' })
        .then(value => { counts.supplierReturns = value; }));
    }
    if (canSee(QUEUE_PERMISSIONS.goodsReceipts)) {
      jobs.push(GoodsReceivedNote.countDocuments({ status: 'pending_verification' })
        .then(value => { counts.goodsReceipts = value; }));
    }
    if (canSee(QUEUE_PERMISSIONS.salesReturns)) {
      jobs.push(SalesReturn.countDocuments({
        status: 'draft',
        items: { $elemMatch: { qcDisposition: 'pending' } }
      }).then(value => { counts.salesReturns = value; }));
    }
    if (canSee(QUEUE_PERMISSIONS.bankVerification)) {
      jobs.push(BankStatement.countDocuments({ reviewStatus: 'pending' })
        .then(value => { counts.bankVerification = value; }));
    }

    await Promise.all(jobs);
    return res.json({ counts, generatedAt: new Date().toISOString(), partial: false });
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'Unable to load approval queue summary' });
  }
});

// Record-level pending approvals. Read-only: decisions are made through the
// domain endpoints listed in each item's `actions`, which keep ownership of
// authorization, maker-checker, atomic transitions and audit logging.
router.get('/approvals', async (req, res) => {
  try {
    const role = req.user?.firmRole || req.user?.role;
    if (!role) return res.status(401).json({ error: 'Unauthorized' });
    const type = req.query.type ? String(req.query.type) : undefined;
    if (type && !sourceTypes().includes(type)) return res.status(400).json({ error: 'Unknown approval type' });
    const permissions = await getRolePermissions(role, req.user?.firmId);
    const canSee = permission => permissions.includes('*') || hasPermission(permissions, permission);
    const userId = req.user?.id || req.user?._id;
    const queue = await buildApprovalQueue({ canSee, userId, role, type, limit: req.query.limit });
    return res.json(queue);
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'Unable to load approval queue' });
  }
});

module.exports = router;
