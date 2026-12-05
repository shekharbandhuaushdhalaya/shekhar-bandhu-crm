const { formatRequestLog, redactRequestPath } = require('../utils/requestLogger');

describe('formatRequestLog', () => {
  test('redacts public batch and pack verification tokens from request paths', () => {
    const token = 'a'.repeat(64);
    expect(redactRequestPath('/api/public/pack-verification/' + token)).toBe('/api/public/pack-verification/[redacted]');
    expect(redactRequestPath('/api/public/batch-verification/' + token)).toBe('/api/public/batch-verification/[redacted]');
    expect(redactRequestPath('/api/health')).toBe('/api/health');
  });
  test('emits a structured request event without raw query strings', () => {
    const tokens = {
      method: () => 'GET',
      'request-path': () => '/api/health',
      status: () => '200',
      'response-time': () => '4.25',
      'request-id': () => 'req-test-123',
    };
    const line = formatRequestLog(tokens, {}, {}, '2026-11-29T12:00:00.000Z');
    expect(JSON.parse(line)).toEqual({
      timestamp: '2026-11-29T12:00:00.000Z',
      level: 'info',
      event: 'http_request',
      method: 'GET',
      path: '/api/health',
      status: 200,
      responseTimeMs: 4.25,
      requestId: 'req-test-123',
    });
  });

  test('serializes missing numeric tokens as null rather than NaN', () => {
    const tokens = {
      method: () => 'POST',
      'request-path': () => '/api/login',
      status: () => '-',
      'response-time': () => '-',
      'request-id': () => '-',
    };
    const line = formatRequestLog(tokens, {}, {}, '2026-11-29T12:00:00.000Z');
    const parsed = JSON.parse(line);
    expect(parsed.status).toBeNull();
    expect(parsed.responseTimeMs).toBeNull();
  });
});
