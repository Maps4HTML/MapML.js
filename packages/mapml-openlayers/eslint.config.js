import js from '@eslint/js';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

export default [
  {
    ignores: [
      'dist/',
      'vendor/',
      'test-results/',
      'playwright-report/',
      'coverage/'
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
    files: ['test/**/*.js', '*.config.js'],
    languageOptions: { globals: { ...globals.node } }
  },
  prettier
];
