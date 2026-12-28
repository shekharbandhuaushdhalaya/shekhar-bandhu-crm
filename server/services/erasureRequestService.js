/**
 * A request to erase a person, with the two names a statutory request needs: the person who asked,
 * and the second person who agreed to it.
 *
 * The erasure itself is `services/personalDataErasure.js` — the same call the terminal script
 * makes. What this adds is the queue, the deadline and the approval, because the difference
 * between "we deleted the record" and "we can show we deleted the record when asked" is the part a
 * regulator reads.
 */
const ErasureRequest = require('../models/ErasureRequest');
const { TARGETS, erasePersonalData } = require('./personalDataErasure');
const { logAction } = require('../utils/auditLogger');

const DUE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

function refuse(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

async function raiseRequest({ partyType, partyId, requestedVia = 'portal', requestedByName = '', requestedBy = null, reason = '', req }) {
  const target = TARGETS[partyType];
  if (!target) {
    throw refuse(400, 'ERASURE_UNKNOWN_ENTITY', `partyType must be one of ${Object.keys(TARGETS).join(', ')}`);
  }
  if (!partyId || !/^[a-f0-9]{24}$/i.test(String(partyId))) {
    throw refuse(400, 'ERASURE_BAD_PARTY_ID', 'partyId must be an id');
  }
  const record = await target.model.findById(partyId).lean();
  if (!record) {
    throw refuse(404, 'ERASURE_PARTY_NOT_FOUND', `No ${target.label} with id ${partyId}`);
  }

  const requestedAt = new Date();
  const request = await ErasureRequest.create({
    partyType,
    partyId,
    partyLabel: record.name || '',
    requestedVia,
    requestedByName,
    requestedBy,
    reason,
    requestedAt,
    dueAt: new Date(requestedAt.getTime() + DUE_DAYS * DAY_MS),
  });

  await logAction({
    action: 'ERASURE_REQUESTED',
    description: `Erasure requested for ${target.label} ${partyId}${record.name ? ` (${record.name})` : ''} via ${requestedVia}`,
    details: { requestId: String(request._id), partyType, dueAt: request.dueAt, requestedByName },
    req,
  });

  return request;
}

/**
 * The second pair of eyes. A request raised by a signed-in user needs a different user to decide
 * it; a portal request has no staff requester, so any holder of `privacy:manage` is the second
 * person by definition.
 */
async function decide({ id, approve, note = '', decider, req }) {
  const request = await ErasureRequest.findById(id);
  if (!request) throw refuse(404, 'ERASURE_REQUEST_NOT_FOUND', `No erasure request with id ${id}`);
  if (request.status !== 'pending') {
    throw refuse(409, 'ERASURE_ALREADY_DECIDED', `This request is already ${request.status}`);
  }
  if (request.requestedBy && String(request.requestedBy) === String(decider)) {
    throw refuse(409, 'ERASURE_NEEDS_SECOND_PERSON', 'The person who raised the request cannot also approve it');
  }

  request.status = approve ? 'approved' : 'rejected';
  request.decidedBy = decider || null;
  request.decidedAt = new Date();
  request.decisionNote = note;
  await request.save();

  await logAction({
    action: approve ? 'ERASURE_APPROVED' : 'ERASURE_REJECTED',
    description: `${approve ? 'Approved' : 'Rejected'} erasure of ${request.partyType} ${request.partyId}${request.partyLabel ? ` (${request.partyLabel})` : ''}`,
    details: { requestId: String(request._id), note },
    req,
  });

  return request;
}

/**
 * Erases the record the request named, and keeps the request as the evidence that it was erased
 * on somebody's instruction. The requester's name goes into the erasure's own audit row, so the
 * trail can answer "who asked for this?" without joining two collections.
 */
async function execute({ id, actor, req }) {
  const request = await ErasureRequest.findById(id);
  if (!request) throw refuse(404, 'ERASURE_REQUEST_NOT_FOUND', `No erasure request with id ${id}`);
  if (request.status !== 'approved') {
    throw refuse(409, 'ERASURE_NOT_APPROVED', `A request must be approved before it can be executed; this one is ${request.status}`);
  }

  const requester = request.requestedByName ? `raised by ${request.requestedByName}` : 'raised in the portal';
  const result = await erasePersonalData(request.partyType, String(request.partyId), {
    apply: true,
    actor: { name: actor?.name || '', email: actor?.email || '' },
    reason: `DPDP erasure request ${request._id}, ${requester}`,
  });

  request.status = 'executed';
  request.executedBy = actor?.id || actor?._id || null;
  request.executedAt = new Date();
  request.result = { fields: result.fields, kept: result.kept };
  await request.save();

  await logAction({
    action: 'ERASURE_REQUEST_EXECUTED',
    description: `Erasure of ${result.label} ${result.id} carried out; ${requester}`,
    details: {
      requestId: String(request._id),
      requestedByName: request.requestedByName,
      approvedBy: request.decidedBy ? String(request.decidedBy) : null,
      fields: result.fields,
    },
    req,
  });

  return { request, result };
}

/**
 * The status a caller may ask for, returned as the literal the queue allows rather than the string
 * that arrived: what reaches the query is one of the four values below, never the request's own.
 */
function listedStatus(status) {
  switch (status) {
    case 'pending': return 'pending';
    case 'approved': return 'approved';
    case 'rejected': return 'rejected';
    case 'executed': return 'executed';
    default: return '';
  }
}

/** Newest first, capped: the queue is a screen, not an archive. */
async function listRequests({ status } = {}) {
  const wanted = listedStatus(status);
  const filter = wanted ? { status: wanted } : {};
  return ErasureRequest.find(filter).sort({ requestedAt: -1 }).limit(200).lean();
}

module.exports = { DUE_DAYS, raiseRequest, decide, execute, listRequests };
