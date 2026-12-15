const fs = require('node:fs');
const { build, serialise, OUTPUT } = require('../scripts/generate-openapi.cjs');

describe('generated OpenAPI specification', () => {
  test('docs/openapi.json matches the routers', () => {
    const onDisk = fs.readFileSync(OUTPUT, 'utf8');
    expect(onDisk).toBe(serialise(build()));
  });

  test('every operation is described and tagged', () => {
    const spec = JSON.parse(fs.readFileSync(OUTPUT, 'utf8'));
    const operations = Object.entries(spec.paths).flatMap(([route, methods]) =>
      Object.entries(methods).map(([method, operation]) => ({ route, method, operation })));
    expect(operations.length).toBeGreaterThan(400);
    const undescribed = operations
      .filter(({ operation }) => !operation.summary || operation.tags?.length !== 1)
      .map(({ route, method }) => `${method.toUpperCase()} ${route}`);
    expect(undescribed).toEqual([]);
  });

  // The spec names every route and field, so in production it is not a public document.
  test('the spec route is authenticated in production and open in development', () => {
    const server = fs.readFileSync(require.resolve('../src/app.js'), 'utf8');
    const mount = server.split('\n').find(line => line.includes("app.use('/api/docs'"));
    expect(mount).toBeDefined();
    expect(mount).toMatch(/config\.isProduction\s*\?\s*authenticateJWT\s*:/);
  });

  test('the payments collection documents its create permission', () => {
    const spec = JSON.parse(fs.readFileSync(OUTPUT, 'utf8'));
    expect(spec.paths['/payments'].post['x-permission']).toBe('payment:create');
  });
});
