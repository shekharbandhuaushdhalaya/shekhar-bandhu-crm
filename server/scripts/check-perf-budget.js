#!/usr/bin/env node
/**
 * Compares a load-test report against server/perf-budget.json.
 *
 *   node scripts/check-perf-budget.js --results /tmp/loadtest.json
 *   node scripts/check-perf-budget.js --budget server/perf-budget.json
 *
 * Exit 0 when every measured p95 is at or under its budget and no budget was loosened
 * without a reason; exit 1 otherwise. It is not wired into CI: a shared runner's timing is
 * not this machine's timing, so the number is checked by a person on the machine that
 * produced it.
 *
 * The rule the budget file exists to hold: a budget may be lowered whenever a measurement
 * beats it, and raised only with `raisedBecause` filled in, because a ceiling that drifts
 * upward records nothing.
 */
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_BUDGET = path.join(__dirname, '..', 'perf-budget.json');

function parseArgs(argv) {
  const options = { budget: DEFAULT_BUDGET, results: '' };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag !== '--budget' && flag !== '--results') throw new Error(`unknown argument ${flag}`);
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`${flag} needs a value`);
    index += 1;
    if (flag === '--budget') options.budget = value;
    else options.results = value;
  }
  return options;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function checkBudgetShape(budget) {
  const problems = [];
  for (const [name, entry] of Object.entries(budget.scenarios || {})) {
    if (typeof entry.p95Ms !== 'number' || !Number.isFinite(entry.p95Ms) || entry.p95Ms <= 0) {
      problems.push(`${name}: p95Ms must be a positive number`);
      continue;
    }
    if (entry.mode !== undefined && entry.mode !== 'timed' && entry.mode !== 'count') {
      problems.push(`${name}: mode must be "timed" or "count"`);
      continue;
    }
    if (typeof entry.previousP95Ms === 'number' && entry.p95Ms > entry.previousP95Ms && !entry.raisedBecause) {
      problems.push(
        `${name}: budget loosened from ${entry.previousP95Ms}ms to ${entry.p95Ms}ms without raisedBecause`
      );
    }
  }
  return problems;
}

function compare(budget, results) {
  const failures = [];
  const rows = [];
  for (const [name, measured] of Object.entries(results.scenarios || {})) {
    if (!measured || typeof measured.p95 !== 'number') continue;
    const entry = (budget.scenarios || {})[name];
    if (!entry || typeof entry.p95Ms !== 'number') {
      rows.push({ scenario: name, p95: measured.p95, budget: null, verdict: 'no budget' });
      continue;
    }
    // A count-mode run paces its requests under a route's limiter; a timed run cannot. Comparing
    // one against the other would fail every time for a reason that is not the route's speed.
    const measuredMode = measured.mode || 'timed';
    const budgetMode = entry.mode || 'timed';
    if (measuredMode !== budgetMode) {
      rows.push({
        scenario: name,
        p95: measured.p95,
        budget: null,
        verdict: `measured in ${measuredMode} mode, budget is ${budgetMode}`,
      });
      continue;
    }
    const verdict = measured.p95 > entry.p95Ms ? 'over' : 'ok';
    rows.push({ scenario: name, p95: measured.p95, budget: entry.p95Ms, verdict });
    if (verdict === 'over') failures.push(`${name}: p95 ${measured.p95}ms is over its ${entry.p95Ms}ms budget`);
  }
  return { rows, failures };
}

function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const budget = readJson(options.budget);
  const shapeProblems = checkBudgetShape(budget);
  const results = options.results ? readJson(options.results) : null;
  const { rows, failures } = results ? compare(budget, results) : { rows: [], failures: [] };

  const problems = [...shapeProblems, ...failures];
  const output = {
    budget: path.relative(process.cwd(), options.budget),
    results: options.results ? path.relative(process.cwd(), options.results) : null,
    rows,
    problems,
  };
  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
  if (problems.length) {
    process.stderr.write(`${problems.length} budget problem(s)\n`);
    process.exitCode = 1;
  }
  return output;
}

if (require.main === module) main();

module.exports = { parseArgs, checkBudgetShape, compare, main, DEFAULT_BUDGET };
