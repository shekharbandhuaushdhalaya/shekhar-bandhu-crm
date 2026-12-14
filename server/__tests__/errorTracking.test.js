const http = require('http');
const { reportError, buildEvent } = require('../utils/errorTracking');

describe('error tracking', () => {
  let server;
  let received;
  let url;

  beforeAll(async () => {
    received = [];
    server = http.createServer((req, res) => {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        received.push({ headers: req.headers, event: JSON.parse(body) });
        res.writeHead(204).end();
      });
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${server.address().port}/events`;
  });

  afterAll(async () => {
    delete process.env.ERROR_TRACKING_WEBHOOK;
    delete process.env.ERROR_TRACKING_TOKEN;
    await new Promise(resolve => server.close(resolve));
  });

  const settle = async (expected) => {
    for (let i = 0; i < 100 && received.length < expected; i += 1) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  };

  test('does nothing when no webhook is configured', async () => {
    delete process.env.ERROR_TRACKING_WEBHOOK;
    await expect(reportError(new Error('ignored'), {})).resolves.toBeUndefined();
    expect(received).toHaveLength(0);
  });

  test('posts one JSON event with the request context and the token', async () => {
    process.env.ERROR_TRACKING_WEBHOOK = url;
    process.env.ERROR_TRACKING_TOKEN = 'test-token';
    process.env.APP_VERSION = '9.9.9';
    const err = new Error('boom');
    err.name = 'RangeError';
    await reportError(err, { requestId: 'req-1', method: 'POST', path: '/api/x', user: { id: 'u-1' } });
    await settle(1);

    expect(received).toHaveLength(1);
    const { headers, event } = received[0];
    expect(headers.authorization).toBe('Bearer test-token');
    expect(event).toMatchObject({
      level: 'error',
      release: '9.9.9',
      name: 'RangeError',
      message: 'boom',
      requestId: 'req-1',
      method: 'POST',
      path: '/api/x',
      userId: 'u-1',
    });
    expect(event.stack).not.toContain('RangeError: boom');
    expect(typeof event.timestamp).toBe('string');
  });

  test('caps delivery at twenty events a minute', async () => {
    for (let i = 0; i < 30; i += 1) await reportError(new Error(`storm ${i}`), { requestId: `r${i}` });
    await settle(21);
    expect(received.length).toBeLessThanOrEqual(20);
  });

  test('buildEvent tolerates a thrown non-error', () => {
    expect(buildEvent('plain string', {}).message).toBe('plain string');
  });
});
