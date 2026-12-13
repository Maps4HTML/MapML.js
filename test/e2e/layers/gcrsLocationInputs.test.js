// No upstream original: written for docs/OPEN-ISSUES.md issue 1 ("Location
// inputs with units="gcrs" are filled with pcrs values"), CONTRACT.md
// "Location inputs".
//
// A location input's axis names the coordinate system it is filled in:
// longitude and latitude are gcrs, in degrees. Its units name the place it
// is of: the view (pcrs or gcrs, for an image or features link), a tile
// (tilematrix, for a tile link), or, in a query, the box around the click or
// the tile clicked (rel="tile"). A gcrs edge is the edge of the
// longitude/latitude box covering that place's pcrs box. Each link here
// names the same corners in both coordinate systems, so every request's
// gcrs box is checked against the box proj4 gives for the pcrs box it sent
// with it: in OSMTILE and WGS84 its corners (not limited to the earth),
// in CBMTILE the box round its edges, with every longitude when it holds
// the pole or crosses the antimeridian (which in CBMTILE runs from the pole
// across the map's upper left). Requests
// are answered here (page.route), so nothing is drawn.
//
// Moved in from MapML-MapLibre: tests/wms-image.spec.ts ('GCRS variant
// sends BBOX in longitude/latitude degrees'), tests/wms-tile.spec.ts
// ('GCRS-units variant sends BBOX in longitude/latitude degrees'),
// tests/link-features.spec.ts (gcrs bbox request) and
// tests/raster-tiles.spec.ts (gcrs location inputs).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import proj4 from 'proj4';
import { requires } from '../../helpers/capabilities.js';

const PNG = readFileSync(
  new URL('../data/tiles/blue-tile.png', import.meta.url)
);
const MAPML =
  '<mapml- xmlns="http://www.w3.org/1999/xhtml"><map-head></map-head><map-body></map-body></mapml->';

const CBMTILE =
  '+proj=lcc +lat_1=49 +lat_2=77 +lat_0=49 +lon_0=-95 +x_0=0 +y_0=0 +ellps=GRS80 +datum=NAD83 +units=m +no_defs';
const R = 6378137;
const DEG = 180 / Math.PI;

