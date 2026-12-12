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
  const sourceMaps = files.filter((file) => file.endsWith('.map'));
  const exportFiles = files.filter((file) => !file.endsWith('.map'));
  const relative = (file) => path.relative(DIST, file).split(path.sep).join('/');
  const js = exportFiles.filter((file) => /^_expo\/static\/js\/web\/.*\.js$/.test(relative(file)));
  const entries = js.filter((file) => /\/entry-[^/]+\.js$/.test('/' + relative(file)));
  const nonJs = exportFiles.filter((file) => !/\.js$/.test(file));
  const sourceModules = new Map();
  for (const mapFile of sourceMaps) {
    const map = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
    (map.sources || []).forEach((source, index) => {
      const content = map.sourcesContent?.[index];
      if (typeof content !== 'string') return;
      const normalized = source.replace(/\\\\/g, '/');
      const bytes = Buffer.byteLength(content);
      const gzipBytes = zlib.gzipSync(Buffer.from(content)).length;
      const previous = sourceModules.get(normalized);
      if (!previous || bytes > previous.bytes) {
        sourceModules.set(normalized, { path: normalized, bytes, gzipBytes });
      }
    });
  }
  const largestSourceModules = [...sourceModules.values()]
    .sort((a, b) => b.gzipBytes - a.gzipBytes)
    .slice(0, 30);
  // Map source modules to the exact JavaScript chunk that ships them. The global
  // source list above intentionally aggregates every chunk; it must not be used
  // to infer that a large module is part of the initial entry.
  const chunkProfiles = js.map((file) => {
    const mapFile = file + '.map';
    if (!fs.existsSync(mapFile)) {
      return {
        path: relative(file),
        sourceMapAvailable: false,
        sourceModuleCount: 0,
        largestSourceModules: []
      };
    }
    const map = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
    const modules = [];
    (map.sources || []).forEach((source, index) => {
      const content = map.sourcesContent?.[index];
      if (typeof content !== 'string') return;
      modules.push({
        path: source.replace(/\\\\/g, '/'),
        bytes: Buffer.byteLength(content),
        gzipBytes: zlib.gzipSync(Buffer.from(content)).length
      });
    });
    modules.sort((a, b) => b.gzipBytes - a.gzipBytes);
    return {
      path: relative(file),
      sourceMapAvailable: true,
      sourceModuleCount: modules.length,
      largestSourceModules: modules.slice(0, 15)
    };
  });
  const report = {
    distFileCount: exportFiles.length,
    sourceMapCount: sourceMaps.length,
    sourceMapBytes: sourceMaps.reduce((sum, file) => sum + size(file), 0),
    sourceModuleCount: sourceModules.size,
    largestSourceModules,
    webJavaScriptChunkCount: js.length,
    entryBundleCount: entries.length,
    entryJavaScriptBytes: entries.reduce((sum, file) => sum + size(file), 0),
    entryJavaScriptGzipBytes: entries.reduce((sum, file) => sum + zlib.gzipSync(fs.readFileSync(file)).length, 0),
    allWebJavaScriptBytes: js.reduce((sum, file) => sum + size(file), 0),
    allWebJavaScriptGzipBytes: js.reduce((sum, file) => sum + zlib.gzipSync(fs.readFileSync(file)).length, 0),
    nonJavaScriptAssetBytes: nonJs.reduce((sum, file) => sum + size(file), 0),
    totalExportBytes: exportFiles.reduce((sum, file) => sum + size(file), 0),
    chunkProfiles,
    javascriptChunks: js.map((file) => ({
      path: relative(file),
      bytes: size(file),
      gzipBytes: zlib.gzipSync(fs.readFileSync(file)).length
    })),
    entryBundles: entries.map((file) => ({
      path: relative(file),
      bytes: size(file),
      gzipBytes: zlib.gzipSync(fs.readFileSync(file)).length
    }))
  };
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  process.stdout.write('WEB_BUNDLE_METRICS entry=' + report.entryJavaScriptBytes +
    'B entry_gzip=' + report.entryJavaScriptGzipBytes + 'B js_chunks=' +
    report.webJavaScriptChunkCount + ' total_export=' + report.totalExportBytes +
    'B sourcemaps=' + report.sourceMapCount + ' source_modules=' + report.sourceModuleCount + '\n');
  for (const chunk of report.javascriptChunks) {
    process.stdout.write('JS_CHUNK ' + chunk.path + ' raw=' + chunk.bytes + 'B gzip=' + chunk.gzipBytes + 'B\n');
  }
  for (const profile of report.chunkProfiles) {
    process.stdout.write('CHUNK_SOURCE_PROFILE ' + profile.path +
      ' source_modules=' + profile.sourceModuleCount +
      ' sourcemap=' + (profile.sourceMapAvailable ? 'yes' : 'no') + '\n');
    const label = path.basename(profile.path).startsWith('entry-')
      ? 'ENTRY_SOURCE_MODULE'
      : 'CHUNK_SOURCE_MODULE';
    for (const module of profile.largestSourceModules.slice(0, 12)) {
      process.stdout.write(label + ' chunk=' + profile.path + ' ' + module.path +
        ' raw=' + module.bytes + 'B gzip=' + module.gzipBytes + 'B\n');
    }
  }
  for (const module of report.largestSourceModules.slice(0, 20)) {
    process.stdout.write('SOURCE_MODULE ' + module.path + ' raw=' + module.bytes +
      'B gzip=' + module.gzipBytes + 'B\n');
  }
  for (const mapFile of sourceMaps) fs.unlinkSync(mapFile);
  return report;
}
function checkBudget(report) {
  const budgetPath = path.join(ROOT, '..', 'performance-budget.json');
  const budget = JSON.parse(fs.readFileSync(budgetPath, 'utf8'));
  const failures = [];
  const initial = budget.budgets?.initialJavaScriptGzipBytes;
  if (typeof initial === 'number' && report.entryJavaScriptGzipBytes > initial) {
    failures.push('initial JavaScript gzip ' + report.entryJavaScriptGzipBytes + 'B exceeds ' + initial + 'B');
  }
  const total = budget.budgets?.totalExportBytes;
  if (typeof total === 'number' && report.totalExportBytes > total) {
    failures.push('total export ' + report.totalExportBytes + 'B exceeds ' + total + 'B');
  }
  for (const failure of failures) process.stderr.write('BUDGET_FAIL ' + failure + '\n');
  if (!failures.length) process.stdout.write('BUDGET_OK\n');
  return failures.length === 0;
}

if (require.main === module) {
  const report = main();
  if (process.argv.includes('--check') && report && !checkBudget(report)) {
    process.exitCode = 1;
  }
}
module.exports = { main, walk, checkBudget };
