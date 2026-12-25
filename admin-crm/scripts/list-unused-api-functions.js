#!/usr/bin/env node
/**
 * Lists the typed API functions that nothing calls, as a document rather than a to-do list.
 *
 *   node admin-crm/scripts/list-unused-api-functions.js           print
 *   node admin-crm/scripts/list-unused-api-functions.js --write   rewrite docs/UNUSED_API_FUNCTIONS.md
 *   node admin-crm/scripts/list-unused-api-functions.js --check   fail when the document drifts
 *
 * A function counts as used when a file under `admin-crm/` outside `admin-crm/utils/api/`
 * names it. Test files count as callers, but a function that only a test names is reported
 * in its own column: it proves the function works, not that a person can reach it.
 *
 * The list is a decision surface, not a defect count. Some entries back a screen that ships
 * later, some are the other half of a server feature nobody asked for, and getting rid of
 * one is a separate change with its own evidence.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const DOMAINS = path.join(ROOT, 'utils', 'api', 'domains');
const API_DIR = path.join(ROOT, 'utils', 'api') + path.sep;
// A generator that names a function to describe it is not a caller.
const SCRIPT_DIR = path.join(ROOT, 'scripts') + path.sep;
const DOC = path.resolve(ROOT, '..', 'docs', 'UNUSED_API_FUNCTIONS.md');
const SKIP = new Set(['node_modules', 'dist', 'web-build', 'assets', 'coverage']);
const skipsDir = (name) => SKIP.has(name) || name.startsWith('.');
const TEXT = /\.(ts|tsx|js|jsx|cjs|mjs)$/;

const NOTES = {
  'fieldforce.ts:getMrSampleStock':
    '`server/models/MrSampleStock.js` is required by nothing (audit F6); the function and the model are the two halves of a design that was never wired. Kept, not deleted: removing either is its own change.',
};

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!skipsDir(entry.name)) walk(full, out);
    } else if (TEXT.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function isTest(file) {
  return /[\\/]tests?[\\/]|\.test\./.test(file);
}

function exportedFunctions(text) {
  const names = new Set();
  for (const match of text.matchAll(/^export async function ([A-Za-z0-9_]+)/gm)) names.add(match[1]);
  return [...names];
}

/** `${...}` becomes `:id`, or disappears when it only carried a query string. */
function cleanPath(raw) {
  let out = '';
  for (let index = 0; index < raw.length; index += 1) {
    if (raw[index] === '$' && raw[index + 1] === '{') {
      let depth = 0;
      let close = index + 1;
      for (; close < raw.length; close += 1) {
        if (raw[close] === '{') depth += 1;
        else if (raw[close] === '}' && --depth === 0) break;
      }
      // An interpolation is a path segment only when it follows a slash. After a letter or
      // an '=' it is a query helper (`/leads${query}`), and printing `:id` there invents a
      // route that does not exist.
      const before = out.slice(-1);
      if (before === '/') out += ':id';
      else if (before === '?' || before === '&' || before === '=') out = out.slice(0, -1);
      index = close;
      continue;
    }
    out += raw[index];
  }
  return out.replace(/[?&=]+$/, '');
}

/** The HTTP call the body makes, so the document says what the function would do. */
function describeCall(text, name) {
  const start = text.search(new RegExp(`^export async function ${name}\\b`, 'm'));
  if (start === -1) return 'GET';
  const rest = text.slice(start + 1);
  const nextExport = rest.search(/^export (?:async function|const|type|interface)/m);
  const body = nextExport === -1 ? rest : rest.slice(0, nextExport);
  const call = body.match(/(?:request|fetch)\(\s*`\$\{API_BASE\}([^`]*)`/);
  const verb = body.match(/method:\s*'(GET|POST|PUT|PATCH|DELETE)'/);
  return `${verb ? verb[1] : 'GET'} ${call ? cleanPath(call[1]) : '?'}`;
}

function section(text, name) {
  const start = text.search(new RegExp(`^export async function ${name}\\b`, 'm'));
  if (start === -1) return '';
  const before = text.slice(0, start);
  const marks = [...before.matchAll(/^\/\/ --- (.+) ---$/gm)];
  return marks.length ? marks[marks.length - 1][1] : '';
}

function collect() {
  const files = walk(ROOT).filter((file) => !file.startsWith(API_DIR) && !file.startsWith(SCRIPT_DIR));
  const texts = new Map(files.map((file) => [file, fs.readFileSync(file, 'utf8')]));
  const domains = fs.readdirSync(DOMAINS).filter((name) => name.endsWith('.ts')).sort();
  const rows = [];
  let exported = 0;
  for (const domain of domains) {
    const source = fs.readFileSync(path.join(DOMAINS, domain), 'utf8');
    for (const name of exportedFunctions(source)) {
      exported += 1;
      const word = new RegExp(`\\b${name}\\b`);
      let product = 0;
      let tests = 0;
      for (const [file, text] of texts) {
        if (!word.test(text)) continue;
        if (isTest(file)) tests += 1;
        else product += 1;
      }
      if (product > 0) continue;
      rows.push({
        domain,
        name,
        call: describeCall(source, name),
        section: section(source, name),
        tests,
        note: NOTES[`${domain}:${name}`] || '',
      });
    }
  }
  return { domains: domains.length, exported, rows };
}

function render({ domains, exported, rows }) {
  const unused = rows.length;
  const testOnly = rows.filter((row) => row.tests > 0).length;
  const lines = [];
  lines.push('# Unused typed API functions');
  lines.push('');
  lines.push('Generated by `node admin-crm/scripts/list-unused-api-functions.js --write`; `--check` fails when this file drifts.');
  lines.push('');
  lines.push('A function is **unused** when no file under `admin-crm/` outside `admin-crm/utils/api/` names it. Tests count as callers, so a function exercised only by a test appears in the `test` column: it proves the function works, not that a person can reach it.');
  lines.push('');
  lines.push(`Totals: **${domains}** domain files, **${exported}** exported functions, **${unused}** unused, of which **${testOnly}** are named by a test only.`);
  lines.push('');
  lines.push('| Domain | Function | Calls | Section | Callers |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const row of rows) {
    lines.push(`| \`${row.domain}\` | \`${row.name}\` | \`${row.call}\` | ${row.section || '—'} | ${row.tests ? 'test' : 'none'} |`);
  }
  const notes = rows.filter((row) => row.note);
  if (notes.length) {
    lines.push('');
    lines.push('## Known entries');
    lines.push('');
    for (const row of notes) lines.push(`- \`${row.domain}:${row.name}\` — ${row.note}`);
  }
  lines.push('');
  return lines.join('\n');
}

function main(argv) {
  const text = render(collect());
  if (argv.includes('--write')) {
    fs.writeFileSync(DOC, text);
    console.log(`wrote ${path.relative(process.cwd(), DOC)}`);
    return 0;
  }
  if (argv.includes('--check')) {
    const current = fs.existsSync(DOC) ? fs.readFileSync(DOC, 'utf8') : '';
    if (current === text) {
      console.log('unused-api-functions: the document matches the code');
      return 0;
    }
    const a = current.split('\n');
    const b = text.split('\n');
    const at = a.findIndex((line, index) => line !== b[index]);
    console.error(`unused-api-functions: docs/UNUSED_API_FUNCTIONS.md is stale at line ${at + 1}; run \`node admin-crm/scripts/list-unused-api-functions.js --write\``);
    if (at !== -1) {
      console.error(`  document: ${a[at]}`);
      console.error(`  code:     ${b[at]}`);
    }
    return 1;
  }
  process.stdout.write(text);
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { collect, render, describeCall };
