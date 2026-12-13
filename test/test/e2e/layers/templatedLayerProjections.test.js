// New for all implementations (mapml-test docs/PLAN.md), from MapML-MapLibre
// tests/projection-layers.spec.ts (port tests, batch 7): every kind of
// templated link, in each built-in projection (D3), asks for what MapML.js
// asks for, read from the viewer's own extent and tile matrix, and draws its
// features where their coordinates say.
//
// templatedLayerProjections{OSMTILE,CBMTILE,WGS84,APSTILE}.html are the same
// 640x480 viewer in each projection, with one layer per kind of link: z/x/y
// tiles, tiles by box, an image, text/mapml tiles, features and a query. The
// tiles and the image are images/toporama_en.jpg, the same picture whatever
// the query (D8); the spec answers the /projections/ documents: each
// text/mapml tile a cyan square in the middle of its tile (in tilematrix
// coordinates), the features link a magenta box over the middle 40% of the
// box it was asked for (in pcrs), the query some HTML. The CBMTILE map starts
// at zoom 2, so zooming in reaches 3, which MapML-MapLibre draws at the same
// MapLibre zoom as 2 (and once kept drawing 2's tiles for).
//
// Also, from MapML-MapLibre tests/projection-viewer.spec.ts: the viewer
// draws in each projection without a warning, its extent is its view (in
// WGS84, whose pcrs equals its gcrs on the earth, in degrees: beyond it see
// docs/CONTRACT.md "WGS84 extents" and mapml-viewer/wgs84Extent).
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import {
  boxOfColour,
  pixelsOfColour,
  settledMapPixels,
  trackRequests
} from '../../helpers/render.js';
import { open } from './general/open.js';

const PROJECTIONS = ['OSMTILE', 'CBMTILE', 'WGS84', 'APSTILE'];
const VIEWER = '[data-testid="viewer"]';
const WIDTH = 640;
const HEIGHT = 480;
// The middle of the map captured, clear of the controls, and its top left.
const SIZE = 400;
const ORIGIN = [(WIDTH - SIZE) / 2, (HEIGHT - SIZE) / 2];
const MAGENTA = [255, 0, 255];
const CYAN = [0, 255, 255];
// How far (px) a drawn edge may be from where its coordinates put it.
const EDGE = 3;

const style = (cls, colour) =>
  `<map-style>.${cls} { fill: ${colour}; fill-opacity: 1; stroke: ${colour}; stroke-opacity: 1; }</map-style>`;
const polygon = (cs, [w, s, e, n]) =>
  `<map-geometry cs="${cs}"><map-polygon><map-coordinates>${w} ${s} ${e} ${s} ${e} ${n} ${w} ${n} ${w} ${s}</map-coordinates></map-polygon></map-geometry>`;

// Answer the fixture's /projections/ documents.
async function serve(page) {
  await page.route('**/projections/**', (route) => {
    const url = new URL(route.request().url());
    const [, , kind, ...path] = url.pathname.split('/');
    if (kind === 'mapml') {
      // the middle quarter of tile col/row, in tilematrix coordinates
      // (rows grow downwards)
      const [zoom, col, row] = path.map((v) => parseInt(v, 10));
      const box = [col + 0.375, row + 0.625, col + 0.625, row + 0.375];
      return route.fulfill({
        contentType: 'text/mapml',
        body: `<mapml- xmlns="http://www.w3.org/1999/xhtml"><map-head>${style('tile', '#00ffff')}</map-head><map-body>
          <map-feature class="tile" zoom="${zoom}">${polygon('tilematrix', box)}</map-feature>
          </map-body></mapml->`
      });
    }
    if (kind === 'features') {
      const [w, s, e, n] = url.searchParams.get('BBOX').split(',').map(Number);
      const [dx, dy] = [(e - w) * 0.3, (n - s) * 0.3];
      return route.fulfill({
        contentType: 'text/mapml',
        body: `<mapml- xmlns="http://www.w3.org/1999/xhtml"><map-head>
          <map-meta name="cs" content="pcrs"></map-meta>${style('view', '#ff00ff')}</map-head><map-body>
          <map-feature class="view">${polygon('pcrs', [w + dx, s + dy, e - dx, n - dy])}</map-feature>
          </map-body></mapml->`
      });
    }
    return route.fulfill({
      contentType: 'text/html',
      body: '<p>queried</p>'
    });
  });
}

const viewer = (page) => page.locator(VIEWER);
const layer = (page, label) =>
  viewer(page).locator(`map-layer[label="${label}"]`);

