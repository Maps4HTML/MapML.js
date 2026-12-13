// No upstream original: written for docs/OPEN-ISSUES.md issue 2 ("WGS84's
// pcrs is defined as its gcrs"), CONTRACT.md "WGS84 extents".
//
// WGS84's pcrs is a plane that goes on past the earth, numerically equal to
// longitude and latitude where it is on the earth. An extent's pcrs box is
// reported as it is; its gcrs box is the part of it that is on the earth
// (longitude ±180, latitude ±90), or NaN where none of it is. Renaming the
// pcrs axes easting/northing (they were longitude/latitude) changed no
// value, so nothing here observes it.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';

// A 600x400 WGS84 viewer at the given view, holding `layers`.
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
      <mapml-viewer projection="WGS84" lat="${lat}" lon="${lon}" zoom="${zoom}" width="600" height="400">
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
const expectBox = (box, expected) =>
  expected.forEach((value, i) =>
    Number.isNaN(value)
      ? expect(box[i]).toBeNaN()
      : expect(box[i]).toBeCloseTo(value, 6)
  );

test.describe('WGS84 extents', { tag: '@WGS84' }, () => {
  requires(test, 'WGS84');

  test('At zoom 0 the view is bigger than the earth: its gcrs is the earth', async ({
    page
  }) => {
    await load(page, { lat: 0, lon: 0, zoom: 0 });
    const { pcrs, gcrs } = await extentBoxes(page);
    // 300px and 200px either side of the centre, at 0.703125 per pixel
    expectBox(pcrs, [-210.9375, 140.625, 210.9375, -140.625]);
    expectBox(gcrs, [-180, 90, 180, -90]);
  });

  test('A view past the antimeridian ends its gcrs there', async ({ page }) => {
    await load(page, { lat: 10, lon: 175, zoom: 2 });
    const { pcrs, gcrs } = await extentBoxes(page);
    // the view's right edge, 300px of 0.17578125 east of 175
    expect(pcrs[2]).toBeGreaterThan(227);
    expectBox(gcrs, [pcrs[0], pcrs[1], 180, pcrs[3]]);
  });

  test('A view past the north pole ends its gcrs there', async ({ page }) => {
    await load(page, { lat: 80, lon: 0, zoom: 2 });
    const { pcrs, gcrs } = await extentBoxes(page);
    // the view's top edge, 200px of 0.17578125 north of 80
    expect(pcrs[1]).toBeGreaterThan(115);
    expectBox(gcrs, [pcrs[0], 90, pcrs[2], pcrs[3]]);
  });

  test("A layer's extent off the earth keeps its pcrs; its gcrs is the part on the earth", async ({
    page
  }) => {
    await load(
      page,
      { lat: 0, lon: 0, zoom: 0 },
      `<map-layer id="around" label="Around the earth" checked>
        <map-meta name="extent" content="top-left-easting=-200,top-left-northing=100,bottom-right-easting=200,bottom-right-northing=-100"></map-meta>
      </map-layer>
      <map-layer id="across" label="Across the antimeridian" checked>
        <map-meta name="extent" content="top-left-easting=170,top-left-northing=10,bottom-right-easting=250,bottom-right-northing=0"></map-meta>
      </map-layer>
      <map-layer id="beyond" label="Beyond the antimeridian" checked>
        <map-meta name="extent" content="top-left-easting=200,top-left-northing=10,bottom-right-easting=300,bottom-right-northing=0"></map-meta>
      </map-layer>
      <map-layer id="whole" label="Nothing sets its extent" checked></map-layer>`
    );
    const around = await extentBoxes(page, '#around');
    expectBox(around.pcrs, [-200, 100, 200, -100]);
    expectBox(around.gcrs, [-180, 90, 180, -90]);
    const across = await extentBoxes(page, '#across');
    expectBox(across.pcrs, [170, 10, 250, 0]);
    expectBox(across.gcrs, [170, 10, 180, 0]);
    const beyond = await extentBoxes(page, '#beyond');
    expectBox(beyond.pcrs, [200, 10, 300, 0]);
    expectBox(beyond.gcrs, [NaN, NaN, NaN, NaN]);
    // the projection's bounds: its tile matrix at zoom 0, which is the earth
    const whole = await extentBoxes(page, '#whole');
    expectBox(whole.pcrs, [-180, 90, 180, -90]);
    expectBox(whole.gcrs, [-180, 90, 180, -90]);
  });

  test("A feature's extent off the earth has no gcrs", async ({ page }) => {
    await load(
      page,
      { lat: 0, lon: 0, zoom: 0 },
      `<map-layer label="Features" checked>
        <map-feature id="off" zoom="0">
          <map-geometry cs="pcrs"><map-linestring><map-coordinates>190 0 200 10</map-coordinates></map-linestring></map-geometry>
        </map-feature>
        <map-feature id="on" zoom="0">
          <map-geometry cs="pcrs"><map-linestring><map-coordinates>170 0 190 10</map-coordinates></map-linestring></map-geometry>
        </map-feature>
      </map-layer>`
    );
    const off = await extentBoxes(page, '#off');
    expectBox(off.pcrs, [190, 10, 200, 0]);
    expectBox(off.gcrs, [NaN, NaN, NaN, NaN]);
    const on = await extentBoxes(page, '#on');
    expectBox(on.pcrs, [170, 10, 190, 0]);
    expectBox(on.gcrs, [170, 10, 180, 0]);
  });
});
