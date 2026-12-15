module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.js'],
  setupFiles: ['./jest.setup.js'],
  // Each suite boots its own mongodb-memory-server; a worker that keeps leaking
  // past this mark is recycled instead of failing the run with a heap error. The
  // suite still needs the heap flag the npm scripts pass: the worker limit recycles
  // idle workers, it does not stop one mid-suite allocation from aborting.
  workerIdleMemoryLimit: '512MB',
  // Measured on 2026-12-12 over every file under routes, utils, services and
  // middleware, including the ones no test loads: statements 56.92, branches
  // 45.35, functions 60.95, lines 61.26. The floor sits just under those
  // numbers, so it can only rise.
  collectCoverageFrom: [
    'routes/**/*.js',
    'utils/**/*.js',
    'services/**/*.js',
    'middleware/**/*.js',
    '!utils/logger.js',
  ],
  coverageThreshold: {
    global: { statements: 56, branches: 44, functions: 60, lines: 60 },
  },
};
