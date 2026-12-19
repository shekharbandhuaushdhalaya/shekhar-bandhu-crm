const MrVisit = require('../models/MrVisit');
const Invoice = require('../models/Invoice');

// Doctor panels answered "how many visits this month" and "how much revenue has
// this doctor prescribed" by reading every matching row and adding it up in
// Node. Both answers are a row count and a sum, so both belong in the database.

// Visits arrive with a doctorId or only a typed name, so the doctor list is
// counted on both keys - a visit that carries both counts once in each, exactly
// as the JS did.
async function loadVisitCountsByDoctor({ visitFilter }) {
  const [counts] = await MrVisit.aggregate([
    { $match: visitFilter },
    {
      $facet: {
        byId: [
          { $match: { doctorId: { $ne: null } } },
          { $group: { _id: { $toString: '$doctorId' }, count: { $sum: 1 } } },
        ],
        byName: [
          { $match: { doctorName: { $ne: null } } },
          { $match: { doctorName: { $ne: '' } } },
          { $group: { _id: { $toLower: { $trim: { input: '$doctorName' } } }, count: { $sum: 1 } } },
        ],
      },
    },
  ]);

  const byId = {};
  const byName = {};
  for (const row of counts?.byId || []) byId[row._id] = row.count;
  for (const row of counts?.byName || []) byName[row._id] = row.count;
  return { byId, byName };
}

// One doctor's prescriptions, matched by id or by the typed name.
function doctorInvoiceMatch(doctor) {
  return {
    $or: [
      { prescribingDoctorId: doctor._id },
      { doctorName: { $regex: new RegExp(`^${doctor.name.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&')}$`, 'i') } },
    ],
  };
}

async function loadDoctorInvoiceTotals(match) {
  const [row] = await Invoice.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        totalRxRevenue: { $sum: { $convert: { input: { $ifNull: ['$amount', 0] }, to: 'double', onError: 0, onNull: 0 } } },
        invoiceCount: { $sum: 1 },
      },
    },
  ]);
  return { totalRxRevenue: row?.totalRxRevenue || 0, invoiceCount: row?.invoiceCount || 0 };
}

module.exports = { loadVisitCountsByDoctor, doctorInvoiceMatch, loadDoctorInvoiceTotals };
