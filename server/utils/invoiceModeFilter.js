function applyInvoiceModeFilter(filter, mode) {
  if (typeof mode === 'string' && mode !== 'all' && mode.trim()) {
    filter.mode = mode;
  }
  return filter;
}

module.exports = { applyInvoiceModeFilter };
