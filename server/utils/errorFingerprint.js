const crypto = require('crypto');

/**
 * A stable identity for an error, so the same failure seen a thousand times is one row in
 * the error tracker instead of a thousand. Volatile parts of a message (ids, numbers,
 * quoted values) are normalised away; the first stack frame keeps different code paths
 * apart.
 */

const ID_PATTERNS = [
  /\b[0-9a-f]{24}\b/gi, // ObjectId
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, // uuid
  /\b\d{4}-\d{2}-\d{2}T[\d:.]+Z\b/g, // iso timestamp
  /\b\d+(\.\d+)?\b/g, // numbers
  /'[^']*'/g, // single-quoted values
  /"[^"]*"/g, // double-quoted values
  /`[^`]*`/g, // template values
];

function normalizeMessage(message) {
  let normalized = String(message || '');
  for (const pattern of ID_PATTERNS) normalized = normalized.replace(pattern, '<v>');
  return normalized.replace(/\s+/g, ' ').trim().slice(0, 200);
}

function firstFrame(stack) {
  const line = String(stack || '')
    .split('\n')
    .slice(1)
    .find((entry) => entry.trim().startsWith('at '));
  if (!line) return '';
  // String work, not /\(.*\/server\//: that pattern backtracks on a stack line full of '('
  // and the zero-alert gate fails the build on it (js/polynomial-redos). This keeps the
  // greedy "last /server/" behaviour and cannot backtrack.
  const open = line.indexOf('(');
  const marker = line.lastIndexOf('/server/');
  const shortened = open !== -1 && marker > open
    ? `${line.slice(0, open + 1)}server/${line.slice(marker + '/server/'.length)}`
    : line;
  return shortened.replace(/:\d+:\d+\)/, ')').trim();
}

function fingerprintOf(err) {
  const name = (err && err.name) || 'Error';
  const code = (err && err.code) || '';
  const material = `${name}|${code}|${normalizeMessage(err && err.message)}|${firstFrame(err && err.stack)}`;
  return crypto.createHash('sha256').update(material).digest('hex').slice(0, 12);
}

module.exports = { fingerprintOf, normalizeMessage, firstFrame };
