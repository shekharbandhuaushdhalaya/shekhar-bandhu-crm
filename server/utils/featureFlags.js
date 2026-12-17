/**
 * Feature flags read from the environment, one reader per flag so a test can pass its
 * own env object instead of mutating process.env.
 *
 * A flag is off unless the value is exactly "true": a typo in a deployment variable
 * leaves the old behaviour in place rather than switching a money path on by accident.
 */

function readFlag(env, name) {
  return String(env?.[name] ?? '').trim().toLowerCase() === 'true';
}

/** Cost of goods sold postings. Off until the accountant has signed off the method. */
function cogsEnabled(env = process.env) {
  return readFlag(env, 'LEDGER_COGS_ENABLED');
}

/**
 * Credit control at dispatch. 'off' keeps the pre-W1 behaviour, 'warn' records the
 * assessment on the document without holding it, 'block' refuses the dispatch until a
 * credit_release Decision exists for that order.
 */
function creditControlMode(env = process.env) {
  const mode = String(env?.CREDIT_CONTROL_MODE ?? '').trim().toLowerCase();
  return ['warn', 'block'].includes(mode) ? mode : 'off';
}

module.exports = { cogsEnabled, creditControlMode, readFlag };
