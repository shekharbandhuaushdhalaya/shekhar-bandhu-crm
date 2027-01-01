#!/usr/bin/env node
/**
 * Checks the npm that is running against the manifest's own declarations.
 *
 * A manifest states two things about npm, and they must agree:
 *
 *   engines.npm     the window the repository supports — the contract, and what this fails on
 *   packageManager  the npm that wrote the lockfile — provenance, reported when it differs
 *
 * `engines.npm: ">=11 <13"` is a claim that npm 12 works. This check makes the claim
 * testable instead of decorative: a running npm outside the window is an error, and a pin
 * outside the window is an error too (the two declarations have then drifted apart). A
 * different major from the pin is a note, not a failure — CI's npm comes from the Node image,
 * which is not the pin either.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

/** Splits `>=11 <13` into comparators. Only the forms the manifests use, deliberately. */
function parseRange(range) {
  if (typeof range !== 'string' || range.trim() === '') return null;
  const comparators = [];
  for (const token of range.trim().split(/\s+/)) {
    const match = token.match(/^(>=|<=|>|<|=)?\s*v?(\d+)(?:\.(\d+|x))?(?:\.(\d+))?$/);
    if (!match) return null;
    const [, op = '=', major, minor, patch] = match;
    comparators.push({
      op,
      parts: [Number(major), minor === undefined || minor === 'x' ? null : Number(minor), patch === undefined ? null : Number(patch)],
    });
  }
  return comparators.length > 0 ? comparators : null;
}

function compare(a, b) {
  for (let i = 0; i < 3; i += 1) {
    const left = a[i] === null ? 0 : a[i];
    const right = b[i] === null ? 0 : b[i];
    if (left !== right) return left < right ? -1 : 1;
  }
  return 0;
}

function satisfies(version, comparators) {
  const parsed = String(version).replace(/^v/, '').split('.').map(Number);
  while (parsed.length < 3) parsed.push(0);
  return comparators.every(({ op, parts }) => {
    const cmp = compare(parsed, parts);
    switch (op) {
      case '>=': return cmp >= 0;
      case '>': return cmp > 0;
      case '<=': return cmp <= 0;
      case '<': return cmp < 0;
      default: return cmp === 0;
    }
  });
}

const majorOf = (version) => String(version).split('.')[0];

/**
 * Pure decision function: the manifest's declarations plus the running npm in, one verdict out.
 * `ok: false` means a gate failure; `notes` are printed and fail nothing.
 */
function evaluate({ packageManager, enginesNpm }, running) {
  if (!packageManager) {
    return { ok: false, error: 'has no packageManager field. Add "packageManager": "npm@<version>".', notes: [] };
  }
  const [name, pinned] = String(packageManager).split('@');
  if (name !== 'npm') {
    return { ok: false, error: `pins ${name}; this check only knows npm.`, notes: [] };
  }
  const range = parseRange(enginesNpm);
  if (!range) {
    return {
      ok: false,
      notes: [],
      error: enginesNpm
        ? `declares engines.npm "${enginesNpm}", which this check cannot read. Use a window like ">=11 <13".`
        : 'has no engines.npm window. State the npm versions it supports, e.g. ">=11 <13".',
    };
  }
  if (!satisfies(pinned, range)) {
    return {
      ok: false,
      notes: [],
      error: `pins npm@${pinned}, which is outside its own engines.npm "${enginesNpm}". One of the two is wrong.`,
    };
  }
  if (!satisfies(running, range)) {
    return { ok: false, error: `npm ${running} is outside engines.npm "${enginesNpm}".`, notes: [] };
  }
  const notes = [];
  if (majorOf(running) !== majorOf(pinned)) {
    notes.push(`npm ${running} is running; the lockfile was written by npm@${pinned}. Both are inside engines.npm "${enginesNpm}".`);
  } else if (running !== pinned) {
    notes.push(`pins npm@${pinned}; npm ${running} is running (same major).`);
  }
  return { ok: true, notes };
}

function main(target) {
  const pkg = JSON.parse(fs.readFileSync(path.resolve(target), 'utf8'));
  const running = execSync('npm --version', { encoding: 'utf8' }).trim();
  const verdict = evaluate({ packageManager: pkg.packageManager, enginesNpm: pkg.engines && pkg.engines.npm }, running);
  if (!verdict.ok) {
    console.error(`${target} ${verdict.error}`);
    return 1;
  }
  for (const note of verdict.notes) console.log(`Note: ${target} ${note}`);
  console.log(`${target}: npm ${running} satisfies engines.npm "${pkg.engines.npm}".`);
  return 0;
}

if (require.main === module) {
  process.exit(main(process.argv[2] || 'package.json'));
}

module.exports = { evaluate, parseRange, satisfies };
