'use strict';

const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/validate', () => ({ validate: () => (req, res, next) => next() }));
jest.mock('../middleware/requiredIdempotency', () => (req, res, next) => next());
jest.mock('../models/SocialIntegration');

const jwt = require('jsonwebtoken');

const router = require('../routes/marketing/social');

// The callback is answered inside the popup window the CRM opened. A JSON error
// there leaves the user looking at a raw object with no control to close the
// window, so every branch has to render a page.
describe('social OAuth callback popup', () => {
  const app = express();

  beforeAll(() => {
    app.use(express.json());
    app.use('/api/social', router);
  });

  afterEach(() => jest.restoreAllMocks());

  test.each([
    ['no code or state', '/api/social/callback', 'Linking cancelled'],
    ['an unverifiable state', '/api/social/callback?code=abc&state=not-a-jwt', 'Linking expired'],
  ])('renders a closable page for %s', async (_label, url, heading) => {
    const response = await request(app).get(url);

    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toMatch(/text\/html/);
    expect(response.text).toContain(heading);
    expect(response.text).toContain('window.close()');
  });
});

// The failure branch is the one a reviewer never sees: the exchange throws, and the answer has to
// stay a page so the popup can still be closed. It wrote its own res.status(500) for that reason,
// which is the single exception in server/__tests__/internalErrorEnvelope.test.js.
describe('social OAuth callback when the exchange fails', () => {
  const app = express();

  beforeAll(() => {
    app.use(express.json());
    app.use('/api/social', router);
  });

  afterEach(() => jest.restoreAllMocks());

  it('renders a closable page instead of a JSON error', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(global, 'fetch').mockResolvedValue({
      json: async () => ({ error: { message: 'invalid code' } }),
    });

    const state = jwt.sign({ purpose: 'meta_oauth', firmId: 'firm-1', userId: 'user-1' }, require('../src/config').jwtSecret);
    const response = await request(app).get(`/api/social/callback?code=abc&state=${encodeURIComponent(state)}`);

    expect(response.status).toBe(500);
    expect(response.headers['content-type']).toMatch(/text\/html/);
    expect(response.text).toContain('Linking failed');
    expect(response.text).toContain('window.close()');
    expect(response.text).not.toContain('invalid code');
  });
});
