function getOpenBatchDeviationReleaseSummary(deviations = []) {
  return (Array.isArray(deviations) ? deviations : [])
    .filter(deviation => deviation && deviation.status !== 'closed')
    .map(deviation => ({
      id: deviation._id,
      deviationNo: deviation.deviationNo,
      deviationType: deviation.deviationType,
      sourceTestCode: deviation.sourceTestCode || ''
    }));
}

module.exports = { getOpenBatchDeviationReleaseSummary };
