#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'app');
const ASSETS = path.join(ROOT, 'assets');
function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : (file.endsWith('.tsx') ? [file] : []);
  });
}
function count(text, pattern) { return (text.match(pattern) || []).length; }
function main() {
  const files = walk(APP).sort();
  const report = {
    screenFiles: files.length, totalLines: 0, useStateCalls: 0, useMemoCalls: 0,
    useCallbackCalls: 0, reactMemoCalls: 0, inlineStyleObjects: 0, rawModalTags: 0,
    rawTextInputTags: 0, scrollViewFiles: 0, virtualizedListFiles: 0,
    accessibilityLabelOccurrences: 0, accessibilityRoleOccurrences: 0,
    screensOver1200Lines: 0, longestScreens: [], fontAssetCount: 0, fontAssetBytes: 0,
    fonts: [], logoBytes: fs.existsSync(path.join(ASSETS, 'logo.png')) ? fs.statSync(path.join(ASSETS, 'logo.png')).size : null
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
    report.rawModalTags += count(text, /<Modal\b/g);
    report.rawTextInputTags += count(text, /<TextInput\b/g);
    if (/\bScrollView\b/.test(text)) report.scrollViewFiles += 1;
    if (/\b(?:FlatList|SectionList|VirtualizedList|FlashList)\b/.test(text)) report.virtualizedListFiles += 1;
    report.accessibilityLabelOccurrences += count(text, /\baccessibilityLabel\s*=/g);
    report.accessibilityRoleOccurrences += count(text, /\baccessibilityRole\s*=/g);
    if (lines > 1200) {
      report.screensOver1200Lines += 1;
      report.longestScreens.push({ file: rel, lines });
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
  process.stdout.write('SOURCE_METRICS screens=' + report.screenFiles + ' lines=' + report.totalLines +
    ' useState=' + report.useStateCalls + ' useMemo=' + report.useMemoCalls +
    ' useCallback=' + report.useCallbackCalls + ' reactMemo=' + report.reactMemoCalls +
    ' inlineStyles=' + report.inlineStyleObjects + ' rawModal=' + report.rawModalTags +
    ' rawTextInput=' + report.rawTextInputTags + ' longScreens=' + report.screensOver1200Lines +
    ' scrollViewFiles=' + report.scrollViewFiles + ' virtualizedListFiles=' + report.virtualizedListFiles +
    ' fontBytes=' + report.fontAssetBytes + ' logoBytes=' + report.logoBytes + '\n');
}
if (require.main === module) main();
module.exports = { main, walk };
