#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'app');
const SCREENS = path.join(ROOT, 'screens');
const ASSETS = path.join(ROOT, 'assets');
function walk(dir, extensions = /\.(?:tsx?|jsx?)$/) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file, extensions) : (extensions.test(file) ? [file] : []);
  });
}
function count(text, pattern) { return (text.match(pattern) || []).length; }
function main() {
  const routeFiles = walk(APP, /\.tsx$/).sort();
  const lazyScreenFiles = walk(SCREENS, /\.tsx$/).sort();
  const files = [...routeFiles, ...lazyScreenFiles].sort();
  const auditRoots = ['app', 'screens', 'components', 'constants', 'utils'].map((dir) => path.join(ROOT, dir));
  const auditFiles = auditRoots.flatMap((dir) => walk(dir)).sort();
  const fontFamilies = [
    'Inter_500', 'Inter_600', 'Inter_700',
    'Manrope_500', 'Manrope_600', 'Manrope_700',
    'NotoSansDevanagari_400', 'NotoSansDevanagari_700'
  ];
  const report = {
    screenFiles: files.length, routeFiles: routeFiles.length, lazyScreenModules: lazyScreenFiles.length,
    totalLines: 0, useStateCalls: 0, useMemoCalls: 0,
    useCallbackCalls: 0, reactMemoCalls: 0, inlineStyleObjects: 0, modalElementTags: 0,
    textInputElementTags: 0, scrollViewFiles: 0, virtualizedListFiles: 0,
    accessibilityLabelOccurrences: 0, accessibilityRoleOccurrences: 0,
    screensOver1200Lines: 0, longestScreens: [], fontAssetCount: 0, fontAssetBytes: 0,
    fonts: [], fontFamilyReferences: {}, fontFamilyLiteralValues: {}, fontWeightDistribution: {},
    auditedSourceFiles: auditFiles.length, logoBytes: fs.existsSync(path.join(ASSETS, 'logo.png')) ? fs.statSync(path.join(ASSETS, 'logo.png')).size : null
  };
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    const lines = text.split(/\r?\n/).length;
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    report.totalLines += lines;
    report.useStateCalls += count(text, /\buseState\s*(?:<[^;\n]+>)?\s*\(/g);
    report.useMemoCalls += count(text, /\buseMemo\s*(?:<[^;\n]+>)?\s*\(/g);
    report.useCallbackCalls += count(text, /\buseCallback\s*(?:<[^;\n]+>)?\s*\(/g);
    report.reactMemoCalls += count(text, /\bReact\.memo\s*\(/g) + count(text, /\bmemo\s*\(/g);
    report.inlineStyleObjects += count(text, /\bstyle\s*=\s*\{\s*\{/g);
    report.modalElementTags += count(text, /<Modal\b/g);
    report.textInputElementTags += count(text, /<TextInput\b/g);
    if (/\bScrollView\b/.test(text)) report.scrollViewFiles += 1;
    if (/\b(?:FlatList|SectionList|VirtualizedList|FlashList)\b/.test(text)) report.virtualizedListFiles += 1;
    report.accessibilityLabelOccurrences += count(text, /\baccessibilityLabel\s*=/g);
    report.accessibilityRoleOccurrences += count(text, /\baccessibilityRole\s*=/g);
    if (lines > 1200) {
      report.screensOver1200Lines += 1;
      report.longestScreens.push({ file: rel, lines });
    }
  }
  for (const file of auditFiles) {
    const text = fs.readFileSync(file, 'utf8');
    for (const family of fontFamilies) {
      const occurrences = count(text, new RegExp('\\b' + family + '\\b', 'g'));
      if (occurrences) report.fontFamilyReferences[family] = (report.fontFamilyReferences[family] || 0) + occurrences;
    }
    for (const match of text.matchAll(/fontFamily\s*[:=]\s*['"]([^'"]+)['"]/g)) {
      report.fontFamilyLiteralValues[match[1]] = (report.fontFamilyLiteralValues[match[1]] || 0) + 1;
    }
    for (const match of text.matchAll(/fontWeight\s*[:=]\s*['"]?(\d{3}|bold|normal)['"]?/g)) {
      report.fontWeightDistribution[match[1]] = (report.fontWeightDistribution[match[1]] || 0) + 1;
    }
  }
  const fontDir = path.join(ASSETS, 'fonts');
  if (fs.existsSync(fontDir)) {
    report.fonts = fs.readdirSync(fontDir).filter((name) => /\.(?:ttf|otf|woff2?)$/i.test(name)).map((name) => {
      const file = path.join(fontDir, name);
      return { file: 'assets/fonts/' + name, bytes: fs.statSync(file).size };
    }).sort((a, b) => a.file.localeCompare(b.file));
  }
  report.fontAssetCount = report.fonts.length;
  report.fontAssetBytes = report.fonts.reduce((sum, font) => sum + font.bytes, 0);
  report.longestScreens.sort((a, b) => b.lines - a.lines);
  report.longestScreens = report.longestScreens.slice(0, 30);
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  process.stdout.write('SOURCE_METRICS screens=' + report.screenFiles + ' routes=' + report.routeFiles +
    ' lazyModules=' + report.lazyScreenModules + ' lines=' + report.totalLines +
    ' useState=' + report.useStateCalls + ' useMemo=' + report.useMemoCalls +
    ' useCallback=' + report.useCallbackCalls + ' reactMemo=' + report.reactMemoCalls +
    ' inlineStyles=' + report.inlineStyleObjects + ' modalElements=' + report.modalElementTags +
    ' textInputElements=' + report.textInputElementTags + ' longScreens=' + report.screensOver1200Lines +
    ' scrollViewFiles=' + report.scrollViewFiles + ' virtualizedListFiles=' + report.virtualizedListFiles +
    ' fontBytes=' + report.fontAssetBytes + ' logoBytes=' + report.logoBytes + '\n');
}
if (require.main === module) main();
module.exports = { main, walk };
