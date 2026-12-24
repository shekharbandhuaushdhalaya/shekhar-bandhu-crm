/**
 * C2: challans on the sales workspace go through the typed client, and the unused-function
 * report is generated from the code rather than typed by hand.
 *
 * The brief's exit check could not tell before from after: it searched for
 * `request('/challans`, and the calls were template literals. This file uses the corrected
 * check and two more that a regression would trip.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const SCREEN = 'screens/integrated/RouteScreen_sales-workspace.tsx';
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');

test('no raw challan request is left in the sales workspace', () => {
  const screen = read(SCREEN);
  const raw = screen.match(/request(?:<[^>]*>)?\(\s*`\/challans/g) || [];
  assert.deepEqual(raw, [], 'call the typed client, not the path');
  assert.equal((screen.match(/\/challans/g) || []).length, 0, 'the screen does not name a challan path at all');
});

test('the screen reaches challans through the api client', () => {
  const screen = read(SCREEN);
  for (const call of ['api.getChallansPage(', 'api.getChallan(', 'api.finalizeChallan(', 'api.convertChallanToInvoice(', 'api.reverseChallan(']) {
    assert.ok(screen.includes(call), `${call}) must be the way the screen calls the server`);
  }
});

test('every challan function the screen calls exists on the typed client', () => {
  const sales = read('utils/api/domains/sales.ts');
  for (const name of ['getChallansPage', 'getChallan', 'finalizeChallan', 'convertChallanToInvoice', 'reverseChallan']) {
    assert.match(sales, new RegExp(`^export async function ${name}\\(`, 'm'), `${name} must be exported from sales.ts`);
    assert.match(sales, new RegExp(`^\\s+${name}\\(`, 'm'), `${name} must be declared on ApiClient`);
  }
});

test('the document of unused functions matches the code', () => {
  const script = path.join(ROOT, 'scripts', 'list-unused-api-functions.js');
  assert.ok(fs.existsSync(script), 'the report must be reproducible, not a one-off paste');
  execFileSync(process.execPath, [script, '--check'], { stdio: 'pipe' });
});

test('the document names the model nothing requires, and not a function the screen now calls', () => {
  const doc = fs.readFileSync(path.join(ROOT, '..', 'docs', 'UNUSED_API_FUNCTIONS.md'), 'utf8');
  assert.match(doc, /## Known entries/, 'audit F6 stays on the record');
  assert.match(doc, /server\/models\/MrSampleStock\.js/, 'the note names the model nothing requires');
  for (const name of ['finalizeChallan', 'reverseChallan', 'convertChallanToInvoice', 'getChallansPage']) {
    assert.doesNotMatch(doc, new RegExp(`sales\\.ts\` \\| \`${name}\``), `${name} is called by the screen and must not be listed`);
  }
});
