// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/templatedTileLayer.test.js.
//
// templatedTileLayer.html is a 900x400 WGS84 <map is="web-map"> at zoom 1
// with "Inline Templated Tile", a <map-link rel="tile" type="text/mapml">
// whose tiles are MapML documents of countries
// (data/wgs84/{zoom}/r{row}_c{col}.mapml), "Static MapML with tiles" and
// "Templated Tile Layer for Zoom", a CBMTILE tile link with no zoom input
// (MapML.js issue 669), so disabled in this map.
//
// Upstream ran the shared isVisible, zoomLimit and extentProperty suites,
// then, in one persistent context, counted the <svg>s in Leaflet's
// `.mapml-extentlayer-container` (8: one per tile in view) and counted the
// overlays of Leaflet's layer control (3). The first two shared suites were
// left out here until they no longer clicked Leaflet's zoom buttons; they
// run again. Each test now loads the page itself (D4). The tiles are judged
// by what is fetched, exactly the eight documents of zoom 1 (four columns,
// two rows), and (D5) by the layer drawing on the map; the layers by the
// layer control's groups, by name. The WGS84 fixture's data is WGS84's, so
// those tests stay in WGS84 (D3).
//
// Added, for issue 669's link in its own projection,
// templatedTileLayerCBMTILE.html and templatedTileLayerOSMTILE.html (D3):
// the link with no zoom input, alone, its `tref` a WMS GetMap of
// images/toporama_en.jpg, which serves the same picture whatever the BBOX.
// It fetches every tile in view, at the map's zoom, each request's BBOX
// that tile's box, and draws them, also after zooming in
// (docs/CONTRACT.md, "Tile zooms"). A second, unchecked layer has the same
// inputs on a text/mapml link, whose documents are asked for in the same way. From
// MapML-MapLibre tests/wms-tile.spec.ts (per-tile BBOX, new BBOXes after a
// move) and MapML-OpenLayers test/templated-tiles-bbox.test.js (BBOX corners
// resolved, distinct for distinct tiles). Added with the port tests, batch 6,
// from the latter: the link's <map-select name="time"> fills the TIME of
// every tile's request, and choosing another option in the layer control
// fetches the tiles of the view again with it (docs/CONTRACT.md, "Select
// elements").
//
// Added with the port tests, batch 9, from MapML-OpenLayers
// test/meta.test.js, on templatedTileLayerBounds.html (OSMTILE): an image
// tile link bounded by its location inputs fetches only the tiles they span,
// and draws them whole (CONTRACT.md "Tile zooms"); a whole-world link draws
// across the antimeridian.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { move } from '../../helpers/featureIndex.js';
import {
  boxOfDifference,
  countDifferingPixels,
  settledMapPixels,
  trackRequests
} from '../../helpers/render.js';
import { openSelect } from '../../helpers/viewer.js';
import { open, viewer } from './general/open.js';

import isVisible from './general/isVisible.js';
import zoomLimit from './general/zoomLimit.js';
import extentProperty from './general/extentProperty.js';

// The inline layer's row input allows two rows at zoom 0, where WGS84 has
// one, so its pcrs box reaches 360 degrees south of the north pole. Its gcrs
// box is the part of that on the earth (CONTRACT.md "WGS84 extents"; upstream
// expected -270 for both).
let expectedPCRS = {
    topLeft: {
      horizontal: -180,
      vertical: 90
    },
    bottomRight: {
      horizontal: 180,
      vertical: -270
    }
  },
  expectedGCRS = {
    topLeft: {
      horizontal: -180,
      vertical: 90
    },
    bottomRight: {
      horizontal: 180,
      vertical: -90
    }
  };

// The middle of the map, clear of the controls.
const SIZE = 200;
// MapML-MapLibre's GPU compositing can be a level off between captures.
const TOLERANCE = 2;

// How many pixels of the middle of the map a layer (by default the first)
// draws: hiding it changes them.
async function drawn(page, index = 0) {
  const layer = viewer(page).locator(':scope > map-layer').nth(index);
  const shown = await settledMapPixels(page, undefined, SIZE);
  await layer.evaluate((l) => (l.checked = false));
  const hidden = await settledMapPixels(page, undefined, SIZE);
  await layer.evaluate((l) => (l.checked = true));
  return countDifferingPixels(page, shown, hidden, TOLERANCE);
}

