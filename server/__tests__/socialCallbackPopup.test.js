'use strict';

const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/validate', () => ({ validate: () => (req, res, next) => next() }));
jest.mock('../middleware/requiredIdempotency', () => (req, res, next) => next());
jest.mock('../models/SocialIntegration');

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
