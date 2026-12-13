# MapML-OpenLayers

MapML custom-element polyfill rendered with [OpenLayers](https://openlayers.org/) 10.10.

Companion to [MapML.js](https://github.com/Maps4HTML/MapML.js), the Leaflet-based
reference implementation. Unlike the [MapML-MapLibre](https://github.com/prushforth/MapML-MapLibre)
port, this project aims to **adhere closely to the MapML.js source code**: wherever
possible, files here mirror their MapML.js counterparts one-to-one so the two trees
can be compared side by side. The expectation is that many core Leaflet abstractions
have close equivalents in OpenLayers 10.

This port follows **OpenLayers' own code conventions**: ESM JavaScript with JSDoc
type annotations (not TypeScript), formatted with Prettier and linted with ESLint.
This also keeps the source aligned with MapML.js, which is likewise JS/ESM.

## Status

WIP — repository scaffold only. Porting has not started.

## Reference layout (MapML.js)

The MapML.js `src/` tree is the template to mirror:

```
src/
  mapml-viewer.js          # <mapml-viewer> custom element
  web-map.js               # <map is="web-map"> legacy element
  map-layer.js             # <map-layer> / <layer->
  map-extent.js  map-input.js  map-link.js  map-select.js
  map-feature.js map-geometry.js map-properties.js  map-span.js
  map-a.js  map-area.js  map-caption.js  map-meta.js  map-style.js  map-tile.js
  mapml.css
  mapml/
    control/  elementSupport/  features/  handlers/  layers/  utils/
```

## Develop

This package is part of the MapML.js repository: install once, at its root
(`npm ci`). Then, here:

```sh
npm run dev        # Vite, demo at http://localhost:5173/demo/
npm run build      # dist/mapml-ol.js
npm run test:unit  # Vitest
npm run test:e2e   # its own Playwright tests (test/)
npm run lint
```

The cross-port suite, which tests this implementation with the other two,
is the repository's `test/` (`npm run test:openlayers` at the root).

## License

All Reports in this Repository are licensed by Contributors under the
[W3C Software and Document License](https://www.w3.org/copyright/software-license-2023/).
Contributions to Specifications are made under the
[W3C CLA](https://www.w3.org/community/about/agreements/cla/).
See [LICENSE.md](LICENSE.md).
