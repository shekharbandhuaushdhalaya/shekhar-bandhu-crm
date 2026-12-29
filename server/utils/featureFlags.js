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
 * Production postings: material issued to a batch into work in progress, and the batch
 * received into finished goods. Off until the accountant signs off
 * docs/LEDGER_PRODUCTION_DESIGN.md.
 */
function productionPostingEnabled(env = process.env) {
  return readFlag(env, 'LEDGER_PRODUCTION_POSTING_ENABLED');
}

/**
 * Stocktake variance postings: the value of what a count found missing or extra, against
 * the stock account. Off until the accountant accepts that a count is a posting event and
 * not only a quantity correction.
 */
function stocktakePostingEnabled(env = process.env) {
  return readFlag(env, 'LEDGER_STOCKTAKE_POSTING_ENABLED');
}

/**
 * Goods received but not invoiced: accrues a liability when a GRN is verified, so stock and
 * the payable arrive together. The purchase invoice that names the GRN clears the accrual
 * instead of debiting stock a second time.
 */
function grnAccrualEnabled(env = process.env) {
  return readFlag(env, 'LEDGER_GRN_ACCRUAL_ENABLED');
}

/**
 * Field incentive accrual and payment. Off until the accountant has agreed that an
 * incentive is earned in the month it is calculated for, which is the assumption the
 * accrual makes. The payout record itself is created either way.
 */
function mrIncentivePostingEnabled(env = process.env) {
  return readFlag(env, 'LEDGER_MR_INCENTIVE_ENABLED');
}

/**
 * Campaign spend postings: a marketing payment posts Dr 5380 Marketing and advertising
 * against bank or cash as it is recorded. Off means the line is still stored, still counts
 * against the campaign budget, and still can be reversed; no journal is written, and the
 * screen says so. Off until the accountant accepts that a campaign payment is a posting
 * event on the day it is paid.
 */
function campaignSpendPostingEnabled(env = process.env) {
  return readFlag(env, 'LEDGER_CAMPAIGN_SPEND_POSTING_ENABLED');
}

const LEDGER_FLAGS = {
  cogs: 'LEDGER_COGS_ENABLED',
  production: 'LEDGER_PRODUCTION_POSTING_ENABLED',
  stocktake: 'LEDGER_STOCKTAKE_POSTING_ENABLED',
  grnAccrual: 'LEDGER_GRN_ACCRUAL_ENABLED',
  mrIncentive: 'LEDGER_MR_INCENTIVE_ENABLED',
  campaignSpend: 'LEDGER_CAMPAIGN_SPEND_POSTING_ENABLED',
};

/**
 * The one place that knows which ledger flags may be combined.
 *
 * Cost of sales relief credits finished goods for a cost that production posting is what
 * debits. Switching COGS on alone therefore relieves inventory that was never received:
 * 1230 Finished goods stock goes negative by the cost of every manufactured unit sold.
 * That is not a warning, it is an unbalanced balance sheet, so the combination is
 * reported as unsafe by the status endpoint and fails the production preflight.
 */
