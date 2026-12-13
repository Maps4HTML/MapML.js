// The scenarios of mapml-viewer/mapml-viewerHeightAndWidthAttributes.test.js
// (<mapml-viewer>) and web-map/mapHeightAndWidthAttributes.test.js
// (<map is="web-map">), which upstream (MapML.js test/e2e/mapml-viewer/
// mapml-viewerHeightAndWidthAttributes.test.js and test/e2e/web-map/
// mapHeightAndWidthAttributes.test.js) duplicated.
//
// Upstream's five tests shared one persistent context, the second reading the
// sizes the first had set. Each test now loads its own page (D4), in CBMTILE
// on upstream's fixtures and in OSMTILE on their *OSMTILE.html counterparts
// (D3). "Testing Validity of Width and Height Attributes" read the private
// viewer._container.style; the size is now judged by the element's computed
// style and box (D2). Upstream's two "Only ... Added" tests checked only that
// the attribute was set, and each set the other dimension than its title
// says; they now set the dimension their title names and check that it sizes
// the map while the other keeps the default object size.
//
// Added: the whole map is the attributes' size, not just the element's box
// (its extent, and its controls in the box's corners), and so is it after
// the window is resized; the `width` and `height` properties set the
// attributes, as an <img>'s do. From MapML-MapLibre tests/web-map.spec.ts:
// a viewer with neither attributes nor author CSS has a 2px inset border
// around its default object size, which frameborder="0" removes.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../../helpers/capabilities.js';
import { CONTROLS, VIEWERS, createViewer } from '../../../helpers/viewer.js';

// The default object size (docs/CONTRACT.md "Default object size"); the
// fixtures remove the border.
const DEFAULT = [300, 150];

/**
 * `fixtures`: for each projection, the fixture files: `attributes` (a viewer
 * with width and height attributes, `size` [width, height]), `window` (a
 * viewer that CSS makes fill the window) and `none` (a viewer with neither
 * attribute nor CSS size), e.g. `{ CBMTILE: { attributes, size, window,
 * none }, OSMTILE: ... }`. `blank`: a page with no viewer and no CSS.
 */
