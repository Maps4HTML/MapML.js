// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/linkTypes.test.js. Upstream ran in one persistent
// context where each test went back to the fixture from the page the
// previous one navigated to, focused the map by clicking it, slept after
// every key press, and followed links to the live geogratis.gc.ca. Here each
// test loads its own page (D4), in CBMTILE on upstream's fixture and again in
// OSMTILE on a counterpart, linkTypesOSMTILE.html (D3), and pages outside the
// test server are stubbed. Upstream's _self test pressed ArrowDown as many
// times as its _parent test, so both followed the _parent feature (their
// links are alike); each now reaches its own feature. The projection
// negotiation test checks that the alternate layer was added and where the
// map went in pcrs, to within a pixel of MapML.js (upstream compared gcrs
// exactly, but Leaflet rounds its pixel origin to a whole pixel). Added
// (moved from MapML-OpenLayers test/map-a.test.js and MapML-MapLibre
// tests/map-a.spec.ts): a text/html _blank link opens a new window and no
// popup, and links to MapML layers that replace their own layer (_self) or
// every layer (_parent), or only move the map (#zoom,lon,lat). Upstream's
// fixtures are <map is="web-map">s; the tests run again on <mapml-viewer>
// counterparts (linkTypesMapmlViewer*.html), since links aren't the viewer
// element's own (D3).
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { ANY_VIEWER } from '../../helpers/viewer.js';

const CBMTGEOM = 'https://geogratis.gc.ca/mapml/en/cbmtile/cbmtgeom/';
const FDI = 'https://geogratis.gc.ca/mapml/en/cbmtile/fdi/';

// Per projection: the fixture; where MapML.js goes after following its
// _blank link with a hash (the map's zoom, its pcrs extent, one pixel there
// in metres), which adds the alternate of the linked layer; and a MapML
// layer of the projection to link to, by its src and its label.
const PROJECTIONS = {
  CBMTILE: {
    files: {
      'web-map': 'linkTypes.html',
      'mapml-viewer': 'linkTypesMapmlViewer.html'
    },
    // upstream's extent, in gcrs: top left (-118.38250407225894,
    // 54.364895138267244), bottom right (-41.67362559864071,
    // 7.463862967414659)
    hashLink: {
      zoom: 2,
      topLeft: { horizontal: -3593654.542375751, vertical: 1937529.4217255116 },
      bottomRight: {
        horizontal: 3020942.020150706,
        vertical: -4677067.140800945
      },
      pixel: 13229.193125
    },
    layer: { src: 'cbmtgeom.mapml', label: 'Canada Base Map - Geometry' }
  },
  OSMTILE: {
    files: {
      'web-map': 'linkTypesOSMTILE.html',
      'mapml-viewer': 'linkTypesMapmlViewerOSMTILE.html'
    },
    // measured on MapML.js
    hashLink: {
      zoom: 3,
      topLeft: { horizontal: -15810846.426732138, vertical: 9333878.397959443 },
      bottomRight: {
        horizontal: -6026906.806229577,
        vertical: -450061.2225431178
      },
      pixel: 19567.87924
    },
    layer: {
      src: 'data/osmtile/osmtile-nw.mapml',
      label: 'OpenStreetMap (test tiles, north-west)'
    }
  }
};

// The fixture's focus stops that these tests follow, numbered in MapML.js's
// order, nearest the map centre first.
const STOP = {
  hashLink: 0, // the polygon linked _blank to a layer, with a hash
  top: 1, // the _top point of the _self feature
  blankHtml: 2, // the _blank point of the _parent feature
  self: 7, // the _self feature
  parent: 8 // the _parent feature
};

const viewer = (page) => page.locator(`body > :is(${ANY_VIEWER})`);

// Tab onto the map, Tab onto the nearest feature, then ArrowDown `n` times
// through the features and linked sub-parts in view.
async function focusStop(page, n) {
  for (let i = 0; i < 2; i++) await page.keyboard.press('Tab');
  for (let i = 0; i < n; i++) await page.keyboard.press('ArrowDown');
}

const layerLabels = (page) =>
  viewer(page).evaluate((map) => [...map.layers].map((layer) => layer.label));

// How far, in pixels, the map's corners are from `expected`'s, or Infinity
// while the map isn't at its zoom.
const pixelsFrom = (page, expected) =>
  viewer(page).evaluate((map, { zoom, pixel, ...corners }) => {
    if (map.zoom !== zoom) return Infinity;
    let furthest = 0;
    for (const [corner, position] of Object.entries(corners)) {
      for (const [axis, value] of Object.entries(position)) {
        const actual = map.extent[corner].pcrs[axis];
        furthest = Math.max(furthest, Math.abs(actual - value) / pixel);
      }
    }
    return furthest;
  }, expected);

