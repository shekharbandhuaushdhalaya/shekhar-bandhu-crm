#!/usr/bin/env node
// Fails when a module exports a value that nothing outside it reads.
//
// Test files are part of the corpus: they import utilities directly, so a scan that
// only looks at .ts/.tsx reports most of utils/ as dead. Route entry points are not
// part of it: app/ and screens/ are reached by path, not by import.

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.expo', 'dist', 'web-build', 'assets', 'coverage', '.git']);
const EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.cjs', '.mjs']);
const ENTRY_ROOTS = new Set(['app', 'screens']);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : walk(full);
    return EXTS.has(path.extname(entry.name)) ? [full] : [];
  });
}

function main() {
  const files = walk(ROOT);
  const texts = new Map(files.map(file => [file, fs.readFileSync(file, 'utf8')]));

  const owners = new Map();
  for (const [file, text] of texts) {
    for (const match of text.matchAll(/^export\s+(?:const|let|function|class|enum)\s+([A-Za-z0-9_]+)/gm)) {
      if (!owners.has(match[1])) owners.set(match[1], []);
      owners.get(match[1]).push(file);
    }
  }

  const dead = [];
  for (const [name, files] of owners) {
    if (files.length > 1) continue;
    const [owner] = files;
    if (ENTRY_ROOTS.has(path.relative(ROOT, owner).split(path.sep)[0])) continue;
    const word = new RegExp(`\\b${name}\\b`);
    const quoted = new RegExp(`['"\`]${name}['"\`]`);
    const used = [...texts].some(([file, text]) => file !== owner && (word.test(text) || quoted.test(text)));
    if (!used) dead.push(`${path.relative(ROOT, owner).split(path.sep).join('/')}: ${name}`);
  }

  if (dead.length) {
    console.error(`dead-exports: ${dead.length} exported value(s) that nothing reads.`);
    for (const entry of dead.sort()) console.error(`  ${entry}`);
    console.error('Drop the export keyword if the module uses it, otherwise delete it.');
    process.exit(1);
  }
  console.log('dead-exports: none');
}

main();
