#!/usr/bin/env node
// Every mutating registration that reads req.body must parse it against a
// schema, through validate() or an inline safeParse(). This scan answers that
// one question and nothing else: it does not care which schema, only that a
// payload reaching a model has been through one.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const ROUTES = path.join(ROOT, 'routes');
const MUTATING = /router\.(post|put|patch|delete)\s*\(/g;

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

// The registration runs to its matching close paren, so a handler written inline
// is part of the statement and its req.body reads are visible here.
function statementEnd(text, openParen) {
  let depth = 0;
  for (let i = openParen; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return text.length - 1;
}

function scan() {
  const unparsed = {};
  let registrations = 0;
  let parsed = 0;
  for (const file of walk(ROUTES)) {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    MUTATING.lastIndex = 0;
    let match;
    while ((match = MUTATING.exec(text))) {
      registrations++;
      const end = statementEnd(text, MUTATING.lastIndex - 1);
      const statement = text.slice(match.index, end + 1);
      const parses = /validate\s*\(/.test(statement) || /safeParse\s*\(/.test(statement);
      if (parses) parsed++;
      else if (/req\.body/.test(statement)) {
        unparsed[`${match[1].toUpperCase()} ${rel}`] = statement.replace(/\s+/g, ' ').slice(0, 160);
      }
    }
  }
  return { unparsed, registrations, parsed };
}

if (require.main === module) {
  const { unparsed, registrations, parsed } = scan();
  const missing = Object.keys(unparsed);
  console.log(`${registrations} mutating registrations, ${parsed} parse a payload, ${missing.length} read req.body without a schema`);
  for (const key of missing) console.log(`  ${key}\n    ${unparsed[key]}`);
  process.exitCode = missing.length ? 1 : 0;
}

module.exports = { scan };
