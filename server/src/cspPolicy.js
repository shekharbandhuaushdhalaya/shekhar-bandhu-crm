/**
 * The one Content-Security-Policy the product serves. The API (helmet), the
 * Vercel deployment and the Nginx image all render this same directive set; the
 * parity test reads all three so a change to one cannot silently miss the others.
 *
 * Report-only: nothing is blocked yet. The point of shipping it is the reports.
 */

const REPORT_URI = 'https://shekhar-bandhu-crm-api.onrender.com/api/csp-report';
const REPORT_TO = 'csp-endpoint';

// Helmet wants camelCase keys; the browsers and the static hosts want kebab-case.
const DIRECTIVES = {
  defaultSrc: ["'self'"],
  baseUri: ["'self'"],
  objectSrc: ["'none'"],
  frameAncestors: ["'none'"],
  formAction: ["'self'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'", "'unsafe-inline'"],
  imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
  fontSrc: ["'self'", 'data:'],
  connectSrc: ["'self'", 'https:', 'wss:'],
  upgradeInsecureRequests: [],
  reportUri: [REPORT_URI],
  reportTo: REPORT_TO,
};

const kebab = name => name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);

function headerValue() {
  return Object.entries(DIRECTIVES)
    .map(([name, values]) => [kebab(name), [].concat(values).join(' ')].filter(Boolean).join(' '))
    .join('; ');
}

module.exports = { DIRECTIVES, REPORT_URI, REPORT_TO, headerValue, kebab };
