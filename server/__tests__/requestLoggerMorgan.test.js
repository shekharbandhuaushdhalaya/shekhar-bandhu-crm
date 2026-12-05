const express = require('express');
const morgan = require('morgan');
const request = require('supertest');
const requestId = require('../middleware/requestId');
const { formatRequestLog, registerRequestLogTokens } = require('../utils/requestLogger');

describe('request logger with real morgan', () => {
  test('logs a finished request without throwing and includes the request id', async () => {
    const lines = [];
    const app = express();
    app.use(requestId);
    registerRequestLogTokens(morgan);
    app.use(morgan((tokens, req, res) => formatRequestLog(tokens, req, res), {
      stream: { write: message => lines.push(message) },
    }));
    app.get('/api/ready', (req, res) => res.json({ ok: true }));

    const res = await request(app).get('/api/ready?secret=1').set('x-request-id', 'abc-123');
    expect(res.status).toBe(200);
    await new Promise(resolve => setImmediate(resolve));

    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0]);
    expect(entry).toMatchObject({ event: 'http_request', method: 'GET', path: '/api/ready', status: 200 });
    expect(entry.requestId).toBeTruthy();
    expect(lines[0]).not.toContain('secret=1');
  });
});
