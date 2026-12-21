// Temporary: a deliberately vulnerable pattern, so the CodeQL attribution probe has an
// alert to look at. Deleted with the probe branch.
module.exports = (value) => /^(a+)+$/.test(String(value));
