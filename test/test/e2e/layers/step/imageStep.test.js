// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/step/imageStep.test.js (partly via request.js).
//
// A <map-input type="zoom" step="n"> makes its extent's <map-link
// rel="image"> fetch for the multiple of n at or below the map's zoom: an
// image of the view's centre at that zoom's scale, the map's size in
// pixels, which is drawn scaled at the zooms between. A zoom within a step
// needs no other image (CONTRACT.md "Feature and image zooms").
//
// Upstream zoomed with the keyboard in one persistent context, counted the
// image requests and matched the last one against literal bounds, and read
// the CSS transform Leaflet gives the <img> (the scale on add and after a
// zoom within a step; and that a shift pan at a scaled zoom doesn't reset
// the old image's transform, which made the map look zoomed out for a
// moment). Each test now loads the page itself (D4), moves with the
// viewer's zoomTo(), and checks the box and size of every image fetched
// against the view; a zoom within a step, that no image is fetched that
// hadn't been. The scale is checked by pixels (D5): the same picture is
// served for every request, so at a zoom between steps the map must look
// like it does at the step's own zoom, where the image is drawn unscaled,
// magnified by the ratio of their resolutions; and no frame of a keyboard
// pan at a scaled zoom may look like the image drawn unscaled.
//
// CBMTILE is upstream's fixture; templatedImageLayerStepOSMTILE.html is an
// OSMTILE counterpart (D3).
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import { trackRequests, mapPixels } from '../../../helpers/render.js';
import {
  VIEWER,
  RESOLUTIONS,
  SIZE,
  steppedZoom,
  open,
  settle,
  moveTo,
  viewAt,
  sameBbox,
  magnifiedDifference
} from './step.js';

const IMAGES = /\/images\/toporama_en\.jpg\?/;
const CENTRE = [53.331, -91.667];
// The zooms below count from each fixture's lowest, `first`. The OSMTILE
// fixture's are a step higher, so the boxes it fetches stay within the Web
// Mercator world (and MapML-MapLibre can't zoom a map that size out to 0).
const PROJECTIONS = {
  CBMTILE: { file: 'step/templatedImageLayerStep.html', first: 0 },
  OSMTILE: { file: 'step/templatedImageLayerStepOSMTILE.html', first: 3 }
};
// The fixtures' zoom.
const ON_ADD = 1;
// From the first zoom to the second; another image iff the stepped zoom
// changes.
const ZOOMS = [
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 4],
  [3, 2]
];
// At this zoom, a move to this centre, far enough that the view leaves the
// image it had (one a move stays within needs no other).
const PAN = { zoom: 4, centre: [70, -91.667] };
// A capture is the reference drawn at a scale when it is at most this much
// (the mean channel difference, see magnifiedDifference) unlike it, and
// less than half as unlike as it is to the reference unscaled.
const SAME = 12;

// The box and size of an image request.
function request(url) {
  const params = new URL(url).searchParams;
  return {
    bbox: params.get('BBOX').split(',').map(Number),
    width: +params.get('WIDTH'),
    height: +params.get('HEIGHT')
  };
}

// Every image fetched since `requests.clear()` is of the view's centre at
// `zoom`'s scale, the map's size, and that image is among them or `before`
// (an image fetched again is the browser's to serve from its cache).
async function expectFetchedFor(page, requests, projection, zoom, before = []) {
  const view = await viewAt(page, projection, zoom);
  const isFor = (url) => {
    const { bbox, width, height } = request(url);
    return width === view.width && height === view.height && sameBbox(bbox, view);
  };
  for (const url of requests.urls) {
    expect(isFor(url), `${url} is for zoom ${zoom}: ${view.bbox}`).toBe(true);
  }
  expect(
    [...before, ...requests.urls].some(isFor),
    `an image fetched for zoom ${zoom}: ${view.bbox}`
  ).toBe(true);
}

