const express = require('express');
const mongoose = require('mongoose');
const { authorize } = require('../../middleware/authorize');
const { logAction } = require('../../utils/auditLogger');
const { escapeRegex } = require('../../utils/escapeRegex');
const MedicalRepresentative = require('../../models/MedicalRepresentative');
const Doctor = require('../../models/Doctor');
const UserFirm = require('../../models/UserFirm');
const idempotency = require('../../middleware/idempotency');
const Customer = require('../../models/Customer');
const SalesHierarchyNode = require('../../models/SalesHierarchyNode');
const DoctorApprovalRequest = require('../../models/DoctorApprovalRequest');
const DoctorAssignmentAudit = require('../../models/DoctorAssignmentAudit');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const { sendInternalError } = require('../../utils/sendInternalError');
const { BusinessError, respondWithError, safeMessage } = require('../../utils/httpErrors');

// Shape-only schemas. Authority, approval-chain and duplicate rules stay in the
// handlers so SAMPLE_QUOTA_POLICY_AUTHORITY_REQUIRED and friends still surface.
const govSchemas = {
  hierarchy: z.object({
    title: z.string().optional(),
    levelKey: z.string().optional(),
    levelOrder: z.number().optional(),
    parentUserId: z.string().nullable().optional(),
    region: z.string().optional(),
    zone: z.string().optional(),
    territories: z.array(z.string()).optional(),
  }).passthrough().default({}),
  doctor: z.object({ monthlySampleQuota: z.union([z.number(), z.string()]).nullable().optional() }).passthrough(),
  duplicateReview: z.object({ outcome: z.string().optional(), comments: z.string().optional() }).passthrough().default({}),
  decision: z.object({ decision: z.string().optional(), comments: z.string().optional() }).passthrough().default({}),
  delegate: z.object({ delegateToUserId: z.string().optional() }).passthrough().default({}),
  transfer: z.object({
    territory: z.string().optional(),
    territories: z.array(z.string()).optional(),
    reportingTo: z.string().nullable().optional(),
    reason: z.string().optional(),
    doctorAssignments: z.array(z.unknown()).optional(),
  }).passthrough().default({}),
};

const router = express.Router();
const ID = /^[a-fA-F0-9]{24}$/;
const ADMIN_ROLES = new Set(['admin', 'owner']);
const isAdmin = req => ADMIN_ROLES.has(String(req.user?.firmRole || req.user?.role || '').toLowerCase());
const actorId = req => req.user?.id || req.user?._id;
const actorName = req => req.user?.name || req.user?.email || 'Organisation user';
const clean = value => typeof value === 'string' ? value.trim() : '';

async function getActorMr(req) {
  if (req.user?.mrId && ID.test(String(req.user.mrId))) return MedicalRepresentative.findById(req.user.mrId);
  const email = clean(req.user?.email).toLowerCase();
  return email ? MedicalRepresentative.findOne({ email }) : null;
}
const getHierarchy = userId => {
  const rawId = String(userId || '');
  if (!ID.test(rawId)) return null;
  return SalesHierarchyNode.findOne({ userId: new mongoose.Types.ObjectId(rawId), isActive: true }).lean();
};

async function canManageMr(req, mr) {
  if (isAdmin(req)) return true;
  if (!mr || !actorId(req)) return false;
  let cursor = mr.reportingTo;
  const seen = new Set();
  for (let depth = 0; cursor && depth < 20; depth += 1) {
    const key = String(cursor);
    if (seen.has(key)) return false;
    seen.add(key);
    if (key === String(actorId(req))) return true;
    const node = await getHierarchy(cursor);
    cursor = node?.parentUserId || null;
  }
  return false;
}

async function canManageUser(req, targetUserId) {
  if (isAdmin(req)) return true;
  if (!actorId(req) || !targetUserId) return false;
  const actorAncestors = new Set([String(actorId(req))]);
  let actorCursor = actorId(req);
  for (let depth = 0; actorCursor && depth < 20; depth += 1) {
    const node = await getHierarchy(actorCursor);
    actorCursor = node?.parentUserId || null;
    if (actorCursor) actorAncestors.add(String(actorCursor));
  }
  let targetCursor = targetUserId;
  const seen = new Set();
  for (let depth = 0; targetCursor && depth < 20; depth += 1) {
    const key = String(targetCursor);
    if (seen.has(key)) return false;
    seen.add(key);
    if (actorAncestors.has(key)) return true;
    const node = await getHierarchy(targetCursor);
    targetCursor = node?.parentUserId || null;
  }
  return false;
}

