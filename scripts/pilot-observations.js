#!/usr/bin/env node
/**
 * Reads the confusion table at the end of every pilot and reports what the sitting found.
 *
 * A pilot produces one artefact that matters: the list of places the person hesitated. That
 * list is only useful if each row carries a decision — a fix, or a note in the programme log
 * saying why it stays. `--check` enforces the half of that rule a script can see: a pilot
 * marked `accepted` may not carry a row that nobody answered.
 *
 * Usage:
 *   node scripts/pilot-observations.js           # what each pilot found
 *   node scripts/pilot-observations.js --check   # exit 1 on an unanswered row in an accepted pilot
 */
const fs = require('fs');
const path = require('path');

const DEFAULT_DIR = path.join(__dirname, '..', 'docs', 'pilots');
const HEADING = /^##\s+Observed confusion points/im;
const STATUS = /^Status:\s*(\S+)/m;
const SEPARATOR = /^\|[\s|:-]+\|$/;
// The kit's two blank forms sit in the same folder as the sittings. Neither is a pilot: one is
// what a person writes in during a sitting, the other is where the acceptance is signed.
const FORMS = new Set(['OBSERVATION_SHEET.md', 'SIGN_OFF.md']);

function cells(line) {
  return line.replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim());
}

/** The rows of the confusion table, ignoring the header and the `| | |` separator. */
function observations(markdown) {
  const heading = markdown.search(HEADING);
  if (heading === -1) return [];
  const rows = [];
  let inTable = false;
  for (const line of markdown.slice(heading).split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) { if (inTable) break; continue; }
    if (SEPARATOR.test(trimmed)) { inTable = true; continue; }
    const [where, what, fix] = cells(trimmed);
    if (!inTable) continue;
    if (!where && !what && !fix) continue;
    rows.push({ where: where || '', what: what || '', fix: fix || '' });
  }
  return rows;
}

function parsePilots(dir = DEFAULT_DIR) {
  return fs.readdirSync(dir)
    .filter(name => name.endsWith('.md') && name.toLowerCase() !== 'readme.md' && !FORMS.has(name))
    .sort()
    .map(name => {
      const markdown = fs.readFileSync(path.join(dir, name), 'utf8');
      const title = (markdown.match(/^#\s+(.*)$/m) || [])[1] || name;
      const status = (markdown.match(STATUS) || [])[1] || 'unknown';
      return { file: name, title, status, observations: observations(markdown) };
    });
}

/** Observations that carry no decision, so the sitting has not finished its job. */
function unanswered(pilots) {
  return pilots.flatMap(pilot => pilot.observations
    .filter(row => row.where && !row.fix)
    .map(row => ({ pilot: pilot.file, status: pilot.status, ...row })));
}

/** A pilot may only be accepted once every observation carries a decision. */
function check(pilots) {
  return unanswered(pilots).filter(row => row.status === 'accepted');
}

function report(pilots) {
  return pilots
    .filter(pilot => pilot.observations.length)
    .map(pilot => `${pilot.file} (${pilot.status}): ${pilot.observations.length} observation(s), ` +
      `${pilot.observations.filter(row => !row.fix).length} without a decision`)
    .join('\n');
}

if (require.main === module) {
  const pilots = parsePilots();
  const blocking = check(pilots);
  if (process.argv.includes('--check')) {
    if (blocking.length) {
      console.error('Accepted pilots with an unanswered observation:');
      for (const row of blocking) console.error(`  ${row.pilot}: ${row.where}`);
      process.exit(1);
    }
    console.log(`${pilots.length} pilots, no accepted pilot carries an unanswered observation.`);
  } else {
    console.log(report(pilots) || 'No pilot has recorded an observation yet.');
  }
}

module.exports = { parsePilots, observations, unanswered, check, report, DEFAULT_DIR };
