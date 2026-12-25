import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import unusedImports from 'eslint-plugin-unused-imports';

const globals = {
  console: 'readonly', window: 'readonly', document: 'readonly', fetch: 'readonly',
  setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly', clearInterval: 'readonly',
  URL: 'readonly', URLSearchParams: 'readonly', FormData: 'readonly', Blob: 'readonly', File: 'readonly',
  alert: 'readonly', localStorage: 'readonly', navigator: 'readonly', requestAnimationFrame: 'readonly',
  process: 'readonly', __DEV__: 'readonly',
};

// The react-hooks/set-state-in-effect migration queue is empty: every screen now
// reads server answers through a retained source instead of seeding state in an
// effect. scripts/check-hooks-queue.cjs keeps it that way, and an entry added back
// has to be justified by lowering nothing and fixing the screen.
const setStateInEffectQueue = [];

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', '.expo/**', 'web-build/**', 'scripts/**', '**/*.js', '**/*.cjs', '**/*.mjs', 'tests/**', 'public/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks, 'unused-imports': unusedImports },
    languageOptions: { globals, parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-undef': 'off',
      'no-unused-vars': 'off',
      'unused-imports/no-unused-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-require-imports': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-console': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    // The logger is the one place allowed to write to the console; every other file goes
    // through it so a caught error also reaches the crash reporter.
    files: ['utils/logger.ts'],
    rules: { 'no-console': 'off' },
  },
);
