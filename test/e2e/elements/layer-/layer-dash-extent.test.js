// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/layer-/layer-dash-extent.test.js.
//
// The extent of a <layer->, MapML.js's legacy name for <map-layer>, in a
// CBMTILE viewer (layer-dash-extent.html): from its <map-extent>'s
// <map-input>s, from <map-meta>s added to that extent or to the layer, and
// from <map-feature>s added and removed. The ports define only <map-layer>,
// so they skip it (capability `layer-`, D3); its <map-layer> twin,
// elements/map-layer/layer-extent, tests the same behaviour for them.
//
// Upstream compared bounds with Leaflet's L.bounds, imported from the test
// server, and its tests built on each other's page; here bounds are plain
// numbers and each test loads its own page (D4).
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';

// A layer's or feature's extent as a pcrs box.
const pcrsBox = (el) => {
  const { topLeft, bottomRight, zoom } = el.extent;
  return {
    xmin: topLeft.pcrs.horizontal,
    ymin: bottomRight.pcrs.vertical,
    xmax: bottomRight.pcrs.horizontal,
    ymax: topLeft.pcrs.vertical,
    zmin: zoom.minZoom,
    zmax: zoom.maxZoom,
    zminNative: zoom.minNativeZoom,
    zmaxNative: zoom.maxNativeZoom
  };
};
const contains = (outer, inner) =>
  outer.xmin <= inner.xmin &&
  outer.ymin <= inner.ymin &&
  outer.xmax >= inner.xmax &&
  outer.ymax >= inner.ymax;

// The inline layer's extent before anything is added: its <map-extent>'s
// <map-input>s. The <map-meta>s inside its <map-link> are ignored.
const expectInputExtent = (bounds) => {
  expect(bounds.xmin).toBeCloseTo(-2651735.99, 1);
  expect(bounds.ymin).toBeCloseTo(-991413.9, 1);
  expect(bounds.xmax).toBeCloseTo(904271.1, 1);
  expect(bounds.ymax).toBeCloseTo(2564593.2, 1);
  expect(bounds.zmin).toEqual(3);
  expect(bounds.zmax).toEqual(17);
  expect(bounds.zmaxNative).toEqual(17);
  expect(bounds.zminNative).toEqual(3);
};

