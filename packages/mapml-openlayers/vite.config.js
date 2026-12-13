import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import loadLocalePlugin from './load-locales.js';

export default defineConfig(({ command }) => ({
  plugins: [loadLocalePlugin()],
  build:
    command === 'build'
      ? {
          outDir: 'dist',
          emptyOutDir: true,
          lib: {
            entry: resolve(import.meta.dirname, 'src/index.js'),
            formats: ['es'],
            fileName: 'mapml-ol'
          },
          sourcemap: true
        }
      : undefined,
  server: {
    open: '/demo/'
  }
}));
