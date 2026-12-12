module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.js'],
  setupFiles: ['./jest.setup.js'],
  // Each suite boots its own mongodb-memory-server; a worker that keeps leaking
  // past this mark is recycled instead of failing the run with a heap error.
  workerIdleMemoryLimit: '512MB',
  // Measured on 2026-12-12 over routes, utils, services and middleware:
  // statements 66.22, branches 45.02, functions 67.57, lines 69.44. The floor
  // sits just under those numbers, so it can only rise.
  collectCoverageFrom: [
    'routes/**/*.js',
    'utils/**/*.js',
    'services/**/*.js',
    'middleware/**/*.js',
    '!utils/logger.js',
  ],
  coverageThreshold: {
    global: { statements: 65, branches: 44, functions: 66, lines: 68 },
  },
};
