const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');

const root = path.join(__dirname, '..', '..');
const vercel = JSON.parse(fs.readFileSync(path.join(root, 'admin-crm', 'vercel.json'), 'utf8'));
const nginx = fs.readFileSync(path.join(root, 'admin-crm', 'nginx.conf'), 'utf8');
const CSP = require('../src/cspPolicy');

const cspFromVercel = vercel.headers
  .flatMap(block => block.headers)
  .filter(header => header.key === 'Content-Security-Policy-Report-Only')
  .map(header => header.value);
const cspFromNginx = [...nginx.matchAll(/add_header Content-Security-Policy-Report-Only "([^"]+)"/g)]
  .map(match => match[1]);

describe('CSP is identical on every host that serves the bundle', () => {
  test('both files declare the header', () => {
    expect(cspFromVercel.length).toBeGreaterThan(0);
    expect(cspFromNginx.length).toBeGreaterThan(0);
  });

  test('every declaration is byte-identical', () => {
    // Vercel and nginx serve the same bundle; a directive that exists on one host
    // and not the other is a hole that only appears on one deployment target.
    const distinct = new Set([...cspFromVercel, ...cspFromNginx]);
    expect([...distinct]).toHaveLength(1);
  });

  test('the API serves the same directives as the static hosts', () => {
    // The API renders its policy through helmet from src/cspPolicy.js. If that
    // module drifts from the static hosts, one deployment target allows what the
    // others forbid, and only that target is exposed.
    expect(CSP.headerValue()).toBe(cspFromVercel[0]);
    expect(CSP.headerValue()).toBe(cspFromNginx[0]);
  });

  test('nginx repeats the header on asset responses, where it is easy to lose', () => {
    expect(cspFromNginx.length).toBeGreaterThanOrEqual(2);
  });

  test('the policy is still report-only', () => {
    expect(vercel.headers.flatMap(block => block.headers).map(h => h.key))
      .not.toContain('Content-Security-Policy');
    expect(nginx).not.toMatch(/add_header Content-Security-Policy "/);
  });

  test('script-src no longer allows inline script', () => {
    // The exported index.html has zero inline <script> blocks; style-src keeps
    // 'unsafe-inline' because React Native Web injects style rules at runtime.
    for (const policy of cspFromVercel) {
      expect(policy).toMatch(/script-src 'self'(;|$)/);
      expect(policy).not.toMatch(/script-src[^;]*'unsafe-inline'/);
      expect(policy).not.toMatch(/'unsafe-eval'/);
      expect(policy).toMatch(/style-src 'self' 'unsafe-inline'/);
    }
  });

  test('violations are reported to the API, not into the void', () => {
    for (const policy of cspFromVercel) {
      expect(policy).toMatch(/report-uri https:\/\/[^\s;]+\/api\/csp-report/);
      expect(policy).toMatch(/report-to csp-endpoint/);
    }
  });
});

describe('the report endpoint exists and is quiet', () => {
  const { router } = require('../routes/security/cspReport');
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json({ type: ['application/json', 'application/csp-report', 'application/reports+json'] }));
    app.use('/api/csp-report', router);
  });

  test('accepts a legacy report-uri body with 204 and no content', async () => {
    const res = await request(app)
      .post('/api/csp-report')
      .set('Content-Type', 'application/csp-report')
      .send({ 'csp-report': { 'document-uri': 'https://app.example.com/invoices?id=1', 'blocked-uri': 'inline', 'violated-directive': 'script-src' } });

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
  });

  test('accepts a Reporting API array body', async () => {
    const res = await request(app)
      .post('/api/csp-report')
      .set('Content-Type', 'application/reports+json')
      .send([{ type: 'csp-violation', body: { 'effective-directive': 'img-src', 'blocked-uri': 'https://cdn.example.com/a.png' } }]);

    expect(res.status).toBe(204);
  });

  test('accepts a body it cannot read, and still answers 204', async () => {
    // A browser that sends something unexpected must not produce a 400 the user
    // can see; the report is best-effort telemetry.
    const res = await request(app).post('/api/csp-report').send({ unexpected: true });
    expect(res.status).toBe(204);
  });
});
