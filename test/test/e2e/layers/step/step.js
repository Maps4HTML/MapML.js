// What featureStep.test.js and imageStep.test.js share: a `<map-input
// type="zoom" step>` makes its extent's `rel="features"` and `rel="image"`
// links fetch for the multiple of `step` at or below the map's zoom (the
// stepped zoom), with the view's centre at that zoom's scale
// (CONTRACT.md "Feature and image zooms").
import { expect } from '@playwright/test';
import { ANY_VIEWER } from '../../../helpers/viewer.js';
import { mapPixels } from '../../../helpers/render.js';

export const VIEWER = ANY_VIEWER;
export const STEP = 3;
export const SIZE = 200;

// The PCRS units per pixel at each zoom (the projections' TCRS definitions).
export const RESOLUTIONS = {
  CBMTILE: [
    38364.660062653464, 22489.62831258996, 13229.193125052918,
    7937.5158750317505, 4630.2175937685215, 2645.8386250105837
  ],
  OSMTILE: [0, 1, 2, 3, 4, 5, 6, 7, 8].map((z) => 156543.03392804097 / 2 ** z)
};

export const steppedZoom = (zoom) => Math.floor(zoom / STEP) * STEP;

export async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
}

// The map, once it has looked the same, and fetched nothing more, for a
// second: the implementation has fetched and drawn what this view needs.
export async function settle(page, requests) {
  let previous = null;
  let count = -1;
  let same = 0;
  for (let i = 0; i < 80; i++) {
    const current = await mapPixels(page, VIEWER, SIZE);
    const n = requests.urls.length;
    same = previous?.equals(current) && n === count ? same + 1 : 0;
    if (same === 4) return current;
    previous = current;
    count = n;
    await page.waitForTimeout(250);
  }
  throw new Error('the map kept changing');
}

export async function moveTo(page, requests, [lat, lon], zoom) {
  await page
    .locator(VIEWER)
    .evaluate((v, [lat, lon, zoom]) => v.zoomTo(lat, lon, zoom), [
      lat,
      lon,
      zoom
    ]);
  await expect.poll(() => page.locator(VIEWER).evaluate((v) => +v.zoom)).toBe(
    zoom
  );
  return settle(page, requests);
}

// The map's size, and the PCRS box [left, bottom, right, top] of the view
// around its centre at `zoom`'s scale.
export async function viewAt(page, projection, zoom) {
  const { tl, br, width, height } = await page
    .locator(VIEWER)
    .evaluate((v) => ({
      tl: v.extent.topLeft.pcrs,
      br: v.extent.bottomRight.pcrs,
      width: v.clientWidth,
      height: v.clientHeight
    }));
  const x = (tl.horizontal + br.horizontal) / 2;
  const y = (tl.vertical + br.vertical) / 2;
  const r = RESOLUTIONS[projection][zoom];
  return {
    width,
    height,
    resolution: r,
    bbox: [
      x - (width / 2) * r,
      y - (height / 2) * r,
      x + (width / 2) * r,
      y + (height / 2) * r
    ]
  };
}

// Whether `bbox` is `expected` to within a pixel at `resolution`.
export function sameBbox(bbox, { bbox: expected, resolution }) {
  return bbox.every((value, i) => Math.abs(value - expected[i]) <= resolution);
}

export function expectBbox(bbox, view) {
  expect(sameBbox(bbox, view), `bbox ${bbox} vs ${view.bbox}`).toBe(true);
}

// How unlike `capture` is to `reference` magnified `scale` times about its
// centre: the mean difference of their colour channels (0 to 255), both
// averaged over blocks of 10px first, so how each implementation resamples
// an image doesn't count.
export function magnifiedDifference(page, capture, reference, scale = 1) {
  return page.evaluate(
    async ({ captures, scale }) => {
      const [c, r] = await Promise.all(
        captures.map(async (b64) =>
          createImageBitmap(
            await (await fetch(`data:image/png;base64,${b64}`)).blob()
          )
        )
      );
      const n = Math.round(c.width / 10);
      const average = (image, sx, sy, sw, sh) => {
        const canvas = new OffscreenCanvas(n, n);
        const context = canvas.getContext('2d');
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, sx, sy, sw, sh, 0, 0, n, n);
        return context.getImageData(0, 0, n, n).data;
      };
      const a = average(c, 0, 0, c.width, c.height);
      const w = r.width / scale;
      const h = r.height / scale;
      const b = average(r, (r.width - w) / 2, (r.height - h) / 2, w, h);
      let sum = 0;
      for (let i = 0; i < a.length; i += 4) {
        for (let k = 0; k < 3; k++) sum += Math.abs(a[i + k] - b[i + k]);
      }
      return sum / ((a.length / 4) * 3);
    },
    { captures: [capture, reference].map((b) => b.toString('base64')), scale }
  );
}
