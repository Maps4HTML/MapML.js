// No upstream original: written for docs/OPEN-ISSUES.md issue 5 ("A CBMTILE
// extent's gcrs isn't a box"), CONTRACT.md "Extent gcrs".
//
// An extent's gcrs is the longitude and latitude of its pcrs box's
// bottom-left and top-right corners, written as a box (MapML.js
// Util._convertAndFormatPCRS): topLeft takes the bottom-left corner's
// longitude and the top-right corner's latitude, bottomRight the reverse. In
// CBMTILE (Lambert conformal conic) that isn't a box: its "top" latitude can
// be south of its "bottom" one. A gcrs <map-meta name="extent"> is read the
// same way, its values as given, so an extent's gcrs written into one (Copy
// Extent in gcrs) gives back the same pcrs box. The corners are checked
// against proj4 with the projection's definition.
import { test, expect } from '@playwright/test';
import proj4 from 'proj4';
import { requires } from '../../helpers/capabilities.js';

const CBMTILE =
  '+proj=lcc +lat_1=49 +lat_2=77 +lat_0=49 +lon_0=-95 +x_0=0 +y_0=0 +ellps=GRS80 +datum=NAD83 +units=m +no_defs';
const lcc = proj4('EPSG:4326', CBMTILE);

// The gcrs MapML.js gives a pcrs box [left, top, right, bottom].
const cornersGcrs = ([left, top, right, bottom]) => {
  const [west, south] = lcc.inverse([left, bottom]);
  const [east, north] = lcc.inverse([right, top]);
  return [west, north, east, south];
};

// A 600x400 CBMTILE viewer at the given view, holding `layers`.
const load = async (page, { lat, lon, zoom }, layers = '') => {
  await page.goto('empty.html', { waitUntil: 'networkidle' });
  await page.setContent(
    `<!doctype html>
    <html>
    <head>
      <meta charset="UTF-8">
      <script type="module" src="mapml.js"></script>
    </head>
    <body>
      <mapml-viewer projection="CBMTILE" lat="${lat}" lon="${lon}" zoom="${zoom}" width="600" height="400">
        ${layers}
      </mapml-viewer>
    </body>
    </html>`,
    { waitUntil: 'networkidle' }
  );
  await page.waitForLoadState('load');
  await page.locator('mapml-viewer').evaluate((v) => v.whenLayersReady());
};

// An element's (or the viewer's) extent, as [left, top, right, bottom]
// boxes.
const extentBoxes = (page, selector = 'mapml-viewer') =>
  page.locator(selector).evaluate((el) => {
    const { topLeft: tl, bottomRight: br } = el.extent;
    const box = (cs) => [
      tl[cs].horizontal,
      tl[cs].vertical,
      br[cs].horizontal,
      br[cs].vertical
    ];
    return { pcrs: box('pcrs'), gcrs: box('gcrs') };
  });
const expectBox = (box, expected, digits) =>
  expected.forEach((value, i) => expect(box[i]).toBeCloseTo(value, digits));

// A southern Canada band, Vancouver Island to Newfoundland: its top-right
// corner is south of its bottom-left one.
const BAND = [-1000000, 300000, 3500000, 0];
const BAND_META = `<map-meta name="extent" content="top-left-easting=${BAND[0]},top-left-northing=${BAND[1]},bottom-right-easting=${BAND[2]},bottom-right-northing=${BAND[3]}"></map-meta>`;

test.describe('Extent gcrs in CBMTILE', { tag: '@CBMTILE' }, () => {
  requires(test, 'CBMTILE');

  for (const view of [
    // the whole of Canada and beyond, past the north pole
    { lat: 60, lon: -90, zoom: 0 },
    { lat: 45, lon: -75, zoom: 4 }
  ]) {
    test(`viewer.extent's gcrs is its pcrs box's corners (${view.lat}, ${view.lon}, zoom ${view.zoom})`, async ({
      page
    }) => {
      await load(page, view);
      const { pcrs, gcrs } = await extentBoxes(page);
      expectBox(gcrs, cornersGcrs(pcrs), 6);
    });
  }

  test("A layer's extent gcrs is its pcrs box's corners, not a box", async ({
    page
  }) => {
    await load(
      page,
      { lat: 50, lon: -80, zoom: 1 },
      `<map-layer id="band" label="Band" checked>${BAND_META}</map-layer>`
    );
    const { pcrs, gcrs } = await extentBoxes(page, '#band');
    expectBox(pcrs, BAND, 1);
    expectBox(gcrs, cornersGcrs(BAND), 6);
    // its top latitude is south of its bottom one
    expect(gcrs[1]).toBeLessThan(gcrs[3]);
  });

  test('An extent written in gcrs gives back its pcrs box', async ({
    page
  }) => {
    await load(
      page,
      { lat: 50, lon: -80, zoom: 1 },
      `<map-layer id="band" label="Band" checked>${BAND_META}</map-layer>`
    );
    // the extent copied in gcrs (as Copy Extent writes it), in a layer's
    // <map-meta>, and in a <map-extent>'s, whose link has no location
    // inputs and so takes its extent from it
    await page.locator('mapml-viewer').evaluate(async (v) => {
      const { topLeft: tl, bottomRight: br } =
        v.querySelector('#band').extent;
      const meta = `<map-meta name="extent" content="top-left-longitude=${tl.gcrs.horizontal}, top-left-latitude=${tl.gcrs.vertical}, bottom-right-longitude=${br.gcrs.horizontal}, bottom-right-latitude=${br.gcrs.vertical}"></map-meta>`;
      v.insertAdjacentHTML(
        'beforeend',
        `<map-layer id="layer" label="Layer" checked>${meta}</map-layer>
        <map-layer label="Extent" checked>
          <map-extent id="extent" units="CBMTILE" checked>
            ${meta}
            <map-input name="z" type="zoom" min="0" max="3"></map-input>
            <map-link id="link" rel="tile" tref="nothing/{z}.png"></map-link>
          </map-extent>
        </map-layer>`
      );
      await v.whenLayersReady();
    });
    for (const selector of ['#layer', '#extent', '#link']) {
      const { pcrs } = await extentBoxes(page, selector);
      expectBox(pcrs, BAND, 1);
    }
  });
});
