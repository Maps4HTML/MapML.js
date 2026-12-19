// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/templatedImageLayer.test.js.
//
// templatedImageLayer.html is a full-window CBMTILE <map is="web-map"> with
// "Toporama", a <map-link rel="image"> to images/toporama_en.jpg, which
// serves the same picture whatever the BBOX, and "Static MapML with tiles".
//
// Upstream ran the shared isVisible, zoomLimit and extentProperty suites,
// then, in one persistent context with slowMo, where each test went on from
// the state the previous one left: panned up five times with the keyboard,
// unchecked and checked the layer in the layer control, and read Leaflet's
// `_location` of the image (that the image was placed at the view, not where
// it was before the pan); and, after four keyboard moves, counted Leaflet's
// loaded images (that the previous images were removed). Each test now loads
// the page itself (D4), and the image is judged by pixels (D5). The picture
// covers the view, so after the toggle the map must look as it did before
// it. An opaque picture hides any image left beneath it, so the removal test
// serves the same picture made half transparent: after moves that end where
// the map started, the map must look as it did at load. Its moves are
// upstream's keys in another order (up, left, down, right), so that every
// move is to a view not seen before, and fetches.
//
// templatedImageLayerOSMTILE.html is an OSMTILE counterpart (D3), whose
// location inputs have no min/max (the whole projection). The CBMTILE tests
// run again on a <mapml-viewer> counterpart,
// templatedImageLayerMapmlViewer.html, since the layer isn't the viewer
// element's own (D3).
//
// Added, from MapML-OpenLayers test/templated-image.test.js and MapML-MapLibre
// tests/wms-image.spec.ts: the image fetched is of the view, the map's size,
// with the tref's other parameters as they are; removing the layer takes its
// image off the map. Added with the port tests, batch 6, from
// MapML-OpenLayers test/templated-image-select.test.js: the link's
// <map-select name="style"> fills the STYLES of the request, and choosing
// another option in the layer control fetches the image of the view again
// with it (docs/CONTRACT.md, "Select elements").
//
// Added for docs/CONTRACT.md "WGS84 extents" and "Location inputs", from the
// experiments' projections/WGS84 (GeoServer WMS layers): in WGS84 an image
// link's view may reach past the poles and the antimeridian, and its image,
// asked for in that box as it is, is drawn over the view. The image is
// painted here for each request's BBOX, with a square at a known place on
// the earth and another past the antimeridian, and each must be drawn where
// that place is on the map.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { crc32, deflateSync } from 'node:zlib';
import {
  trackRequests,
  mapPixels,
  countDifferingPixels,
  boxOfColour
} from '../../helpers/render.js';
import { openSelect } from '../../helpers/viewer.js';
import { open, viewer } from './general/open.js';

import isVisible from './general/isVisible.js';
import zoomLimit from './general/zoomLimit.js';
import extentProperty from './general/extentProperty.js';

let expectedPCRS = {
    topLeft: {
      horizontal: -6207743.103886206,
      vertical: 3952277.216154434
    },
    bottomRight: {
      horizontal: 3952277.216154434,
      vertical: -3362085.3441706896
    }
  },
  expectedGCRS = {
    topLeft: {
      horizontal: -136.9120743861578,
      vertical: 54.8100849543377
    },
    bottomRight: {
      horizontal: -6.267177352336376,
      vertical: 6.5831982143623975
    }
  };

const IMAGES = /\/images\/toporama_en\.jpg\?/;
const PROJECTIONS = {
  CBMTILE: {
    files: {
      'web-map': 'templatedImageLayer.html',
      'mapml-viewer': 'templatedImageLayerMapmlViewer.html'
    },
    crs: 'EPSG:3978'
  },
  OSMTILE: {
    files: { 'mapml-viewer': 'templatedImageLayerOSMTILE.html' },
    crs: 'EPSG:3857'
  }
};

for (const [is, file] of Object.entries(PROJECTIONS.CBMTILE.files)) {
  test.describe(
    `Playwright templatedImage Layer Tests (${is})`,
    { tag: ['@CBMTILE', `@${is}`] },
    () => {
      requires(test, 'CBMTILE', ...viewerNeeds(is));
      isVisible.test(file, 2, 2);
      zoomLimit.test(file, 1, 0);
      extentProperty.test(file, expectedPCRS, expectedGCRS);
    }
  );
}
// The middle of the map, clear of the controls.
const SIZE = 400;
// How far apart (in any channel) two captures of the same thing may be.
const TOLERANCE = 2;

