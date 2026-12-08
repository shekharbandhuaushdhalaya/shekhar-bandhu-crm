const express = require('express');
const mongoose = require('mongoose');
const { authorize } = require('../../middleware/authorize');
const { logAction } = require('../../utils/auditLogger');
const MedicalRepresentative = require('../../models/MedicalRepresentative');
const Doctor = require('../../models/Doctor');
const User = require('../../models/User');
const SalesHierarchyNode = require('../../models/SalesHierarchyNode');
const DoctorApprovalRequest = require('../../models/DoctorApprovalRequest');
const { escapeRegex } = require('../../utils/escapeRegex');

const router = express.Router();
const ID = /^[a-fA-F0-9]{24}$/;
const ADMIN_ROLES = new Set(['admin', 'owner']);
const isAdmin = req => ADMIN_ROLES.has(String(req.user?.firmRole || req.user?.role || '').toLowerCase());
const actorId = req => req.user?.id || req.user?._id;
const actorName = req => req.user?.name || req.user?.email || 'Organisation user';
const clean = value => typeof value === 'string' ? value.trim() : '';
const publicDoctor = doctor => {
  const value = doctor.toObject ? doctor.toObject() : { ...doctor };
  delete value.sampleQuotaUsage;
  return value;
};

async function getActorMr(req) {
  if (req.user?.mrId && ID.test(String(req.user.mrId))) {
    return MedicalRepresentative.findById(req.user.mrId);
  }
  const email = clean(req.user?.email).toLowerCase();
  if (!email) return null;
  return MedicalRepresentative.findOne({ email });
}

async function getHierarchy(userId) {
  return SalesHierarchyNode.findOne({ userId, isActive: true }).lean();
}

async function canManageMr(req, mr, requiredOrder = 0) {
  if (isAdmin(req)) return true;
  if (!mr || !actorId(req)) return false;
  const actorNode = await getHierarchy(actorId(req));
  if (!actorNode || !actorNode.isActive || actorNode.levelOrder < requiredOrder) return false;
  let cursor = mr.reportingTo;
  const seen = new Set();
  for (let depth = 0; cursor && depth < 20; depth += 1) {
    const key = String(cursor);
    if (seen.has(key)) return false;
    seen.add(key);
    if (key === String(actorId(req))) return true;
    const parent = await getHierarchy(cursor);
    cursor = parent?.parentUserId || null;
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
    chain.push({
      approverUserId: node.userId,
      roleTitle: node.title,
      levelKey: node.levelKey,
      levelOrder: node.levelOrder
    });
    cursor = node.parentUserId || null;
  }
  if (!chain.length) throw Object.assign(new Error('No active reporting superior is assigned. Ask an administrator to configure the MR hierarchy.'), { status: 409 });
  return chain;
}

function validateDoctor(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const fields = ['name', 'clinicName', 'specialization', 'phone', 'email', 'address', 'city', 'pincode', 'areaName', 'notes'];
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
  if (body.latitude !== undefined || body.longitude !== undefined) {
    for (const field of ['latitude', 'longitude']) {
      if (body[field] !== undefined && (typeof body[field] !== 'number' || !Number.isFinite(body[field]))) return null;
      if (body[field] !== undefined) snapshot[field] = body[field];
    }
  }
  return snapshot;
}

// Admin configures seats/levels and reporting relationships. Parent references must remain acyclic.
router.get('/hierarchy', authorize('mr:manageHierarchy'), async (req, res) => {
  const nodes = await SalesHierarchyNode.find({ isActive: true }).populate('userId', 'name email role').populate('parentUserId', 'name email').sort({ levelOrder: -1, title: 1 }).lean();
  res.json(nodes);
});