function ledgerSafety(env = process.env) {
  const cogs = cogsEnabled(env);
  const production = productionPostingEnabled(env);
  const unsafe = cogs && !production;
  return {
    cogs,
    production,
    safe: !unsafe,
    verdict: unsafe ? 'unsafe: production posting off' : 'ok',
    reason: unsafe
      ? 'LEDGER_COGS_ENABLED relieves finished goods for manufactured units that LEDGER_PRODUCTION_POSTING_ENABLED never received; 1230 goes negative. Enable production posting, or turn COGS off.'
      : '',
  };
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

/**
 * Consent enforcement, as one of three modes.
 *
 * - off: nothing is checked; the pre-consent behaviour.
 * - warn: the gate decides as it would in block, records the would-be refusal, and lets the
 *   message through. This is the default because turning it on must not stop a single
 *   message: it produces the evidence for the decision that follows.
 * - block: the gate's decision stands and the message is refused.
 *
 * An empty or misspelt value falls back to warn, never to block and never to off by
 * accident: a typo must not silently disable a compliance control, and it must not
 * silently start refusing messages to people who never opted out either.
 */
function consentEnforcementMode(env = process.env) {
  const mode = String(env?.CONSENT_ENFORCEMENT ?? '').trim().toLowerCase();
  return ['off', 'warn', 'block'].includes(mode) ? mode : 'warn';
}

/**
 * Payment runs: one batch that pays every due supplier in a single action. Off unless
 * the deployment says so, because the pilot records payments one at a time and a run
 * posts the whole batch to the ledger and the vendor balances at once.
 */
function paymentRunsEnabled(env = process.env) {
  return readFlag(env, 'PAYMENT_RUN_ENABLED');
}

/**
 * Three-way match, as one of three modes.
 *
 * - off: the invoice is posted without looking at the receipt.
 * - warn: the check runs, the mismatch codes go to the log and the audit trail, and the
 *   bill is posted anyway. This is the default because a firm that has been posting
 *   bills from delivery notes for years would otherwise stop dead on the first
 *   mismatch, on a document it cannot see.
 * - block: the check refuses the bill with the codes the routes already report.
 *
 * An unrecognised value is warn, never off: a typo must not silently remove a control,
 * and must not start refusing bills either.
 */
function threeWayMatchMode(env = process.env) {
  const mode = String(env?.THREE_WAY_MATCH_MODE ?? '').trim().toLowerCase();
  return ['off', 'warn', 'block'].includes(mode) ? mode : 'warn';
}

/**
 * DLT template enforcement on the SMS fallback, as one of three modes.
 *
 * - off (the default, and the fallback for a misspelt value): the pre-C3 behaviour. A
 *   caller that names a template is checked against the register; a caller that names
 *   none is not looked at.
 * - warn: the same refusals as off, plus one log line per fallback naming the source,
 *   the purpose, the template the caller named (or the fact that it named none) and the
 *   verdict. Nothing that was sent before is refused, which is what makes it safe to
 *   turn on in a pilot: it produces the map before anyone enforces the map.
 * - block: a fallback that names no template at all is refused with
 *   DLT_TEMPLATE_REQUIRED. Every current call site names none, so block stops every SMS
 *   fallback — that is the point of the mode, and the reason it is not the default.
 *
 * An unrecognised value is off, never block: a typo in a deployment variable must not
 * silently start refusing messages.
 */
function dltTemplateMode(env = process.env) {
  const mode = String(env?.DLT_TEMPLATE_MODE ?? '').trim().toLowerCase();
  return ['warn', 'block'].includes(mode) ? mode : 'off';
}

/**
 * Client crash reporting: the app posts a crashed screen to /api/client-errors and the
 * server forwards it to the error sink.
 *
 * On unless the value is exactly "false". Reporting is what makes a blank screen in the
 * field diagnosable, so the default keeps it on, and a misspelt value ("FALSE", "no", a
 * stray space) keeps it on too rather than silently stopping the only signal a crash
 * produces. Turn it off only with the exact word.
 */
function clientErrorReportingEnabled(env = process.env) {
  return String(env?.CLIENT_ERROR_REPORTING ?? '') !== 'false';
}

/**
 * Multi-factor authentication for privileged roles.
 *
 * 'warn' is both the default and the fallback for an unrecognised value. A typo in a
 * deployment variable must not lock the owner out of the system that records his sales:
 * the safe direction for a policy flag is the one that keeps the door open and says so.
 */
function mfaEnforcement(env = process.env) {
  const mode = String(env?.MFA_ENFORCEMENT ?? '').trim().toLowerCase();
  return ['off', 'warn', 'block'].includes(mode) ? mode : 'warn';
}

/**
 * The roles the MFA policy applies to. Empty or missing means the privileged pair:
 * the two roles that can change a role, a permission or a regulated record.
 */
function mfaRequiredRoles(env = process.env) {
  const raw = String(env?.MFA_REQUIRED_ROLES ?? '').trim();
  if (!raw) return ['owner', 'admin'];
  return raw.split(',').map((role) => role.trim().toLowerCase()).filter(Boolean);
}

/**
 * Idle timeout for a refresh session, in minutes. 0 (the default) keeps the current
 * behaviour: a session lives until it expires, however long it has been unused. A
 * counter machine left signed in overnight is the case this exists for.
 */
function sessionIdleTimeoutMinutes(env = process.env) {
  const raw = String(env?.SESSION_IDLE_TIMEOUT_MINUTES ?? '').trim();
  const minutes = Number(raw);
  return Number.isFinite(minutes) && minutes > 0 ? Math.floor(minutes) : 0;
}

/**
 * What a supply of unknown state is charged as. Off (the default) keeps the behaviour the routes
 * had before the states were resolved properly: an unresolvable state is treated as an intra-state
 * supply. On treats it as inter-state, which collects IGST and cannot under-collect CGST/SGST.
 *
 * Either way the resolution is recorded, so the operator can see which documents were decided by a
 * missing state rather than by a comparison. See docs/SUPPLY_TYPE.md.
 */
function supplyTypeStrict(env = process.env) {
  return readFlag(env, 'SUPPLY_TYPE_STRICT');
}

/**
 * Which totals a document writes. "shadow" (the default) computes the engine's answer beside
 * the number the old calculator produces and keeps writing the old one; "enforce" writes the
 * engine's. An unrecognised value falls back to shadow, because a typo in a deployment
 * variable must not change what a document says it is worth.
 *
 * The mode only becomes meaningful when H3b wires the engine in; until then nothing reads it
 * but the tests, and the design note - docs/TOTALS_DESIGN.md - records what is still open.
 */
const DOCUMENT_TOTALS_MODES = ['shadow', 'enforce'];

function documentTotalsMode(env = process.env) {
  const value = String(env?.DOCUMENT_TOTALS_MODE ?? '').trim().toLowerCase();
  return DOCUMENT_TOTALS_MODES.includes(value) ? value : 'shadow';
}

module.exports = {
  LEDGER_FLAGS,
  dltTemplateMode,
  clientErrorReportingEnabled,
  cogsEnabled,
  campaignSpendPostingEnabled,
  stocktakePostingEnabled,
  grnAccrualEnabled,
  paymentRunsEnabled,
  threeWayMatchMode,
  productionPostingEnabled,
  ledgerSafety,
  mrIncentivePostingEnabled,
  readFlag,
  creditControlMode,
  consentEnforcementMode,
  mfaEnforcement,
  mfaRequiredRoles,
  sessionIdleTimeoutMinutes,
  DOCUMENT_TOTALS_MODES,
  documentTotalsMode,
  supplyTypeStrict,
};