// The tile matrix at `zoom` (by default the map's), from the viewer's
// extent: a tile's size and the matrix's origin in pcrs, the size of a pixel
// at the map's zoom, the view's pcrs box, and the tiles of the view.
const tileMatrix = (page, zoom) =>
  viewer(page).evaluate((v, z) => {
    const zoom = z ?? +v.zoom;
    const { topLeft: tl, bottomRight: br } = v.extent;
    const [tlm, brm] = [tl.tilematrix[zoom], br.tilematrix[zoom]];
    const width =
      (br.pcrs.horizontal - tl.pcrs.horizontal) /
      (brm.horizontal - tlm.horizontal);
    const height =
      (tl.pcrs.vertical - br.pcrs.vertical) / (brm.vertical - tlm.vertical);
    const inView = [];
    for (
      let row = Math.max(0, Math.floor(tlm.vertical));
      row < brm.vertical;
      row++
    ) {
      for (
        let col = Math.max(0, Math.floor(tlm.horizontal));
        col < brm.horizontal;
        col++
      ) {
        inView.push(`${col}/${row}`);
      }
    }
    return {
      zoom,
      width,
      height,
      x: tl.pcrs.horizontal - tlm.horizontal * width,
      y: tl.pcrs.vertical + tlm.vertical * height,
      pixel: (br.pcrs.horizontal - tl.pcrs.horizontal) / v.clientWidth,
      view: [
        tl.pcrs.horizontal,
        br.pcrs.vertical,
        br.pcrs.horizontal,
        tl.pcrs.vertical
      ],
      inView
    };
  }, zoom);

// `requests` came to include every tile of the view, at its zoom; `tileOf`
// reads a request's [zoom, 'col/row'].
async function expectTilesOfView(page, requests, tileOf, zoom) {
  const matrix = await tileMatrix(page, zoom);
  await expect
    .poll(() => {
      const fetched = new Set(
        requests.urls
          .map(tileOf)
          .filter(([z]) => z === matrix.zoom)
          .map(([, tile]) => tile)
      );
      return matrix.inView.filter((t) => !fetched.has(t));
    }, 'the tiles in view not fetched')
    .toEqual([]);
  expect(requests.failed).toEqual([]);
  return matrix;
}

const zxyTile = (url) => {
  const [z, x, y] = new URL(url).searchParams.get('zxy').split('/');
  return [+z, `${x}/${y}`];
};
const mapmlTile = (url) => {
  const [z, col, row] = new URL(url).pathname
    .split('/')
    .slice(-3)
    .map((v) => parseInt(v, 10));
  return [z, `${col}/${row}`];
};

// A request's BBOX, as numbers.
const bbox = (url) =>
  new URL(url).searchParams.get('BBOX').split(',').map(Number);

// A tile box request's [zoom, 'col/row'], once its BBOX is checked to be
// one whole tile of `matrix` (when it is of `matrix`'s zoom).
const boxTile = (matrix) => (url) => {
  const zoom = +new URL(url).searchParams.get('z');
  if (zoom !== matrix.zoom) return [zoom, null];
  const [xmin, ymin, xmax, ymax] = bbox(url);
  const col = (xmin - matrix.x) / matrix.width;
  const row = (matrix.y - ymax) / matrix.height;
  for (const [what, value] of [
    ['column', col - Math.round(col)],
    ['row', row - Math.round(row)],
    ['width', (xmax - xmin) / matrix.width - 1],
    ['height', (ymax - ymin) / matrix.height - 1]
  ]) {
    expect(
      Math.abs(value),
      `BBOX ${xmin},${ymin},${xmax},${ymax}: the ${what} of a tile at zoom ${zoom}`
    ).toBeLessThan(1e-6);
  }
  return [zoom, `${Math.round(col)}/${Math.round(row)}`];
};

// `box` is `view` to within a pixel.
function expectView(box, { view, pixel }) {
  box.forEach((value, i) =>
    expect(
      Math.abs(value - view[i]),
      `BBOX ${box} is the view's ${view} to within a pixel`
    ).toBeLessThanOrEqual(pixel)
  );
}

