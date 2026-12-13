import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig(({ command }) => ({
  build:
    command === 'build'
      ? {
          outDir: 'dist',
          emptyOutDir: true,
          lib: {
            entry: resolve(import.meta.dirname, 'src/index.ts'),
            formats: ['es'],
            fileName: 'mapml-maplibre'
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
