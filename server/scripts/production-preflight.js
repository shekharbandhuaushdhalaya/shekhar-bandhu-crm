require('dotenv').config();
const REQUIRED_ENV = ['MONGODB_URI', 'JWT_SECRET', 'ALLOWED_ORIGINS', 'PUBLIC_FIRM_ID'];

const { findPartialIntegrations } = require('../src/integrationKeys');
const { ledgerSafety } = require('../utils/featureFlags');

function validateEnvironment(env = process.env) {
  const failures = [];
  const isProduction = env.NODE_ENV === 'production';

  for (const name of REQUIRED_ENV) {
    if (!String(env[name] || '').trim()) failures.push(`${name} is missing`);
  }

  const mongoUri = String(env.MONGODB_URI || '').trim();
  if (mongoUri) {
    try {
      const parsed = new URL(mongoUri);
      if (!['mongodb:', 'mongodb+srv:'].includes(parsed.protocol)) {
        failures.push('MONGODB_URI must use mongodb:// or mongodb+srv://');
      }
      if (isProduction && ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname.toLowerCase())) {
        failures.push('MONGODB_URI points to localhost in production');
      }
    } catch {
      failures.push('MONGODB_URI must be a valid MongoDB connection URI');
    }
  }

  if (isProduction) {
    const jwtSecret = String(env.JWT_SECRET || '');
    if (jwtSecret.length < 32) failures.push('JWT_SECRET must be at least 32 characters');
    if (jwtSecret.toLowerCase().includes('change-me') || jwtSecret.toLowerCase().includes('changeme')) {
      failures.push('JWT_SECRET still contains a placeholder value');
    }

    if (!/^[a-f0-9]{24}$/i.test(String(env.PUBLIC_FIRM_ID || ''))) {
      failures.push('PUBLIC_FIRM_ID must be a valid MongoDB ObjectId');
    }

    const rawOrigins = String(env.ALLOWED_ORIGINS || '');
    const origins = rawOrigins.split(',').map(value => value.trim()).filter(Boolean);
    const invalidOrigin = origin => {
      if (origin.includes('*')) return true;
      try {
        const parsed = new URL(origin);
        return parsed.protocol !== 'https:' ||
          !parsed.hostname ||
          Boolean(parsed.username || parsed.password) ||
          parsed.pathname !== '/' ||
          Boolean(parsed.search || parsed.hash);
      } catch {
        return true;
      }
    };
    if (!origins.length || origins.some(invalidOrigin)) {
      failures.push('ALLOWED_ORIGINS must contain exact HTTPS origins only (no paths, credentials, query, hash or wildcards)');
    }
    if (String(env.ALLOW_MOCK_OTP || '').trim().toLowerCase() === 'true') {
      failures.push('ALLOW_MOCK_OTP must be false in production');
    }
  }

  for (const { name, missing } of findPartialIntegrations(env)) {
    failures.push(`${name} is partially configured; missing ${missing.join(', ')}`);
  }

  const warnings = [];
  const safety = ledgerSafety(env);
  if (!safety.safe) {
    // Cost of sales relief credits finished goods that production posting is what debits.
    // In production that is a negative stock account, so the release is stopped; outside
    // production it is a loud warning, because a local run may be deliberately testing it.
    if (isProduction) failures.push(`LEDGER_COGS_ENABLED is on with LEDGER_PRODUCTION_POSTING_ENABLED off: ${safety.reason}`);
    else warnings.push(`unsafe ledger flag combination: ${safety.reason}`);
  }

  return { isProduction, failures, warnings };
}

function runPreflight(env = process.env, logger = console) {
  const { isProduction, failures, warnings } = validateEnvironment(env);
  for (const warning of warnings) logger.warn(`Production preflight warning: ${warning}`);
  if (failures.length) {
    logger.error(`Production preflight failed:\\n- ${failures.join('\\n- ')}`);
    return false;
  }
  logger.log(`Production preflight passed (${isProduction ? 'production' : 'non-production'} mode).`);
  return true;
}

if (require.main === module && !runPreflight()) process.exit(1);

module.exports = { REQUIRED_ENV, validateEnvironment, runPreflight };
