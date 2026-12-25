#!/usr/bin/env node
/**
 * Batch E of `docs/UI_MINIMALISATION_ROADMAP.md`: convert the lists whose row count is unbounded.
 *
 * Converting a `ScrollView` to a `FlatList` is only worth its risk when the list can grow without
 * limit. A bounded list — a document's lines, a picker capped at eight rows, a page of fifty —
 * buys nothing from virtualisation and can lose scroll restoration.
 *
 * So the question this asks is narrow: does a screen *fetch* a collection without asking the
 * server for a window? An empty argument list means "every row you have", and the server's own
 * ratchet (`server/__tests__/queryBoundsRatchet.test.js`) confirms many such handlers have no
 * `limit()` either.
 *
 *   node scripts/list-window-audit.cjs           # report
 *   node scripts/list-window-audit.cjs --check   # fail when an unbounded fetch exists
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SOURCES = ['screens', 'app', 'features', 'components'];
const WINDOW_WORDS = /\b(page|limit|take|offset|cursor|search|from|to|range)\b/;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!/node_modules|__tests__/.test(full)) walk(full, out);
    } else if (full.endsWith('.tsx') || full.endsWith('.ts')) {
      out.push(full);
    }
  }
  return out;
}

/** The text between the parentheses of the call whose `(` sits at `openIndex`. */
function balancedArgs(source, openIndex) {
  let depth = 0;
  for (let index = openIndex; index < source.length; index += 1) {
    const char = source[index];
    if (char === '(') depth += 1;
    else if (char === ')') {
      depth -= 1;
      if (depth === 0) return source.slice(openIndex + 1, index);
    }
  }
  return source.slice(openIndex + 1);
}

/** Every `api.<name>(...)` read call in a file, with its argument text. */
function apiReads(source) {
  const reads = [];
  for (const match of source.matchAll(/\bapi\.(get|list|fetch|search)(\w*)\(/g)) {
    const args = balancedArgs(source, match.index + match[0].length - 1).trim();
    reads.push({ name: `${match[1]}${match[2]}`, args });
  }
  return reads;
}

/** A read is windowed when it names a window, or passes a bare number positionally. */
function isWindowed(args) {
  if (args === '') return false;
  if (WINDOW_WORDS.test(args)) return true;
  return /(^|,)\s*\d+\s*(,|$)/.test(args);
}

function auditFile(file) {
  const source = fs.readFileSync(file, 'utf8');
  if (!source.includes('<ScrollView')) return null;
  if (source.includes('<FlatList') || source.includes('<DataTable')) return null;
  const unbounded = apiReads(source).filter((read) => !isWindowed(read.args));
  if (unbounded.length === 0) return null;
  return {
    file: path.relative(ROOT, file).split(path.sep).join('/'),
    reads: unbounded.map((read) => `${read.name}(${read.args})`),
  };
}

function audit() {
  const files = SOURCES.flatMap((dir) => walk(path.join(ROOT, dir)));
  return files.map(auditFile).filter(Boolean).sort((a, b) => a.file.localeCompare(b.file));
}

const offenders = audit();

if (require.main === module) {
  if (process.argv[2] === '--check') {
    if (offenders.length > 0) {
      console.error('Screens fetch a collection without a window:');
      for (const entry of offenders) console.error(`  ${entry.file}  ${entry.reads.join(' ')}`);
      console.error('Ask the server for a page, a limit, or a search term.');
      process.exitCode = 1;
    } else {
      console.log('Every list screen asks the server for a window, or virtualises its rows.');
    }
  } else {
    console.log(`scroll-view screens fetching an unbounded collection: ${offenders.length}`);
    for (const entry of offenders) console.log(`  ${entry.file}  ${entry.reads.join(' ')}`);
  }
}

module.exports = { audit, isWindowed };
