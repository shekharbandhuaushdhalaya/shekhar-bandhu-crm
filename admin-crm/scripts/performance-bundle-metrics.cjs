#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : [file];
  });
}
function size(file) { return fs.statSync(file).size; }
function main() {
  if (!fs.existsSync(DIST)) {
    process.stderr.write('Missing admin-crm/dist. Run npm run build before measuring.\n');
    process.exitCode = 1;
    return;
  }
  const files = walk(DIST);
  const relative = (file) => path.relative(DIST, file).split(path.sep).join('/');
  const js = files.filter((file) => /^_expo\/static\/js\/web\/.*\.js$/.test(relative(file)));
  const entries = js.filter((file) => /\/entry-[^/]+\.js$/.test('/' + relative(file)));
  const nonJs = files.filter((file) => !/\.js$/.test(file));
  const report = {
    distFileCount: files.length,
    webJavaScriptChunkCount: js.length,
    entryBundleCount: entries.length,
    entryJavaScriptBytes: entries.reduce((sum, file) => sum + size(file), 0),
    entryJavaScriptGzipBytes: entries.reduce((sum, file) => sum + zlib.gzipSync(fs.readFileSync(file)).length, 0),
    allWebJavaScriptBytes: js.reduce((sum, file) => sum + size(file), 0),
    allWebJavaScriptGzipBytes: js.reduce((sum, file) => sum + zlib.gzipSync(fs.readFileSync(file)).length, 0),
    nonJavaScriptAssetBytes: nonJs.reduce((sum, file) => sum + size(file), 0),
    totalExportBytes: files.reduce((sum, file) => sum + size(file), 0),
    entryBundles: entries.map((file) => ({
      path: relative(file),
      bytes: size(file),
      gzipBytes: zlib.gzipSync(fs.readFileSync(file)).length
    }))
  };
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  process.stdout.write('WEB_BUNDLE_METRICS entry=' + report.entryJavaScriptBytes +
    'B entry_gzip=' + report.entryJavaScriptGzipBytes + 'B js_chunks=' +
    report.webJavaScriptChunkCount + ' total_export=' + report.totalExportBytes + 'B\n');
}
if (require.main === module) main();
module.exports = { main, walk };