const TILE_DOCUMENT = /\/data\/wgs84\/(\d+)\/r(\d+)_c(\d+)\.mapml$/;

// Upstream's fixture is a <map is="web-map">; its tests run again on a
// <mapml-viewer> counterpart, since the layer isn't the viewer element's own
// (D3).
const FILES = {
  'web-map': 'templatedTileLayer.html',
  'mapml-viewer': 'templatedTileLayerMapmlViewer.html'
};

for (const [is, file] of Object.entries(FILES)) {
  test.describe(
    `Playwright mapMLTemplatedTile Layer Tests (${is})`,
    { tag: ['@WGS84', `@${is}`] },
    () => {
      requires(test, 'WGS84', ...viewerNeeds(is));

      isVisible.test(file, 2, 2);
      zoomLimit.test(file, 1, 0);
      extentProperty.test(file, expectedPCRS, expectedGCRS);

      test.describe('General Tests ', () => {
        test('Tiles load in on default map zoom level', async ({ page }) => {
          const requests = trackRequests(page, TILE_DOCUMENT);
          const external = trackRequests(page, /datacube\.services\.geo\.ca/);
          await open(page, file);
          await expect(viewer(page)).toHaveAttribute('zoom', '1');
          // # of tiles = 8
          const expected = [];
          for (const row of [0, 1]) {
            for (const col of [0, 1, 2, 3]) expected.push(`1/${row}/${col}`);
          }
          const fetched = () =>
            [
              ...new Set(
                requests.urls.map((url) => {
                  const [, zoom, row, col] = url.match(TILE_DOCUMENT);
                  return `${zoom}/${row}/${col}`;
                })
              )
            ].sort();
          await expect.poll(fetched).toEqual(expected.sort());
          expect(await drawn(page)).toBeGreaterThan(1000);
          expect(fetched()).toEqual(expected);
          expect(requests.failed).toEqual([]);
          // The CBMTILE layer is disabled in this WGS84 map: it fetches nothing.
          expect(external.urls).toEqual([]);
        });

        test('Templated tile layer works without <map-input> for zoom level', async ({
          page
        }) => {
          // tests fix for https://github.com/Maps4HTML/MapML.js/issues/669
          await open(page, file);
          const layerControl = viewer(page).getByTestId('layer-control');
          await layerControl.hover();
          for (const label of [
            'Inline Templated Tile',
            'Static MapML with tiles',
            'Templated Tile Layer for Zoom'
          ]) {
            await expect(
              layerControl
                .getByRole('group', { name: label, exact: true })
                .getByRole('checkbox', { name: label, exact: true })
            ).toBeChecked();
          }
          await expect(
            layerControl.getByRole('checkbox', { checked: true })
          ).toHaveCount(3);
        });
      });
    }
  );
}

const TILE_IMAGE = /\/images\/toporama_en\.jpg\?/;
const BOX_DOCUMENT = /\/tiles\/box-tile\.mapml\?/;
const PROJECTIONS = {
  CBMTILE: { file: 'templatedTileLayerCBMTILE.html', crs: 'EPSG:3978' },
  OSMTILE: { file: 'templatedTileLayerOSMTILE.html', crs: 'EPSG:3857' }
};

// The tile matrix at the map's zoom, from the map's extent: a tile's size and
// the matrix's origin in pcrs, and the tiles of the view.
const tileMatrix = (page) =>
  viewer(page).evaluate((v) => {
    const zoom = +v.zoom;
    const { topLeft: tl, bottomRight: br } = v.extent;
    const [tlm, brm] = [tl.tilematrix[zoom], br.tilematrix[zoom]];
    const width =
      (br.pcrs.horizontal - tl.pcrs.horizontal) /
      (brm.horizontal - tlm.horizontal);
    const height =
      (tl.pcrs.vertical - br.pcrs.vertical) / (brm.vertical - tlm.vertical);
    const inView = [];
    for (let row = Math.floor(tlm.vertical); row < brm.vertical; row++) {
      for (let col = Math.floor(tlm.horizontal); col < brm.horizontal; col++) {
        inView.push(`${col}/${row}`);
      }
    }
    return {
      zoom,
      width,
      height,
      x: tl.pcrs.horizontal - tlm.horizontal * width,
      y: tl.pcrs.vertical + tlm.vertical * height,
      inView
    };
  });

