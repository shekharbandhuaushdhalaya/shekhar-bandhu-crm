const fs = require('fs');
const path = require('path');

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/**
 * The drill exists to prove a backup can be put back without touching anything
 * that serves traffic, so a non-local host is a refusal rather than a warning.
 */
function assertLocalTarget(uri, label = 'drill target') {
  let parsed;
  try {
    parsed = new URL(uri);
  } catch (error) {
    throw new Error(`${label} is not a valid MongoDB URI: ${uri}`, { cause: error });
  }
  if (!['mongodb:', 'mongodb+srv:'].includes(parsed.protocol)) {
    throw new Error(`${label} must use mongodb:// or mongodb+srv://, got ${parsed.protocol}`);
  }
  if (!LOCAL_HOSTS.has(parsed.hostname)) {
    throw new Error(`${label} must be a local host (127.0.0.1, localhost, ::1), got ${parsed.hostname}`);
  }
  return parsed;
}

/** Scratch database name for this run: same local host, a database nobody serves. */
function scratchUri(baseUri, stamp = new Date().toISOString().replace(/[:.]/g, '-')) {
  const parsed = assertLocalTarget(baseUri);
  const database = `restore_drill_${stamp}`;
  const port = parsed.port ? `:${parsed.port}` : '';
  return { uri: `${parsed.protocol}//${parsed.hostname}${port}/${database}`, database };
}

function pickLatestArchive(directory) {
  if (!fs.existsSync(directory)) throw new Error(`backup directory not found: ${directory}`);
  const archives = fs.readdirSync(directory)
    .filter(name => name.endsWith('.archive.gz'))
    .map(name => path.join(directory, name))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  if (!archives.length) throw new Error(`no .archive.gz backups in ${directory}`);
  return archives[0];
}

/**
 * A drill compares the restored counts against counts exported from the source.
 * Anything beyond `tolerance` is a failed drill: a table short by more than a day
 * of trading means the archive did not contain what the operator believes it did.
 */
function compareCounts(actual, expected, tolerance = 0.02) {
  const mismatches = [];
  for (const [collection, want] of Object.entries(expected)) {
    const got = actual[collection];
    if (got === undefined) {
      mismatches.push({ collection, expected: want, actual: null, reason: 'missing collection' });
      continue;
    }
    const allowed = Math.max(1, Math.ceil(want * tolerance));
    if (Math.abs(got - want) > allowed) {
      mismatches.push({ collection, expected: want, actual: got, reason: `differs by ${got - want}` });
    }
  }
  return { ok: mismatches.length === 0, mismatches };
}

function formatLogRow({ date, archive, durationMs, rtoMet, note }) {
  const minutes = Math.floor(durationMs / 60_000);
  const seconds = Math.round((durationMs % 60_000) / 1000);
  return `| ${date} | ${path.basename(archive)} | ${minutes}m ${seconds}s | ${rtoMet ? 'yes' : 'no'} | ${note} |`;
}

module.exports = { assertLocalTarget, scratchUri, pickLatestArchive, compareCounts, formatLogRow, LOCAL_HOSTS };
