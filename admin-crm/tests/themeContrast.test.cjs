const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../constants/theme.ts'), 'utf8');
const light = source.split('export const LightColors = {')[1].split('export const DarkColors = {')[0];
const dark = source.split('export const DarkColors = {')[1].split('export const Spacing =')[0];

function color(block, pattern) {
  const match = block.match(pattern);
  assert.ok(match, 'theme color token should exist');
  return match[1];
}

function luminance(hex) {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const linear = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground, background) {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test('light semantic text colors meet WCAG AA contrast against workspace surfaces', () => {
  const background = color(light, /bg:\s*\{\s*primary:\s*'(#[0-9A-Fa-f]{6})'/);
  for (const token of ['primary', 'success', 'warning', 'danger', 'info']) {
    const foreground = color(light, new RegExp('^  ' + token + ': \'(#[0-9A-Fa-f]{6})\'', 'm'));
    assert.ok(contrast(foreground, background) >= 4.5, `light ${token} contrast must be at least 4.5:1`);
  }
  const secondary = color(light, /text:\s*\{\s*primary:\s*'#[0-9A-Fa-f]{6}',\s*secondary:\s*'(#[0-9A-Fa-f]{6})'/);
  assert.ok(contrast(secondary, background) >= 4.5, 'stage text (text.secondary) contrast must be at least 4.5:1');
});

test('pipeline stages draw no colour of their own', () => {
  const stages = source.split('export const getStageColors')[1].split('});')[0];
  assert.equal(/#[0-9A-Fa-f]{3,6}/.test(stages), false, 'a stage colour must be a token, not a literal');
  assert.equal(/pipeline/.test(source), false, 'the palette no longer carries a per-stage hue');
});

test('dark semantic text colors meet WCAG AA contrast against cards', () => {
  const background = color(dark, /card:\s*'(#[0-9A-Fa-f]{6})'/);
  for (const token of ['primary', 'success', 'warning', 'danger', 'info']) {
    const foreground = color(dark, new RegExp('^  ' + token + ': \'(#[0-9A-Fa-f]{6})\'', 'm'));
    assert.ok(contrast(foreground, background) >= 4.5, `dark ${token} contrast must be at least 4.5:1`);
  }
});

test('light text hierarchy meets WCAG AA contrast against the page surface', () => {
  const background = color(light, /bg:\s*\{\s*primary:\s*'(#[0-9A-Fa-f]{6})'/);
  for (const token of ['primary', 'secondary', 'muted']) {
    const foreground = color(light, new RegExp("text:\\s*\\{[^}]*\\b" + token + ":\\s*'(#[0-9A-Fa-f]{6})'"));
    assert.ok(contrast(foreground, background) >= 4.5, `light text.${token} contrast must be at least 4.5:1`);
  }
});

test('dark text hierarchy meets WCAG AA contrast against card surfaces', () => {
  const background = color(dark, /card:\s*'(#[0-9A-Fa-f]{6})'/);
  for (const token of ['primary', 'secondary', 'muted']) {
    const foreground = color(dark, new RegExp("text:\\s*\\{[^}]*\\b" + token + ":\\s*'(#[0-9A-Fa-f]{6})'"));
    assert.ok(contrast(foreground, background) >= 4.5, `dark text.${token} contrast must be at least 4.5:1`);
  }
});

test('brand field ink meets WCAG AA contrast in both themes', () => {
  for (const [name, block] of [['light', light], ['dark', dark]]) {
    const surface = color(block, /brandSurface:\s*'(#[0-9A-Fa-f]{6})'/);
    const ink = color(block, /onBrand:\s*'(#[0-9A-Fa-f]{6})'/);
    assert.ok(contrast(ink, surface) >= 4.5, `${name} onBrand contrast must be at least 4.5:1`);
  }
});

test('the brand field is a surface token, not the accent used at size', () => {
  assert.equal(/artPanel[^}]*backgroundColor:\s*colors\.primary\b/.test(fs.readFileSync(path.join(__dirname, '../app/login.tsx'), 'utf8')), false,
    'a full-bleed brand panel uses brandSurface; the accent glares at that size');
});
