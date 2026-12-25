#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const SERVER_ROOT = path.join(__dirname, '..');
const SOURCE_DIRS = ['routes', 'services'].map((directory) => path.join(SERVER_ROOT, directory));

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(file);
    return /\.(?:cjs|mjs|js)$/.test(entry.name) ? [file] : [];
  });
}
function maskNonCode(source) {
  const chars = source.split('');
  let mode = 'code';
  let quote = '';
  let escaped = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];
    if (mode === 'line') {
      if (ch !== '\n') chars[i] = ' ';
      else mode = 'code';
      continue;
    }
    if (mode === 'block') {
      if (ch !== '\n') chars[i] = ' ';
      if (ch === '*' && next === '/') {
        chars[i + 1] = ' '; i += 1; mode = 'code';
      }
      continue;
    }
    if (mode === 'string') {
      if (ch !== '\n') chars[i] = ' ';
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) mode = 'code';
      continue;
    }
    if (ch === '/' && next === '/') {
      chars[i] = ' '; chars[i + 1] = ' '; i += 1; mode = 'line';
    } else if (ch === '/' && next === '*') {
      chars[i] = ' '; chars[i + 1] = ' '; i += 1; mode = 'block';
    } else if (ch === '"' || ch === "'" || ch.charCodeAt(0) === 96) {
      quote = ch; chars[i] = ' '; mode = 'string';
    }
  }
  return chars.join('');
}
function matching(mask, start, open, close) {
  let depth = 0;
  for (let i = start; i < mask.length; i += 1) {
    if (mask[i] === open) depth += 1;
    else if (mask[i] === close) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}
function skipSpace(mask, index) {
  while (index < mask.length && /\s/.test(mask[index])) index += 1;
  return index;
}
function loopRanges(mask) {
  const result = [];
  const pattern = /\b(for|while)\b/g;
  let match;
  while ((match = pattern.exec(mask))) {
    let cursor = skipSpace(mask, pattern.lastIndex);
    if (match[1] === 'for' && mask.slice(cursor, cursor + 5) === 'await') cursor = skipSpace(mask, cursor + 5);
    if (mask[cursor] !== '(') continue;
    const conditionEnd = matching(mask, cursor, '(', ')');
    if (conditionEnd < 0) continue;
    const bodyStart = skipSpace(mask, conditionEnd + 1);
    if (mask[bodyStart] === '{') {
      const bodyEnd = matching(mask, bodyStart, '{', '}');
      if (bodyEnd >= 0) result.push({ start: bodyStart + 1, end: bodyEnd, kind: match[1] });
    } else {
      const ends = [mask.indexOf(';', bodyStart), mask.indexOf('\n', bodyStart)].filter((n) => n >= 0);
      result.push({ start: bodyStart, end: ends.length ? Math.min(...ends) : mask.length, kind: match[1] + '-single-statement' });
    }
  }

  const callbackPatterns = [
    /\.\s*(forEach|map|flatMap|reduce|some|every|filter)\s*\(\s*(?:async\s+)?[^=\n]*=>\s*\{/g,
    /\.\s*(forEach|map|flatMap|reduce|some|every|filter)\s*\(\s*(?:async\s+)?function(?:\s+[A-Za-z_$][\w$]*)?\s*\([^)]*\)\s*\{/g,
  ];
  // Also flag concise arrow callbacks (for example, `map(async item => await Model.find(...))`).
  // The expression is bounded by the enclosing array-method call.
  const conciseCallbacks = /\.\s*(forEach|map|flatMap|reduce|some|every|filter)\s*\(/g;
  let concise;
  while ((concise = conciseCallbacks.exec(mask))) {
    const openParen = conciseCallbacks.lastIndex - 1;
    const callEnd = matching(mask, openParen, '(', ')');
    if (callEnd < 0) continue;
    const arrow = mask.indexOf('=>', openParen + 1);
    if (arrow < 0 || arrow >= callEnd) continue;
    const bodyStart = skipSpace(mask, arrow + 2);
    if (mask[bodyStart] !== '{') {
      result.push({
        start: bodyStart,
        end: callEnd,
        kind: concise[1] + '-concise-callback',
      });
    }
  }
  for (const callbackPattern of callbackPatterns) {
    let callback;
    while ((callback = callbackPattern.exec(mask))) {
      const openBrace = callbackPattern.lastIndex - 1;
      const bodyEnd = matching(mask, openBrace, '{', '}');
      if (bodyEnd >= 0) {
        result.push({
          start: openBrace + 1,
          end: bodyEnd,
          kind: callback[1] + '-callback',
        });
      }
    }
  }
  return result;
}
function chainMethods(mask, openIndex) {
  const closeIndex = matching(mask, openIndex, '(', ')');
  if (closeIndex < 0) return [];
  const methods = [];
  let cursor = closeIndex + 1;
  while (cursor < mask.length) {
    cursor = skipSpace(mask, cursor);
    if (mask.slice(cursor, cursor + 2) === '?.') cursor += 2;
    else if (mask[cursor] === '.') cursor += 1;
    else break;
    cursor = skipSpace(mask, cursor);
    const name = /^[A-Za-z_$][\w$]*/.exec(mask.slice(cursor));
    if (!name) break;
    cursor += name[0].length;
    cursor = skipSpace(mask, cursor);
    if (mask[cursor] !== '(') break;
    const end = matching(mask, cursor, '(', ')');
    if (end < 0) break;
    methods.push(name[0]);
    cursor = end + 1;
  }
  return methods;
}
function scanFile(file) {
  const source = fs.readFileSync(file, 'utf8');
  const mask = maskNonCode(source);
  const loops = loopRanges(mask);
  const found = [];
  const pattern = /\bawait\s+([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)*)\s*\.\s*find\s*\(/g;
  let match;
  while ((match = pattern.exec(mask))) {
    const openIndex = match.index + match[0].lastIndexOf('(');
    const methods = chainMethods(mask, openIndex);
    const loop = loops.find((range) => match.index >= range.start && match.index <= range.end);
    found.push({
      file: path.relative(SERVER_ROOT, file).split(path.sep).join('/'),
      line: source.slice(0, match.index).split('\n').length,
      model: match[1].replace(/\s+/g, ''),
      limit: methods.includes('limit'),
      lean: methods.includes('lean'),
      select: methods.includes('select'),
      loop: Boolean(loop),
      loopKind: loop ? loop.kind : '',
    });
  }
  return found;
}
function makeMarkdown(rows, filesScanned) {
  const count = (key) => rows.filter((row) => row[key]).length;
  const lines = [
    '# Performance query inventory',
    '',
    'Generated by server/scripts/performance-query-inventory.js from server/routes/** and server/services/**.',
    'This is a static source inventory of awaited Model.find calls, not a runtime query trace.',
    'Chained limit, lean and select methods are detected. Loop detection covers braced for/for-await/while blocks, single-statement loop bodies, and braced async map/forEach/flatMap/reduce callbacks and concise array-method arrow callbacks.',
    'Manual review remains necessary for helper-wrapped queries, query-builder variables and syntax the scanner cannot resolve.',
    '',
    '## Summary',
    '',
    '| Measure | Count |',
    '|---|---:|',
    '| Server source files scanned | ' + filesScanned + ' |',
    '| Awaited Model.find calls | ' + rows.length + ' |',
    '| With limit() | ' + count('limit') + ' |',
    '| Without limit() | ' + (rows.length - count('limit')) + ' |',
    '| With lean() | ' + count('lean') + ' |',
    '| With select() | ' + count('select') + ' |',
    '| Inside detected loop bodies | ' + count('loop') + ' |',
    '',
    '## Query-level inventory',
    '',
    '| File | Line | Model | limit() | lean() | select() | In loop |',
    '|---|---:|---|:---:|:---:|:---:|:---:|',
  ];
  for (const row of rows) {
    lines.push('| ' + row.file + ' | ' + row.line + ' | ' + row.model + ' | ' +
      (row.limit ? 'yes' : 'no') + ' | ' + (row.lean ? 'yes' : 'no') + ' | ' +
      (row.select ? 'yes' : 'no') + ' | ' + (row.loop ? row.loopKind : 'no') + ' |');
  }
  lines.push('');
  return lines.join('\n');
}
function scanTree() {
  const files = SOURCE_DIRS.flatMap(walk).sort();
  const rows = files.flatMap(scanFile).sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  return { files, rows };
}
const DESTINATION = path.resolve(__dirname, '..', '..', 'docs', 'PERFORMANCE_QUERY_INVENTORY.md');

function main() {
  const { files, rows } = scanTree();
  const report = makeMarkdown(rows, files.length) + '\n';
  if (process.argv.includes('--check')) {
    const committed = fs.existsSync(DESTINATION) ? fs.readFileSync(DESTINATION, 'utf8') : '';
    if (committed !== report) {
      process.stderr.write('docs/PERFORMANCE_QUERY_INVENTORY.md does not match the tree; '
        + 'run: node scripts/performance-query-inventory.js --write\n');
      process.exit(1);
    }
    process.stderr.write('docs/PERFORMANCE_QUERY_INVENTORY.md matches the tree\n');
    return;
  }
  process.stdout.write(report);
  if (process.argv.includes('--write')) {
    fs.mkdirSync(path.dirname(DESTINATION), { recursive: true });
    fs.writeFileSync(DESTINATION, report);
    process.stderr.write('Wrote ' + DESTINATION + '\n');
  }
}
if (require.main === module) main();
module.exports = { scanFile, scanTree, makeMarkdown, maskNonCode, loopRanges };
