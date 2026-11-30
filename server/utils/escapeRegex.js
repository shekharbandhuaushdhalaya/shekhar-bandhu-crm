/** Convert untrusted search input into a bounded, literal regular-expression fragment. */
function escapeRegex(value) {
  return String(value).slice(0, 100).replace(/[.*+?^\u0024{}()|[\]\\]/g, '\\$&');
}

module.exports = { escapeRegex };