export default function heightAndWidth(viewerKind, fixtures, blank) {
  const viewer = `body > ${VIEWERS[viewerKind].selector}`;

  async function load(page, fixture) {
    await page.goto(fixture, { waitUntil: 'networkidle' });
    await page.waitForLoadState('load');
    await page.locator(viewer).evaluate((v) => v.whenLayersReady());
  }

  // The viewer's size as its properties, attributes, computed style and box
  // say, and its extent's size in pixels (tcrs units) at its zoom.
  function size(page) {
    return page.locator(viewer).evaluate((v) => {
      const box = v.getBoundingClientRect();
      const style = getComputedStyle(v);
      const { topLeft, bottomRight } = v.extent;
      const zoom = +v.zoom;
      return {
        properties: [v.width, v.height],
        attributes: [v.getAttribute('width'), v.getAttribute('height')],
        style: [style.width, style.height],
        box: [box.width, box.height],
        extent: [
          Math.round(
            bottomRight.tcrs[zoom].horizontal - topLeft.tcrs[zoom].horizontal
          ),
          Math.round(
            bottomRight.tcrs[zoom].vertical - topLeft.tcrs[zoom].vertical
          )
        ]
      };
    });
  }

  // The map is [width, height] in every respect: properties, computed style,
  // box and extent. Polled: an implementation may follow its element's size
  // a frame later.
  async function expectMapSize(page, [width, height]) {
    await expect
      .poll(async () => {
        const { properties, style, box, extent } = await size(page);
        return { properties, style, box, extent };
      })
      .toEqual({
        properties: [width, height],
        style: [`${width}px`, `${height}px`],
        box: [width, height],
        extent: [width, height]
      });
  }

  // The layer control is in the box's top right corner and the attribution
  // in its bottom right one: the map's chrome follows its size.
  // From MapML-MapLibre tests/smoke.spec.ts (port tests, batch 10): zoom,
  // reload and fullscreen down the top left, the layer control top right,
  // the scale bottom left, the attribution bottom right. A map created at
  // the default object size has no fullscreen control (CONTRACT.md "Control
  // lifecycle").
  async function expectControlsInCorners(page) {
    const host = await page.locator(viewer).boundingBox();
    const right = host.x + host.width;
    const bottom = host.y + host.height;
    const box = async (name) => {
      const control = page.getByTestId(CONTROLS[name]);
      return (await control.count()) ? control.boundingBox() : null;
    };
    const [layer, attribution, zoom, reload, fullscreen, scale] =
      await Promise.all(
        ['layer', 'attribution', 'zoom', 'reload', 'fullscreen', 'scale'].map(
          box
        )
      );
    for (const [name, box] of [
      ['layer control', layer],
      ['attribution', attribution]
    ]) {
      expect(box.x + box.width, name).toBeLessThanOrEqual(right);
      expect(box.x + box.width, name).toBeGreaterThan(right - 20);
    }
    const left = [
      ['zoom', zoom],
      ['reload', reload],
      ['fullscreen', fullscreen],
      ['scale', scale]
    ].filter(([, box]) => box);
    for (const [name, box] of left) {
      expect(box.x, name).toBeGreaterThanOrEqual(host.x);
      expect(box.x, name).toBeLessThan(host.x + 20);
    }
    expect(layer.y).toBeLessThan(host.y + 20);
    expect(zoom.y).toBeLessThan(host.y + 20);
    expect(reload.y).toBeGreaterThanOrEqual(zoom.y + zoom.height);
    if (fullscreen) {
      expect(fullscreen.y).toBeGreaterThanOrEqual(reload.y + reload.height);
    }
    for (const [name, box] of [
      ['attribution', attribution],
      ['scale', scale]
    ]) {
      expect(box.y + box.height, name).toBeLessThanOrEqual(bottom);
      expect(box.y + box.height, name).toBeGreaterThan(bottom - 20);
    }
  }

  for (const [projection, files] of Object.entries(fixtures)) {
    test.describe(
      `Adding Width and Height Attribute to ${viewerKind} (${projection})`,
      { tag: [`@${projection}`, `@${viewerKind}`] },
      () => {
        requires(test, projection, ...viewerNeeds(viewerKind));

        test(`Setting New Width and Height Attributes to ${viewerKind}`, async ({
          page
        }) => {
          await load(page, files.attributes);
          await expectMapSize(page, files.size);

          await page.locator(viewer).evaluate((v) => {
            v.setAttribute('width', '700');
            v.setAttribute('height', '700');
          });
          await expectMapSize(page, [700, 700]);
          await expectControlsInCorners(page);
        });

        test('Testing Validity of Width and Height Attributes', async ({
          page
        }) => {
          await load(page, files.attributes);
          const { attributes, style } = await size(page);
          expect(attributes).toEqual(files.size.map(String));
          expect(style).toEqual(attributes.map((a) => `${a}px`));
          await expectControlsInCorners(page);

          // The properties set the attributes.
          await page.locator(viewer).evaluate((v) => {
            v.width = 640;
            v.height = 320;
          });
          expect((await size(page)).attributes).toEqual(['640', '320']);
          await expectMapSize(page, [640, 320]);
          await expectControlsInCorners(page);
        });

        test('Map Property Dimension Match On Window Size Change', async ({
          page
        }) => {
          await load(page, files.window);
          // The page's CSS makes the map fill the window.
          const { width, height } = page.viewportSize();
          await expectMapSize(page, [width, height]);

          await page.setViewportSize({ width: 300, height: 300 });
          await expectMapSize(page, [300, 300]);
          await expectControlsInCorners(page);
        });

        test('Only Width Added to A Map With No Width OR Height Attributes', async ({
          page
        }) => {
          await load(page, files.none);
          expect((await size(page)).attributes).toEqual([null, null]);
          await expectMapSize(page, DEFAULT);

          await page
            .locator(viewer)
            .evaluate((v) => v.setAttribute('width', '500'));
          expect((await size(page)).attributes).toEqual(['500', null]);
          await expectMapSize(page, [500, DEFAULT[1]]);
        });

        test('Only Height Added to A Map With No Width OR Height Attributes', async ({
          page
        }) => {
          await load(page, files.none);
          expect((await size(page)).attributes).toEqual([null, null]);
          await expectMapSize(page, DEFAULT);

          await page
            .locator(viewer)
            .evaluate((v) => v.setAttribute('height', '500'));
          expect((await size(page)).attributes).toEqual([null, '500']);
          await expectMapSize(page, [DEFAULT[0], 500]);
          await expectControlsInCorners(page);
        });

        test('A map with no size has the default object size and border', async ({
          page
        }) => {
          await page.goto(blank, { waitUntil: 'networkidle' });
          await page.waitForLoadState('load');
          const map = await createViewer(
            page,
            { projection, zoom: 2, lat: 45, lon: -90 },
            { is: viewerKind }
          );
          const border = () =>
            map.evaluate((v) => {
              const style = getComputedStyle(v);
              return [style.borderTopStyle, style.borderTopWidth];
            });
          expect(await border()).toEqual(['inset', '2px']);
          expect(await map.boundingBox()).toMatchObject({
            width: DEFAULT[0] + 4,
            height: DEFAULT[1] + 4
          });
          expect((await size(page)).extent).toEqual(DEFAULT);

          await map.evaluate((v) => v.setAttribute('frameborder', '0'));
          expect(await border()).toEqual(['inset', '0px']);
          await expectMapSize(page, DEFAULT);
        });
      }
    );
  }
}