async function buildApprovalChain(mr) {
  const chain = [];
  let cursor = mr.reportingTo;
  const seen = new Set();
  for (let depth = 0; cursor && depth < 20; depth += 1) {
    const key = String(cursor);
    if (seen.has(key)) throw Object.assign(new Error('Reporting hierarchy contains a cycle'), { status: 409 });
    seen.add(key);
    const node = await getHierarchy(cursor);
    if (!node) break;
    if (chain.length && Number(node.levelOrder) <= Number(chain[chain.length - 1].levelOrder)) throw Object.assign(new Error('Hierarchy level order must increase at every superior level'), { status: 409 });
    chain.push({ approverUserId: node.userId, roleTitle: node.title, levelKey: node.levelKey, levelOrder: node.levelOrder, dueAt: depth === 0 ? new Date(Date.now() + 48 * 60 * 60 * 1000) : null });
    cursor = node.parentUserId || null;
  }
  if (!chain.length) throw Object.assign(new Error('No active reporting superior is assigned. Ask an administrator to configure the MR hierarchy.'), { status: 409 });
  return chain;
}

function validateDoctor(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const fields = ['name', 'clinicName', 'specialization', 'phone', 'email', 'address', 'city', 'pincode', 'areaName', 'notes', 'preferredTime', 'preferredVisitDay'];
  const snapshot = {};
  for (const field of fields) {
    if (body[field] === undefined) continue;
    if (typeof body[field] !== 'string' || body[field].length > 1000) return null;
    snapshot[field] = body[field].trim();
  }
  if (!snapshot.name) return null;
  if (body.category !== undefined) {
    if (!['A', 'B', 'C', ''].includes(body.category)) return null;
    snapshot.category = body.category;
  }
  if (body.preferredVisitDay !== undefined && !['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', ''].includes(body.preferredVisitDay)) return null;
  for (const field of ['birthday', 'anniversary']) {
    if (body[field] !== undefined) {
      if (body[field] !== null && (typeof body[field] !== 'string' && !(body[field] instanceof Date) || Number.isNaN(Date.parse(body[field])))) return null;
      snapshot[field] = body[field] === null ? null : new Date(body[field]);
    }
  }
  for (const field of ['latitude', 'longitude']) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== 'number' || !Number.isFinite(body[field])) return null;
      snapshot[field] = body[field];
    }
  }
  return snapshot;
}

async function findDuplicateDoctors(snapshot, excludeId = null) {
  const terms = [];
  const exclude = excludeId ? { _id: { $ne: excludeId } } : {};
  if (snapshot.phone) terms.push({ phone: snapshot.phone, ...exclude });
  if (snapshot.email) terms.push({ email: snapshot.email.toLowerCase(), ...exclude });
  if (snapshot.name) terms.push({ name: { $regex: '^' + escapeRegex(snapshot.name) + '$', $options: 'i' }, ...exclude });
  return terms.length ? Doctor.find({ $or: terms }).select('_id name clinicName phone city').limit(10).lean() : [];
}

async function ensureDoctorCustomer(doctor, session) {
  let customer = await Customer.findOne({ linkedDoctorId: doctor._id }).session(session);
  if (!customer) {
    customer = new Customer({
      name: doctor.name,
      company: doctor.clinicName || '',
      phone: doctor.phone || '',
      customerSegment: 'doctor',
      partySubType: 'doctor',
      customerType: 'cash',
      recordTracking: 'cash_ledger',
      paymentTerms: 'Not applicable — HCP engagement profile',
      tradeCategory: 'other',
      linkedDoctorId: doctor._id,
      customerLifecycleStatus: 'active'
    });
    await customer.save({ session });
  }
  doctor.linkedCustomerId = customer._id;
  await doctor.save({ session });
  return customer;
}

