module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.js'],
  setupFiles: ['./jest.setup.js'],
  // Each suite boots its own mongodb-memory-server; a worker that keeps leaking
  // past this mark is recycled instead of failing the run with a heap error.
  workerIdleMemoryLimit: '512MB',
};
