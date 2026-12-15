const fs = require('fs');
const path = require('path');

describe('layered API rate-limit configuration', () => {
  test('uses configurable edge and authenticated-user limits while retaining firm and auth guards', () => {
    const config = fs.readFileSync(path.join(__dirname, '../src/config.js'), 'utf8');
    const server = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
    const auth = fs.readFileSync(path.join(__dirname, '../middleware/authenticateJWT.js'), 'utf8');

    expect(config).toContain("apiRateLimitPerMinute: positiveInt('API_RATE_LIMIT_PER_MINUTE', 300)");
    expect(config).toContain("authenticatedUserRateLimitPerMinute: positiveInt('AUTHENTICATED_USER_RATE_LIMIT_PER_MINUTE', 240)");
    expect(server).toContain('limit: config.apiRateLimitPerMinute');
    expect(server).toContain('max: 20');
    expect(auth).toContain('limit: config.authenticatedUserRateLimitPerMinute');
    expect(auth).toContain('limit: 600');
    expect(auth).toContain('authenticatedUserRateLimiter(req, res, () => firmRateLimiter(req, res, next))');
    expect(auth).toContain('runWithTenant({ firmId, userId: String(dbUser._id) }');
  });
});
