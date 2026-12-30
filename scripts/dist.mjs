// Assemble the release dist/ from the implementations' builds
// (test/monorepo-plan.md, "Release: dist/"):
//
//   dist/                     MapML.js (Leaflet), as before the monorepo, for
//                             pages that load it from a CDN or npm
//   dist/mapml-leaflet/       the same build
//   dist/mapml-openlayers/    MapML-OpenLayers
//   dist/mapml-maplibre/      MapML-MapLibre
//   dist/mapml-loader.js      loads the one a page's data-impl names
//
// Each implementation's folder is its package's dist/ (less TypeScript
// declarations), so every one has a mapml.js at its root, and its LICENSE.md.
//
// Usage: node scripts/dist.mjs [leaflet|openlayers|maplibre ...]  (default: all)
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DIST = join(ROOT, 'dist');
export const LOADER = 'mapml-loader.js';
export const RELEASES = {
  leaflet: { pkg: 'packages/mapml-leaflet', dir: 'mapml-leaflet' },
  openlayers: { pkg: 'packages/mapml-openlayers', dir: 'mapml-openlayers' },
  maplibre: { pkg: 'packages/mapml-maplibre', dir: 'mapml-maplibre' }
};

// The implementation's release folder.
export function releaseDir(key) {
  return join(DIST, RELEASES[key].dir);
}

// Copy the implementation's build into its release folder (and, for
// Leaflet, into the root of dist/), and the loader beside them.
export function assemble(key) {
  const { pkg, dir } = RELEASES[key];
  const from = join(ROOT, pkg, 'dist');
  if (!existsSync(join(from, 'mapml.js'))) {
    throw new Error(`${pkg} has no build (dist/mapml.js): build it first.`);
  }
  mkdirSync(DIST, { recursive: true });
  const to = join(DIST, dir);
  rmSync(to, { recursive: true, force: true });
  copyRelease(from, to);
  // The licenses of the packages its bundle includes go with it (the root
  // LICENSE.md has MapML.js's).
  const license = join(ROOT, pkg, 'LICENSE.md');
  if (existsSync(license)) cpSync(license, join(to, 'LICENSE.md'));
  if (key === 'leaflet') {
    const keep = new Set([
      LOADER,
      ...Object.values(RELEASES).map((r) => r.dir)
    ]);
    for (const name of readdirSync(DIST)) {
      if (!keep.has(name))
        rmSync(join(DIST, name), { recursive: true, force: true });
    }
    copyRelease(from, DIST);
  }
  cpSync(join(ROOT, 'scripts', LOADER), join(DIST, LOADER));
}

// TypeScript declarations (MapML-MapLibre's tsc output) serve its package's
// own "types" entry; nothing in the release can resolve them, so they stay out.
function declaration(name) {
  return name.endsWith('.d.ts') || name.endsWith('.d.ts.map');
}

// Copy a build's dist/ without its declarations, or the folders that leaves
// empty.
function copyRelease(from, to) {
  for (const name of readdirSync(from)) {
    const src = join(from, name);
    const dest = join(to, name);
    if (statSync(src).isDirectory()) {
      copyRelease(src, dest);
    } else if (!declaration(name)) {
      mkdirSync(to, { recursive: true });
      cpSync(src, dest);
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const keys = process.argv.slice(2);
  for (const key of keys.length ? keys : Object.keys(RELEASES)) {
    if (!RELEASES[key]) {
      console.error(
        `Unknown implementation "${key}". Known: ${Object.keys(RELEASES).join(', ')}.`
      );
      process.exit(1);
    }
    assemble(key);
    console.log(
      `dist/${RELEASES[key].dir}/${key === 'leaflet' ? ' and dist/' : ''}`
    );
  }
}
