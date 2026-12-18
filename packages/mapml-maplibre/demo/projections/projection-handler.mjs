// Phase 0 spike: runs inside MapLibre's web workers (loaded with
// importScriptInWorkers). GeoJSON sources are tiled there, so the workers need
// the same proj4 converter as the page, built from the CRS's `definition`.
// MapLibre `import()`s a url ending in `.mjs`; any other url is fetched and
// re-run from a blob: URL, where root-relative imports cannot resolve.
import proj4 from 'proj4';

self.setProjectionHandler((definition) => {
  const p = proj4('EPSG:4326', definition);
  return {
    forward: (ll) => p.forward(ll),
    inverse: (xy) => {
      const ll = p.inverse(xy);
      return ll && Number.isFinite(ll[0]) && Number.isFinite(ll[1]) &&
        Math.abs(ll[0]) <= 180 && Math.abs(ll[1]) <= 90
        ? ll
        : null;
    }
  };
});