// `capture`, at map zoom `zoom`, is the map at the stepped zoom, where the
// image is drawn unscaled, magnified by the ratio of their resolutions.
async function expectScaled(page, requests, projection, capture, zoom) {
  const stepped = steppedZoom(zoom);
  const reference = await moveTo(page, requests, CENTRE, stepped);
  const scale =
    RESOLUTIONS[projection][stepped] / RESOLUTIONS[projection][zoom];
  const scaled = await magnifiedDifference(page, capture, reference, scale);
  const unscaled = await magnifiedDifference(page, capture, reference);
  expect(
    scaled,
    `unlike the map at zoom ${stepped} magnified ${scale} times (${unscaled} unmagnified)`
  ).toBeLessThanOrEqual(SAME);
  expect(scaled).toBeLessThan(unscaled / 2);
}

for (const [projection, { file, first }] of Object.entries(PROJECTIONS)) {
  // ON_ADD, ZOOMS and PAN.zoom, from the fixture's first zoom.
  const onAdd = first + ON_ADD;
  const zooms = ZOOMS.map(([from, to]) => [first + from, first + to]);
  const pan = { ...PAN, zoom: first + PAN.zoom };
  test.describe(
    `Templated image layer with step (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      let requests;
      test.beforeEach(async ({ page }) => {
        requests = trackRequests(page, IMAGES);
        await open(page, file);
      });

      test(`On add fetches for zoom ${steppedZoom(
        onAdd
      )}, drawn scaled`, async ({ page }) => {
        const drawn = await settle(page, requests);
        await expectFetchedFor(
          page,
          requests,
          projection,
          steppedZoom(onAdd)
        );
        await expectScaled(page, requests, projection, drawn, onAdd);
      });

      for (const [from, to] of zooms) {
        const stepped = steppedZoom(to);
        const fetches = steppedZoom(from) !== stepped;
        const scaled = to !== stepped;
        const what = fetches
          ? `draws the image for zoom ${stepped}`
          : 'fetches no other image';
        test(`At zoom ${from}, zooming to ${to} ${what}${
          scaled ? ', drawn scaled' : ''
        }`, async ({ page }) => {
          if (from !== onAdd) await moveTo(page, requests, CENTRE, from);
          else await settle(page, requests);
          const before = requests.urls;
          requests.clear();
          const drawn = await moveTo(page, requests, CENTRE, to);
          await expectFetchedFor(page, requests, projection, stepped, before);
          if (!fetches) {
            expect(requests.urls.filter((u) => !before.includes(u))).toEqual(
              []
            );
          }
          if (scaled) {
            await expectScaled(page, requests, projection, drawn, to);
          }
        });
      }

      test('Panning fetches for the new centre', async ({ page }) => {
        await moveTo(page, requests, CENTRE, pan.zoom);
        requests.clear();
        await moveTo(page, requests, pan.centre, pan.zoom);
        await expectFetchedFor(
          page,
          requests,
          projection,
          steppedZoom(pan.zoom)
        );
      });

      test('A keyboard pan at a scaled zoom never draws the image unscaled', async ({
        page
      }) => {
        const unscaled = await moveTo(
          page,
          requests,
          CENTRE,
          steppedZoom(pan.zoom)
        );
        const drawn = await moveTo(page, requests, CENTRE, pan.zoom);
        const apart = await magnifiedDifference(page, drawn, unscaled);
        expect(apart, 'the image drawn scaled').toBeGreaterThan(SAME);
        await page.keyboard.press('Tab');
        await page.keyboard.press('Shift+ArrowUp');
        const end = Date.now() + 1500;
        while (Date.now() < end) {
          const frame = await mapPixels(page, VIEWER, SIZE);
          expect(
            await magnifiedDifference(page, frame, unscaled),
            'a frame like the image drawn unscaled'
          ).toBeGreaterThan(apart / 2);
        }
      });
    }
  );
}