router.put('/hierarchy/:userId', authorize('mr:manageHierarchy'), async (req, res) => {
  try {
    if (!isAdmin(req)) return res.status(403).json({ error: 'Only an administrator can configure the organisation hierarchy' });
    const { userId } = req.params;
    if (!ID.test(userId)) return res.status(400).json({ error: 'Invalid user identifier' });
    const { title, levelKey, levelOrder, parentUserId, region, zone, territories } = req.body || {};
    if (!clean(title) || !clean(levelKey) || !Number.isInteger(levelOrder) || levelOrder < 1 || levelOrder > 20) return res.status(400).json({ error: 'Title, level key and level order (1–20) are required' });
    if (parentUserId && (!ID.test(parentUserId) || parentUserId === userId)) return res.status(400).json({ error: 'Invalid reporting superior' });
    if (parentUserId) {
      let cursor = parentUserId;
      const seen = new Set([userId]);
      for (let depth = 0; cursor && depth < 20; depth += 1) {
        if (seen.has(String(cursor))) return res.status(409).json({ error: 'This reporting assignment would create a hierarchy cycle' });
        seen.add(String(cursor));
        const parent = await getHierarchy(cursor);
        cursor = parent?.parentUserId || null;
      }
    }
    if (!await User.exists({ _id: userId })) return res.status(404).json({ error: 'User not found' });
    if (parentUserId && !await User.exists({ _id: parentUserId })) return res.status(404).json({ error: 'Reporting superior not found' });
    const node = await SalesHierarchyNode.findOneAndUpdate(
      { userId },
      { $set: { title: clean(title), levelKey: clean(levelKey).toLowerCase(), levelOrder, parentUserId: parentUserId || null, region: clean(region), zone: clean(zone), territories: Array.isArray(territories) ? territories.filter(v => typeof v === 'string').map(v => v.trim()).filter(Boolean).slice(0, 100) : [], updatedBy: actorId(req), isActive: true } },
      { upsert: true, new: true, runValidators: true }
    );
    res.json(node);
    await logAction({ action: 'MR_HIERARCHY_UPDATED', description: 'Updated sales reporting hierarchy', details: { userId, parentUserId: parentUserId || null, title, levelKey, levelOrder }, req });
  } catch (err) { res.status(err.status || 400).json({ error: err.message }); }
});

router.get('/approvals', authorize('mr:view'), async (req, res) => {
  const requests = await DoctorApprovalRequest.find({ status: 'pending' }).populate('doctorId').populate('mrId', 'name code territory').sort({ submittedAt: 1 }).lean();
  const visible = isAdmin(req) ? requests : requests.filter(request => {
    const step = request.approvalChain?.[request.currentApprovalIndex];
    return step && (String(step.approverUserId) === String(actorId(req)) || String(step.delegatedToUserId || '') === String(actorId(req)));
  });
  res.json(visible);
});

router.get('/my-doctor-requests', authorize('mr:view'), async (req, res) => {
  const mr = await getActorMr(req);
  if (!mr) return res.status(403).json({ error: 'Active medical representative profile not found' });
  const requests = await DoctorApprovalRequest.find({ mrId: mr._id }).populate('doctorId').sort({ submittedAt: -1 }).lean();
  res.json(requests);
});

