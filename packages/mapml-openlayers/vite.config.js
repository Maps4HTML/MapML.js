import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import loadLocalePlugin from './load-locales.js';

const { version } = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../../package.json'), 'utf8')
);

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
            fileName: 'mapml'
          },
          // for the top-level await of mapml/mapOptionsReady.js
          target: 'es2022',
          sourcemap: true
        }
      : undefined,
  // Every implementation loads as mapml.js: say which this is. esbuild,
  // which writes the bundle's helpers at its top, puts the banner above them.
  esbuild:
    command === 'build'
      ? { banner: `/*! MapML-OpenLayers, @maps4html/mapml ${version} */` }
      : undefined,
  server: {
    open: '/demo/'
  }
}));
