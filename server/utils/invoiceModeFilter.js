function applyInvoiceModeFilter(filter, mode) {
  if (typeof mode === 'string' && mode !== 'all' && mode.trim()) {
    filter.mode = { $eq: mode };
  }
  return filter;
}

module.exports = { applyInvoiceModeFilter };