router.post('/approvals/:requestId/resubmit', authorize('mr:create'), async (req, res) => {
  try {
    if (!ID.test(req.params.requestId)) return res.status(400).json({ error: 'Invalid approval request identifier' });
    const mr = await getActorMr(req);
    const request = await DoctorApprovalRequest.findById(req.params.requestId);
    if (!mr || !request || String(request.mrId) !== String(mr._id) || request.status !== 'returned_for_correction') {
      return res.status(404).json({ error: 'Correctable doctor request not found' });
    }
    const snapshot = validateDoctor(req.body);
    if (!snapshot) return res.status(400).json({ error: 'Valid doctor name and details are required' });
    const chain = await buildApprovalChain(mr);
    const duplicateQuery = [];
    if (snapshot.phone) duplicateQuery.push({ phone: snapshot.phone, _id: { $ne: request.doctorId } });
    if (snapshot.email) duplicateQuery.push({ email: snapshot.email.toLowerCase(), _id: { $ne: request.doctorId } });
    if (snapshot.name) duplicateQuery.push({ name: { $regex: '^' + escapeRegex(snapshot.name) + '

router.post('/doctors', authorize('mr:create'), async (req, res) => {
  try {
    const mr = await getActorMr(req);
    if (!mr || !mr.isActive) return res.status(403).json({ error: 'Active medical representative profile not found' });
    const snapshot = validateDoctor(req.body);
    if (!snapshot) return res.status(400).json({ error: 'Valid doctor name and details are required' });
    const chain = await buildApprovalChain(mr);
    const duplicateQuery = [];
    if (snapshot.phone) duplicateQuery.push({ phone: snapshot.phone });
    if (snapshot.email) duplicateQuery.push({ email: snapshot.email.toLowerCase() });
    if (snapshot.name) duplicateQuery.push({ name: { $regex: '^' + snapshot.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', $options: 'i' } });
    const duplicates = duplicateQuery.length ? await Doctor.find({ $or: duplicateQuery }).select('_id name clinicName phone city').limit(10).lean() : [];
    const doctor = await Doctor.create({
      ...snapshot,
      assignedMrId: mr._id,
      areaName: snapshot.areaName || mr.territory || '',
      approvalStatus: 'pending',
      isActive: false,
      submittedByMrId: mr._id
    });
    const request = await DoctorApprovalRequest.create({
      requestNo: 'DCR-' + new Date().toISOString().slice(0,10).replace(/-/g,'') + '-' + String(doctor._id).slice(-6).toUpperCase(),
      doctorId: doctor._id, mrId: mr._id, submittedBy: actorId(req), submittedByName: actorName(req),
      doctorSnapshot: snapshot, approvalChain: chain,
      duplicateCandidates: duplicates.map(d => d._id), duplicateCheckStatus: duplicates.length ? 'possible_match' : 'clear',
      events: [{ action: 'submitted', actorId: actorId(req), actorName: actorName(req), roleTitle: 'Medical Representative', comments: duplicates.length ? 'Potential duplicate requires review.' : 'Submitted for approval.' }]
    });
    res.status(201).json({ doctor: publicDoctor(doctor), approvalRequest: request, duplicateCandidates: duplicates });
    await logAction({ action: 'DOCTOR_ONBOARDING_SUBMITTED', description: 'Medical representative submitted a doctor for approval', details: { doctorId: doctor._id, requestId: request._id, mrId: mr._id, duplicateCount: duplicates.length }, req });
  } catch (err) { res.status(err.status || 400).json({ error: err.message }); }
});

router.post('/approvals/:requestId/decision', authorize('mr:approveDoctors'), async (req, res) => {
  try {
    if (!ID.test(req.params.requestId)) return res.status(400).json({ error: 'Invalid approval request identifier' });
    const { decision, comments, returnForCorrection } = req.body || {};
    if (!['approve', 'reject', 'return'].includes(decision)) return res.status(400).json({ error: 'Decision must be approve, reject or return' });
    if (comments !== undefined && (typeof comments !== 'string' || comments.length > 1000)) return res.status(400).json({ error: 'Comments must be at most 1000 characters' });
    const request = await DoctorApprovalRequest.findById(req.params.requestId);
    if (!request || request.status !== 'pending') return res.status(404).json({ error: 'Pending approval request not found' });
    const step = request.approvalChain[request.currentApprovalIndex];
    if (!step) return res.status(409).json({ error: 'Approval chain is already complete' });
    const admin = isAdmin(req);
    const delegated = step.delegatedToUserId && String(step.delegatedToUserId) === String(actorId(req));
    if (!admin && !delegated && String(step.approverUserId) !== String(actorId(req))) return res.status(403).json({ error: 'This approval is assigned to another superior' });
    if (!admin && String(request.submittedBy) === String(actorId(req))) return res.status(403).json({ error: 'A requester cannot approve their own doctor onboarding request' });
    const note = clean(comments);
    const at = new Date();
    if (admin && decision === 'approve') {
      step.status = 'approved'; step.actedBy = actorId(req); step.actedAt = at; step.comments = note || 'Administrator override';
      for (let i = request.currentApprovalIndex + 1; i < request.approvalChain.length; i += 1) request.approvalChain[i].status = 'skipped';
      request.status = 'approved'; request.completedAt = at;
      request.events.push({ action: 'admin_override', actorId: actorId(req), actorName: actorName(req), roleTitle: 'Administrator', comments: note || 'Final approval override', at });
      await Doctor.findByIdAndUpdate(request.doctorId, { $set: { approvalStatus: 'approved', isActive: true, approvedAt: at, approvedBy: actorId(req) } });
    } else if (decision === 'reject' || decision === 'return') {
      step.status = decision === 'reject' ? 'rejected' : 'pending';
      step.actedBy = actorId(req); step.actedAt = at; step.comments = note;
      request.status = decision === 'reject' ? 'rejected' : 'returned_for_correction';
      request.rejectionReason = decision === 'reject' ? note : '';
      request.completedAt = decision === 'reject' ? at : null;
      request.events.push({ action: decision === 'reject' ? 'rejected' : 'returned', actorId: actorId(req), actorName: actorName(req), roleTitle: step.roleTitle, comments: note, at });
      if (decision === 'return') await Doctor.findByIdAndUpdate(request.doctorId, { $set: { approvalStatus: 'returned_for_correction' } });
    } else {
      step.status = 'approved'; step.actedBy = actorId(req); step.actedAt = at; step.comments = note;
      request.events.push({ action: 'approved', actorId: actorId(req), actorName: actorName(req), roleTitle: step.roleTitle, comments: note, at });
      if (request.currentApprovalIndex + 1 < request.approvalChain.length) request.currentApprovalIndex += 1;
      else {
        request.status = 'approved'; request.completedAt = at;
        const approvedDoctor = await Doctor.findByIdAndUpdate(request.doctorId, { $set: { approvalStatus: 'approved', isActive: true, approvedAt: at, approvedBy: actorId(req) } }, { new: true });
        const Customer = require('../../models/Customer');
        await Customer.findOneAndUpdate(
          { linkedDoctorId: approvedDoctor._id },
          { $setOnInsert: { name: approvedDoctor.name, company: approvedDoctor.clinicName || '', phone: approvedDoctor.phone || '', email: approvedDoctor.email || undefined, customerSegment: 'doctor', partySubType: 'doctor', linkedDoctorId: approvedDoctor._id, customerLifecycleStatus: 'active' } },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
      }
    }
    await request.save();
    res.json(request);
    await logAction({ action: 'DOCTOR_ONBOARDING_DECISION', description: 'Superior acted on doctor onboarding request', details: { requestId: request._id, decision, status: request.status, approvalLevel: step.roleTitle }, req });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// Superior-controlled territory, reporting and doctor assignment transfer.
router.post('/mrs/:mrId/transfer', authorize('mr:transferTerritory'), async (req, res) => {
  try {
    if (!ID.test(req.params.mrId)) return res.status(400).json({ error: 'Invalid MR identifier' });
    const mr = await MedicalRepresentative.findById(req.params.mrId);
    if (!mr) return res.status(404).json({ error: 'Medical representative not found' });
    if (!await canManageMr(req, mr)) return res.status(403).json({ error: 'Only an assigned superior or administrator can transfer this MR' });
    const { territory, territories, reportingTo, reason, doctorAssignments } = req.body || {};
    if (!clean(reason) || reason.length > 1000) return res.status(400).json({ error: 'A transfer reason is required' });
    if (territory !== undefined && (typeof territory !== 'string' || territory.length > 150)) return res.status(400).json({ error: 'Invalid territory' });
    if (reportingTo !== undefined && reportingTo !== null && !ID.test(reportingTo)) return res.status(400).json({ error: 'Invalid reporting manager' });
    if (doctorAssignments !== undefined && (!Array.isArray(doctorAssignments) || doctorAssignments.length > 500)) return res.status(400).json({ error: 'Doctor assignment changes must be an array of at most 500 entries' });
    if (reportingTo) {
      const newManager = await getHierarchy(reportingTo);
      if (!newManager) return res.status(400).json({ error: 'New reporting manager must have an active hierarchy seat' });
    }
    const old = { territory: mr.territory, territories: mr.territories, reportingTo: mr.reportingTo };
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        if (territory !== undefined) mr.territory = territory.trim();
        if (territories !== undefined) mr.territories = territories.filter(v => typeof v === 'string').map(v => v.trim()).filter(Boolean).slice(0,100);
        if (reportingTo !== undefined) mr.reportingTo = reportingTo || null;
        mr.territoryHistory.push({ territory: mr.territory, territories: mr.territories, reportingTo: mr.reportingTo, changedBy: actorId(req), reason: clean(reason), effectiveAt: new Date() });
        await mr.save({ session });
        const changed = [];
        for (const item of doctorAssignments || []) {
          if (!item || !ID.test(item.doctorId || '') || !['retain','assign','unassign'].includes(item.action)) throw new Error('Invalid doctor assignment operation');
          const doctor = await Doctor.findById(item.doctorId).session(session);
          if (!doctor || String(doctor.assignedMrId || '') !== String(mr._id)) throw new Error('A doctor is not currently assigned to this MR');
          if (item.action === 'assign') {
            if (!ID.test(item.targetMrId || '')) throw new Error('A target MR is required for reassignment');
            const targetMr = await MedicalRepresentative.findById(item.targetMrId).session(session);
            if (!targetMr || !targetMr.isActive) throw new Error('Target MR is not active');
            if (!await canManageMr(req, targetMr)) throw new Error('Target MR is outside your reporting authority');
            doctor.assignmentHistory.push({ mrId: targetMr._id, territory: targetMr.territory || '', changedBy: actorId(req), reason: clean(reason), effectiveAt: new Date() });
            doctor.assignedMrId = targetMr._id;
          } else if (item.action === 'unassign') {
            doctor.assignmentHistory.push({ mrId: null, territory: mr.territory || '', changedBy: actorId(req), reason: clean(reason), effectiveAt: new Date() });
            doctor.assignedMrId = null;
          }
          await doctor.save({ session });
          changed.push({ doctorId: doctor._id, action: item.action, targetMrId: item.targetMrId || null });
        }
        const DoctorAssignmentAudit = require('../../models/DoctorAssignmentAudit');
        await DoctorAssignmentAudit.create([{
          mrId: mr._id, changedBy: actorId(req), changedByName: actorName(req), reason: clean(reason),
          fromTerritory: old.territory, toTerritory: mr.territory, fromReportingTo: old.reportingTo, toReportingTo: mr.reportingTo,
          doctorChanges: changed
        }], { session });
      });
    } finally { await session.endSession(); }
    res.json({ mr, previous: old, reason: clean(reason) });
    await logAction({ action: 'MR_TERRITORY_OR_DOCTOR_TRANSFER', description: 'Superior changed MR territory/reporting/doctor assignments', details: { mrId: mr._id, previous: old, territory: mr.territory, reportingTo: mr.reportingTo, doctorAssignmentCount: (doctorAssignments || []).length, reason }, req });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

module.exports = router;
, $options: 'i' }, _id: { $ne: request.doctorId } });
    const duplicates = duplicateQuery.length ? await Doctor.find({ $or: duplicateQuery }).select('_id name clinicName phone city').limit(10).lean() : [];
    await Doctor.findByIdAndUpdate(request.doctorId, { $set: { ...snapshot, approvalStatus: 'pending', isActive: false } }, { runValidators: true });
    request.doctorSnapshot = snapshot;
    request.approvalChain = chain;
    request.currentApprovalIndex = 0;
    request.status = 'pending';
    request.completedAt = null;
    request.rejectionReason = '';
    request.duplicateCandidates = duplicates.map(d => d._id);
    request.duplicateCheckStatus = duplicates.length ? 'possible_match' : 'clear';
    request.events.push({ action: 'submitted', actorId: actorId(req), actorName: actorName(req), roleTitle: 'Medical Representative', comments: 'Corrected and resubmitted.' });
    await request.save();
    res.json(request);
  } catch (err) { res.status(err.status || 400).json({ error: err.message }); }
});

router.post('/approvals/:requestId/delegate', authorize('mr:approveDoctors'), async (req, res) => {
  try {
    if (!ID.test(req.params.requestId) || !ID.test(req.body?.delegateToUserId || '')) return res.status(400).json({ error: 'Valid request and delegate user are required' });
    const request = await DoctorApprovalRequest.findById(req.params.requestId);
    if (!request || request.status !== 'pending') return res.status(404).json({ error: 'Pending approval request not found' });
    const step = request.approvalChain[request.currentApprovalIndex];
    if (!step || String(step.approverUserId) !== String(actorId(req))) return res.status(403).json({ error: 'Only the current assigned approver can delegate this approval' });
    const delegate = await getHierarchy(req.body.delegateToUserId);
    const current = await getHierarchy(actorId(req));
    if (!delegate || !current || delegate.levelKey !== current.levelKey) return res.status(400).json({ error: 'Delegation is limited to an active peer at the same hierarchy level' });
    step.delegatedToUserId = delegate.userId;
    request.events.push({ action: 'delegated', actorId: actorId(req), actorName: actorName(req), roleTitle: step.roleTitle, comments: 'Delegated to an approved peer.', toApproverId: delegate.userId });
    await request.save();
    res.json(request);
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.post('/doctors', authorize('mr:create'), async (req, res) => {
  try {
    const mr = await getActorMr(req);
    if (!mr || !mr.isActive) return res.status(403).json({ error: 'Active medical representative profile not found' });
    const snapshot = validateDoctor(req.body);
    if (!snapshot) return res.status(400).json({ error: 'Valid doctor name and details are required' });
    const chain = await buildApprovalChain(mr);
    const duplicateQuery = [];
    if (snapshot.phone) duplicateQuery.push({ phone: snapshot.phone });
    if (snapshot.email) duplicateQuery.push({ email: snapshot.email.toLowerCase() });
    if (snapshot.name) duplicateQuery.push({ name: { $regex: '^' + snapshot.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', $options: 'i' } });
    const duplicates = duplicateQuery.length ? await Doctor.find({ $or: duplicateQuery }).select('_id name clinicName phone city').limit(10).lean() : [];
    const doctor = await Doctor.create({
      ...snapshot,
      assignedMrId: mr._id,
      areaName: snapshot.areaName || mr.territory || '',
      approvalStatus: 'pending',
      isActive: false,
      submittedByMrId: mr._id
    });
    const request = await DoctorApprovalRequest.create({
      requestNo: 'DCR-' + new Date().toISOString().slice(0,10).replace(/-/g,'') + '-' + String(doctor._id).slice(-6).toUpperCase(),
      doctorId: doctor._id, mrId: mr._id, submittedBy: actorId(req), submittedByName: actorName(req),
      doctorSnapshot: snapshot, approvalChain: chain,
      duplicateCandidates: duplicates.map(d => d._id), duplicateCheckStatus: duplicates.length ? 'possible_match' : 'clear',
      events: [{ action: 'submitted', actorId: actorId(req), actorName: actorName(req), roleTitle: 'Medical Representative', comments: duplicates.length ? 'Potential duplicate requires review.' : 'Submitted for approval.' }]
    });
    res.status(201).json({ doctor: publicDoctor(doctor), approvalRequest: request, duplicateCandidates: duplicates });
    await logAction({ action: 'DOCTOR_ONBOARDING_SUBMITTED', description: 'Medical representative submitted a doctor for approval', details: { doctorId: doctor._id, requestId: request._id, mrId: mr._id, duplicateCount: duplicates.length }, req });
  } catch (err) { res.status(err.status || 400).json({ error: err.message }); }
});

router.post('/approvals/:requestId/decision', authorize('mr:approveDoctors'), async (req, res) => {
  try {
    if (!ID.test(req.params.requestId)) return res.status(400).json({ error: 'Invalid approval request identifier' });
    const { decision, comments, returnForCorrection } = req.body || {};
    if (!['approve', 'reject', 'return'].includes(decision)) return res.status(400).json({ error: 'Decision must be approve, reject or return' });
    if (comments !== undefined && (typeof comments !== 'string' || comments.length > 1000)) return res.status(400).json({ error: 'Comments must be at most 1000 characters' });
    const request = await DoctorApprovalRequest.findById(req.params.requestId);
    if (!request || request.status !== 'pending') return res.status(404).json({ error: 'Pending approval request not found' });
    const step = request.approvalChain[request.currentApprovalIndex];
    if (!step) return res.status(409).json({ error: 'Approval chain is already complete' });
    const admin = isAdmin(req);
    const delegated = step.delegatedToUserId && String(step.delegatedToUserId) === String(actorId(req));
    if (!admin && !delegated && String(step.approverUserId) !== String(actorId(req))) return res.status(403).json({ error: 'This approval is assigned to another superior' });
    if (!admin && String(request.submittedBy) === String(actorId(req))) return res.status(403).json({ error: 'A requester cannot approve their own doctor onboarding request' });
    const note = clean(comments);
    const at = new Date();
    if (admin && decision === 'approve') {
      step.status = 'approved'; step.actedBy = actorId(req); step.actedAt = at; step.comments = note || 'Administrator override';
      for (let i = request.currentApprovalIndex + 1; i < request.approvalChain.length; i += 1) request.approvalChain[i].status = 'skipped';
      request.status = 'approved'; request.completedAt = at;
      request.events.push({ action: 'admin_override', actorId: actorId(req), actorName: actorName(req), roleTitle: 'Administrator', comments: note || 'Final approval override', at });
      await Doctor.findByIdAndUpdate(request.doctorId, { $set: { approvalStatus: 'approved', isActive: true, approvedAt: at, approvedBy: actorId(req) } });
    } else if (decision === 'reject' || decision === 'return') {
      step.status = decision === 'reject' ? 'rejected' : 'pending';
      step.actedBy = actorId(req); step.actedAt = at; step.comments = note;
      request.status = decision === 'reject' ? 'rejected' : 'returned_for_correction';
      request.rejectionReason = decision === 'reject' ? note : '';
      request.completedAt = decision === 'reject' ? at : null;
      request.events.push({ action: decision === 'reject' ? 'rejected' : 'returned', actorId: actorId(req), actorName: actorName(req), roleTitle: step.roleTitle, comments: note, at });
      if (decision === 'return') await Doctor.findByIdAndUpdate(request.doctorId, { $set: { approvalStatus: 'returned_for_correction' } });
    } else {
      step.status = 'approved'; step.actedBy = actorId(req); step.actedAt = at; step.comments = note;
      request.events.push({ action: 'approved', actorId: actorId(req), actorName: actorName(req), roleTitle: step.roleTitle, comments: note, at });
      if (request.currentApprovalIndex + 1 < request.approvalChain.length) request.currentApprovalIndex += 1;
      else {
        request.status = 'approved'; request.completedAt = at;
        const approvedDoctor = await Doctor.findByIdAndUpdate(request.doctorId, { $set: { approvalStatus: 'approved', isActive: true, approvedAt: at, approvedBy: actorId(req) } }, { new: true });
        const Customer = require('../../models/Customer');
        await Customer.findOneAndUpdate(
          { linkedDoctorId: approvedDoctor._id },
          { $setOnInsert: { name: approvedDoctor.name, company: approvedDoctor.clinicName || '', phone: approvedDoctor.phone || '', email: approvedDoctor.email || undefined, customerSegment: 'doctor', partySubType: 'doctor', linkedDoctorId: approvedDoctor._id, customerLifecycleStatus: 'active' } },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
      }
    }
    await request.save();
    res.json(request);
    await logAction({ action: 'DOCTOR_ONBOARDING_DECISION', description: 'Superior acted on doctor onboarding request', details: { requestId: request._id, decision, status: request.status, approvalLevel: step.roleTitle }, req });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// Superior-controlled territory, reporting and doctor assignment transfer.
router.post('/mrs/:mrId/transfer', authorize('mr:transferTerritory'), async (req, res) => {
  try {
    if (!ID.test(req.params.mrId)) return res.status(400).json({ error: 'Invalid MR identifier' });
    const mr = await MedicalRepresentative.findById(req.params.mrId);
    if (!mr) return res.status(404).json({ error: 'Medical representative not found' });
    if (!await canManageMr(req, mr)) return res.status(403).json({ error: 'Only an assigned superior or administrator can transfer this MR' });
    const { territory, territories, reportingTo, reason, doctorAssignments } = req.body || {};
    if (!clean(reason) || reason.length > 1000) return res.status(400).json({ error: 'A transfer reason is required' });
    if (territory !== undefined && (typeof territory !== 'string' || territory.length > 150)) return res.status(400).json({ error: 'Invalid territory' });
    if (reportingTo !== undefined && reportingTo !== null && !ID.test(reportingTo)) return res.status(400).json({ error: 'Invalid reporting manager' });
    if (doctorAssignments !== undefined && (!Array.isArray(doctorAssignments) || doctorAssignments.length > 500)) return res.status(400).json({ error: 'Doctor assignment changes must be an array of at most 500 entries' });
    if (reportingTo) {
      const newManager = await getHierarchy(reportingTo);
      if (!newManager) return res.status(400).json({ error: 'New reporting manager must have an active hierarchy seat' });
    }
    const old = { territory: mr.territory, territories: mr.territories, reportingTo: mr.reportingTo };
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        if (territory !== undefined) mr.territory = territory.trim();
        if (territories !== undefined) mr.territories = territories.filter(v => typeof v === 'string').map(v => v.trim()).filter(Boolean).slice(0,100);
        if (reportingTo !== undefined) mr.reportingTo = reportingTo || null;
        mr.territoryHistory.push({ territory: mr.territory, territories: mr.territories, reportingTo: mr.reportingTo, changedBy: actorId(req), reason: clean(reason), effectiveAt: new Date() });
        await mr.save({ session });
        const changed = [];
        for (const item of doctorAssignments || []) {
          if (!item || !ID.test(item.doctorId || '') || !['retain','assign','unassign'].includes(item.action)) throw new Error('Invalid doctor assignment operation');
          const doctor = await Doctor.findById(item.doctorId).session(session);
          if (!doctor || String(doctor.assignedMrId || '') !== String(mr._id)) throw new Error('A doctor is not currently assigned to this MR');
          if (item.action === 'assign') {
            if (!ID.test(item.targetMrId || '')) throw new Error('A target MR is required for reassignment');
            const targetMr = await MedicalRepresentative.findById(item.targetMrId).session(session);
            if (!targetMr || !targetMr.isActive) throw new Error('Target MR is not active');
            if (!await canManageMr(req, targetMr)) throw new Error('Target MR is outside your reporting authority');
            doctor.assignmentHistory.push({ mrId: targetMr._id, territory: targetMr.territory || '', changedBy: actorId(req), reason: clean(reason), effectiveAt: new Date() });
            doctor.assignedMrId = targetMr._id;
          } else if (item.action === 'unassign') {
            doctor.assignmentHistory.push({ mrId: null, territory: mr.territory || '', changedBy: actorId(req), reason: clean(reason), effectiveAt: new Date() });
            doctor.assignedMrId = null;
          }
          await doctor.save({ session });
          changed.push({ doctorId: doctor._id, action: item.action, targetMrId: item.targetMrId || null });
        }
        const DoctorAssignmentAudit = require('../../models/DoctorAssignmentAudit');
        await DoctorAssignmentAudit.create([{
          mrId: mr._id, changedBy: actorId(req), changedByName: actorName(req), reason: clean(reason),
          fromTerritory: old.territory, toTerritory: mr.territory, fromReportingTo: old.reportingTo, toReportingTo: mr.reportingTo,
          doctorChanges: changed
        }], { session });
      });
    } finally { await session.endSession(); }
    res.json({ mr, previous: old, reason: clean(reason) });
    await logAction({ action: 'MR_TERRITORY_OR_DOCTOR_TRANSFER', description: 'Superior changed MR territory/reporting/doctor assignments', details: { mrId: mr._id, previous: old, territory: mr.territory, reportingTo: mr.reportingTo, doctorAssignmentCount: (doctorAssignments || []).length, reason }, req });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

module.exports = router;
