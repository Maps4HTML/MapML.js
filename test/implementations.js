// The MapML.js-derived implementations this suite can test. The three in this
// repository (`dir`, under packages/) share its npm workspace; an external one
// (`dirs`, e.g. gcds-ext-map) is a sibling checkout, by default next to this
// repository. scripts/run.mjs builds each with `build`, then copies `include`
// from its `dist` into `dist/<name>/` here.
//
// Every build must expose `mapml.js` at the root of `dist/<name>/`, because
// that is what the upstream fixtures load. MapML.js builds one; for the others
// run.mjs writes a shim that imports `entry`. When an implementation's viewer
// element isn't `<mapml-viewer>` (`viewerTag`), the shim also defines
// `<mapml-viewer>` as a subclass of it, so the fixtures and specs run as they
// are.
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

// The MapML.js repository, whose test/ folder this is.
export const REPO_ROOT = resolve(import.meta.dirname, '..');
// Where external implementations' checkouts are.
export const SIBLINGS = process.env.MAPML_SIBLINGS || resolve(REPO_ROOT, '..');

// Capabilities a test can require (docs/PLAN.md, "Capabilities"). A test
// tagged with one an implementation lacks is skipped for it, with a reason.
const ALL_PROJECTIONS = [
  'OSMTILE',
  'CBMTILE',
  'WGS84',
  'APSTILE',
  'custom-projection'
];
// `layer-`: MapML.js's legacy name for `<map-layer>`, which the ports don't
// define. `web-map`: the `<map is="web-map">` viewer element, and `map-area`:
// `<area is="map-area">` in its image map. `view`: the viewer's `view="globe"` and `view="perspective"`
// camera modes (docs/CONTRACT.md, "View modes"). `pmtiles-stylesheet` and
// `maplibre-style-json`: the format an implementation reads vector tile
// stylesheets in (docs/CONTRACT.md, "Vector tile stylesheets").
export const CAPABILITIES = [
  ...ALL_PROJECTIONS,
  'layer-',
  'web-map',
  'map-area',
  'view',
  'pmtiles-stylesheet',
  'maplibre-style-json'
];

