/**
 * Erases the identity from a record on request and keeps the numbers.
 *
 * A shop cannot delete an invoice because the buyer asked: the GST record has to survive its
 * statutory period. What it can do is stop holding the person: names, phone numbers, emails,
 * addresses and tax identifiers go, the amounts and dates stay, and the invoice keeps the
 * copy of the name it printed at the time.
 */

const AuditLog = require('../models/AuditLog');
const Customer = require('../models/Customer');
const Vendor = require('../models/Vendor');
const Doctor = require('../models/Doctor');
const MedicalRepresentative = require('../models/MedicalRepresentative');
const Lead = require('../models/Lead');
const Contact = require('../models/Contact');

const ERASED = 'Erased record';

const blankAddress = () => ({ street: '', pin: '', city: '', state: '' });

const TARGETS = {
  customer: {
    model: Customer,
    label: 'customer',
    fields: () => ({
      name: ERASED,
      company: '',
      contactPerson: '',
      phone: '',
      email: '',
      gstin: '',
      pan: '',
      billingAddress: blankAddress(),
      shippingAddress: blankAddress(),
    }),
    kept: 'balances, invoice and payment history, and the name printed on existing invoices',
  },
  vendor: {
    model: Vendor,
    label: 'vendor',
    fields: () => ({ name: ERASED, contactPerson: '', phone: '', email: '', gstin: '' }),
    kept: 'purchase and payment history',
  },
  doctor: {
    model: Doctor,
    label: 'doctor',
    fields: () => ({
      name: ERASED,
      clinicName: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      pincode: '',
      birthday: null,
      anniversary: null,
    }),
    kept: 'visit history and sampled products, which carry their own dates',
  },
  medicalRepresentative: {
    model: MedicalRepresentative,
    label: 'medical representative',
    fields: () => ({ name: ERASED, phone: '', email: '', address: '' }),
    kept: 'visit and expense records',
  },
  // A contact stands alone: it holds no customer reference, and its stage and deal value are the
  // pipeline's. The interactions go with the identity, because a note like "met him at the clinic"
  // is about the person, not about the deal.
  contact: {
    model: Contact,
    label: 'contact',
    fields: () => ({
      name: ERASED,
      company: '',
      email: '',
      phone: '',
      city: '',
      areaName: '',
      latitude: null,
      interactions: [],
    }),
    kept: 'stage, deal value, lead source and dates, so the pipeline still adds up',
  },
  lead: {
    model: Lead,
    label: 'lead',
    fields: () => ({ customerName: ERASED, contactPhone: '', contactEmail: '', notes: '' }),
    kept: 'deal value, stage and dates, so the funnel still adds up',
  },
};

function targetFor(entity) {
  const target = TARGETS[entity];
  if (!target) {
    throw new Error(`Unknown entity "${entity}". Known: ${Object.keys(TARGETS).join(', ')}`);
  }
  return target;
}

/**
 * `apply: false` reports which fields would be cleared and changes nothing, so an erasure
 * request can be checked before it is executed.
 */
async function erasePersonalData(entity, id, { apply = false, actor = null, reason = '' } = {}) {
  if (!id) throw new Error('An id is required to erase a record.');
  const target = targetFor(entity);
  const record = await target.model.findById(id).lean();
  if (!record) throw new Error(`No ${target.label} with id ${id}.`);

  const fields = target.fields();
  if (apply) {
    await target.model.updateOne({ _id: id }, { $set: fields });
    await AuditLog.create({
      action: 'PERSONAL_DATA_ERASED',
      description: `Personal data erased from ${target.label} ${id}`,
      resource: target.model.modelName,
      resourceId: String(id),
      userName: actor?.name || '',
      userEmail: actor?.email || '',
      reason: reason || 'Erasure requested',
    });
  }

  return {
    entity,
    label: target.label,
    id: String(id),
    applied: apply,
    fields: Object.keys(fields),
    kept: target.kept,
  };
}

module.exports = { TARGETS, ERASED, erasePersonalData };
