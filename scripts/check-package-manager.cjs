#!/usr/bin/env node
/**
 * Fails when the npm that is running is not the npm the package pins.
 *
 * A lockfile is only reproducible against the npm that wrote it: 11 rewrites peer
 * ranges and resolution differently from 10, so "it installs here" is not a
 * statement about CI unless both are the same major. A different major is an
 * error; a different minor or patch is printed and allowed, because CI's npm comes
 * from the Node image rather than from this field.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const target = process.argv[2] || 'package.json';
const pkg = JSON.parse(fs.readFileSync(path.resolve(target), 'utf8'));
const pinned = pkg.packageManager;

if (!pinned) {
  console.error(`${target} has no packageManager field. Add "packageManager": "npm@<version>".`);
  process.exit(1);
}

const [name, version] = pinned.split('@');
if (name !== 'npm') {
  console.error(`${target} pins ${name}; this check only knows npm.`);
  process.exit(1);
}

const running = execSync('npm --version', { encoding: 'utf8' }).trim();
const major = v => v.split('.')[0];

if (major(running) !== major(version)) {
  console.error(`${target} pins npm@${version} but npm ${running} is running (different major).`);
  process.exit(1);
}
if (running !== version) {
  console.log(`Note: ${target} pins npm@${version}; npm ${running} is running (same major, allowed).`);
}
console.log(`${target}: npm ${running} satisfies npm@${version}.`);
