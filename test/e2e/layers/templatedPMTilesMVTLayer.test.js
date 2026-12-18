// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/templatedPMTilesMVTLayer.test.js.
//
// A <map-link rel="tile"> of type application/pmtiles (an archive) or
// application/vnd.mapbox-vector-tile ({z}/{x}/{y} tiles) is drawn with the
// vector tile stylesheet in its scope, in the implementation's format
// (docs/CONTRACT.md, "Vector tile stylesheets"). The tests run once per format
// (D3), on fixtures that differ only in their stylesheet links:
// templatedPMTilesMVTLayer.html, templatedPMTilesCBMTILETest.html,
// templatedPMTilesMVTLayerCustomStyles.html,
// templatedPMTilesMVTLayerMaxZoom.html and
// templatedPMTilesMVTLayerMissingStyles.html with pmtilesRulesModule.js and
// customPmtilesStyleRules.js, and templatedPMTilesCustomTCRS.html with
// cbmt3978StyleRules.js; and their -json twins with
// templatedPMTilesDark.json, templatedPMTilesLight.json,
// customPmtilesStyleRules.json and cbmt3978Styles.json.
//
// Upstream compared Leaflet screenshots with baselines, and read MapML.js's
// console messages. Here the stylesheets draw in colours nothing else on the
// page has (D5), so the map's pixels say which tile link was drawn, and with
// which rules; and a link that isn't drawn is seen not to be: nothing in its
// colours, no tiles fetched, its layer disabled. Each test loads its own page
// (D4) and polls instead of sleeping.
import { test, expect } from '@playwright/test';
import { requires, impl } from '../../helpers/capabilities.js';
import { supports } from '../../implementations.js';
import {
  countPixelsOfColour,
  mapPixels,
  settledMapPixels,
  trackRequests
} from '../../helpers/render.js';

const FORMATS = [
  {
    capability: 'pmtiles-stylesheet',
    type: 'application/pmtiles+stylesheet',
    suffix: ''
  },
  {
    capability: 'maplibre-style-json',
    type: 'application/vnd.maplibre-style+json',
    suffix: '-json'
  }
];

// pmtilesRulesModule.js, templatedPMTilesLight.json and
// templatedPMTilesDark.json: the world .mvt tiles' earth and water, the
// archive's earth and roads.
const LIGHT_EARTH = [255, 215, 0];
const LIGHT_WATER = [255, 0, 255];
const DARK_EARTH = [0, 32, 96];
const DARK_ROADS = [0, 255, 255];
// customPmtilesStyleRules.js and .json.
const STEELBLUE = [70, 130, 180];
const MAROON = [128, 0, 0];
const RED = [255, 0, 0];
const VIEWER = 'mapml-viewer';
// The middle of the 400px map, clear of the controls.
const SIZE = 300;
// MapML-MapLibre's colours can be a level off.
const TOLERANCE = 2;
const MVT = /\.mvt(\?|$)/;
const PBF = /\/cbmt3978\/.*\.pbf$/;

// Waits until the map is drawn with at least `min` pixels of each of
// `drawn`'s colours, then, once it has settled, that nothing is drawn in
// `absent`'s colours. Returns the settled capture.
async function expectDrawn(page, drawn, absent = {}, size = SIZE) {
  for (const [name, [colour, min]] of Object.entries(drawn)) {
    await expect
      .poll(
        async () =>
          countPixelsOfColour(
            page,
            await mapPixels(page, VIEWER, size),
            colour,
            TOLERANCE
          ),
        { message: `${name} is drawn` }
      )
      .toBeGreaterThan(min);
  }
  const capture = await settledMapPixels(page, VIEWER, size);
  for (const [name, colour] of Object.entries(absent)) {
    expect
      .soft(
        await countPixelsOfColour(page, capture, colour, TOLERANCE),
        `nothing is drawn in ${name}'s colour`
      )
      .toBe(0);
  }
  return capture;
}