// Put a layer before the fixture's holding one feature, linked by
// `<map-a ${attributes}>`: a point at the map centre, so it is the nearest
// focus stop.
const prependLinkLayer = (page, projection, attributes) =>
  viewer(page).evaluate(
    (map, { projection, attributes }) => {
      map.insertAdjacentHTML(
        'afterbegin',
        `<map-layer label="Links" checked>
          <map-meta name="projection" content="${projection}"></map-meta>
          <map-feature>
            <map-featurecaption>Link</map-featurecaption>
            <map-geometry cs="gcrs">
              <map-a ${attributes}>
                <map-point>
                  <map-coordinates>${map.lon} ${map.lat}</map-coordinates>
                </map-point>
              </map-a>
            </map-geometry>
          </map-feature>
        </map-layer>`
      );
      return map.layers[0].whenReady();
    },
    { projection, attributes }
  );

for (const [projection, config] of Object.entries(PROJECTIONS)) {
  for (const [is, file] of Object.entries(config.files)) {
    test.describe(
      `Playwright Feature Links Tests (${projection}, ${is})`,
      { tag: [`@${projection}`, `@${is}`] },
      () => {
        requires(test, projection, ...viewerNeeds(is));

        test.beforeEach(async ({ page }) => {
          // pages a link opens are stubbed; the linked layers' remote tiles
          // aren't needed
          await page.context().route(/^https:\/\//, (route) =>
            route.request().isNavigationRequest()
              ? route.fulfill({
                  contentType: 'text/html',
                  body: '<!DOCTYPE html><title>Linked page</title>'
                })
              : route.abort()
          );
          await page.goto(file, { waitUntil: 'networkidle' });
          await page.waitForLoadState('load');
          await viewer(page).evaluate((map) => map.whenLayersReady());
        });

        test.describe('HTML Link Type Tests', () => {
          test('HTML _self target navigates to new page', async ({ page }) => {
            await focusStop(page, STOP.self);
            await page.keyboard.press('Enter');
            await page.waitForURL(CBMTGEOM);
          });

          test('HTML _top target point navigates to new page', async ({
            page
          }) => {
            await focusStop(page, STOP.top);
            await page.keyboard.press('Enter');
            await page.waitForURL(FDI);
          });

          test('HTML _parent target point navigates to new page', async ({
            page
          }) => {
            await focusStop(page, STOP.parent);
            await page.keyboard.press('Enter');
            await page.waitForURL(CBMTGEOM);
          });

          test('HTML _blank target opens a new window', async ({ page }) => {
            await focusStop(page, STOP.blankHtml);
            const opened = page.waitForEvent('popup');
            await page.keyboard.press('Enter');
            await (await opened).waitForURL(FDI);
            expect(page.url()).toMatch(new RegExp(`/${file}$`));
            expect(await layerLabels(page)).toEqual(['Arizona']);
            // the feature's link is followed instead of opening its popup
            await expect(
              page.locator('.mapml-popup-content').filter({ visible: true })
            ).toHaveCount(0);
          });

          test('HTML _blank target projection negotiation with hash', async ({
            page
          }) => {
            await focusStop(page, STOP.hashLink);
            await page.keyboard.press('Enter');
            // the linked layer isn't in the map's projection: its alternate is
            await expect
              .poll(() => layerLabels(page))
              .toEqual(['Arizona', 'US Population Density']);
            await expect
              .poll(() => pixelsFrom(page, config.hashLink))
              .toBeLessThan(1);
          });
        });

        test.describe('MapML Link Type Tests', () => {
          test('_self target replaces its layer in place', async ({ page }) => {
            await prependLinkLayer(
              page,
              projection,
              `href="${config.layer.src}"`
            );
            await focusStop(page, 0);
            await page.keyboard.press('Enter');
            await expect
              .poll(() => layerLabels(page))
              .toEqual([config.layer.label, 'Arizona']);
          });

          test('_parent target replaces every layer', async ({ page }) => {
            await prependLinkLayer(
              page,
              projection,
              `href="${config.layer.src}" target="_parent"`
            );
            await focusStop(page, 0);
            await page.keyboard.press('Enter');
            await expect
              .poll(() => layerLabels(page))
              .toEqual([config.layer.label]);
          });

          test('a link to a location only moves the map there', async ({
            page
          }) => {
            await prependLinkLayer(page, projection, 'href="#3,-98,37"');
            await focusStop(page, 0);
            await page.keyboard.press('Enter');
            await expect
              .poll(() => viewer(page).evaluate((map) => map.zoom))
              .toBe(3);
            const { lat, lon } = await viewer(page).evaluate((map) => ({
              lat: map.lat,
              lon: map.lon
            }));
            expect(lat).toBeCloseTo(37, 1);
            expect(lon).toBeCloseTo(-98, 1);
            expect(await layerLabels(page)).toEqual(['Links', 'Arizona']);
            expect(page.url()).toMatch(new RegExp(`/${file}$`));
          });
        });
      }
    );
  }
}
