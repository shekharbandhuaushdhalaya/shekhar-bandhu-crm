#!/usr/bin/env node
/**
 * Holds the coverage claims in `docs/OPERATION_COVERAGE.md` as data and checks them against
 * the tree, in both directions.
 *
 * The document drifted the way documents do: it said the general ledger was absent while four
 * ledger models and a router sat in the repository. An `exists` claim was easy to falsify — the
 * cited file is either there or not — but an `absent` claim was unfalsifiable, so nobody ever
 * checked it, and the sign-off read a gap that had already been closed.
 *
 * A claim here is one of:
 *   exists — the evidence paths must exist;
 *   absent — no file matching the patterns may exist (a file name, not a field: a marketing
 *            `Campaign.budget` is not an accounting budget, and the claim says so in the doc).
 *
 * Usage: node scripts/check-coverage-claims.js [--json]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const COVERAGE = path.join(ROOT, 'docs', 'OPERATION_COVERAGE.md');

const CLAIMS = [
  {
    module: 'M10',
    status: 'partial',
    exists: [
      'server/models/LedgerAccount.js',
      'server/models/JournalEntry.js',
      'server/models/LedgerEntry.js',
      'server/models/LedgerPeriod.js',
      'server/models/Payment.js',
      'server/models/BankStatement.js',
      'server/models/GstFiling.js',
      'server/models/GeneralExpense.js',
      'server/models/AuditLog.js',
      'server/routes/accounting/index.js',
      'server/routes/finance/bankReconciliations.js',
      'server/routes/finance/gstReturns.js',
      'server/routes/finance/generalExpenses.js',
      'server/routes/finance/tdsTcs.js',
      'server/services/ledgerService.js',
      'server/services/cogsService.js',
      'server/services/rules/dunning.js',
      'server/services/rules/paymentRun.js',
      'server/utils/vendorTds.js',
      'server/services/vendorTdsService.js',
    ],
    absent: [
      { claim: 'cost centres', patterns: ['server/models/*Cost*', 'server/models/*cost*'] },
      { claim: 'budgets', patterns: ['server/models/*Budget*', 'server/routes/**/*budget*'] },
      { claim: 'fixed assets', patterns: ['server/models/*Asset*.js', 'server/routes/**/*asset*'] },
      { claim: 'depreciation', patterns: ['server/models/*Depreciation*', 'server/services/*depreciation*'] },
      { claim: 'petty cash', patterns: ['server/models/*Petty*', 'server/routes/**/*petty*'] },
      { claim: 'loans and interest', patterns: ['server/models/*Loan*', 'server/routes/**/*loan*'] },
      { claim: 'GSTR-2B reconciliation', patterns: ['server/**/*2b*', 'server/**/*2B*'] },
      { claim: 'cheque printing', patterns: ['server/**/*cheque*', 'server/**/*Cheque*'] },
      { claim: 'cash flow statement', patterns: ['server/routes/**/*cash-flow*', 'server/routes/**/*cashFlow*'] },
    ],
  },
];

/** Every file under a directory, as paths relative to the repository root. */
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') walk(full, out);
    } else {
      out.push(path.relative(ROOT, full).split(path.sep).join('/'));
    }
  }
  return out;
}

/** A tiny glob: `*` inside a segment, `**` for any depth. */
function matches(pattern, file) {
  const escaped = pattern
    .split('**')
    .map(part => part.split('*').map(chunk => chunk.replace(/[.+^${}()|[\]\\]/g, '\\$&')).join('[^/]*'))
    .join('(?:.*)');
  return new RegExp(`^${escaped}$`).test(file);
}

function moduleStatus(markdown, module) {
  const heading = markdown.match(new RegExp(`^### ${module} .*?—\\s*(\\w+)`, 'm'));
  return heading ? heading[1] : null;
}

/**
 * Returns one entry per broken claim. An empty array means every claim still holds.
 * `root` and `files` are injectable so the check can be tested against a fixture.
 */
function check(claims = CLAIMS, { root = ROOT, files = null } = {}) {
  const tree = files || walk(path.join(root, 'server'));
  const problems = [];

  for (const claim of claims) {
    for (const evidence of claim.exists || []) {
      if (!fs.existsSync(path.join(root, evidence))) {
        problems.push({ module: claim.module, claim: evidence, reason: 'claimed to exist, is missing' });
      }
    }
    for (const absence of claim.absent || []) {
      const hits = tree.filter(file => absence.patterns.some(pattern => matches(pattern, file)));
      for (const hit of hits) {
        problems.push({ module: claim.module, claim: absence.claim, reason: `claimed to be absent, but ${hit} exists` });
      }
    }
  }
  return problems;
}

/** The status word in the document and in the claim table must agree. */
function checkStatus(markdown, claims = CLAIMS) {
  return claims
    .map(claim => ({ claim, documented: moduleStatus(markdown, claim.module) }))
    .filter(({ claim, documented }) => documented !== claim.status)
    .map(({ claim, documented }) => ({
      module: claim.module,
      claim: claim.status,
      reason: `document says "${documented}", claims table says "${claim.status}"`,
    }));
}

if (require.main === module) {
  const markdown = fs.readFileSync(COVERAGE, 'utf8');
  const problems = [...check(), ...checkStatus(markdown)];
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(problems, null, 2));
  } else if (problems.length) {
    for (const problem of problems) console.error(`${problem.module}: ${problem.claim} — ${problem.reason}`);
  } else {
    const exists = CLAIMS.flatMap(claim => claim.exists || []).length;
    const absent = CLAIMS.flatMap(claim => claim.absent || []).length;
    console.log(`${CLAIMS.length} module(s): ${exists} existence claim(s) and ${absent} absence claim(s) hold.`);
  }
  process.exit(problems.length ? 1 : 0);
}

module.exports = { CLAIMS, check, checkStatus, moduleStatus, matches, walk, COVERAGE };
