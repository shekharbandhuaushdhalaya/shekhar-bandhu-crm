const express = require('express');
const request = require('supertest');
const { parseListWindow, readListWindow, sendList } = require('../utils/listWindow');

function appWith(handler) {
  const app = express();
  app.get('/', handler);
  return app;
}

describe('list windows are the default, not an opt-in', () => {
  test('a request that asks for no page still gets a window', () => {
    const window = parseListWindow({}, { defaultLimit: 50, maxLimit: 100 });
    expect(window).toEqual({ page: 1, limit: 50, skip: 0, paginated: false });
  });

  test('page and limit select the slice', () => {
    const window = parseListWindow({ page: '3', limit: '10' }, { defaultLimit: 50, maxLimit: 100 });
    expect(window).toEqual({ page: 3, limit: 10, skip: 20, paginated: true });
  });

  test('a malformed page is refused rather than quietly read as page one', () => {
    expect(() => parseListWindow({ page: 'abc' }, { defaultLimit: 50 })).toThrow(/positive whole number/);
    expect(() => parseListWindow({ limit: '0' }, { defaultLimit: 50 })).toThrow(/positive whole number/);
    expect(() => parseListWindow({ limit: '500' }, { defaultLimit: 50, maxLimit: 100 })).toThrow(/must not exceed 100/);
  });

  test('readListWindow answers 400 itself and returns null', async () => {
    const app = appWith((req, res) => {
      const window = readListWindow(req, res, { defaultLimit: 50, maxLimit: 100 });
      if (!window) return;
      res.json({ ok: true });
    });

    const bad = await request(app).get('/?limit=999');
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ code: 'INVALID_PAGINATION', field: 'limit' });

    const good = await request(app).get('/?limit=10');
    expect(good.status).toBe(200);
  });

  test('a caller that did not page gets a bare array and the true count in a header', async () => {
    const rows = [{ id: 1 }, { id: 2 }];
    const app = appWith((req, res) => {
      const window = readListWindow(req, res, { defaultLimit: 50, maxLimit: 100 });
      if (!window) return;
      sendList(res, { items: rows, total: 1240, window });
    });

    const response = await request(app).get('/');
    expect(response.headers['x-total-count']).toBe('1240');
    expect(Array.isArray(response.body)).toBe(true);
    expect(response.body).toHaveLength(2);
  });

  test('a paging caller gets the envelope, under the key the endpoint already used', async () => {
    const rows = [{ id: 3 }];
    const app = appWith((req, res) => {
      const window = readListWindow(req, res, { defaultLimit: 50, maxLimit: 100 });
      if (!window) return;
      sendList(res, { items: rows, total: 101, window, key: 'data' });
    });

    const response = await request(app).get('/?page=3&limit=50');
    expect(response.headers['x-total-count']).toBe('101');
    expect(response.body).toEqual({ data: rows, total: 101, page: 3, limit: 50, totalPages: 3 });
  });
});
