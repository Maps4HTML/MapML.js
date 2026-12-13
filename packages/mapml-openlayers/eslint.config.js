import js from '@eslint/js';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

export default [
  {
    // cross-port-test/e2e is MapML.js's e2e suite, ported verbatim; only the
    // harness files directly under cross-port-test/ are ours to lint.
    ignores: [
      'dist/',
      'vendor/',
      'test-results/',
      'playwright-report/',
      'coverage/',
      'cross-port-test/e2e/'
    ]
  },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser }
    },
    rules: {
      // Code ported from MapML.js (JSHint-linted upstream) keeps its unused
      // `catch (e)` bindings; keep no-unused-vars active for real variables.
      'no-unused-vars': ['error', { caughtErrors: 'none' }]
    }
  },
  {
    files: ['test/**/*.js', 'cross-port-test/*.js', '*.config.js'],
    languageOptions: { globals: { ...globals.node } }
  },
  prettier
];
