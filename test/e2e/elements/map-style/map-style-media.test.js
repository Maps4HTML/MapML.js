// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-style/map-style-media.test.js.
//
// A <map-style media> is a query for its viewer's matchMedia: while it
// doesn't match, its CSS styles nothing; when it matches, or `media` is
// removed, it styles again, in its place in document order among the styles
// that apply (docs/CONTRACT.md, "Style elements"). Upstream compared the map
// with Leaflet screenshot baselines; here each <map-style> strokes the
// restaurants in a colour nothing else on the map has, and the map is checked
// for which of those colours it shows (D5).
//
// Upstream's tests built on each other's page (the zoom left by the second,
// the media removed by the third, ...); here each test loads its own page and
// sets up the state it starts from (D4), in OSMTILE on upstream's fixture and
// in CBMTILE on a counterpart (D3). Moved in from MapML-OpenLayers
// test/map-style-media.test.js and MapML-MapLibre tests/map-style-media.spec.ts:
// the styles follow their queries as the map zooms, a style enabled later
// still applies in document order, and a <map-style> in a <map-layer> gates
// the styling of the layer's inline features. Added: a <map-style> connected
// after the map is ready with a query that doesn't match.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import { countPixelsOfColour, mapPixels } from '../../../helpers/render.js';

const PROJECTIONS = {
  OSMTILE: 'map-style-media.html',
  CBMTILE: 'map-style-mediaCBMTILE.html'
};

const VIEWER = '[data-testid="viewer"]';
// The middle of the map, clear of the controls (their shadows reach 50px in).
const SIZE = 360;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const SAME = 2;
// The fixture's <map-style>s' strokes (the ports draw point fills
// translucent, or not at all, so the stroke is what shows the colour
// everywhere), and those the tests add.
const COLOURS = {
  red: [255, 0, 0],
  orange: [255, 165, 0],
  purple: [128, 0, 128],
  pink: [255, 192, 203],
  aqua: [0, 255, 255],
  lime: [0, 255, 0]
};

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
}

const mapStyle = (page, testid) =>
  page.locator(`map-style[data-testid="${testid}"]`);

const setMedia = (page, testid, media) =>
  mapStyle(page, testid).evaluate((s, media) => (s.media = media), media);

const removeMedia = (page, testid) =>
  mapStyle(page, testid).evaluate((s) => s.removeAttribute('media'));

// Move the map to `zoom`, staying where it is, and wait until it is there.
async function zoomTo(page, zoom) {
  const viewer = page.locator(VIEWER);
  await viewer.evaluate((v, zoom) => v.zoomTo(v.lat, v.lon, zoom), zoom);
  await expect(viewer).toHaveAttribute('zoom', String(zoom));
}

// The names of the COLOURS the map shows.
async function shownColours(page) {
  const capture = await mapPixels(page, VIEWER, SIZE);
  const shown = [];
  for (const [name, rgb] of Object.entries(COLOURS)) {
    if ((await countPixelsOfColour(page, capture, rgb, SAME)) > 0) {
      shown.push(name);
    }
  }
  return shown;
}

