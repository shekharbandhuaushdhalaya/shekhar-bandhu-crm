#!/usr/bin/env node
/**
 * Regenerates docs/INDEX.md: one row per document, built from the document itself.
 *
 * `--check` fails when a document is missing from the index or the index is stale, which is
 * the only thing that makes "this page is the entry point" true rather than aspirational.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const docsDir = path.join(root, 'docs');
const target = path.join(docsDir, 'INDEX.md');

const START = [
  ['SCOPE_OF_WORK.md', 'What this product is, and what it deliberately is not'],
  ['PRODUCTION_READINESS_CHECKLIST.md', 'The list a release must satisfy before it is called ready'],
  ['OPERATIONS.md', 'The day-two runbook: deploy, rollback, backup, restore'],
  ['SECURITY_REVIEW_PACK.md', 'What an auditor reads: auth, access, secrets, data'],
  ['UI_STANDARDS.md', 'The visual contract: one table, one zebra, two weights'],
  ['PROGRAMME_LOG.md', 'Every programme task, what it changed and how it was verified'],
  ['PROFESSIONALISATION.md', 'The open work between this codebase and a finished one'],
  ['DEMO.md', 'Ten minutes from clone to a populated screen'],
];

const SUBDIRS = [
  ['archive/', 'Superseded plans, kept because the programme log cites them'],
  ['baseline/', 'Recorded measurements a ratchet compares against'],
  ['operations/', 'Runbooks for the scheduled jobs and the health alerts'],
  ['pilots/', 'The pilot and cutover material'],
  ['agent-prompts/', 'Prompts used to drive the build, kept for audit'],
  ['adr/', 'Architecture decision records: one file per decision that was argued'],
];

function purpose(file) {
  const lines = fs.readFileSync(path.join(docsDir, file), 'utf8').split('\n');
  let seenTitle = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('<!--') || line.startsWith('|') || line.startsWith('#!')) continue;
    if (line.startsWith('#')) { seenTitle = true; continue; }
    if (!seenTitle || line.startsWith('-') || line.startsWith('>')) continue;
    const text = line.replace(/`([^`]+)`/g, '$1').replace(/\\/g, '\\\\').replace(/\|/g, '\\|');
    return text.length > 160 ? `${text.slice(0, 157).replace(/\s+\S*$/, '')}…` : text;
  }
  return '';
}

function render() {
  const files = fs.readdirSync(docsDir).filter(f => f.endsWith('.md') && f !== 'INDEX.md').sort();
  const startNames = new Set(START.map(([name]) => name));
  const out = [
    '# Documentation index',
    '',
    `There are ${files.length} documents in \`docs/\` and five markdown files at the repository root`,
    '(`README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `CHANGELOG.md`).',
    'This page is the only entry point: if a document is not listed here, it is history, not guidance.',
    '',
    '## Start here',
    '',
    '| Document | What it answers |',
    '|---|---|',
    ...START.filter(([name]) => files.includes(name)).map(([name, what]) => `| [${name}](${name}) | ${what} |`),
    '',
    '## Every document',
    '',
    'A generated or refreshed document says so in its own first paragraph, and CI fails when it drifts.',
    '',
    '| Document | What it answers |',
    '|---|---|',
    ...files.filter(f => !startNames.has(f)).map(f => `| [${f}](${f}) | ${purpose(f)} |`),
    '',
    '## Subdirectories',
    '',
    '| Path | What is in it |',
    '|---|---|',
    ...SUBDIRS.map(([dir, what]) => `| \`${dir}\` | ${what} |`),
    '',
  ];
  return out.join('\n');
}

const next = render();
if (process.argv.includes('--check')) {
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  if (current !== next) {
    console.error('docs/INDEX.md is stale or a document is missing from it. Run: node scripts/docs-index.cjs');
    process.exit(1);
  }
  console.log('Documentation index is current.');
} else {
  fs.writeFileSync(target, next);
  console.log('wrote docs/INDEX.md');
}