export const IMPLEMENTATIONS = [
  {
    name: 'MapML.js',
    aliases: ['leaflet', 'mapmljs'],
    dir: 'packages/mapml-leaflet',
    // `grunt default` minus its `format` step, which rewrites the sources.
    build: ['npm', 'run', 'build'],
    dist: 'dist',
    include: null, // everything: mapml.css, images/ and pmtilesRules.js too
    entry: 'mapml.js',
    // Its `experiments` target (scripts/experiments.mjs): `build` builds and
    // copies into the experiments checkout's dist/MapML-Leaflet/dist, `copy`
    // only copies.
    experiments: {
      build: ['npx', 'grunt', 'experiments'],
      copy: ['npx', 'grunt', 'clean:experiments', 'copy:experiments']
    },
    // The reference implementation: *-leaflet.test.js specs only run here.
    leaflet: true,
    capabilities: [
      ...ALL_PROJECTIONS,
      'layer-',
      'web-map',
      'map-area',
      'pmtiles-stylesheet'
    ],
    // Its own e2e suite became test/e2e; its *-leaflet specs are its own.
    portTests: null
  },
  {
    name: 'MapML-OpenLayers',
    aliases: ['openlayers', 'ol'],
    dir: 'packages/mapml-openlayers',
    build: ['npm', 'run', 'build'],
    dist: 'dist',
    include: ['mapml-ol.js', 'mapml-ol.js.map'],
    entry: 'mapml-ol.js',
    experiments: {
      build: ['npm', 'run', 'experiments'],
      copy: ['node', 'scripts/copy-to-experiments.js']
    },
    capabilities: [
      ...ALL_PROJECTIONS,
      'web-map',
      'map-area',
      'maplibre-style-json'
    ],
    // Port-specific tests, to be superseded by test/e2e (docs/PLAN.md).
    // test/unit holds vitest unit tests of OL internals: port-specific by nature.
    portTests: { dir: 'test', match: /\.test\.js$/, exclude: /^test\/unit\// }
  },
  {
    name: 'MapML-MapLibre',
    aliases: ['maplibre', 'ml'],
    dir: 'packages/mapml-maplibre',
    build: ['npm', 'run', 'build'],
    dist: 'dist',
    // The runtime only: the bundle plus its hashed worker chunk. The type
    // declarations (*.d.ts, controls/, core/, ...) are not needed.
    include: ['mapml-maplibre.js', 'mapml-maplibre.js.map', 'assets'],
    entry: 'mapml-maplibre.js',
    experiments: {
      build: ['npm', 'run', 'experiments'],
      copy: ['node', 'scripts/copy-to-experiments.mjs']
    },
    // MapML's built-in CRSs and custom TCRSs (defineCustomProjection),
    // registered with MapLibre's addProjection (MapML-MapLibre
    // src/renderer/maplibreProjection.ts). `view`: MapLibre's globe and
    // pitched camera.
    capabilities: [
      ...ALL_PROJECTIONS,
      'web-map',
      'map-area',
      'view',
      'maplibre-style-json'
    ],
    portTests: { dir: 'tests', match: /\.spec\.ts$/ }
  },
  {
    name: 'gcds-ext-map',
    aliases: ['gcds', 'stencil'],
    dirs: ['gcds-ext-map'],
    build: ['npm', 'run', 'build'],
    // Stencil's lazy-loading build: the entry, its p-*.js chunks, assets/.
    dist: 'dist/gcds-ext-map',
    include: null,
    // Its own fixtures, which its Stencil config copies into the build.
    exclude: ['test'],
    entry: 'gcds-ext-map.esm.js',
    viewerTag: 'gcds-ext-map',
    // It has no `experiments` target of its own: scripts/experiments.mjs
    // builds it with `build` and copies `dist` (as `include`/`exclude` above)
    // into ../experiments/<dest>, where experiments' templates/gcds-ext-map.js
    // loads it.
    experiments: { dest: 'dist/gcds-ext-map/dist/gcds-ext-map' },
    // A Stencil port of MapML.js, on Leaflet and protomaps-leaflet. No
    // `<map is="web-map">` or `<layer->`.
    capabilities: [...ALL_PROJECTIONS, 'pmtiles-stylesheet'],
    portTests: null
  }
];

export function supports(impl, capability) {
  if (!CAPABILITIES.includes(capability)) {
    throw new Error(
      `Unknown capability "${capability}". Known: ${CAPABILITIES.join(', ')}.`
    );
  }
  return impl.capabilities.includes(capability);
}

export function findImpl(name) {
  const key = String(name).toLowerCase();
  return IMPLEMENTATIONS.find(
    (i) => i.name.toLowerCase() === key || i.aliases.includes(key)
  );
}

// The implementations in this repository: what `all` (and no name) means.
export const IN_REPO = IMPLEMENTATIONS.filter((i) => i.dir);

// The implementation's folder: under packages/ here, or its sibling checkout
// in `siblings`.
export function implDir(impl, siblings = SIBLINGS) {
  if (impl.dir) return join(REPO_ROOT, impl.dir);
  const dir = impl.dirs
    .map((d) => join(siblings, d))
    .find((d) => existsSync(join(d, 'package.json')));
  if (!dir) {
    throw new Error(
      `${impl.name}: no checkout in ${siblings} (looked for ${impl.dirs.join(', ')}). Use --siblings DIR.`
    );
  }
  return dir;
}

// Where the implementation's dependencies are installed: the workspace's
// node_modules for one in this repository, its own for a sibling checkout.
export function installDir(impl, dir) {
  return impl.dir ? REPO_ROOT : dir;
}

// The most recently built implementation in dist/, or undefined.
export function lastBuilt(root) {
  const dist = join(root, 'dist');
  if (!existsSync(dist)) return undefined;
  return readdirSync(dist)
    .map((n) => ({ n, f: join(dist, n, 'build-info.json') }))
    .filter(({ n, f }) => findImpl(n) && existsSync(f))
    .sort((a, b) => statSync(b.f).mtimeMs - statSync(a.f).mtimeMs)[0]?.n;
}

// Resolve MAPML_IMPL (or the last build, when unset) to a registry entry with
// its `distDir` inside this repo.
export function resolveImpl(name, { root }) {
  const chosen = name || lastBuilt(root);
  if (!chosen) {
    throw new Error(
      'No implementation selected: set MAPML_IMPL, or build one with `node scripts/run.mjs <name> --build-only`.'
    );
  }
  const impl = findImpl(chosen);
  if (!impl) {
    throw new Error(
      `Unknown implementation "${chosen}". Known: ${IMPLEMENTATIONS.map((i) => i.name).join(', ')}.`
    );
  }
  return { ...impl, distDir: resolve(root, 'dist', impl.name) };
}
