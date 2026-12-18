import { defineConfig } from 'vitest/config';
import loadLocalePlugin from './load-locales.js';

/**
 * Vitest runs the fast unit tests for the framework-agnostic geometry shims
 * (`src/mapml/geometry`, `src/mapml/geo`) and other pure-logic modules. These
 * live under `test/unit/`; Playwright owns everything else in `test/`.
 */
export default defineConfig({
  plugins: [loadLocalePlugin()],
  test: {
    include: ['test/unit/**/*.test.js'],
    environment: 'node'
  }
});