// Each request of `requests` is of one whole tile at the map's zoom, its
// BBOX that tile's box, and together they include every tile in view.
async function expectTilesOfView(page, requests, crs) {
  const matrix = await tileMatrix(page);
  const tileOf = (url) => {
    const params = new URL(url).searchParams;
    expect(params.get('CRS')).toBe(crs);
    expect(params.get('WIDTH')).toBe('256');
    const [xmin, ymin, xmax, ymax] = params.get('BBOX').split(',').map(Number);
    const col = (xmin - matrix.x) / matrix.width;
    const row = (matrix.y - ymax) / matrix.height;
    const tile = `${Math.round(col)}/${Math.round(row)}`;
    for (const [what, value] of [
      ['column', col - Math.round(col)],
      ['row', row - Math.round(row)],
      ['width', (xmax - xmin) / matrix.width - 1],
      ['height', (ymax - ymin) / matrix.height - 1]
    ]) {
      expect(
        Math.abs(value),
        `BBOX ${xmin},${ymin},${xmax},${ymax}: the ${what} of tile ${tile} at zoom ${matrix.zoom}`
      ).toBeLessThan(1e-6);
    }
    return tile;
  };
  await expect
    .poll(() => {
      const fetched = new Set(requests.urls.map(tileOf));
      return matrix.inView.filter((t) => !fetched.has(t));
    }, 'the tiles in view not fetched')
    .toEqual([]);
  expect(requests.failed).toEqual([]);
}

for (const [projection, { file, crs }] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Templated tile layer without a zoom input (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      let requests, documents;
      test.beforeEach(async ({ page }) => {
        requests = trackRequests(page, TILE_IMAGE);
        // from the start: MapML-OpenLayers fetches the documents of the
        // unchecked text/mapml layer as soon as it connects
        documents = trackRequests(page, BOX_DOCUMENT);
        await open(page, file);
      });

      test("Fetches each tile in view, the tile's box in its BBOX, and draws them", async ({
        page
      }) => {
        await expect(
          viewer(page).locator('map-layer').first()
        ).not.toHaveAttribute('disabled');
        await expectTilesOfView(page, requests, crs);
        expect(await drawn(page)).toBeGreaterThan(1000);
      });

      test('Fetches the tiles of the zoom it is zoomed to', async ({
        page
      }) => {
        await expectTilesOfView(page, requests, crs);
        const zoom = await viewer(page).evaluate((v) => +v.zoom);
        await settledMapPixels(page, undefined, SIZE);
        requests.clear();
        await move(viewer(page), null, () =>
          viewer(page).evaluate((v) => v.zoomTo(+v.lat, +v.lon, +v.zoom + 1))
        );
        await expect(viewer(page)).toHaveAttribute('zoom', String(zoom + 1));
        await expectTilesOfView(page, requests, crs);
        expect(await drawn(page)).toBeGreaterThan(1000);
      });

      test('A <map-select> fills its variable in every tile request, and choosing another option fetches the tiles again', async ({
        page
      }) => {
        await expectTilesOfView(page, requests, crs);
        const times = (tracked) => [
          ...new Set(
            tracked.urls.map((url) => new URL(url).searchParams.get('TIME'))
          )
        ];
        expect(times(requests)).toEqual(['2000-08-15']);

        const next = trackRequests(
          page,
          /\/images\/toporama_en\.jpg\?.*TIME=2001/
        );
        const time = await openSelect(viewer(page), {
          layer: 'Templated Tile Layer for Zoom',
          extent: 'Toporama tiles',
          name: 'time'
        });
        await time.selectOption('2001-08-15');
        await expectTilesOfView(page, next, crs);
        expect(times(next)).toEqual(['2001-08-15']);
      });

      // Added: the same on a text/mapml link, whose tiles are documents
      // (from MapML-MapLibre tests/wms-tile-mapml.spec.ts). Every tile is
      // given the same document, a polygon over the view.
      test("A text/mapml link fetches each tile's document with the tile's box in its BBOX, and draws them", async ({
        page
      }) => {
        await viewer(page).evaluate((v) => {
          const [image, mapml] = v.querySelectorAll(':scope > map-layer');
          image.checked = false;
          mapml.checked = true;
        });
        await expectTilesOfView(page, documents, crs);
        expect(await drawn(page, 1)).toBeGreaterThan(1000);
      });
    }
  );
}