test.describe(
  'layer- local/inline extent source tests',
  { tag: ['@layer-', '@CBMTILE'] },
  () => {
    requires(test, 'layer-', 'CBMTILE');

    test.beforeEach(async ({ page }) => {
      await page.goto('layer-dash-extent.html', { waitUntil: 'networkidle' });
      await page.waitForLoadState('load');
      // viewer.whenLayersReady() covers <map-layer>s only.
      await page.evaluate(() =>
        Promise.all(
          [...document.querySelectorAll('layer-')].map((l) => l.whenReady())
        )
      );
    });

    test('layer-.extent min/maxZoom from map-inputs', async ({ page }) => {
      const inline = page.getByTestId('inline-layer');
      let zoomBounds = await inline.evaluate((l) => l.extent.zoom);
      expect(zoomBounds.minZoom).toEqual(3);
      expect(zoomBounds.maxZoom).toEqual(17);

      const remote = page.getByTestId('remote-layer');
      zoomBounds = await remote.evaluate((l) => l.extent.zoom);
      expect(zoomBounds.minZoom).toEqual(0);
      expect(zoomBounds.maxZoom).toEqual(17);
    });

    test('layer-.extent bounds from map-inputs', async ({ page }) => {
      const tilematrix17 = (l) => ({
        xmin: l.extent.topLeft.tilematrix[17].horizontal,
        ymin: l.extent.topLeft.tilematrix[17].vertical,
        xmax: l.extent.bottomRight.tilematrix[17].horizontal,
        ymax: l.extent.bottomRight.tilematrix[17].vertical
      });
      let bounds = await page.getByTestId('inline-layer').evaluate(tilematrix17);
      expect(bounds).toEqual({
        xmin: 27000,
        ymin: 31000,
        xmax: 30000,
        ymax: 34000
      });
      bounds = await page.getByTestId('remote-layer').evaluate(tilematrix17);
      expect(bounds).toEqual({
        xmin: 26484,
        ymin: 29750,
        xmax: 32463,
        ymax: 34475
      });
    });

    test('layer-.extent bounds update when map-extent changes extent due to map-meta', async ({
      page
    }) => {
      const inline = page.getByTestId('inline-layer');
      expectInputExtent(await inline.evaluate(pcrsBox));

      // Move the <map-link>'s extent and zoom <map-meta>s into the
      // <map-extent>, where they are in scope.
      await page.evaluate(() => {
        const metaExtent = document.querySelector('[data-testid=large-extent]');
        const zoomMeta = document.querySelector(
          '[data-testid=large-zoom-bounds]'
        );
        document
          .querySelector('[data-testid=inline-extent]')
          .insertAdjacentElement('afterbegin', metaExtent);
        metaExtent.insertAdjacentElement('afterend', zoomMeta);
      });
      const bounds = await inline.evaluate(pcrsBox);
      expect(bounds.xmin).toEqual(-5329325);
      expect(bounds.ymin).toEqual(-5601788);
      expect(bounds.xmax).toEqual(5915489);
      expect(bounds.ymax).toEqual(5643026);
      // The zoom <map-meta> sets the display zooms; the native zooms are
      // still the <map-input>'s min/max.
      expect(bounds.zmin).toEqual(5);
      expect(bounds.zmax).toEqual(21);
      expect(bounds.zmaxNative).toEqual(17);
      expect(bounds.zminNative).toEqual(3);
    });

    test('layer-.extent bounds update with addition of map-meta children', async ({
      page
    }) => {
      // The <layer->'s MutationObserver must pick up a <map-meta name=zoom>
      // and <map-meta name=extent> added as its children.
      const inline = page.getByTestId('inline-layer');
      expectInputExtent(await inline.evaluate(pcrsBox));

      await inline.evaluate((l) => {
        const metaExtent = document.querySelector('[data-testid=large-extent]');
        const zoomMeta = document.querySelector(
          '[data-testid=large-zoom-bounds]'
        );
        l.insertAdjacentElement('afterbegin', metaExtent);
        metaExtent.insertAdjacentElement('afterend', zoomMeta);
      });
      const bounds = await inline.evaluate(pcrsBox);
      expect(bounds.xmin).toEqual(-5329325);
      expect(bounds.ymin).toEqual(-5601788);
      expect(bounds.xmax).toEqual(5915489);
      expect(bounds.ymax).toEqual(5643026);
      // The layer's zoom <map-meta> is the fallback for links with none of
      // their own, so it sets the display zooms (5-21) of the extent's
      // link, as when the page loads with it in place.
      expect(bounds.zmin).toEqual(5);
      expect(bounds.zmax).toEqual(21);
      // Native zooms are the <map-input>'s min/max.
      expect(bounds.zmaxNative).toEqual(17);
      expect(bounds.zminNative).toEqual(3);
    });

    test(`layer- .extent bounds change with added / removed child map-features`, async ({
      page
    }) => {
      const newFeature = `<map-feature data-testid="f1" zoom="0" min="0" max="11"><map-geometry cs="pcrs"><map-linestring>
                        <map-coordinates>-7195964 5732985 4048850 5732985 4048850 -5511829 -7195964 -5511829 -7195964 5732985
                        </map-coordinates></map-linestring></map-geometry>
                      </map-feature>`;
      const inline = page.getByTestId('inline-layer');
      const before = await inline.evaluate(pcrsBox);

      const feature = await inline.evaluate((l, f) => {
        l.insertAdjacentHTML('beforeend', f);
        const { topLeft, bottomRight } = l.querySelector(
          '[data-testid=f1]'
        ).extent;
        return {
          xmin: topLeft.pcrs.horizontal,
          ymin: bottomRight.pcrs.vertical,
          xmax: bottomRight.pcrs.horizontal,
          ymax: topLeft.pcrs.vertical
        };
      }, newFeature);
      expect(contains(before, feature)).toBe(false);

      const withFeature = await inline.evaluate(pcrsBox);
      expect(contains(withFeature, feature)).toBe(true);

      await inline.evaluate((l) => l.querySelector('[data-testid=f1]').remove());
      const after = await inline.evaluate(pcrsBox);
      expect(contains(after, feature)).toBe(false);
    });
  }
);
