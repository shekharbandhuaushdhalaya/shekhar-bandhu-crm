const http = require('node:http');

const { ALERT_WINDOW_MS, postAlert, raiseOnceOncePerHour } = require('../utils/healthAlerts');
const { createMemoryStore, resetSharedStore, sharedStore } = require('../utils/sharedStore');

describe('one alert per key per hour', () => {
  test('the first call raises and the second inside the window does not', async () => {
    const store = createMemoryStore();
    const delivered = [];
    const deliver = (payload) => delivered.push(payload);

    expect(await raiseOnceOncePerHour({ key: 'k', title: 't', detail: 'd', store, env: {}, deliver })).toBe(true);
    expect(await raiseOnceOncePerHour({ key: 'k', title: 't', detail: 'd', store, env: {}, deliver })).toBe(false);
    expect(delivered).toHaveLength(1);
  });

  test('the window is an hour, not the life of the process', async () => {
    let clock = 1_000_000;
    const store = createMemoryStore({ now: () => clock });
    const delivered = [];
    const deliver = (payload) => delivered.push(payload);

    await raiseOnceOncePerHour({ key: 'k', title: 't', detail: 'd', store, env: {}, deliver });
    clock += ALERT_WINDOW_MS - 1;
    expect(await raiseOnceOncePerHour({ key: 'k', title: 't', detail: 'd', store, env: {}, deliver })).toBe(false);
    clock += 2;
    expect(await raiseOnceOncePerHour({ key: 'k', title: 't', detail: 'd', store, env: {}, deliver })).toBe(true);
    expect(delivered).toHaveLength(2);
  });

  test('two keys are two alerts, so one noisy signature does not silence the rest', async () => {
    const store = createMemoryStore();
    const delivered = [];
    const deliver = (payload) => delivered.push(payload);
    await raiseOnceOncePerHour({ key: 'a', title: 't', detail: 'd', store, env: {}, deliver });
    await raiseOnceOncePerHour({ key: 'b', title: 't', detail: 'd', store, env: {}, deliver });
    expect(delivered.map((entry) => entry.key)).toEqual(['a', 'b']);
  });

  test('the record is in the store, so a second instance sees it', async () => {
    resetSharedStore();
    const delivered = [];
    await raiseOnceOncePerHour({ key: 'sig', title: 't', detail: 'd', env: {}, deliver: (payload) => delivered.push(payload) });
    expect(await sharedStore().get('alert:sig')).not.toBeNull();
    // A different "instance" reading the same store finds the key already set.
    expect(await raiseOnceOncePerHour({ key: 'sig', title: 't', detail: 'd', env: {}, deliver: (payload) => delivered.push(payload) })).toBe(false);
    expect(delivered).toHaveLength(1);
  });

  test('a store that throws raises the alert anyway: a duplicate beats a silence', async () => {
    const store = { setIfAbsent: async () => { throw new Error('down'); } };
    const delivered = [];
    expect(await raiseOnceOncePerHour({ key: 'k', title: 't', detail: 'd', store, env: {}, deliver: (payload) => delivered.push(payload) })).toBe(true);
    expect(delivered).toHaveLength(1);
  });

  describe('delivery', () => {
    let server;
    let received;
    let url;

    beforeAll(async () => {
      received = [];
      server = http.createServer((req, res) => {
        let body = '';
        req.on('data', (chunk) => { body += chunk; });
        req.on('end', () => { received.push({ headers: req.headers, body: JSON.parse(body) }); res.writeHead(204).end(); });
      });
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      url = `http://127.0.0.1:${server.address().port}/alerts`;
    });

    afterAll(async () => {
      await new Promise((resolve) => server.close(resolve));
    });

    test('posts a compact alert to ALERT_WEBHOOK_URL with the token', async () => {
      const env = { ALERT_WEBHOOK_URL: url, ERROR_TRACKING_TOKEN: 'tok', NODE_ENV: 'production', APP_VERSION: '1.2.3' };
      expect(await postAlert({ key: 'sig', title: 'New crash signature', detail: 'TypeError: x' }, { env })).toBe('posted');
      expect(received).toHaveLength(1);
      expect(received[0].headers.authorization).toBe('Bearer tok');
      expect(received[0].body).toMatchObject({
        type: 'alert', key: 'sig', title: 'New crash signature', environment: 'production', release: '1.2.3',
      });
    });

    test('with no URL the alert is logged, not posted to the error webhook', async () => {
      const before = received.length;
      expect(await postAlert({ key: 'sig', title: 't', detail: 'd' }, { env: { ERROR_TRACKING_WEBHOOK: url } })).toBe('logged');
      expect(received).toHaveLength(before);
    });

    test('an unreachable endpoint is reported, not thrown', async () => {
      const env = { ALERT_WEBHOOK_URL: 'http://127.0.0.1:1/none' };
      expect(await postAlert({ key: 'sig', title: 't', detail: 'd' }, { env })).toBe('failed');
    });
  });
});
