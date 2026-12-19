const isProduction = process.env.NODE_ENV === 'production';
const isDevelopment = process.env.NODE_ENV === 'development';
const { findPartialIntegrations } = require('./integrationKeys');

function matchesWildcardOrigin(origin, wildcard) {
  const domain = wildcard.slice(2).toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(domain) || domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
    return false;
  }
  try {
    const parsed = new URL(origin);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin.toLowerCase() !== origin.toLowerCase()) {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    return hostname === domain || hostname.endsWith('.' + domain);
  } catch {
    return false;
  }
}

function required(name) {
  const value = process.env[name];
  if (isProduction && !value) throw new Error(`${name} is required in production`);
  return value || '';
}

const rawOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',')
  : [];

const origins = rawOrigins
  .map(s => s.trim())
  .filter(Boolean);

function positiveInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}

if (isProduction) {
  const jwtSecret = required('JWT_SECRET');
  const publicFirmId = required('PUBLIC_FIRM_ID');
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters in production');
  if (!/^[a-f0-9]{24}$/i.test(publicFirmId)) throw new Error('PUBLIC_FIRM_ID must be a valid 24-character MongoDB ObjectId in production');
  if (origins.length === 0) throw new Error('ALLOWED_ORIGINS must contain at least one exact origin in production');
  if (origins.includes('*') || origins.some(origin => origin.includes('*'))) {
    throw new Error('Wildcard origins are not allowed in production');
  }
  if (origins.some(origin => !/^https:\/\/[^/]+(?::\d+)?$/i.test(origin))) {
    throw new Error('ALLOWED_ORIGINS must contain exact HTTPS origins in production');
  }
}

if (isProduction) {
  for (const { name, missing } of findPartialIntegrations(process.env)) {
    throw new Error(`${name} is partially configured in production; missing ${missing.join(', ')}`);
  }
  // The preflight script says the same thing, but the preflight is a command
  // someone remembers to run; this is the process refusing to serve.
  if (String(process.env.ALLOW_MOCK_OTP || '').trim().toLowerCase() === 'true') {
    throw new Error('ALLOW_MOCK_OTP must be false in production');
  }
}

const allowedOrigins = origins.length ? origins : [
  'http://localhost:3000',
  'http://localhost:8081',
  'http://localhost:8082',
  'http://localhost:19006',
  'https://shekhar-bandhu-crm.vercel.app'
];

module.exports = {
  isProduction,
  // The ledger flags are read through utils/featureFlags so the endpoint, the preflight
  // and the tests share one parser; config names them so a deployment has one list.
  ledger: {
    cogsEnabled: String(process.env.LEDGER_COGS_ENABLED || '').trim().toLowerCase() === 'true',
    productionPostingEnabled: String(process.env.LEDGER_PRODUCTION_POSTING_ENABLED || '').trim().toLowerCase() === 'true',
  },
  isDevelopment,
  port: positiveInt('PORT', 5000),
  mongoUri: required('MONGODB_URI') || 'mongodb://localhost:27017/shekhar-bandhu-crm',
  jwtSecret: required('JWT_SECRET'),
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL || '30m',
  refreshTokenTtlDays: positiveInt('REFRESH_TOKEN_TTL_DAYS', 30),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  cloudinary: { cloudName: process.env.CLOUDINARY_CLOUD_NAME || '', apiKey: process.env.CLOUDINARY_API_KEY || '', apiSecret: process.env.CLOUDINARY_API_SECRET || '' },
  twilio: { accountSid: process.env.TWILIO_ACCOUNT_SID || '', authToken: process.env.TWILIO_AUTH_TOKEN || '', whatsappNumber: process.env.TWILIO_WHATSAPP_NUMBER || '' },
  allowedOrigins,
  publicAppUrl: (process.env.PUBLIC_APP_URL || 'https://shekhar-bandhu-crm.vercel.app').replace(/\/+$/, ''),
  trustProxy: process.env.TRUST_PROXY === 'true',
  enforceTenancy: process.env.ENFORCE_TENANCY !== 'false',
  workerPollMs: positiveInt('WORKER_POLL_MS', 2000),
  apiRateLimitPerMinute: positiveInt('API_RATE_LIMIT_PER_MINUTE', 300),
  authenticatedUserRateLimitPerMinute: positiveInt('AUTHENTICATED_USER_RATE_LIMIT_PER_MINUTE', 240),
  isOriginAllowed(origin) {
    // Requests without an Origin header (server-to-server, health checks, curl) are not CORS requests.
    if (!origin) return true;

    // Production is intentionally exact-match only. Preview domains, localhost, wildcards,
    // and implicit Render/Vercel domains must be listed explicitly in ALLOWED_ORIGINS.
    if (isProduction) return allowedOrigins.includes(origin);

    if (allowedOrigins.includes('*')) return true;
    if (allowedOrigins.includes(origin)) return true;
    if (/\.vercel\.app$/i.test(origin)) return true;
    if (/\.onrender\.com$/i.test(origin)) return true;
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
    for (const item of allowedOrigins) {
      if (typeof item === 'string' && item.startsWith('*.')) {
        if (matchesWildcardOrigin(origin, item)) return true;
      }
    }
    return false;
  }
};
