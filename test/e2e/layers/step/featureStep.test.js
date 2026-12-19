// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/step/featureStep.test.js (via request.js).
//
// A <map-input type="zoom" step="n"> makes its extent's <map-link
// rel="features"> fetch for the multiple of n at or below the map's zoom:
// with that zoom as the zoom input's value, and the view's centre at that
// zoom's scale as the location inputs' box. A zoom within a step fetches
// nothing, and the features already fetched stay (CONTRACT.md "Feature and
// image zooms").
//
// Upstream zoomed in a level at a time with the keyboard, in one persistent
// context, counting the requests to the features document and matching the
// last one's URL against literal bounds. Each test now loads the page
// itself (D4), moves with the viewer's zoomTo(), and checks the zoom and
// the box of every request against the view; a zoom within a step, that
// nothing is fetched and the link still holds its features. Upstream's
// location inputs were gcrs, given pcrs values by MapML.js; they are pcrs
// here, so the box doesn't depend on how gcrs inputs are filled in.
//
// CBMTILE is upstream's fixture (a <map is="web-map">), and again on a
// <mapml-viewer> counterpart, templatedFeaturesLayerStepMapmlViewer.html,
// since the step isn't the viewer element's own (D3);
// templatedFeaturesLayerStepOSMTILE.html is an OSMTILE counterpart (D3) on
// a <mapml-viewer>.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../../helpers/capabilities.js';
import { trackRequests } from '../../../helpers/render.js';
import {
  steppedZoom,
  open,
  settle,
  moveTo,
  viewAt,
  expectBbox
} from './step.js';

const FEATURES = /\/data\/alabama_feature\.mapml\?/;
const CENTRE = [45.505204, -75.2202344];
const PROJECTIONS = {
  CBMTILE: {
    'web-map': 'step/templatedFeaturesLayerStep.html',
    'mapml-viewer': 'step/templatedFeaturesLayerStepMapmlViewer.html'
  },
  OSMTILE: { 'mapml-viewer': 'step/templatedFeaturesLayerStepOSMTILE.html' }
};
// The fixtures' zoom.
const ON_ADD = 1;
// From the first zoom to the second; a fetch iff the stepped zoom changes.
const ZOOMS = [
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 4],
  [3, 2]
];
// At this zoom, a move to this centre.
const PAN = { zoom: 4, centre: [48.5, -75.2202344] };

// The zoom and the box of a features request.
function request(url) {
  const params = new URL(url).searchParams;
  return {
    zoom: +params.get('z'),
    bbox: params.get('bbox').split(',').map(Number)
  };
}

// Every features request since `requests.clear()` was for `zoom`, around
// the view's centre at its scale.
async function expectFetchedFor(page, requests, projection, zoom) {
  expect(requests.urls.length, 'features fetched').toBeGreaterThan(0);
  const view = await viewAt(page, projection, zoom);
  for (const url of requests.urls) {
    const { zoom: z, bbox } = request(url);
    expect(z, url).toBe(zoom);
    expectBbox(bbox, view);
  }
}

const features = (page) =>
  page
    .locator('map-link[rel="features"]')
    .evaluate(
      (link) => link.shadowRoot?.querySelectorAll('map-feature').length ?? 0
    );

for (const [projection, files] of Object.entries(PROJECTIONS)) {
  for (const [is, file] of Object.entries(files)) {
    test.describe(
      `Templated features layer with step (${projection}, ${is})`,
      { tag: [`@${projection}`, `@${is}`] },
      () => {
        requires(test, projection, ...viewerNeeds(is));

        let requests;
        test.beforeEach(async ({ page }) => {
          requests = trackRequests(page, FEATURES);
          await open(page, file);
        });

        test(`On add fetches for zoom ${steppedZoom(ON_ADD)}`, async ({
          page
        }) => {
          await settle(page, requests);
          await expectFetchedFor(
            page,
            requests,
            projection,
            steppedZoom(ON_ADD)
          );
          expect(await features(page)).toBeGreaterThan(0);
        });

        for (const [from, to] of ZOOMS) {
          const stepped = steppedZoom(to);
          const fetches = steppedZoom(from) !== stepped;
          test(`At zoom ${from}, zooming to ${to} ${
            fetches ? `fetches for zoom ${stepped}` : 'fetches nothing'
          }`, async ({ page }) => {
            if (from !== ON_ADD) await moveTo(page, requests, CENTRE, from);
            else await settle(page, requests);
            const before = await features(page);
            expect(before, 'features before').toBeGreaterThan(0);
            requests.clear();
            await moveTo(page, requests, CENTRE, to);
            if (fetches) {
              await expectFetchedFor(page, requests, projection, stepped);
            } else {
              expect(requests.urls).toEqual([]);
              expect(await features(page), 'features kept').toBe(before);
            }
          });
        }

        test('Panning fetches for the new centre', async ({ page }) => {
          await moveTo(page, requests, CENTRE, PAN.zoom);
          requests.clear();
          await moveTo(page, requests, PAN.centre, PAN.zoom);
          await expectFetchedFor(
            page,
            requests,
            projection,
            steppedZoom(PAN.zoom)
          );
        });
      }
    );
  }
}
