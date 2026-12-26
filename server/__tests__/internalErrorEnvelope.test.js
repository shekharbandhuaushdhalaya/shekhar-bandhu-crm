'use strict';

/**
 * A 500 is answered through sendInternalError, because the client reads `code` to decide whether
 * to retry, sign the user out or show a message. A handler that writes its own `res.status(500)`
 * answers a different shape, and the difference only shows up when the failure happens.
 *
 * One route cannot use the envelope: the OAuth callback is a page, answered inside a popup window.
 * It is listed here with the reason, so the exception is a decision in the repository rather than
 * a fact somebody noticed once.
 */
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const request = require('supertest');

jest.mock('../models/RolePermission', () => ({ getEffectivePermissions: jest.fn() }));

const RolePermission = require('../models/RolePermission');
const { authorize, clearPermissionCache } = require('../middleware/authorize');

const SERVER = path.join(__dirname, '..');

const ALLOWED = {
  'routes/marketing/social.js': {
    count: 1,
    why: 'The provider redirects a browser into this route, so the body has to be the closable popup page; a JSON envelope there is a raw object in a popup with no way out.',
  },
};

function sourceFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, out);
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

function rawInternalErrors() {
  return ['routes', 'middleware', 'services']
    .flatMap(dir => sourceFiles(path.join(SERVER, dir)))
    .map(file => ({
      file: path.relative(SERVER, file).split(path.sep).join('/'),
      count: (fs.readFileSync(file, 'utf8').match(/res\.status\(500\)/g) || []).length,
    }))
    .filter(entry => entry.count > 0);
}

describe('every 500 goes through the error envelope', () => {
  const found = rawInternalErrors();

  it('writes its own 500 only where a page is the answer', () => {
    const unexplained = found.filter(entry => !ALLOWED[entry.file]);
    expect(unexplained.map(entry => `${entry.file} (${entry.count})`)).toEqual([]);
  });

  it('holds each written exception to the number of occurrences it was granted', () => {
    const drifted = found
      .filter(entry => ALLOWED[entry.file] && entry.count !== ALLOWED[entry.file].count)
      .map(entry => `${entry.file}: ${entry.count} written 500(s), ${ALLOWED[entry.file].count} allowed`);
    expect(drifted).toEqual([]);
  });

  it('keeps no exception that no longer exists', () => {
    const stale = Object.keys(ALLOWED).filter(file => !found.some(entry => entry.file === file));
    expect(stale).toEqual([]);
  });

  it('answers a permission lookup that throws with the envelope, not its own body', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    RolePermission.getEffectivePermissions.mockRejectedValueOnce(new Error('role store unreachable'));
    clearPermissionCache();

    const app = express();
    app.get('/guarded', (req, res, next) => { req.user = { role: 'store' }; req.requestId = 'req-1'; next(); },
      authorize('product:view'), (req, res) => res.json({ ok: true }));

    const response = await request(app).get('/guarded');

    expect(response.status).toBe(500);
    expect(response.body).toMatchObject({ code: 'INTERNAL_ERROR', requestId: 'req-1' });
    expect(JSON.stringify(response.body)).not.toContain('role store unreachable');
  });
});