// The map, once it has looked the same for a second.
async function steady(page) {
  let previous = null;
  let same = 0;
  for (let i = 0; i < 80; i++) {
    const current = await mapPixels(page, undefined, SIZE);
    same = previous?.equals(current) ? same + 1 : 0;
    if (same === 4) return current;
    previous = current;
    await page.waitForTimeout(250);
  }
  throw new Error('the map kept changing');
}

const centre = (page) =>
  viewer(page).evaluate((v) => {
    const { topLeft: tl, bottomRight: br } = v.extent;
    return [
      (tl.pcrs.horizontal + br.pcrs.horizontal) / 2,
      (tl.pcrs.vertical + br.pcrs.vertical) / 2
    ];
  });

// Press `key` on the focused map, and wait for the move and what it draws.
async function pan(page, key) {
  const before = await centre(page);
  await page.keyboard.press(key);
  await expect.poll(() => centre(page)).not.toEqual(before);
  return steady(page);
}

// Uncheck or check `label` in the layer control, then move the pointer off
// it, so the control closes.
async function toggle(page, label) {
  await viewer(page).getByTestId('layer-control').hover();
  await viewer(page)
    .getByTestId('layer-control')
    .getByRole('checkbox', { name: label, exact: true })
    .click();
  const box = await viewer(page).boundingBox();
  await page.mouse.move(box.x + 10, box.y + box.height / 2);
}

// The query parameters of an image request.
const params = (url) => Object.fromEntries(new URL(url).searchParams);

// The view's pcrs box [left, bottom, right, top], the map's size, and the
// size of a pixel on each axis.
const view = (page) =>
  viewer(page).evaluate((v) => {
    const { topLeft: tl, bottomRight: br } = v.extent;
    const { clientWidth: width, clientHeight: height } = v;
    return {
      width,
      height,
      bbox: [
        tl.pcrs.horizontal,
        br.pcrs.vertical,
        br.pcrs.horizontal,
        tl.pcrs.vertical
      ],
      pixel: [
        (br.pcrs.horizontal - tl.pcrs.horizontal) / width,
        (tl.pcrs.vertical - br.pcrs.vertical) / height
      ]
    };
  });

// The last image `requests` fetched is of the view, the map's size; its
// query parameters.
async function expectFetchedForView(page, requests) {
  await expect.poll(() => requests.urls.length).toBeGreaterThan(0);
  const { width, height, bbox, pixel } = await view(page);
  const request = params(requests.urls.at(-1));
  expect(+request.WIDTH).toBe(width);
  expect(+request.HEIGHT).toBe(height);
  const fetchedBbox = request.BBOX.split(',').map(Number);
  fetchedBbox.forEach((value, i) =>
    expect(
      Math.abs(value - bbox[i]),
      `BBOX ${fetchedBbox} is the view's ${bbox} to within a pixel`
    ).toBeLessThanOrEqual(pixel[i % 2])
  );
  return request;
}

// The real picture, half transparent, as a PNG.
async function translucentImage(page) {
  const png = await page.evaluate(async () => {
    const response = await fetch('/images/toporama_en.jpg');
    const image = await createImageBitmap(await response.blob());
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext('2d');
    context.globalAlpha = 0.5;
    context.drawImage(image, 0, 0);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  });
  return Buffer.from(png, 'base64');
}

