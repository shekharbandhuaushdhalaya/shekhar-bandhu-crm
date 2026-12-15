#!/usr/bin/env node
const { evaluateBackupGuard } = require('../utils/preDeployGuard');

const result = evaluateBackupGuard(process.env);

if (result.skipped) {
  console.log(`pre-deploy guard: skipped (${result.reason})`);
  process.exit(0);
}

if (!result.ok) {
  console.error(`pre-deploy guard: refusing to migrate — ${result.reason}`);
  process.exit(1);
}

console.log(`pre-deploy guard: last verified backup is ${result.ageHours.toFixed(1)}h old, limit ${result.maxAgeHours}h`);
