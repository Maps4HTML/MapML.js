import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { version } = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../../package.json'), 'utf8')
);

export default defineConfig(({ command }) => ({
  build:
    command === 'build'
      ? {
          outDir: 'dist',
          emptyOutDir: true,
          lib: {
            entry: resolve(import.meta.dirname, 'src/index.ts'),
            formats: ['es'],
            fileName: 'mapml'
          },
          // Every implementation loads as mapml.js: say which this is.
          rollupOptions: {
            output: {
              banner: `/*! MapML-MapLibre, @maps4html/mapml ${version} */`
            }
          },
          sourcemap: true
        }
      : undefined,
  // Resolve emitted asset URLs (e.g. the MapLibre worker chunk) relative to
  // the module via import.meta.url, so dist/ works when copied anywhere
  // rather than assuming the assets live at the server root.
  experimental: {
    renderBuiltUrl() {
      return { relative: true };
    }
  },
  // MapLibre's background worker ships as a sibling ESM chunk referenced
  // via `?worker&url`; keep the emitted worker ESM so its internal
  // imports resolve.
  worker: {
    format: 'es'
  },
  server: {
    open: '/demo/'
  }
}));
