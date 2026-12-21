// Temporary: a deliberately vulnerable pattern, to prove the gate now fails. Deleted with
// the test branch.
module.exports = (value) => /^(a+)+$/.test(String(value));
