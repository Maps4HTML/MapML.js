# MapML-MapLibre

MapML custom-element polyfill rendered with [MapLibre GL JS](https://maplibre.org/).

Companion to [MapML.js](https://github.com/Maps4HTML/MapML.js) (the Leaflet-based
reference implementation). It draws MapML's built-in projections: `OSMTILE`
(Web Mercator, also as a globe with `view="globe"`), `WGS84`, `CBMTILE` and
`APSTILE`. The non-Mercator ones are registered with MapLibre's custom
projection API (`maplibregl.addProjection`, MapLibre GL JS ≥ 6.15) and draw
flat; `CBMTILE`'s tiles, whose zoom levels aren't a power of two apart, are
re-gridded onto MapLibre's tile grid. A layer in another projection can offer
an equivalent with `<map-link rel="alternate" projection="…">`. Custom
projections defined with the viewer's `defineCustomProjection` are
registered and drawn the same way.

See `plan-portMapMlJsToMapLibre.prompt.md` (in the parent workspace) for the
porting plan and architectural decisions.

## Status

WIP

## Develop

This package is part of the MapML.js repository: install once, at its root
(`npm ci`). Then, here:

```sh
npm run dev        # demo at http://localhost:5173/demo/
npm run typecheck
npm run build
npm run test:unit  # Vitest
npm run test:e2e   # its own Playwright tests (tests/), on port 5174
```

The cross-port suite, which tests this implementation with the other two,
is the repository's `test/` (`npm run test:maplibre` at the root).

## Layout

```
src/
  index.ts                 # entry, registers custom elements
  core/
    projection.ts          # MapML projection names (OSMTILE, WGS84, CBMTILE, APSTILE, GLOBE)
    projections.ts         # the CRS definitions, ported from MapML.js
  elements/
    mapml-viewer.ts        # <mapml-viewer> custom element
  renderer/
    MapRenderer.ts         # renderer-agnostic interface
    MapLibreRenderer.ts    # MapLibre implementation
  types/
    vite-env.d.ts          # Vite ambient types
demo/
  index.html               # local development demo
```

## License

All Reports in this Repository are licensed by Contributors under the
[W3C Software and Document License](https://www.w3.org/copyright/software-license-2023/).
Contributions to Specifications are made under the
[W3C CLA](https://www.w3.org/community/about/agreements/cla/).
See [LICENSE.md](LICENSE.md).