// The restaurants are stroked in `colour`, and nothing in another of COLOURS.
async function expectStyled(page, colour) {
  await expect.poll(() => shownColours(page)).toEqual([colour]);
}

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `map-style media attribute (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
        await expect(page.locator(VIEWER)).toHaveAttribute('zoom', '14');
      });

      test('when a map-style loads with a matching media query, the styles apply', async ({
        page
      }) => {
        // map starts off with orange markers enabled via media="(map-zoom: 14)"
        await expect(mapStyle(page, 'orange')).toHaveAttribute(
          'media',
          '(map-zoom: 14)'
        );
        await expectStyled(page, 'orange');
      });

      test('when a map-style loads without a media query, the styles apply', async ({
        page
      }) => {
        await expectStyled(page, 'orange');
        await zoomTo(page, 13);
        await expectStyled(page, 'red');
      });

      test('when a map-style enables due to its mq being removed, the styles should apply', async ({
        page
      }) => {
        await zoomTo(page, 13);
        await expectStyled(page, 'red');
        await removeMedia(page, 'invalid-mq');
        await expectStyled(page, 'purple');
      });

      test('when a map-style loads with a non-matching media query, its styles do not apply', async ({
        page
      }) => {
        // pink's (map-zoom: 12) didn't match when the page loaded; connect
        // another such style now that the map is ready
        await page.evaluate(() => {
          const style = document.createElement('map-style');
          style.setAttribute('data-testid', 'aqua');
          style.setAttribute('media', '(map-zoom: 12)');
          style.textContent = '.restaurant {fill: aqua; stroke: aqua}';
          document.querySelector('map-extent').append(style);
        });
        await zoomTo(page, 13);
        await expectStyled(page, 'red');
        // the query is live: the last style in document order wins
        await zoomTo(page, 12);
        await expectStyled(page, 'aqua');
      });

      test('map-style disabled due to setting of non-matching media query', async ({
        page
      }) => {
        await zoomTo(page, 13);
        await removeMedia(page, 'invalid-mq');
        await expectStyled(page, 'purple');
        await setMedia(page, 'invalid-mq', '(map-zoom: 14)');
        // markers should fall back to red style
        await expectStyled(page, 'red');
      });

      test('map-style enables when non-matching media query is updated to be matching', async ({
        page
      }) => {
        await zoomTo(page, 13);
        await expectStyled(page, 'red');
        // pink is the last stylesheet, closest to content
        await setMedia(page, 'pink', '(map-zoom: 13)');
        await expectStyled(page, 'pink');
      });

      test('map-style disabled due to update of matching to invalid mq', async ({
        page
      }) => {
        await zoomTo(page, 13);
        await setMedia(page, 'pink', '(map-zoom: 13)');
        await expectStyled(page, 'pink');
        await setMedia(page, 'pink', 'invalid mq');
        await expectStyled(page, 'red');
      });

      test('the styles follow their media queries as the map zooms', async ({
        page
      }) => {
        await expectStyled(page, 'orange');
        await zoomTo(page, 13);
        await expectStyled(page, 'red');
        await zoomTo(page, 12);
        await expectStyled(page, 'pink');
        await zoomTo(page, 14);
        await expectStyled(page, 'orange');
      });

      test('styles enabled later still apply in document order', async ({
        page
      }) => {
        await expectStyled(page, 'orange');
        // invalid-mq follows orange, so wins over it once it applies
        await removeMedia(page, 'invalid-mq');
        await expectStyled(page, 'purple');
        await setMedia(page, 'pink', '(map-zoom: 14)');
        await expectStyled(page, 'pink');
        // orange, enabled again before purple, still loses to it
        await setMedia(page, 'pink', '(map-zoom: 12)');
        await setMedia(page, 'orange', '(map-zoom: 12)');
        await expectStyled(page, 'purple');
        await setMedia(page, 'orange', '(map-zoom: 14)');
        await expectStyled(page, 'purple');
      });

      test("a map-style in a map-layer styles the layer's features only while its media matches", async ({
        page
      }) => {
        await page.locator(VIEWER).evaluate(async (viewer) => {
          const lat = +viewer.lat;
          const lon = +viewer.lon;
          const layer = document.createElement('map-layer');
          layer.setAttribute('label', 'Lime square');
          layer.setAttribute('checked', '');
          layer.innerHTML = `
            <map-meta name="zoom" content="min=0,max=18,value=14"></map-meta>
            <map-style media="(map-zoom: 14)">.square {stroke: lime}</map-style>
            <map-feature class="square">
              <map-geometry cs="gcrs">
                <map-polygon>
                  <map-coordinates>${lon - 0.004} ${lat - 0.003} ${lon + 0.004} ${lat - 0.003} ${lon + 0.004} ${lat + 0.003} ${lon - 0.004} ${lat + 0.003} ${lon - 0.004} ${lat - 0.003}</map-coordinates>
                </map-polygon>
              </map-geometry>
            </map-feature>`;
          viewer.append(layer);
          await layer.whenReady();
        });
        await expect
          .poll(() => shownColours(page))
          .toEqual(['orange', 'lime']);
        await zoomTo(page, 13);
        await expect.poll(() => shownColours(page)).toEqual(['red']);
        await zoomTo(page, 14);
        await expect
          .poll(() => shownColours(page))
          .toEqual(['orange', 'lime']);
      });
    }
  );
}