for (const [projection, { files, crs }] of Object.entries(PROJECTIONS)) {
  for (const [is, file] of Object.entries(files)) {
    test.describe(
      `Templated image layer (${projection}, ${is})`,
      { tag: [`@${projection}`, `@${is}`] },
      () => {
        requires(test, projection, ...viewerNeeds(is));

        let requests;
        test.beforeEach(async ({ page }) => {
          requests = trackRequests(page, IMAGES);
          await open(page, file);
        });

        test("Fetches the image of the view, with the tref's other parameters", async ({
          page
        }) => {
          await steady(page);
          const request = await expectFetchedForView(page, requests);
          expect(request.CRS).toBe(crs);
          expect(request.m4h).toBe('t');
        });

        test('A <map-select> fills its variable in the image request, and choosing another option fetches the image again', async ({
          page
        }) => {
          await steady(page);
          expect((await expectFetchedForView(page, requests)).STYLES).toBe(
            'colour'
          );

          const next = trackRequests(
            page,
            /\/images\/toporama_en\.jpg\?.*STYLES=grey/
          );
          const style = await openSelect(viewer(page), {
            layer: 'Toporama',
            extent: 'Toporama image',
            name: 'style'
          });
          await style.selectOption('grey');
          expect((await expectFetchedForView(page, next)).STYLES).toBe('grey');
        });

        test('Templated image layer position when turn it off then on', async ({
          page
        }) => {
          await steady(page);
          await page.keyboard.press('Tab');
          for (let i = 0; i < 5; ++i) await pan(page, 'ArrowUp');
          const panned = await steady(page);
          await expectFetchedForView(page, requests);

          await toggle(page, 'Toporama');
          const off = await steady(page);
          expect(
            await countDifferingPixels(page, off, panned, TOLERANCE),
            'the image is gone'
          ).toBeGreaterThan((SIZE * SIZE) / 2);

          await toggle(page, 'Toporama');
          const on = await steady(page);
          expect(
            await countDifferingPixels(page, on, panned, TOLERANCE),
            'the image is drawn over the view'
          ).toBe(0);
        });

        test('Templated image layer - remove previous image on moveend', async ({
          page
        }) => {
          const translucent = await translucentImage(page);
          await page.route(IMAGES, (route) =>
            route.fulfill({ contentType: 'image/png', body: translucent })
          );
          await open(page, file);
          const atLoad = await steady(page);
          requests.clear();

          await page.keyboard.press('Tab');
          for (const key of ['ArrowUp', 'ArrowLeft', 'ArrowDown']) {
            const fetched = new Set(requests.urls).size;
            await pan(page, key);
            expect(new Set(requests.urls).size, `${key} fetched`).toBe(
              fetched + 1
            );
          }
          const back = await pan(page, 'ArrowRight');
          expect(
            await countDifferingPixels(page, back, atLoad, TOLERANCE),
            'only the image of the view is drawn'
          ).toBe(0);
        });

        test('Removing the layer takes its image off the map', async ({
          page
        }) => {
          const drawn = await steady(page);
          const layer = viewer(page).locator(':scope > map-layer').first();
          await layer.evaluate((l) => (l.checked = false));
          const without = await steady(page);
          expect(
            await countDifferingPixels(page, without, drawn, TOLERANCE)
          ).toBeGreaterThan((SIZE * SIZE) / 2);
          await layer.evaluate((l) => (l.checked = true));
          expect(
            await countDifferingPixels(
              page,
              await steady(page),
              drawn,
              TOLERANCE
            )
          ).toBe(0);

          await layer.evaluate((l) => l.remove());
          expect(
            await countDifferingPixels(
              page,
              await steady(page),
              without,
              TOLERANCE
            )
          ).toBe(0);
        });
      }
    );
  }
}

