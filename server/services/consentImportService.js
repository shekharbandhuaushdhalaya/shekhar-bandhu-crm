const Consent = require('../models/Consent');
const Doctor = require('../models/Doctor');
const consentService = require('./consentService');
const { logAction } = require('../utils/auditLogger');

/**
 * Turning the consent the firm already holds evidence of into records the gate can read.
 *
 * The rule that shapes every line below: an import may only ever *add* evidence. It cannot
 * manufacture it. A spreadsheet column that is blank, a note that says "asked verbally", a
 * row whose status is "maybe" — none of those is consent, and the dangerous version of this
 * script is the one that grants by default so the shadow report looks clean.
 *
 * So a grant needs three things, and a missing one is a skip with a reason, never a default:
 * an explicit `granted` status, the wording version the person agreed to, and a reference to
 * the evidence (a form id, a register page, a date). A withdrawal needs only the instruction:
 * it is the person's own word, and applying it is always safe.
 */

const STATUSES = new Set(['granted', 'withdrawn']);
const CHANNELS = new Set(['whatsapp', 'sms', 'email']);
const PARTY_TYPES = new Set(['Doctor', 'Customer']);

// Anything a person might have typed into a "consent" column that is not a decision. Kept as
// an explicit list so the skip reason can name it, rather than collapsing into "invalid".
const NOT_A_DECISION = new Set(['', 'unknown', 'maybe', 'verbal', 'implied', 'assumed', 'pending', 'na', 'n/a', '-']);

/** RFC 4180 enough: quoted fields, doubled quotes, CRLF or LF. */
function parseCsv(text) {
  const rows = [];
  let field = '';
  let row = [];
  let quoted = false;
  const input = String(text || '').replace(/^\uFEFF/, '');

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') { field += '"'; i += 1; }
        else quoted = false;
      } else field += char;
      continue;
    }
    if (char === '"') { quoted = true; continue; }
    if (char === ',') { row.push(field); field = ''; continue; }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((value) => value !== '')) rows.push(row);
      row = [];
      continue;
    }
    field += char;
  }
  row.push(field);
  if (row.some((value) => value !== '')) rows.push(row);

  if (!rows.length) return [];
  const [header, ...body] = rows;
  const keys = header.map((key) => key.trim());
  return body.map((values) => Object.fromEntries(keys.map((key, index) => [key, (values[index] ?? '').trim()])));
}

function decide(row, { now = new Date() } = {}) {
  const status = String(row.status ?? '').trim().toLowerCase();
  const channel = String(row.channel ?? '').trim().toLowerCase();
  const partyType = String(row.partyType ?? '').trim();

  if (!PARTY_TYPES.has(partyType)) return { action: 'skip', reason: 'unknown party type' };
  if (!row.partyId) return { action: 'skip', reason: 'no party id' };
  if (!CHANNELS.has(channel)) return { action: 'skip', reason: 'unknown channel' };
  if (NOT_A_DECISION.has(status)) return { action: 'skip', reason: `not a decision: "${status}"` };
  if (!STATUSES.has(status)) return { action: 'skip', reason: `unrecognised status: "${status}"` };

  // A consent date in the future is a typo or a copied template, and either way it is not
  // evidence: nobody agreed next month.
  const consentedOn = String(row.consentedOn ?? '').trim();
  if (consentedOn) {
    const when = new Date(consentedOn);
    if (Number.isNaN(when.getTime())) return { action: 'skip', reason: `consentedOn is not a date: "${consentedOn}"` };
    if (when.getTime() > new Date(now).getTime()) return { action: 'skip', reason: 'consentedOn is in the future' };
  }

  if (status === 'withdrawn') return { action: 'withdraw' };

  // A grant is the only thing that can be manufactured by accident, so it needs everything.
  if (!String(row.wordingVersion ?? '').trim()) return { action: 'skip', reason: 'grant with no wording version' };
  if (!String(row.evidence ?? '').trim()) return { action: 'skip', reason: 'grant with no evidence reference' };
  return { action: 'grant', wordingVersion: String(row.wordingVersion).trim(), evidence: String(row.evidence).trim() };
}

/**
 * Apply the rows. `dryRun` (the default at the CLI) decides everything and writes nothing, so
 * the summary is what the operator reads before committing.
 */
async function importConsents(rows, { dryRun = true, source = 'import', req = null, now = new Date() } = {}) {
  const summary = {
    dryRun,
    read: rows.length,
    granted: 0,
    withdrawn: 0,
    unchanged: 0,
    skipped: [],
  };

  for (const [index, row] of rows.entries()) {
    const decision = decide(row, { now });
    if (decision.action === 'skip') {
      summary.skipped.push({ line: index + 2, partyId: row.partyId || null, reason: decision.reason });
      continue;
    }

    // A consent record for a doctor the firm does not have is a record nothing can ever read:
    // the gate looks the party up by id, so a stray id is a row that would only look applied.
    if (row.partyType === 'Doctor') {
      const doctor = await Doctor.exists({ _id: row.partyId });
      if (!doctor) {
        summary.skipped.push({ line: index + 2, partyId: row.partyId, reason: 'unknown doctor' });
        continue;
      }
    }

    const existing = await Consent.findOne({
      partyType: row.partyType,
      partyId: row.partyId,
      channel: String(row.channel).trim().toLowerCase(),
    }).lean();

    if (decision.action === 'withdraw') {
      if (existing && existing.marketingStatus === 'withdrawn' && existing.serviceStatus === 'withdrawn') {
        summary.unchanged += 1;
        continue;
      }
      if (!dryRun) {
        await consentService.setStatus({
          partyType: row.partyType,
          partyId: row.partyId,
          channel: row.channel,
          marketingStatus: 'withdrawn',
          serviceStatus: 'withdrawn',
          source: `${source}:withdrawal`,
        });
        await auditApplied({ row, decision, source, req });
      }
      summary.withdrawn += 1;
      continue;
    }

    // A withdrawal is the person's instruction and an import cannot undo it. Only the person
    // can, through the screen or the API, and that is a deliberate act with a wording version.
    if (existing && (existing.marketingStatus === 'withdrawn' || existing.serviceStatus === 'withdrawn')) {
      summary.skipped.push({ line: index + 2, partyId: row.partyId, reason: 'withdrawal on record wins' });
      continue;
    }
    if (existing && existing.marketingStatus === 'granted' && existing.wordingVersion === decision.wordingVersion) {
      summary.unchanged += 1;
      continue;
    }
    if (!dryRun) {
      await consentService.setStatus({
        partyType: row.partyType,
        partyId: row.partyId,
        channel: row.channel,
        marketingStatus: 'granted',
        wordingVersion: decision.wordingVersion,
        source: `${source}:${decision.evidence}`.slice(0, 200),
      });
      await auditApplied({ row, decision, source, req });
    }
    summary.granted += 1;
  }

  return summary;
}

/** One audit entry per row the import actually wrote, naming the evidence it relied on. */
function auditApplied({ row, decision, source, req }) {
  return logAction({
    action: decision.action === 'withdraw' ? 'CONSENT_IMPORTED_WITHDRAWAL' : 'CONSENT_IMPORTED_GRANT',
    description: `${row.partyType} ${row.partyId} on ${String(row.channel).trim().toLowerCase()}`,
    details: {
      channel: String(row.channel).trim().toLowerCase(),
      wordingVersion: decision.wordingVersion || null,
      evidence: decision.evidence || null,
      consentedOn: row.consentedOn || null,
      source,
    },
    req,
  });
}

module.exports = { parseCsv, importConsents, decide };