for (const projection of PROJECTIONS) {
  test.describe(
    `Templated layers in ${projection}`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      let zxy, boxes, image, documents, features, queries, warnings;
      test.beforeEach(async ({ page }) => {
        warnings = [];
        page.on('console', (m) => {
          // not Chromium's notes about its WebGL driver
          if (
            ['warning', 'error'].includes(m.type()) &&
            !m.text().includes('GL Driver Message')
          )
            warnings.push(m.text());
        });
        page.on('pageerror', (e) => warnings.push(e.message));
        zxy = trackRequests(page, /toporama_en\.jpg\?zxy=/);
        boxes = trackRequests(page, /toporama_en\.jpg\?z=/);
        image = trackRequests(page, /toporama_en\.jpg\?image=/);
        documents = trackRequests(page, /\/projections\/mapml\//);
        features = trackRequests(page, /\/projections\/features\?/);
        queries = trackRequests(page, /\/projections\/query\?/);
        await serve(page);
        await open(page, `templatedLayerProjections${projection}.html`);
      });

      test('The viewer draws in its projection, its extent its view', async ({
        page
      }) => {
        const matrix = await tileMatrix(page);
        const state = await viewer(page).evaluate((v) => ({
          projection: v.projection,
          zoom: v.zoom,
          extent: v.extent
        }));
        expect(state.projection).toBe(projection);
        expect(state.extent.projection).toBe(projection);
        expect(+state.zoom).toBe(matrix.zoom);
        // a tile is 256 pixels
        expect(matrix.width / matrix.pixel).toBeCloseTo(256, 6);
        const [w, s, e, n] = matrix.view;
        expect((e - w) / matrix.pixel).toBeCloseTo(WIDTH, 6);
        expect((n - s) / matrix.pixel).toBeCloseTo(HEIGHT, 6);
        if (projection === 'WGS84') {
          const { topLeft: tl, bottomRight: br } = state.extent;
          for (const [corner, axis] of [
            [tl, 'horizontal'],
            [tl, 'vertical'],
            [br, 'horizontal'],
            [br, 'vertical']
          ]) {
            expect(corner.gcrs[axis]).toBeCloseTo(corner.pcrs[axis], 9);
          }
        }
        await expectTilesOfView(page, zxy, zxyTile);
        expect(warnings).toEqual([]);
      });

      test("z/x/y tiles are the view's tiles, at the map's zoom", async ({
        page
      }) => {
        const { zoom } = await expectTilesOfView(page, zxy, zxyTile);
        expect(new Set(zxy.urls.map((u) => zxyTile(u)[0]))).toEqual(
          new Set([zoom])
        );
      });

      test("Tile boxes are the boxes of the view's tiles", async ({ page }) => {
        await expectTilesOfView(page, boxes, boxTile(await tileMatrix(page)));
      });

      test("The image is the view's, at the map's size", async ({ page }) => {
        const matrix = await tileMatrix(page);
        await expect.poll(() => image.urls.length).toBeGreaterThan(0);
        const params = new URL(image.urls.at(-1)).searchParams;
        expect(+params.get('WIDTH')).toBe(WIDTH);
        expect(+params.get('HEIGHT')).toBe(HEIGHT);
        expectView(bbox(image.urls.at(-1)), matrix);
      });

      test('Features are fetched for the view, and drawn where they are', async ({
        page
      }) => {
        const matrix = await tileMatrix(page);
        await expect.poll(() => features.urls.length).toBeGreaterThan(0);
        expectView(bbox(features.urls.at(-1)), matrix);
        // the middle 40% of the map
        const expected = [
          [0.3 * WIDTH - ORIGIN[0], 0.7 * WIDTH - ORIGIN[0] - 1],
          [0.3 * HEIGHT - ORIGIN[1], 0.7 * HEIGHT - ORIGIN[1] - 1]
        ];
        await expect
          .poll(
            async () => {
              const box = await boxOfColour(
                page,
                await settledMapPixels(page, VIEWER, SIZE),
                MAGENTA,
                8
              );
              return (
                box?.every(([from, to], axis) =>
                  [from - expected[axis][0], to - expected[axis][1]].every(
                    (d) => Math.abs(d) <= EDGE
                  )
                ) ?? false
              );
            },
            `the features' box is ${JSON.stringify(expected)} of the capture`
          )
          .toBe(true);
      });

      test("text/mapml tiles are the view's tiles, their features in them", async ({
        page
      }) => {
        const matrix = await expectTilesOfView(page, documents, mapmlTile);
        expect(new Set(documents.urls.map((u) => mapmlTile(u)[0]))).toEqual(
          new Set([matrix.zoom])
        );
        // the features' box would cover the middle of the map
        await layer(page, 'Features').evaluate((l) => (l.checked = false));
        // where each tile's square is, in the capture: the middle quarter of
        // the tile
        const [left, , , top] = matrix.view;
        const squares = documents.urls.map((url) => {
          const [col, row] = mapmlTile(url)[1].split('/').map(Number);
          const x = (matrix.x + col * matrix.width - left) / matrix.pixel;
          const y = (top - (matrix.y - row * matrix.height)) / matrix.pixel;
          return [
            x + 96 - ORIGIN[0],
            x + 160 - ORIGIN[0],
            y + 96 - ORIGIN[1],
            y + 160 - ORIGIN[1]
          ];
        });
        let cyan;
        await expect
          .poll(async () => {
            cyan = await pixelsOfColour(
              page,
              await settledMapPixels(page, VIEWER, SIZE),
              CYAN,
              8
            );
            return cyan.length;
          })
          .toBeGreaterThan(1000);
        const misplaced = cyan.filter(
          ([x, y]) =>
            !squares.some(
              ([l, r, t, b]) =>
                x >= l - EDGE && x < r + EDGE && y >= t - EDGE && y < b + EDGE
            )
        );
        expect(
          misplaced.slice(0, 10),
          'cyan outside every tile square'
        ).toEqual([]);
      });

      // CONTRACT.md "Queries": a box the map's size and resolution, in which
      // (I, J) is the click (MapML.js centres it on the click).
      test('A query sends a box of the map, in which I and J are the click', async ({
        page
      }) => {
        const { view, pixel } = await tileMatrix(page);
        // nothing drawn under the click but tiles and the image
        for (const label of ['Features', 'MapML tiles']) {
          await layer(page, label).evaluate((l) => (l.checked = false));
        }
        const at = await viewer(page).evaluate((v) => {
          const r = v.getBoundingClientRect();
          return { x: r.left + v.clientLeft, y: r.top + v.clientTop };
        });
        const click = [100, 80];
        await page.mouse.click(at.x + click[0], at.y + click[1]);
        await expect.poll(() => queries.urls.length).toBeGreaterThan(0);
        const params = new URL(queries.urls.at(-1)).searchParams;
        expect(+params.get('WIDTH')).toBe(WIDTH);
        expect(+params.get('HEIGHT')).toBe(HEIGHT);
        const [w, s, e, n] = bbox(queries.urls.at(-1));
        expect((e - w) / pixel).toBeCloseTo(WIDTH, 3);
        expect((n - s) / pixel).toBeCloseTo(HEIGHT, 3);
        // where the box puts (I, J) is where the map was clicked
        const clicked = [
          view[0] + click[0] * pixel,
          view[3] - click[1] * pixel
        ];
        const queried = [
          w + +params.get('I') * pixel,
          n - +params.get('J') * pixel
        ];
        for (const axis of [0, 1]) {
          expect(
            Math.abs(queried[axis] - clicked[axis]) / pixel,
            'pixels between the click and (I, J)'
          ).toBeLessThanOrEqual(1);
        }
      });

      test("A feature's zoomTo() shows its box at the deepest zoom it fits", async ({
        page
      }) => {
        const start = (await tileMatrix(page)).zoom;
        const link = layer(page, 'Features').locator('map-link');
        await expect
          .poll(() =>
            link.evaluate(
              (l) => l.shadowRoot?.querySelectorAll('map-feature').length ?? 0
            )
          )
          .toBe(1);
        const box = await link.evaluate((l) => {
          const feature = l.shadowRoot.querySelector('map-feature');
          const { topLeft: tl, bottomRight: br } = feature.extent;
          feature.zoomTo();
          return [
            tl.pcrs.horizontal,
            br.pcrs.vertical,
            br.pcrs.horizontal,
            tl.pcrs.vertical
          ];
        });
        // 40% of the view, in each direction, fits at the next zoom but
        // not the one after
        await expect(viewer(page)).toHaveAttribute('zoom', `${start + 1}`);
        const { view, pixel } = await tileMatrix(page);
        expect(view[0]).toBeLessThanOrEqual(box[0] + pixel);
        expect(view[1]).toBeLessThanOrEqual(box[1] + pixel);
        expect(view[2]).toBeGreaterThanOrEqual(box[2] - pixel);
        expect(view[3]).toBeGreaterThanOrEqual(box[3] - pixel);
      });

      test("Zoomed in a level, the tiles are the new level's", async ({
        page
      }) => {
        const { zoom } = await expectTilesOfView(page, zxy, zxyTile);
        for (const requests of [zxy, boxes, documents]) requests.clear();
        await viewer(page).evaluate((v) =>
          v.zoomTo(+v.lat, +v.lon, +v.zoom + 1)
        );
        await expect(viewer(page)).toHaveAttribute('zoom', `${zoom + 1}`);
        await expectTilesOfView(page, zxy, zxyTile, zoom + 1);
        await expectTilesOfView(page, documents, mapmlTile, zoom + 1);
        await expectTilesOfView(
          page,
          boxes,
          boxTile(await tileMatrix(page)),
          zoom + 1
        );
      });
    }
  );
}