// The longitude/latitude box covering a pcrs box [west, south, east, north].
function coveringBox(projection, [west, south, east, north]) {
  if (projection === 'WGS84') return [west, south, east, north];
  if (projection === 'OSMTILE') {
    const lat = (y) => (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * DEG;
    return [(west / R) * DEG, lat(south), (east / R) * DEG, lat(north)];
  }
  const lcc = proj4('EPSG:4326', CBMTILE);
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (x, y) => {
    const [lon, lat] = lcc.inverse([x, y]);
    box[0] = Math.min(box[0], lon);
    box[1] = Math.min(box[1], lat);
    box[2] = Math.max(box[2], lon);
    box[3] = Math.max(box[3], lat);
    return lon;
  };
  // along each edge in turn; a jump of more than half the world between
  // neighbouring points is the antimeridian
  let roundTheWorld = false;
  const N = 2000;
  for (const [x0, y0, x1, y1] of [
    [west, south, east, south],
    [east, south, east, north],
    [east, north, west, north],
    [west, north, west, south]
  ]) {
    let previous;
    for (let i = 0; i <= N; i++) {
      const lon = add(x0 + ((x1 - x0) * i) / N, y0 + ((y1 - y0) * i) / N);
      if (previous !== undefined && Math.abs(lon - previous) > 180) {
        roundTheWorld = true;
      }
      previous = lon;
    }
  }
  // the point of each edge nearest the pole, where its latitude peaks
  const [px, py] = lcc.forward([-95, 90]);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  add(clamp(px, west, east), south);
  add(clamp(px, west, east), north);
  add(west, clamp(py, south, north));
  add(east, clamp(py, south, north));
  if (px >= west && px <= east && py >= south && py <= north) {
    box[3] = 90;
    roundTheWorld = true;
  }
  if (roundTheWorld) [box[0], box[2]] = [-180, 180];
  return box;
}

// Four corner inputs named `${p}x0` (left), `${p}y0` (bottom), `${p}x1`
// (right), `${p}y1` (top), with the given units and axes.
const corners = (p, units, [h, v], rel = '') =>
  [
    [`${p}x0`, 'top-left', h],
    [`${p}y0`, 'bottom-left', v],
    [`${p}x1`, 'top-right', h],
    [`${p}y1`, 'top-left', v]
  ]
    .map(
      ([name, position, axis]) =>
        `<map-input name="${name}" type="location" units="${units}" axis="${axis}" position="${position}"${rel}></map-input>`
    )
    .join('');
const bbox = (p) => `{${p}x0},{${p}y0},{${p}x1},{${p}y1}`;

// A 600x400 viewer in `projection` at `view`, holding `layers`.
async function load(page, projection, { lat, lon, zoom }, layers) {
  await page.goto('empty.html', { waitUntil: 'networkidle' });
  await page.setContent(
    `<!doctype html>
    <html>
    <head>
      <meta charset="UTF-8">
      <script type="module" src="mapml.js"></script>
    </head>
    <body>
      <mapml-viewer projection="${projection}" lat="${lat}" lon="${lon}" zoom="${zoom}" width="600" height="400">
        ${layers}
      </mapml-viewer>
    </body>
    </html>`,
    { waitUntil: 'networkidle' }
  );
  await page.waitForLoadState('load');
  await page.locator('mapml-viewer').evaluate((v) => v.whenLayersReady());
}

// Answer every request for gcrs/<kind>, recording its PCRS and GCRS boxes
// (and the query's tile boxes) as numbers.
async function answer(page) {
  const sent = { image: [], features: [], tile: [], query: [] };
  await page.route('**/gcrs/**', (route) => {
    const url = new URL(route.request().url());
    const kind = url.pathname.split('/').pop().split('.')[0];
    const box = (name) => url.searchParams.get(name)?.split(',').map(Number);
    sent[kind].push({
      pcrs: box('PCRS'),
      gcrs: box('GCRS'),
      tilePcrs: box('TPCRS'),
      tileGcrs: box('TGCRS')
    });
    if (kind === 'features') {
      return route.fulfill({ contentType: 'text/mapml', body: MAPML });
    }
    if (kind === 'query') {
      return route.fulfill({ contentType: 'text/html', body: '<p>q</p>' });
    }
    return route.fulfill({ contentType: 'image/png', body: PNG });
  });
  return sent;
}

const expectCovering = (projection, pcrs, gcrs) => {
  const expected = coveringBox(projection, pcrs);
  // OSMTILE and WGS84 are exact; CBMTILE goes through proj4 here and there
  const digits = projection === 'CBMTILE' ? 4 : 6;
  expected.forEach((value, i) => expect(gcrs[i]).toBeCloseTo(value, digits));
};

const VIEW_LAYERS = (units) => `
  <map-layer label="Image" checked>
    <map-extent units="${units}" checked>
      <map-input name="w" type="width"></map-input>
      <map-input name="h" type="height"></map-input>
      ${corners('p', 'pcrs', ['easting', 'northing'])}
      ${corners('g', 'gcrs', ['longitude', 'latitude'])}
      <map-link rel="image" tref="gcrs/image.png?W={w}&amp;H={h}&amp;PCRS=${bbox('p')}&amp;GCRS=${bbox('g')}"></map-link>
    </map-extent>
  </map-layer>
  <map-layer label="Features" checked>
    <map-extent units="${units}" checked>
      <map-input name="z" type="zoom" min="0" max="18"></map-input>
      ${corners('p', 'pcrs', ['easting', 'northing'])}
      ${corners('g', 'gcrs', ['longitude', 'latitude'])}
      <map-link rel="features" tref="gcrs/features.mapml?Z={z}&amp;PCRS=${bbox('p')}&amp;GCRS=${bbox('g')}"></map-link>
    </map-extent>
  </map-layer>
  <map-layer label="Tiles" checked>
    <map-extent units="${units}" checked>
      ${corners('p', 'tilematrix', ['easting', 'northing'])}
      ${corners('g', 'tilematrix', ['longitude', 'latitude'])}
      <map-link rel="tile" tref="gcrs/tile.png?PCRS=${bbox('p')}&amp;GCRS=${bbox('g')}"></map-link>
    </map-extent>
  </map-layer>`;

const QUERY_LAYER = (units) => `
  <map-layer label="Query" checked>
    <map-extent units="${units}" checked>
      ${corners('p', 'pcrs', ['easting', 'northing'])}
      ${corners('g', 'gcrs', ['longitude', 'latitude'])}
      ${corners('tp', 'tilematrix', ['easting', 'northing'], ' rel="tile"')}
      ${corners('tg', 'tilematrix', ['longitude', 'latitude'], ' rel="tile"')}
      <map-link rel="query" tref="gcrs/query.html?PCRS=${bbox('p')}&amp;GCRS=${bbox('g')}&amp;TPCRS=${bbox('tp')}&amp;TGCRS=${bbox('tg')}"></map-link>
    </map-extent>
  </map-layer>`;

const PROJECTIONS = {
  OSMTILE: { lat: 45, lon: -90, zoom: 3 },
  CBMTILE: { lat: 60, lon: -90, zoom: 3 },
  WGS84: { lat: 30, lon: -90, zoom: 3 }
};

for (const [projection, view] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Location inputs in ${projection}`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test("Longitude and latitude edges are the gcrs box covering the view's or the tile's", async ({
        page
      }) => {
        const sent = await answer(page);
        await load(page, projection, view, VIEW_LAYERS(projection));
        await expect.poll(() => sent.image.length).toBeGreaterThan(0);
        await expect.poll(() => sent.features.length).toBeGreaterThan(0);
        await expect.poll(() => sent.tile.length).toBeGreaterThan(0);
        for (const kind of ['image', 'features', 'tile']) {
          for (const { pcrs, gcrs } of sent[kind]) {
            expectCovering(projection, pcrs, gcrs);
          }
        }
        // the edges are degrees, not the pcrs sent with them
        if (projection !== 'WGS84') {
          const { pcrs, gcrs } = sent.image[0];
          expect(Math.abs(gcrs[0])).toBeLessThan(180);
          expect(gcrs[0]).not.toBeCloseTo(pcrs[0], 0);
        }
      });

      test("A query's longitude and latitude edges are the gcrs boxes of its map and tile boxes", async ({
        page
      }) => {
        const sent = await answer(page);
        await load(page, projection, view, QUERY_LAYER(projection));
        await page.locator('mapml-viewer').click({ position: { x: 150, y: 300 } });
        await expect.poll(() => sent.query.length).toBe(1);
        const [{ pcrs, gcrs, tilePcrs, tileGcrs }] = sent.query;
        expectCovering(projection, pcrs, gcrs);
        expectCovering(projection, tilePcrs, tileGcrs);
      });
    }
  );
}

test.describe('Location inputs off the earth', () => {
  test('In WGS84 the gcrs edges of a view bigger than the earth are its degrees', async ({
    page
  }) => {
    requires(test, 'WGS84');
    const sent = await answer(page);
    await load(page, 'WGS84', { lat: 0, lon: 0, zoom: 0 }, VIEW_LAYERS('WGS84'));
    await expect.poll(() => sent.image.length).toBeGreaterThan(0);
    await expect.poll(() => sent.features.length).toBeGreaterThan(0);
    // 300px and 200px either side of the centre, at 0.703125 per pixel: as
    // the image is drawn over the view, it is asked for in the same box
    for (const kind of ['image', 'features']) {
      for (const { gcrs } of sent[kind]) {
        [-210.9375, -140.625, 210.9375, 140.625].forEach((value, i) =>
          expect(gcrs[i]).toBeCloseTo(value, 6)
        );
      }
    }
  });

  test('In CBMTILE a view holding the north pole has every longitude, up to 90', async ({
    page
  }) => {
    requires(test, 'CBMTILE');
    const sent = await answer(page);
    await load(page, 'CBMTILE', { lat: 85, lon: -95, zoom: 3 }, VIEW_LAYERS('CBMTILE'));
    await expect.poll(() => sent.image.length).toBeGreaterThan(0);
    for (const { pcrs, gcrs } of sent.image) {
      expect([gcrs[0], gcrs[2], gcrs[3]]).toEqual([-180, 180, 90]);
      expectCovering('CBMTILE', pcrs, gcrs);
    }
  });
});

test.describe('Location inputs in degrees bound a tile link', { tag: '@OSMTILE' }, () => {
  test('A tile link fetches only the tiles its longitude and latitude min and max reach', async ({
    page
  }) => {
    const sent = await answer(page);
    const bounded = ['longitude', 'latitude']
      .map((axis, i) => {
        const [min, max] = i ? [30, 50] : [-100, -80];
        return [
          [`g${i ? 'y' : 'x'}0`, i ? 'bottom-left' : 'top-left'],
          [`g${i ? 'y' : 'x'}1`, i ? 'top-left' : 'top-right']
        ]
          .map(
            ([name, position]) =>
              `<map-input name="${name}" type="location" units="tilematrix" axis="${axis}" position="${position}" min="${min}" max="${max}"></map-input>`
          )
          .join('');
      })
      .join('');
    await load(
      page,
      'OSMTILE',
      { lat: 45, lon: -90, zoom: 3 },
      `<map-layer label="Bounded tiles" checked>
        <map-extent units="OSMTILE" checked>
          ${bounded}
          <map-link rel="tile" tref="gcrs/tile.png?GCRS=${bbox('g')}"></map-link>
        </map-extent>
      </map-layer>`
    );
    await expect.poll(() => sent.tile.length).toBeGreaterThan(0);
    const box = [-100, 30, -80, 50];
    for (const { gcrs } of sent.tile) {
      // in degrees
      expect(Math.max(Math.abs(gcrs[0]), Math.abs(gcrs[2]))).toBeLessThanOrEqual(180);
      expect(Math.max(Math.abs(gcrs[1]), Math.abs(gcrs[3]))).toBeLessThanOrEqual(90);
      // each tile reaches into the box
      expect(gcrs[0] < box[2] && gcrs[2] > box[0]).toBe(true);
      expect(gcrs[1] < box[3] && gcrs[3] > box[1]).toBe(true);
    }
    // and together they cover it
    for (const [lon, lat] of [
      [box[0], box[1]],
      [box[0], box[3]],
      [box[2], box[1]],
      [box[2], box[3]]
    ]) {
      expect(
        sent.tile.some(
          ({ gcrs }) =>
            gcrs[0] <= lon && lon <= gcrs[2] && gcrs[1] <= lat && lat <= gcrs[3]
        )
      ).toBe(true);
    }
  });
});
