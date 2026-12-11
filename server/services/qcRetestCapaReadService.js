async function loadQcRetestCapaReadData({ failedTests = [], DeviationCapa, session } = {}) {
  const capaIds = [...new Set(failedTests
    .map(test => test && test.deviationCapaId ? String(test.deviationCapaId) : '')
    .filter(Boolean))];
  if (!capaIds.length) return new Map();

  let query = DeviationCapa.find({ _id: { $in: capaIds } }).select('_id status');
  if (session) query = query.session(session);
  const deviations = await query.lean();
  return new Map(deviations.map(deviation => [String(deviation._id), deviation]));
}

module.exports = { loadQcRetestCapaReadData };
