#!/usr/bin/env node
/**
 * Fails when a document cites a file that does not exist.
 *
 * A coverage doc that points at `routes/inventory/writeOff.js` after the route moved is
 * worse than no doc: the reader believes the evidence was checked. This checks two
 * things in the named documents:
 *
 * 1. Backticked paths (a slash and a known extension) resolve against the repository
 *    root, the document's own directory, `server/` or `admin-crm/`.
 * 2. Markdown links to `.md` files resolve from the document that contains them. The
 *    Phase B archive move rewrote 26 paths; this is what keeps the next move honest.
 *
 * Citations are checked only for the documents that describe the tree as it is now; an
 * archived document describes a tree that no longer exists and is not expected to match.
 * Markdown links are checked everywhere, because a moved file breaks a reader's click
 * whether or not the sentence is still true.
 *
 *   node scripts/check-doc-links.js                      both checks, default scope
 *   node scripts/check-doc-links.js --citations a.md b.md  citations in these documents
 *   node scripts/check-doc-links.js --links                 links only
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const EXTENSIONS = ['.js', '.cjs', '.mjs', '.ts', '.tsx', '.json', '.md', '.yml', '.yaml', '.py'];
const SKIP_PREFIXES = ['http://', 'https://', '#', '/api/'];

function looksLikePath(token) {
  if (!token.includes('/')) return false;
  if (SKIP_PREFIXES.some(prefix => token.startsWith(prefix))) return false;
  if (token.includes('*') || token.includes('<') || token.includes(' ')) return false;
  return EXTENSIONS.some(extension => token.endsWith(extension));
}

function citedPaths(text) {
  const found = new Set();
  for (const match of text.matchAll(/`([^`\n]+)`/g)) {
    const token = match[1].trim();
    if (looksLikePath(token)) found.add(token);
  }
  return [...found];
}

function linkedDocuments(text) {
  const found = new Set();
  for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = match[1].split('#')[0].trim();
    if (target.endsWith('.md') && !SKIP_PREFIXES.some(prefix => target.startsWith(prefix))) found.add(target);
  }
  return [...found];
}

function resolvesFrom(roots, token) {
  return roots.some(root => fs.existsSync(path.resolve(root, token)));
}

function check(documents) {
  const missing = [];
  for (const relative of documents) {
    const docPath = path.resolve(ROOT, relative);
    if (!fs.existsSync(docPath)) {
      missing.push({ doc: relative, token: '(the document itself)', reason: 'missing' });
      continue;
    }
    const text = fs.readFileSync(docPath, 'utf8');
    const pathRoots = [ROOT, path.dirname(docPath), path.join(ROOT, 'server'), path.join(ROOT, 'admin-crm')];
    for (const token of citedPaths(text)) {
      if (!resolvesFrom(pathRoots, token)) missing.push({ doc: relative, token, reason: 'no such file' });
    }
    for (const target of linkedDocuments(text)) {
      if (!fs.existsSync(path.resolve(path.dirname(docPath), target))) {
        missing.push({ doc: relative, token: target, reason: 'broken link' });
      }
    }
  }
  return missing;
}

function markdownFiles(directory) {
  const found = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...markdownFiles(full));
    else if (entry.name.endsWith('.md')) found.push(path.relative(ROOT, full));
  }
  return found;
}

// Documents that claim to describe the current tree. A path they cite must exist.
// The front-door documents are included on purpose: a dead path in the README or in
// AGENTS.md is the one a new reader hits first, and nothing else checks it.
const CURRENT_CLAIM_DOCS = [
  'AGENTS.md',
  'README.md',
  'docs/INDEX.md',
  'docs/OPERATION_COVERAGE.md',
  'docs/DECISION_COVERAGE.md',
  'docs/LEDGER_PRODUCTION_DESIGN.md',
  'docs/LEDGER_COSTING_DESIGN.md',
  'docs/UI_STANDARDS.md',
  'docs/ROADMAP.md',
  'docs/SIGN_OFF_MATRIX.md',
  'docs/IMPLEMENTATION_PLAN.md',
  'docs/REMAINING_ROADMAP.md',
  'docs/REMAINING_ROADMAP_PLAN.md',
  'docs/PROFESSIONALISATION.md',
  'docs/PRODUCTION_READINESS_CHECKLIST.md',
  'docs/CONNECTIVITY_AUDIT.md',
  'docs/QUERY_BOUNDS.md',
  'docs/LIST_WINDOW_AUDIT.md',
];

function expand(documents) {
  return documents.flatMap(document => {
    const full = path.resolve(ROOT, document);
    return fs.existsSync(full) && fs.statSync(full).isDirectory() ? markdownFiles(full) : [document];
  });
}

function main() {
  const args = process.argv.slice(2);
  const flag = (name) => args.includes(name);
  const rest = args.filter(argument => !argument.startsWith('--'));
  const wantLinks = flag('--links') || !flag('--citations');
  const citationDocs = flag('--citations') && rest.length ? rest : CURRENT_CLAIM_DOCS;
  const linkDocs = flag('--citations') ? [] : (rest.length ? expand(rest) : expand(['docs', 'docs/archive', 'README.md', 'AGENTS.md', 'CHANGELOG.md']));

  const missing = [];
  if (flag('--citations') || !flag('--links')) {
    for (const item of check(citationDocs)) if (item.reason === 'no such file') missing.push(item);
  }
  if (wantLinks) {
    for (const item of check(linkDocs)) if (item.reason === 'broken link') missing.push(item);
  }

  if (missing.length) {
    for (const item of missing) console.error(`${item.doc}: ${item.token} — ${item.reason}`);
    console.error(`\n${missing.length} reference(s) do not resolve.`);
    process.exit(1);
  }
  console.log(`Citations: ${citationDocs.length} document(s) describe the current tree and all their paths exist.`);
  console.log(`Links: ${linkDocs.length} document(s) checked, every .md link resolves.`);
}

if (require.main === module) main();

module.exports = { check, citedPaths, linkedDocuments, looksLikePath };