// Admin defines the organisation's configurable management seats and reporting tree.
router.get('/hierarchy', authorize('mr:view'), async (req, res) => {
  try {
    const nodes = await SalesHierarchyNode.find({ isActive: true })
      .populate('userId', 'name email role')
      .populate('parentUserId', 'name email')
      .sort({ levelOrder: -1, title: 1 }).lean();
    if (isAdmin(req)) return res.json(nodes);
    const actor = String(actorId(req) || '');
    if (!actor) return res.status(403).json({ error: 'Access denied' });
    const children = new Map();
    for (const node of nodes) {
      const parent = node.parentUserId?._id ? String(node.parentUserId._id) : String(node.parentUserId || '');
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(node);
    }
    const visible = [];
    const queue = [actor];
    const seen = new Set();
    while (queue.length) {
      const current = queue.shift();
      if (seen.has(current)) continue;
      seen.add(current);
      const node = nodes.find(item => String(item.userId?._id || item.userId) === current);
      if (node) visible.push(node);
      for (const child of children.get(current) || []) queue.push(String(child.userId?._id || child.userId));
    }
    return res.json(visible);
  } catch (err) {
    return sendInternalError(err, req, res, { message: 'Unable to load reporting hierarchy' });
  }
});

router.put('/hierarchy/:userId', authorize('mr:manageHierarchy'), idempotency, validate(govSchemas.hierarchy), async (req, res) => {
  try {
    if (!isAdmin(req)) return res.status(403).json({ error: 'Only an administrator can configure hierarchy levels and reporting lines' });
    const { userId } = req.params;
    if (!ID.test(userId)) return res.status(400).json({ error: 'Invalid user identifier' });
    const { title, levelKey, levelOrder, parentUserId, region, zone, territories } = req.body || {};
    if (!clean(title) || !clean(levelKey) || !Number.isInteger(levelOrder) || levelOrder < 1 || levelOrder > 20) return res.status(400).json({ error: 'Title, level key and level order (1–20) are required' });
    if (parentUserId && (!ID.test(parentUserId) || parentUserId === userId)) return res.status(400).json({ error: 'Invalid reporting superior' });
    if (!ID.test(String(req.user.firmId || ''))) return res.status(403).json({ error: 'A valid firm context is required' });
    const firmObjectId = new mongoose.Types.ObjectId(String(req.user.firmId));
    const membership = await UserFirm.findOne({ userId: new mongoose.Types.ObjectId(userId), firmId: firmObjectId, active: true }).lean();
    if (!membership) return res.status(404).json({ error: 'User does not have active membership in this firm' });
    if (parentUserId) {
      const parentMembership = await UserFirm.findOne({ userId: new mongoose.Types.ObjectId(parentUserId), firmId: firmObjectId, active: true }).lean();
      if (!parentMembership) return res.status(404).json({ error: 'Reporting superior does not have active membership in this firm' });
      const parentNode = await getHierarchy(parentUserId);
      const parentRole = String(parentMembership.role || '').toLowerCase();
      if (!parentNode && !['admin', 'owner'].includes(parentRole)) {
        return res.status(409).json({ error: 'A non-administrator reporting superior must first have an active hierarchy seat' });
      }
      if (parentNode && Number(parentNode.levelOrder) <= levelOrder) {
        return res.status(409).json({ error: 'A reporting superior must have a higher hierarchy level order than the subordinate' });
      }
    }
    let cursor = parentUserId;
    const seen = new Set([userId]);
    for (let depth = 0; cursor && depth < 20; depth += 1) {
      if (seen.has(String(cursor))) return res.status(409).json({ error: 'This reporting assignment would create a hierarchy cycle' });
      seen.add(String(cursor));
      const parent = await getHierarchy(cursor);
      cursor = parent?.parentUserId || null;
    }
    const node = await SalesHierarchyNode.findOneAndUpdate(
      { userId },
      { $set: {
        title: clean(title), levelKey: clean(levelKey).toLowerCase(), levelOrder,
        parentUserId: parentUserId || null, region: clean(region), zone: clean(zone),
        territories: Array.isArray(territories) ? territories.filter(v => typeof v === 'string').map(v => v.trim()).filter(Boolean).slice(0, 100) : [],
        updatedBy: actorId(req), isActive: true
      } },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );
    res.json(node);
    await logAction({ action: 'MR_HIERARCHY_UPDATED', description: 'Updated sales reporting hierarchy', details: { userId, parentUserId: parentUserId || null, title, levelKey, levelOrder }, req });
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the medical representative governance request' }); }
});

router.get('/approvals', authorize('mr:view'), async (req, res) => {
  const requests = await DoctorApprovalRequest.find({ status: 'pending' })
    .populate('doctorId').populate('mrId', 'name code territory').sort({ submittedAt: 1 }).lean();
  const visible = isAdmin(req) ? requests : requests.filter(request => {
    const step = request.approvalChain?.[request.currentApprovalIndex];
    return step && (String(step.approverUserId) === String(actorId(req)) || String(step.delegatedToUserId || '') === String(actorId(req)));
  });
  res.json(visible.map(request => ({ ...request, isOverdue: Boolean(request.approvalChain?.[request.currentApprovalIndex]?.dueAt && new Date(request.approvalChain[request.currentApprovalIndex].dueAt) < new Date()) })));
});

router.get('/my-doctor-requests', authorize('mr:view'), async (req, res) => {
  const mr = await getActorMr(req);
  if (!mr) return res.status(403).json({ error: 'Medical representative profile not found' });
  const requests = await DoctorApprovalRequest.find({ mrId: mr._id }).populate('doctorId').sort({ submittedAt: -1 }).lean();
  res.json(requests);
});

router.post('/doctors', authorize('mr:create'), idempotency, validate(govSchemas.doctor), async (req, res) => {
  try {
    const mr = await getActorMr(req);
    if (!mr || !mr.isActive) return res.status(403).json({ error: 'Active medical representative profile not found' });
    if (req.body?.monthlySampleQuota !== undefined && req.body.monthlySampleQuota !== null && req.body.monthlySampleQuota !== '') {
      return res.status(403).json({ error: 'Only an administrator or owner may configure a doctor monthly sample quota', code: 'SAMPLE_QUOTA_POLICY_AUTHORITY_REQUIRED' });
    }
    const snapshot = validateDoctor(req.body);
    if (!snapshot) return res.status(400).json({ error: 'Valid doctor name and details are required' });
    const chain = await buildApprovalChain(mr);
    const duplicates = await findDuplicateDoctors(snapshot);
    const session = await mongoose.startSession();
    let doctor;
    let request;
    try {
      await session.withTransaction(async () => {
        doctor = new Doctor({
          ...snapshot, assignedMrId: mr._id, areaName: snapshot.areaName || mr.territory || '',
          approvalStatus: 'pending', isActive: false, submittedByMrId: mr._id,
          assignmentHistory: [{ mrId: mr._id, territory: mr.territory || '', changedBy: actorId(req), reason: 'Initial MR doctor nomination', effectiveAt: new Date() }]
        });
        await doctor.save({ session });
        request = new DoctorApprovalRequest({
          requestNo: 'DCR-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + String(doctor._id).slice(-6).toUpperCase(),
          doctorId: doctor._id, mrId: mr._id, submittedBy: actorId(req), submittedByName: actorName(req),
          doctorSnapshot: snapshot, approvalChain: chain, duplicateCandidates: duplicates.map(d => d._id),
          duplicateCheckStatus: duplicates.length ? 'possible_match' : 'clear',
          events: [{ action: 'submitted', actorId: actorId(req), actorName: actorName(req), roleTitle: 'Medical Representative', comments: duplicates.length ? 'Potential duplicate requires review.' : 'Submitted for approval.' }]
        });
        await request.save({ session });
      });
    } finally {
      await session.endSession();
    }
    res.status(201).json({ doctor, approvalRequest: request, duplicateCandidates: duplicates });
    await logAction({ action: 'DOCTOR_ONBOARDING_SUBMITTED', description: 'MR submitted a doctor for approval', details: { doctorId: doctor._id, requestId: request._id, mrId: mr._id, duplicateCount: duplicates.length }, req });
  } catch (err) { res.status(err.status || 400).json({ error: safeMessage(err, 'Unable to complete the request') }); }
});

router.post('/approvals/:requestId/duplicate-review', authorize('mr:approveDoctors'), idempotency, validate(govSchemas.duplicateReview), async (req, res) => {
  try {
    if (!ID.test(req.params.requestId)) return res.status(400).json({ error: 'Invalid request identifier' });
    const { outcome, comments } = req.body || {};
    if (!['distinct', 'duplicate'].includes(outcome) || !clean(comments)) return res.status(400).json({ error: 'Select distinct or duplicate and provide review comments' });
    const request = await DoctorApprovalRequest.findById(req.params.requestId);
    if (!request || request.status !== 'pending') return res.status(404).json({ error: 'Pending approval request not found' });
    const step = request.approvalChain[request.currentApprovalIndex];
    const assigned = step && (String(step.approverUserId) === String(actorId(req)) || String(step.delegatedToUserId || '') === String(actorId(req)));
    if (!isAdmin(req) && !assigned) return res.status(403).json({ error: 'Only the current approver or administrator can review possible duplicates' });
    if (outcome === 'duplicate') {
      const at = new Date();
      if (step) { step.status = 'rejected'; step.actedBy = actorId(req); step.actedAt = at; step.comments = clean(comments); }
      request.status = 'rejected'; request.rejectionReason = clean(comments); request.completedAt = at;
      await Doctor.findByIdAndUpdate(request.doctorId, { $set: { approvalStatus: 'rejected', isActive: false } });
    } else request.duplicateCheckStatus = 'reviewed';
    request.events.push({ action: 'duplicate_reviewed', actorId: actorId(req), actorName: actorName(req), roleTitle: step?.roleTitle || 'Administrator', comments: clean(comments) });
    await request.save();
    res.json(request);
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the medical representative governance request' }); }
});

router.post('/approvals/:requestId/decision', authorize('mr:approveDoctors'), idempotency, validate(govSchemas.decision), async (req, res) => {
  const session = await mongoose.startSession();
  try {
    if (!ID.test(req.params.requestId)) return res.status(400).json({ error: 'Invalid request identifier' });
    const { decision, comments } = req.body || {};
    if (!['approve', 'reject', 'return'].includes(decision)) return res.status(400).json({ error: 'Decision must be approve, reject or return' });
    if (comments !== undefined && (typeof comments !== 'string' || comments.length > 1000)) return res.status(400).json({ error: 'Comments must be at most 1000 characters' });
    if (decision !== 'approve' && !clean(comments)) return res.status(400).json({ error: 'A reason is required when returning or rejecting a doctor nomination' });
    const request = await DoctorApprovalRequest.findById(req.params.requestId);
    if (!request || request.status !== 'pending') return res.status(404).json({ error: 'Pending approval request not found' });
    if (decision === 'approve' && request.duplicateCheckStatus === 'possible_match') return res.status(409).json({ error: 'Potential duplicate must be reviewed before approval', code: 'DUPLICATE_REVIEW_REQUIRED' });
    const step = request.approvalChain[request.currentApprovalIndex];
    if (!step) return res.status(409).json({ error: 'Approval chain is already complete' });
    const admin = isAdmin(req);
    const delegated = String(step.delegatedToUserId || '') === String(actorId(req));
    if (!admin && !delegated && String(step.approverUserId) !== String(actorId(req))) return res.status(403).json({ error: 'This approval is assigned to another superior' });
    if (String(request.submittedBy) === String(actorId(req))) return res.status(403).json({ error: 'A requester cannot approve their own doctor onboarding request, including through administrator override' });
    const note = clean(comments);
    const at = new Date();
    await session.withTransaction(async () => {
      if (decision === 'reject' || decision === 'return') {
        step.status = decision === 'reject' ? 'rejected' : 'pending';
        step.actedBy = actorId(req); step.actedAt = at; step.comments = note;
        request.status = decision === 'reject' ? 'rejected' : 'returned_for_correction';
        request.rejectionReason = decision === 'reject' ? note : '';
        request.completedAt = decision === 'reject' ? at : null;
        request.events.push({ action: decision === 'reject' ? 'rejected' : 'returned', actorId: actorId(req), actorName: actorName(req), roleTitle: step.roleTitle, comments: note, at });
        if (decision === 'reject' || decision === 'return') await Doctor.findByIdAndUpdate(request.doctorId, { $set: { approvalStatus: decision === 'reject' ? 'rejected' : 'returned_for_correction', isActive: false } }, { session });
      } else if (admin) {
        step.status = 'approved'; step.actedBy = actorId(req); step.actedAt = at; step.comments = note || 'Administrator override';
        for (let i = request.currentApprovalIndex + 1; i < request.approvalChain.length; i += 1) request.approvalChain[i].status = 'skipped';
        request.status = 'approved'; request.completedAt = at;
        request.events.push({ action: 'admin_override', actorId: actorId(req), actorName: actorName(req), roleTitle: 'Administrator', comments: note || 'Final approval override', at });
        const doctor = await Doctor.findById(request.doctorId).session(session);
        if (!doctor) throw new BusinessError('Doctor record not found');
        doctor.approvalStatus = 'approved'; doctor.isActive = true; doctor.approvedAt = at; doctor.approvedBy = actorId(req); doctor.monthlySampleQuota = null;
        await doctor.save({ session });
        await ensureDoctorCustomer(doctor, session);
      } else {
        step.status = 'approved'; step.actedBy = actorId(req); step.actedAt = at; step.comments = note;
        request.events.push({ action: 'approved', actorId: actorId(req), actorName: actorName(req), roleTitle: step.roleTitle, comments: note, at });
        if (request.currentApprovalIndex + 1 < request.approvalChain.length) {
          request.currentApprovalIndex += 1;
          request.approvalChain[request.currentApprovalIndex].dueAt = new Date(at.getTime() + 48 * 60 * 60 * 1000);
        } else {
          request.status = 'approved'; request.completedAt = at;
          const doctor = await Doctor.findById(request.doctorId).session(session);
          if (!doctor) throw new BusinessError('Doctor record not found');
          doctor.approvalStatus = 'approved'; doctor.isActive = true; doctor.approvedAt = at; doctor.approvedBy = actorId(req); doctor.monthlySampleQuota = null;
          await doctor.save({ session });
          await ensureDoctorCustomer(doctor, session);
        }
      }
      await request.save({ session });
    });
    res.json(request);
    await logAction({ action: 'DOCTOR_ONBOARDING_DECISION', description: 'Superior acted on doctor onboarding request', details: { requestId: request._id, decision, status: request.status, approvalLevel: step.roleTitle }, req });
  } catch (err) { res.status(err.status || 400).json({ error: safeMessage(err, 'Unable to complete the request') }); }
  finally { await session.endSession(); }
});

router.post('/approvals/:requestId/resubmit', authorize('mr:create'), idempotency, validate(govSchemas.doctor), async (req, res) => {
  try {
    if (!ID.test(req.params.requestId)) return res.status(400).json({ error: 'Invalid request identifier' });
    const mr = await getActorMr(req);
    const request = await DoctorApprovalRequest.findById(req.params.requestId);
    if (!mr || !request || String(request.mrId) !== String(mr._id) || request.status !== 'returned_for_correction') return res.status(404).json({ error: 'Correctable doctor request not found' });
    if (req.body?.monthlySampleQuota !== undefined && req.body.monthlySampleQuota !== null && req.body.monthlySampleQuota !== '') {
      return res.status(403).json({ error: 'Only an administrator or owner may configure a doctor monthly sample quota', code: 'SAMPLE_QUOTA_POLICY_AUTHORITY_REQUIRED' });
    }
    const snapshot = validateDoctor(req.body);
    if (!snapshot) return res.status(400).json({ error: 'Valid doctor name and details are required' });
    const chain = await buildApprovalChain(mr);
    const duplicates = await findDuplicateDoctors(snapshot, request.doctorId);
    const doctor = await Doctor.findById(request.doctorId);
    if (!doctor) return res.status(404).json({ error: 'Doctor record not found' });
    Object.assign(doctor, snapshot, { approvalStatus: 'pending', isActive: false, monthlySampleQuota: null });
    await doctor.save();
    request.doctorSnapshot = snapshot; request.approvalChain = chain; request.currentApprovalIndex = 0;
    request.status = 'pending'; request.completedAt = null; request.rejectionReason = '';
    request.duplicateCandidates = duplicates.map(d => d._id);
    request.duplicateCheckStatus = duplicates.length ? 'possible_match' : 'clear';
    request.events.push({ action: 'submitted', actorId: actorId(req), actorName: actorName(req), roleTitle: 'Medical Representative', comments: 'Corrected and resubmitted.' });
    await request.save();
    res.json(request);
  } catch (err) { res.status(err.status || 400).json({ error: safeMessage(err, 'Unable to complete the request') }); }
});

router.post('/approvals/:requestId/delegate', authorize('mr:approveDoctors'), idempotency, validate(govSchemas.delegate), async (req, res) => {
  try {
    if (!ID.test(req.params.requestId) || !ID.test(req.body?.delegateToUserId || '')) return res.status(400).json({ error: 'Valid request and delegate user are required' });
    const request = await DoctorApprovalRequest.findById(req.params.requestId);
    if (!request || request.status !== 'pending') return res.status(404).json({ error: 'Pending approval request not found' });
    const step = request.approvalChain[request.currentApprovalIndex];
    if (!step || String(step.approverUserId) !== String(actorId(req))) return res.status(403).json({ error: 'Only the current assigned approver can delegate' });
    const delegate = await getHierarchy(req.body.delegateToUserId);
    const current = await getHierarchy(actorId(req));
    if (!delegate || !current || delegate.levelKey !== current.levelKey) return res.status(400).json({ error: 'Delegation is limited to an active peer at the same hierarchy level' });
    step.delegatedToUserId = delegate.userId;
    request.events.push({ action: 'delegated', actorId: actorId(req), actorName: actorName(req), roleTitle: step.roleTitle, comments: 'Delegated to an approved peer.', toApproverId: delegate.userId });
    await request.save();
    res.json(request);
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the medical representative governance request' }); }
});

// A superior may transfer an MR's territory, reporting line and selected doctor book.
router.post('/mrs/:mrId/transfer', authorize('mr:transferTerritory'), idempotency, validate(govSchemas.transfer), async (req, res) => {
  const session = await mongoose.startSession();
  try {
    if (!ID.test(req.params.mrId)) return res.status(400).json({ error: 'Invalid MR identifier' });
    const mr = await MedicalRepresentative.findById(req.params.mrId);
    if (!mr) return res.status(404).json({ error: 'Medical representative not found' });
    if (!await canManageMr(req, mr)) return res.status(403).json({ error: 'Only an assigned superior or administrator can transfer this MR' });
    const { territory, territories, reportingTo, reason, doctorAssignments } = req.body || {};
    if (!clean(reason) || reason.length > 1000) return res.status(400).json({ error: 'A transfer reason is required' });
    if (territory !== undefined && (typeof territory !== 'string' || territory.length > 150)) return res.status(400).json({ error: 'Invalid territory' });
    if (territories !== undefined && (!Array.isArray(territories) || territories.length > 100 || territories.some(v => typeof v !== 'string' || v.length > 150))) return res.status(400).json({ error: 'Invalid territory list' });
    if (reportingTo !== undefined && reportingTo !== null && !ID.test(reportingTo)) return res.status(400).json({ error: 'Invalid reporting manager' });
    if (reportingTo === null && !isAdmin(req)) return res.status(403).json({ error: 'Only an administrator can remove an MR from the reporting hierarchy' });
    if (doctorAssignments !== undefined && (!Array.isArray(doctorAssignments) || doctorAssignments.length > 500)) return res.status(400).json({ error: 'Doctor assignment changes must be an array of at most 500 entries' });
    if (reportingTo) {
      if (!await getHierarchy(reportingTo)) return res.status(400).json({ error: 'New reporting manager must have an active hierarchy seat' });
      if (!await canManageUser(req, reportingTo)) return res.status(403).json({ error: 'New reporting manager is outside your management scope' });
    }
    const old = { territory: mr.territory, territories: mr.territories, reportingTo: mr.reportingTo };
    const actorNode = await getHierarchy(actorId(req));
    const changesTerritory = territory !== undefined || territories !== undefined;
    if (!isAdmin(req) && changesTerritory) {
      const requestedTerritories = territories !== undefined
        ? territories.map(value => value.trim()).filter(Boolean)
        : (Array.isArray(mr.territories) ? mr.territories.filter(Boolean) : []);
      const primaryTerritory = territory !== undefined ? territory.trim() : (mr.territory || '');
      if (actorNode?.territories?.length) {
        const allowed = new Set(actorNode.territories);
        const allRequested = new Set([...requestedTerritories, ...(primaryTerritory ? [primaryTerritory] : [])]);
        if (!allRequested.size || Array.from(allRequested).some(value => !allowed.has(value))) {
          return res.status(403).json({ error: 'Transfer includes a territory outside your assigned management scope' });
        }
      } else {
        const currentTerritories = Array.isArray(mr.territories) ? mr.territories.filter(Boolean) : [];
        const sameTerritories = territories === undefined ||
          (requestedTerritories.length === currentTerritories.length && requestedTerritories.every(value => currentTerritories.includes(value)));
        const samePrimary = territory === undefined || primaryTerritory === (mr.territory || '');
        if (!sameTerritories || !samePrimary) {
          return res.status(403).json({ error: 'An administrator must assign territory scope before you can change this MR territory' });
        }
      }
    }
    await session.withTransaction(async () => {
      if (territory !== undefined) mr.territory = territory.trim();
      if (territories !== undefined) mr.territories = territories.map(v => v.trim()).filter(Boolean);
      if (reportingTo !== undefined) mr.reportingTo = reportingTo || null;
      mr.territoryHistory.push({ territory: mr.territory, territories: mr.territories, reportingTo: mr.reportingTo, changedBy: actorId(req), reason: clean(reason), effectiveAt: new Date() });
      await mr.save({ session });
      let territoryUpdatedCount = 0;
      if (territory !== undefined || territories !== undefined) {
        const territoryUpdate = await Doctor.updateMany(
          { assignedMrId: mr._id },
          { $set: { areaName: mr.territory || '' }, $push: { assignmentHistory: { mrId: mr._id, previousMrId: mr._id, territory: mr.territory || '', changedBy: actorId(req), reason: clean(reason), effectiveAt: new Date() } } },
          { session }
        );
        territoryUpdatedCount = territoryUpdate.modifiedCount || territoryUpdate.nModified || 0;
      }
      const changed = [];
      for (const item of doctorAssignments || []) {
        if (!item || !ID.test(item.doctorId || '') || !['retain', 'assign', 'unassign'].includes(item.action)) throw new BusinessError('Invalid doctor assignment operation');
        const doctor = await Doctor.findById(new mongoose.Types.ObjectId(item.doctorId)).session(session);
        if (!doctor || String(doctor.assignedMrId || '') !== String(mr._id)) throw new BusinessError('A doctor is not currently assigned to this MR');
        if (item.action === 'assign') {
          if (!ID.test(item.targetMrId || '')) throw new BusinessError('A target MR is required for reassignment');
          const targetMr = await MedicalRepresentative.findById(new mongoose.Types.ObjectId(item.targetMrId)).session(session);
          if (!targetMr || !targetMr.isActive) throw new BusinessError('Target MR is not active');
          if (!await canManageMr(req, targetMr)) throw new BusinessError('Target MR is outside your reporting authority');
          if (!isAdmin(req)) {
            if (actorNode?.territories?.length && !actorNode.territories.includes(targetMr.territory || '')) throw new BusinessError('Target MR is outside your assigned territory scope');
            if (!actorNode?.territories?.length && (targetMr.territory || '') !== (mr.territory || '')) throw new BusinessError('An administrator must assign territory scope before moving doctors across territories');
          }
          doctor.assignmentHistory.push({ mrId: targetMr._id, previousMrId: mr._id, territory: targetMr.territory || '', changedBy: actorId(req), reason: clean(reason), effectiveAt: new Date() });
          doctor.assignedMrId = targetMr._id;
          doctor.areaName = targetMr.territory || '';
        } else if (item.action === 'unassign') {
          doctor.assignmentHistory.push({ mrId: null, previousMrId: mr._id, territory: mr.territory || '', changedBy: actorId(req), reason: clean(reason), effectiveAt: new Date() });
          doctor.assignedMrId = null;
          doctor.areaName = '';
        }
        await doctor.save({ session });
        changed.push({ doctorId: doctor._id, action: item.action, targetMrId: item.targetMrId || null });
      }
      await DoctorAssignmentAudit.create([{
        mrId: mr._id, changedBy: actorId(req), changedByName: actorName(req), reason: clean(reason),
        fromTerritory: old.territory, toTerritory: mr.territory, fromReportingTo: old.reportingTo, toReportingTo: mr.reportingTo,
        territoryUpdatedCount, doctorChanges: changed
      }], { session });
    });
    res.json({ mr, previous: old, reason: clean(reason) });
    await logAction({ action: 'MR_TERRITORY_OR_DOCTOR_TRANSFER', description: 'Superior changed MR territory/reporting/doctor assignments', details: { mrId: mr._id, previous: old, territory: mr.territory, reportingTo: mr.reportingTo, doctorAssignmentCount: (doctorAssignments || []).length, reason }, req });
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the medical representative governance request' }); }
  finally { await session.endSession(); }
});

module.exports = router;
