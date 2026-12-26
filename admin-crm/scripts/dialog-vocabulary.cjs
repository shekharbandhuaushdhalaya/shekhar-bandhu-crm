#!/usr/bin/env node
/**
 * A dialog's buttons are its footer. `AppModal` renders a `footer` list in one order (secondaries
 * left, the primary right) at one inset, with one disabled-while-busy rule and one spinner. A
 * button row drawn at the bottom of the body gets all four wrong in a different way on each
 * screen, and it sits inside the scrolling body, so the buttons move when the content is long.
 *
 * This lives outside `scripts/ui-conformance.cjs` for a reason worth writing down. The
 * conformance scanner works line by line, and a footer cannot be recognised that way:
 * `styles.footerActions` is also the name a widget uses for a segmented control, so a text scan
 * counts a tier picker and five button rows inside tables as footers and the rule gets baselined
 * into silence. What makes a footer a footer is structural — it is the dialog's *last* element —
 * so this reads the `<AppModal>…</AppModal>` block and the element that closes it.
 *
 *   node scripts/dialog-vocabulary.cjs           # count and name the offenders
 *   node scripts/dialog-vocabulary.cjs --check   # exit 1 if the count rose above the pin
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SOURCE_DIRS = ['app', 'features', 'screens', 'components'];
const PIN = path.join(ROOT, 'tests', 'dialog-vocabulary.pin.json');

const ROW_STYLE = /styles\.(footerActions|footer|actions|modalActions|actionRow|buttonRow|dialogActions)\s*[,}\]]/;
const ROW_BUTTON = /<(WorkspaceButton|PressableOpacity|Pressable|TouchableOpacity)\b/;

function sourceFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && !entry.name.startsWith('.')) sourceFiles(full, out);
    } else if (entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

/** Every `<AppModal …>…</AppModal>` element, with the text of its opening tag and its body. */
function appModalBlocks(text) {
  const blocks = [];
  const open = /<AppModal\b/g;
  let match;
  while ((match = open.exec(text)) !== null) {
    const tagEnd = text.indexOf('>', match.index);
    if (tagEnd === -1) break;
    const openTag = text.slice(match.index, tagEnd + 1);
    let depth = 1;
    let cursor = tagEnd + 1;
    let closeAt = -1;
    while (depth > 0) {
      const nextOpen = text.indexOf('<AppModal', cursor);
      const nextClose = text.indexOf('</AppModal>', cursor);
      if (nextClose === -1) break;
      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth += 1;
        cursor = nextOpen + '<AppModal'.length;
      } else {
        depth -= 1;
        closeAt = nextClose;
        cursor = nextClose + '</AppModal>'.length;
      }
    }
    if (closeAt !== -1) blocks.push({ openTag, body: text.slice(tagEnd + 1, closeAt) });
    open.lastIndex = cursor;
  }
  return blocks;
}

/** End of the `<View …>` element that starts at `start`, or -1. */
function viewCloseIndex(text, start) {
  let depth = 0;
  let cursor = start;
  while (cursor < text.length) {
    const nextOpen = text.indexOf('<View', cursor);
    const nextClose = text.indexOf('</View>', cursor);
    if (nextClose === -1) return -1;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth += 1;
      cursor = nextOpen + '<View'.length;
    } else {
      depth -= 1;
      cursor = nextClose + '</View>'.length;
      if (depth === 0) return cursor;
    }
  }
  return -1;
}

/** Dialogs that draw their own button row at the bottom instead of passing `footer`. */
function handRolledDialogFooters(text) {
  const found = [];
  for (const block of appModalBlocks(text)) {
    if (/\bfooter\s*=/.test(block.openTag)) continue;
    for (const m of block.body.matchAll(/<View\b[^>]*?style=\{([^}]*)\}/g)) {
      if (!ROW_STYLE.test(m[0])) continue;
      const closeAt = viewCloseIndex(block.body, m.index);
      if (closeAt === -1) continue;
      if (!ROW_BUTTON.test(block.body.slice(m.index, closeAt))) continue;
      // Everything that follows must be closing tags and comments; anything else means the row is
      // part of the body — a table's approve/reject pair, a segmented control — not the footer.
      const trailing = block.body.slice(closeAt)
        .replace(/<\/[A-Za-z]+>/g, '')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '')
        .trim();
      if (trailing !== '') continue;
      found.push({ title: (block.openTag.match(/title=\{?["']([^"']+)/) || [])[1] || '', style: m[1].trim() });
      break;
    }
  }
  return found;
}

function measure() {
  const rows = [];
  for (const dir of SOURCE_DIRS) {
    const full = path.join(ROOT, dir);
    if (!fs.existsSync(full)) continue;
    for (const file of sourceFiles(full).sort()) {
      const relative = path.relative(ROOT, file).split(path.sep).join('/');
      for (const footer of handRolledDialogFooters(fs.readFileSync(file, 'utf8'))) {
        rows.push({ file: relative, ...footer });
      }
    }
  }
  return rows;
}

function main(argv = process.argv.slice(2)) {
  const rows = measure();
  if (argv.includes('--check')) {
    const pin = JSON.parse(fs.readFileSync(PIN, 'utf8')).handRolledFooters;
    if (rows.length > pin) {
      console.error(`Hand-rolled dialog footers grew from ${pin} to ${rows.length}:`);
      for (const row of rows) console.error(`  ${row.file}  ${row.title}  ${row.style}`);
      return 1;
    }
    console.log(`Dialog vocabulary: ${rows.length} hand-rolled footer(s), pinned at ${pin}.`);
    return 0;
  }
  console.log(`${rows.length} hand-rolled dialog footer(s)`);
  for (const row of rows) console.log(`  ${row.file}  ${row.title}  ${row.style}`);
  return 0;
}

if (require.main === module) process.exitCode = main();

module.exports = { measure, appModalBlocks, handRolledDialogFooters, main };