// A WIDTH x HEIGHT PNG of the pcrs box BBOX (west, south, east, north),
// transparent but for each of `squares`: [west, south, east, north, [r, g, b]].
function paintedPng(bbox, width, height, squares) {
  const [west, south, east, north] = bbox;
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (const [w, s, e, n, rgb] of squares) {
    const x0 = Math.max(0, Math.round(((w - west) / (east - west)) * width));
    const x1 = Math.min(
      width,
      Math.round(((e - west) / (east - west)) * width)
    );
    const y0 = Math.max(
      0,
      Math.round(((north - n) / (north - south)) * height)
    );
    const y1 = Math.min(
      height,
      Math.round(((north - s) / (north - south)) * height)
    );
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        rows.set([...rgb, 255], y * (width * 4 + 1) + 1 + x * 4);
      }
    }
  }
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type), data])));
    return Buffer.concat([length, Buffer.from(type), data, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const RED = [255, 0, 0];
const BLUE = [0, 0, 255];
const GREEN = [0, 160, 0];
// On the earth, and past the antimeridian (where the image still has to be
// drawn over the view, whatever the server puts there).
const SQUARES = [
  [0, 0, 30, 30, RED],
  [150, 0, 175, 20, BLUE],
  [185, 0, 200, 20, GREEN]
];

test.describe('Templated image layer (WGS84)', { tag: '@WGS84' }, () => {
  requires(test, 'WGS84');

  // A 600x400 WGS84 viewer at `view`, its image link answered with the
  // squares painted for the requested box.
  async function load(page, { lat, lon, zoom }) {
    const requests = [];
    await page.route('**/wgs84-image?*', (route) => {
      const params = new URL(route.request().url()).searchParams;
      const bbox = params.get('BBOX').split(',').map(Number);
      requests.push(bbox);
      return route.fulfill({
        contentType: 'image/png',
        body: paintedPng(
          bbox,
          +params.get('WIDTH'),
          +params.get('HEIGHT'),
          SQUARES
        )
      });
    });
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
          <map-layer label="Painted" checked>
            <map-extent units="WGS84" checked hidden>
              <map-input name="w" type="width"></map-input>
              <map-input name="h" type="height"></map-input>
              <map-input name="xmin" type="location" units="pcrs" axis="easting" position="top-left"></map-input>
              <map-input name="ymin" type="location" units="pcrs" axis="northing" position="bottom-left"></map-input>
              <map-input name="xmax" type="location" units="pcrs" axis="easting" position="top-right"></map-input>
              <map-input name="ymax" type="location" units="pcrs" axis="northing" position="top-left"></map-input>
              <map-link rel="image" tref="wgs84-image?BBOX={xmin},{ymin},{xmax},{ymax}&amp;WIDTH={w}&amp;HEIGHT={h}"></map-link>
            </map-extent>
          </map-layer>
        </mapml-viewer>
      </body>
      </html>`,
      { waitUntil: 'networkidle' }
    );
    await page.waitForLoadState('load');
    await page.locator('mapml-viewer').evaluate((v) => v.whenLayersReady());
    await expect.poll(() => requests.length).toBeGreaterThan(0);
    return requests;
  }

  // Where the square [west, south, east, north] is on the map: [[left,
  // right], [top, bottom]] in px from its top left, from the view's pcrs box.
  const placeOf = async (page, [west, south, east, north]) => {
    const { topLeft, bottomRight } = await page
      .locator('mapml-viewer')
      .evaluate((v) => v.extent);
    const x = (e) =>
      ((e - topLeft.pcrs.horizontal) /
        (bottomRight.pcrs.horizontal - topLeft.pcrs.horizontal)) *
      600;
    const y = (n) =>
      ((topLeft.pcrs.vertical - n) /
        (topLeft.pcrs.vertical - bottomRight.pcrs.vertical)) *
      400;
    return [
      [x(west), x(east)],
      [y(north), y(south)]
    ];
  };

  // The box of `colour` on the map, once the drawing has settled.
  async function drawnBox(page, colour) {
    let box;
    await expect
      .poll(async () => {
        box = await boxOfColour(
          page,
          await page.locator('mapml-viewer').screenshot(),
          colour,
          40
        );
        return box;
      })
      .not.toBeNull();
    return box;
  }

  // to within 3px: the squares are painted in whole pixels of the image,
  // whose box needn't start on one
  const expectPlace = (drawn, expected) =>
    // the box's last pixel is one short of its far edge
    [0, 1].forEach((axis) => {
      expect(Math.abs(drawn[axis][0] - expected[axis][0])).toBeLessThanOrEqual(
        3
      );
      expect(
        Math.abs(drawn[axis][1] + 1 - expected[axis][1])
      ).toBeLessThanOrEqual(3);
    });

  test('At zoom 0, the image of a view past the poles is drawn over the view', async ({
    page
  }) => {
    const requests = await load(page, { lat: 0, lon: 0, zoom: 0 });
    // the view's box as it is: 300px and 200px either side of the centre
    [-210.9375, -140.625, 210.9375, 140.625].forEach((value, i) =>
      expect(requests.at(-1)[i]).toBeCloseTo(value, 6)
    );
    // every square is on the map, the green one past the antimeridian
    for (const [west, south, east, north, colour] of SQUARES) {
      expectPlace(
        await drawnBox(page, colour),
        await placeOf(page, [west, south, east, north])
      );
    }
  });

  test('The image of a view across the antimeridian is drawn over the view', async ({
    page
  }) => {
    const requests = await load(page, { lat: 10, lon: 170, zoom: 2 });
    // its east edge past 180
    expect(requests.at(-1)[2]).toBeGreaterThan(200);
    expectPlace(
      await drawnBox(page, BLUE),
      await placeOf(page, [150, 0, 175, 20])
    );
    expectPlace(
      await drawnBox(page, GREEN),
      await placeOf(page, [185, 0, 200, 20])
    );
  });
});
