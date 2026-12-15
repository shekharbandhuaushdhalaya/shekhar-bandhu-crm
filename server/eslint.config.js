const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  {
    ignores: ['node_modules/**', 'coverage/**', 'scripts/archive/**'],
  },
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
        ...globals.jest,
      },
    },
    rules: {
      ...js.configs.recommended.rules,
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', ignoreRestSiblings: true }],
      'no-undef': 'error',
      semi: ['warn', 'always'],
      quotes: ['warn', 'single', { avoidEscape: true }],
      'no-console': 'off',
    },
  },
  {
    // console.* bypasses LOG_LEVEL and the one logging seam. Services and utils
    // go through utils/logger. The three exceptions are the seam itself, a
    // deliberately machine-readable stderr line, and a CLI whose stdout is its
    // interface.
    files: ['services/**/*.js', 'utils/**/*.js'],
    ignores: ['utils/logger.js', 'utils/sendInternalError.js', 'utils/seed.js'],
    rules: { 'no-console': 'error' },
  },
  {
    // Seed data is transcribed from the pharmacopoeia sources as JSON-shaped
    // literals; quoting style there is data, not code, and rewriting it buries
    // real changes in a multi-thousand-line diff.
    files: ['utils/*SeedData.js', 'utils/*seedData.js'],
    rules: { quotes: 'off' },
  },
];
