const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { measure, handRolledDialogFooters } = require('../scripts/dialog-vocabulary.cjs');

const pin = JSON.parse(fs.readFileSync(path.join(__dirname, 'dialog-vocabulary.pin.json'), 'utf8'));

// The pin is at zero, so the fixtures below are the only thing that can tell a working scanner
// from one that never matches. Each shape has shipped in this app.
test('a footer is the action row the dialog ends with, and nothing else is', () => {
  const dialog = (attributes, body) => `<AppModal ${attributes}>${body}</AppModal>`;
  const save = '<WorkspaceButton label="Save" primary />';

  assert.equal(handRolledDialogFooters(dialog('visible footer={[{ label: "Save" }]}', `<View style={styles.footerActions}>${save}</View>`)).length, 0,
    'a dialog that passes footer keeps out of the count');

  assert.equal(handRolledDialogFooters(dialog('visible', `<Text>fields</Text><View style={styles.footerActions}>${save}</View>`)).length, 1,
    'a hand-rolled row as the last element is a footer');

  assert.equal(handRolledDialogFooters(dialog('visible', `<View style={styles.actionRow}><Pressable onPress={f}><Text>Approve</Text></Pressable></View><Text>more</Text>`)).length, 0,
    'a button row followed by content is part of the body — the approve/reject pair inside a table');

  assert.equal(handRolledDialogFooters(dialog('visible', `<View style={styles.footerActions}><View>${save}</View></View>`)).length, 1,
    'nesting inside the row does not change what it is');

  assert.equal(handRolledDialogFooters(dialog('visible', '<View style={styles.actions}><Text>raw material</Text></View>')).length, 0,
    'a row of text is not a row of buttons');
});

test('no dialog draws its own footer row', () => {
  const rows = measure();
  const listed = rows.map(row => `${row.file} ${row.title} (${row.style})`).join('\n');
  assert.ok(rows.length <= pin.handRolledFooters,
    `${rows.length} hand-rolled footer(s), pinned at ${pin.handRolledFooters}; pass footer={[...]} instead:\n${listed}`);
});