const NOTHING_LIGHT = {
  'the light earth': LIGHT_EARTH,
  'the light water': LIGHT_WATER
};
const NOTHING_DARK = {
  'the dark earth': DARK_EARTH,
  'the dark roads': DARK_ROADS
};

// How many pixels of the top half of the map, from edge to edge (clear of
// the attribution button), are the white of the page behind it.
async function blankPixels(page) {
  const box = await page.locator(VIEWER).boundingBox();
  const inset = 4; // MapML.js's host border
  const capture = await page.screenshot({
    clip: {
      x: box.x + inset,
      y: box.y + inset,
      width: box.width - 2 * inset,
      height: box.height / 2 - inset
    }
  });
  return countPixelsOfColour(page, capture, [255, 255, 255], TOLERANCE);
}

// The OSMTILE tiles (256px, the tile matrix) a square map of `size` pixels
// centred on `lat`, `lon` covers at zoom `z`, as 'z/row/column'.
function viewTiles(lat, lon, z, size) {
  const n = 2 ** z;
  const half = size / 2 / 256;
  const phi = (lat * Math.PI) / 180;
  const column = ((lon + 180) / 360) * n;
  const row =
    ((1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2) * n;
  const tiles = [];
  for (let r = Math.floor(row - half); r <= Math.floor(row + half); r++) {
    for (let c = Math.floor(column - half); c <= Math.floor(column + half); c++) {
      tiles.push(`${z}/${r}/${c}`);
    }
  }
  return tiles;
}

// The 'z/row/column' each {z}/{y}/{x}.mvt request of the Spearfish fixtures
// names.
function tilesAsked(requests) {
  return [
    ...new Set(
      requests.urls.map((url) => url.match(/\/(\d+\/\d+\/\d+)\.mvt/)[1])
    )
  ];
}

async function open(page, name) {
  await page.goto(name, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
}

for (const format of FORMATS) {
  const page_ = (name) => `${name}${format.suffix}.html`;

  test.describe(
    `templatedPMTilesLayer (${format.type})`,
    {
      tag: `@${format.capability}`
    },
    () => {
      requires(test, format.capability);

      test('Test rendered data', async ({ page }) => {
        const requests = trackRequests(page, MVT);
        await open(page, page_('templatedPMTilesMVTLayer'));
        const viewer = page.locator(VIEWER);
        // The light layer's {z}/{x}/{y} tiles, under its own variable names.
        const z0 = await expectDrawn(
          page,
          {
            'the light earth': [LIGHT_EARTH, 5000],
            'the light water': [LIGHT_WATER, 5000]
          },
          NOTHING_DARK
        );
        expect(requests.count(MVT)).toBeGreaterThan(0);
        expect(
          requests.urls.filter(
            (url) =>
              !/\/tiles\/osmtile\/\d+\/\d+\/\d+\.mvt\?theme=light$/.test(url)
          ),
          'every tile is asked for with its zoom, column and row'
        ).toEqual([]);

        await viewer.evaluate((v) => v.zoomTo(0, 0, 2));
        await expect(viewer).toHaveAttribute('zoom', '2');
        const z2 = await expectDrawn(
          page,
          {
            'the light earth': [LIGHT_EARTH, 5000],
            'the light water': [LIGHT_WATER, 5000]
          },
          NOTHING_DARK
        );
        expect(z2.equals(z0), 'the map is drawn at zoom 2').toBe(false);

        // The dark layer's pmtiles archive, once the light layer is unchecked.
        await page
          .getByTestId('light')
          .evaluate((l) => l.removeAttribute('checked'));
        await viewer.evaluate((v) => v.reload());
        await page
          .getByTestId('dark')
          .evaluate((l) => l.setAttribute('checked', 'checked'));
        await expectDrawn(
          page,
          { 'the dark earth': [DARK_EARTH, 5000] },
          NOTHING_LIGHT
        );

        await page.getByTestId('dark').evaluate((l) => l.zoomTo());
        await expect(viewer).toHaveAttribute('zoom', '10');
        await expectDrawn(
          page,
          {
            'the dark earth': [DARK_EARTH, (SIZE * SIZE) / 2],
            'the dark roads': [DARK_ROADS, 2000]
          },
          NOTHING_LIGHT
        );
        // The archive reaches beyond the link's extent, its
        // <map-meta name="extent">, which only says when the link is in
        // view: it isn't clipped to it, so no part of the map is left blank.
        expect(
          await blankPixels(page),
          "the map is drawn beyond the link's extent"
        ).toBe(0);
      });

      test("A tile link whose stylesheet doesn't load is never drawn", async ({
        page
      }) => {
        const requests = trackRequests(page, MVT);
        await open(page, page_('templatedPMTilesMVTLayerMissingStyles'));
        await expect(page.getByTestId('light')).toHaveAttribute('disabled');
        await expectDrawn(page, {}, NOTHING_LIGHT);
        expect(requests.count(MVT), 'no tiles are fetched').toBe(0);
      });

      test(
        'A protomaps map-link in a non-OSMTILE map-extent is never enabled',
        {
          tag: '@CBMTILE'
        },
        async ({ page }) => {
          requires(test, 'CBMTILE');
          await open(page, page_('templatedPMTilesCBMTILETest'));
          const viewer = page.locator(VIEWER);
          const flexProjectionLayer = page.getByTestId(
            'flexible-projection-layer'
          );
          const fixedProjectionLayer = page.getByTestId('osmtile-only-layer');
          await expect(flexProjectionLayer).not.toHaveAttribute('disabled');
          await expect(fixedProjectionLayer).toHaveAttribute('disabled');
          await viewer.evaluate((v) => (v.projection = 'OSMTILE'));
          // The flexible projection layer is disabled now: its CBMTILE extent
          // doesn't match the map, and its OSMTILE vector tile link has no
          // stylesheet in its scope, so it isn't drawn either.
          await expect(flexProjectionLayer).toHaveAttribute('disabled');
          await expect(fixedProjectionLayer).not.toHaveAttribute('disabled');
          await expectDrawn(page, {
            'the light earth': [LIGHT_EARTH, 5000],
            'the light water': [LIGHT_WATER, 5000]
          });
        }
      );

      test('A protomaps map-link, parent map-extent and ancestor map-layer are disabled when out of bounds', async ({
        page
      }) => {
        await open(page, page_('templatedPMTilesMVTLayer'));
        const lightLayer = page.getByTestId('light');
        const darkLayer = page.getByTestId('dark');
        await lightLayer.evaluate((l) => l.removeAttribute('checked'));
        await darkLayer.evaluate((l) => {
          l.checked = 'checked';
          l.zoomTo();
        });
        await expect(page.locator(VIEWER)).toHaveAttribute('zoom', '10');
        await expect(darkLayer).not.toHaveAttribute('disabled');
        await expectDrawn(page, { 'the dark earth': [DARK_EARTH, 5000] });
        // Move horizontally twice the width of the extent.
        await darkLayer.evaluate((l) => {
          let w =
            l.extent.bottomRight.gcrs.horizontal -
            l.extent.topLeft.gcrs.horizontal;
          let h =
            l.extent.topLeft.gcrs.vertical - l.extent.bottomRight.gcrs.vertical;
          let cLat = l.extent.bottomRight.gcrs.vertical + h / 2;
          let cLon = l.extent.topLeft.gcrs.horizontal + w / 2;
          let z = l.parentElement.zoom;
          l.parentElement.zoomTo(cLat, cLon + w * 2, z);
        });
        await expect(darkLayer).toHaveAttribute('disabled');
        await expect(
          darkLayer.locator('map-extent'),
          'its map-extent is disabled'
        ).toHaveAttribute('disabled');
        await expectDrawn(page, {}, NOTHING_DARK);
      });

      test('A protomaps mvt map-link that has {z},{x},{y} variable names without associated map-inputs will not render', async ({
        page
      }) => {
        const requests = trackRequests(page, MVT);
        await open(page, page_('templatedPMTilesMVTLayer'));
        await page
          .getByTestId('light')
          .evaluate((l) => l.removeAttribute('checked'));
        await page
          .getByTestId('dark')
          .evaluate((l) => l.removeAttribute('checked'));
        await expectDrawn(page, {}, NOTHING_LIGHT);
        requests.clear();
        const hardCodedVariablesLayer = page.getByTestId(
          'hard-coded-variables'
        );
        await hardCodedVariablesLayer.evaluate((l) => (l.checked = true));
        // It has a stylesheet: its variables, which no map-input gives, are
        // why it isn't drawn. Its link isn't a template, so it has no extent
        // and is never in view.
        await expect(hardCodedVariablesLayer).toHaveAttribute('disabled');
        expect(
          await hardCodedVariablesLayer.evaluate(
            (l) => l.querySelector('map-link[rel=tile]').extent
          )
        ).toBeNull();
        await expectDrawn(page, {}, NOTHING_LIGHT);
        expect(requests.count(MVT), 'no tiles are fetched').toBe(0);
      });

      test('Custom pmtilesRules can render mvt data', async ({ page }) => {
        await open(page, page_('templatedPMTilesMVTLayerCustomStyles'));
        // The 500px map; the streams, roads and restricted areas in the
        // stylesheet's colours. (MapML.js's rules also label the archsites,
        // which the JSON stylesheet doesn't.) The JSON stylesheet's layers
        // name a source of their own, as published styles' do; the tiles are
        // still the tile link's.
        await expectDrawn(
          page,
          {
            'the steelblue streams': [STEELBLUE, 1000],
            'the maroon roads': [MAROON, 1000],
            'the red restricted areas': [RED, 200]
          },
          {},
          400
        );
      });

      test("A vector tile link's {z}, {x} and {y} are the tile matrix's at the map's zoom", async ({
        page
      }) => {
        // https://github.com/prushforth/MapML-MapLibre/issues/3
        test.fixme(
          impl.name === 'MapML-MapLibre',
          'MapLibre only draws 512px vector tiles, so MapML-MapLibre asks for the tiles a zoom lower'
        );
        const requests = trackRequests(page, MVT);
        await open(page, page_('templatedPMTilesMVTLayerCustomStyles'));
        await expectDrawn(
          page,
          { 'the steelblue streams': [STEELBLUE, 1000] },
          {},
          400
        );
        // OSMTILE's 256px tiles at zoom 12 (docs/CONTRACT.md "Vector tile
        // zooms"), not 512px tiles a zoom lower.
        const asked = tilesAsked(requests);
        expect(
          asked.filter((tile) => !tile.startsWith('12/')),
          'every tile is of the map zoom, 12'
        ).toEqual([]);
        expect(asked).toEqual(
          expect.arrayContaining(
            viewTiles(44.436108753775116, -103.75024795532228, 12, 500)
          )
        );
      });

      test("Past its zoom input's max, a vector tile link draws the max's tiles", async ({
        page
      }) => {
        const requests = trackRequests(page, MVT);
        // At zoom 13, which its zoom meta allows, with tiles to zoom 12.
        await open(page, page_('templatedPMTilesMVTLayerMaxZoom'));
        await expect(page.getByTestId('spearfish')).not.toHaveAttribute(
          'disabled'
        );
        await expectDrawn(
          page,
          {
            'the steelblue streams': [STEELBLUE, 1000],
            'the maroon roads': [MAROON, 1000]
          },
          {},
          400
        );
        const asked = tilesAsked(requests);
        expect(
          asked.filter((tile) => !tile.startsWith('12/')),
          "every tile is of the zoom input's max, 12"
        ).toEqual([]);
        // The zoom 12 tiles under the 500px map at zoom 13 (250px of them).
        expect(asked).toEqual(
          expect.arrayContaining(
            viewTiles(44.436108753775116, -103.75024795532228, 12, 250)
          )
        );
      });

      test("zoomTo() shows a vector tile layer's extent, from its map-inputs", async ({
        page
      }) => {
        await open(page, page_('templatedPMTilesMVTLayerCustomStyles'));
        const viewer = page.locator(VIEWER);
        const layer = page.getByTestId('spearfish');
        await viewer.evaluate((v) => v.zoomTo(20, 10, 2));
        await expect(layer).toHaveAttribute('disabled');
        await layer.evaluate((l) => l.zoomTo());
        // Its location inputs' min and max (tilematrix columns and rows at
        // its zoom input's value) are Spearfish's.
        await expect(layer).not.toHaveAttribute('disabled');
        const { lat, lon, extent } = await viewer.evaluate((v) => ({
          lat: +v.lat,
          lon: +v.lon,
          extent: document.querySelector('[data-testid=spearfish]').extent
        }));
        expect(lon).toBeGreaterThan(extent.topLeft.gcrs.horizontal);
        expect(lon).toBeLessThan(extent.bottomRight.gcrs.horizontal);
        expect(lat).toBeGreaterThan(extent.bottomRight.gcrs.vertical);
        expect(lat).toBeLessThan(extent.topLeft.gcrs.vertical);
        expect(extent.topLeft.gcrs.horizontal).toBeCloseTo(-103.88, 1);
        expect(extent.topLeft.gcrs.vertical).toBeCloseTo(44.5, 1);
      });

      // NRCan's CBMT vector tiles in EPSG:3978, in a custom TCRS that is the
      // service's own grid (docs/CONTRACT.md, "Vector tile projections").
      test(
        'A vector tile link draws in a custom TCRS, on its tile matrix',
        { tag: ['@custom-projection', '@vector-tile-projections'] },
        async ({ page }) => {
          requires(test, 'custom-projection', 'vector-tile-projections');
          const requests = trackRequests(page, PBF);
          await open(page, page_('templatedPMTilesCustomTCRS'));
          await expect(page.getByTestId('cbmt3978')).not.toHaveAttribute(
            'disabled'
          );
          // The countries (at this zoom, Canada's provinces and territories),
          // in the stylesheet's colour, from tiles of the service's grid,
          // which data/tiles/cbmt3978 has. (Which zoom's is "Vector tile
          // zooms"' business: MapML-MapLibre's are a zoom lower.)
          await expectDrawn(page, { 'the countries': [LIGHT_EARTH, 1000] });
          for (const url of requests.urls) {
            expect(url).toMatch(/\/cbmt3978\/[12]\/[0-3]\/[0-3]\.pbf$/);
          }
        }
      );

      test(
        'Without vector-tile-projections, a vector tile link in a custom TCRS is never drawn',
        { tag: '@custom-projection' },
        async ({ page }) => {
          requires(test, 'custom-projection');
          test.skip(
            supports(impl, 'vector-tile-projections'),
            `${impl.name} draws vector tiles in any projection`
          );
          const requests = trackRequests(page, PBF);
          await open(page, page_('templatedPMTilesCustomTCRS'));
          await expect(page.getByTestId('cbmt3978')).toHaveAttribute(
            'disabled'
          );
          await expectDrawn(page, {}, { 'the countries': LIGHT_EARTH });
          expect(requests.count(PBF), 'no tiles are fetched').toBe(0);
        }
      );
    }
  );
}

// The pmtiles-stylesheet format only: a JavaScript module keyed by the tile
// link's tref.
test.describe(
  'templatedPMTilesLayer (application/pmtiles+stylesheet rules)',
  {
    tag: '@pmtiles-stylesheet'
  },
  () => {
    requires(test, 'pmtiles-stylesheet');

    test('A tile link its stylesheet has no rules for draws nothing', async ({
      page
    }) => {
      await open(page, 'templatedPMTilesMVTLayerMissingRuleKey.html');
      // The stylesheet loaded, so the link is drawn, with no rules.
      await expect(page.getByTestId('light')).not.toHaveAttribute('disabled');
      await expectDrawn(page, {}, NOTHING_LIGHT);
    });
  }
);