const OSM_TILE = /\/tiles\/osmtile\/(\d+)\/(\d+)\/(\d+)\.png$/;
const osmTiles = (requests) =>
  [
    ...new Set(
      requests.urls.map((url) => {
        const [, zoom, row, col] = url.match(OSM_TILE);
        return `${zoom}/${row}/${col}`;
      })
    )
  ].sort();

// The box [[left, right], [top, bottom]] of the 400px middle of the map that
// the layer at `index` draws.
async function drawnBox(page, index) {
  const layer = viewer(page).locator(':scope > map-layer').nth(index);
  const shown = await settledMapPixels(page, undefined, 400);
  await layer.evaluate((l) => (l.checked = false));
  const hidden = await settledMapPixels(page, undefined, 400);
  await layer.evaluate((l) => (l.checked = true));
  return boxOfDifference(page, shown, hidden, TOLERANCE);
}

test.describe(
  'Templated image tiles bounded by their inputs',
  { tag: '@OSMTILE' },
  () => {
    requires(test, 'OSMTILE');

    test('Fetches only the tiles its inputs span, and draws them whole', async ({
      page
    }) => {
      const requests = trackRequests(page, OSM_TILE);
      await open(page, 'templatedTileLayerBounds.html');
      // Upstream's text/mapml count (templatedMapMLTileLayer): columns 0
      // and 1 of row 1, of the twelve tiles in view.
      await expect.poll(() => osmTiles(requests)).toEqual(['2/1/0', '2/1/1']);
      // The middle 400px of the 640x400 map, centred on (0, -90) at zoom 2,
      // is x 56 to 456, y 312 to 712 of the zoom 2 world: row 1 (y 256 to
      // 512) of columns 0 and 1 (x 0 to 512) fills its top half. The extent
      // itself is only x 184 to 248, y 8 to 56 of it.
      const [[left, right], [top, bottom]] = await drawnBox(page, 0);
      expect(left).toBeLessThanOrEqual(2);
      expect(right).toBeGreaterThanOrEqual(397);
      expect(top).toBeLessThanOrEqual(2);
      expect(Math.abs(bottom - 200)).toBeLessThanOrEqual(2);
      expect(osmTiles(requests)).toEqual(['2/1/0', '2/1/1']);
      expect(requests.failed).toEqual([]);
    });

    test('A whole-world link draws across the antimeridian', async ({
      page
    }) => {
      const requests = trackRequests(page, OSM_TILE);
      await open(page, 'templatedTileLayerBounds.html');
      const layers = viewer(page).locator(':scope > map-layer');
      await layers.nth(0).evaluate((l) => (l.checked = false));
      await layers.nth(1).evaluate((l) => (l.checked = true));
      await viewer(page).evaluate((v) => v.zoomTo(0, 180, 2));
      await expect(viewer(page)).toHaveAttribute('zoom', '2');
      // Columns 3, west of 180°, and 0, east of it, of rows 1 and 2.
      await expect
        .poll(() => osmTiles(requests))
        .toEqual(expect.arrayContaining(['2/1/0', '2/1/3', '2/2/0', '2/2/3']));
      const [[left, right], [top, bottom]] = await drawnBox(page, 1);
      expect(left).toBeLessThanOrEqual(2);
      expect(right).toBeGreaterThanOrEqual(397);
      expect(top).toBeLessThanOrEqual(2);
      expect(bottom).toBeGreaterThanOrEqual(397);
      expect(requests.failed).toEqual([]);
    });
  }
);
