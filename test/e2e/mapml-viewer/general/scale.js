// The scenarios of mapml-viewer/mapml-viewerScale.test.js (<mapml-viewer>)
// and web-map/mapScale.test.js (<map is="web-map">), which upstream (MapML.js
// test/e2e/mapml-viewer/mapml-viewerScale.test.js and
// test/e2e/web-map/mapScale.test.js) duplicated with different fixtures.
//
// Upstream ran in one persistent context: its first test zoomed in with the
// zoom in button (on web-map up to the layer's maximum zoom, then pressed
// once more and saw nothing change), the second zoomed out from there, and
// each read the scale bar's live region a second after pressing Enter,
// without waiting for the page to load (so on a slow load, Tab went past the
// controls).
//
// Here each test loads its own page (D4), in CBMTILE on upstream's fixture
// and in OSMTILE on a counterpart (D3), and waits for map-moveend. The text
// is exact, as upstream's: every implementation measures and rounds the bar
// as MapML.js does (CONTRACT.md, "Scale bar"), and in CBMTILE, a conic
// projection, the scale varies across the view, so a bar measured anywhere
// but the map's left edge reads differently. Every reading also checks that
// the control's aria-label is the same text and that the bar is as long as
// the distance it announces.
//
// Added: zooming out to the layer's minimum, a move that keeps the zoom, the
// imperial units of M.options.announceScale, the live region's role, and the
// scale announced again when the map is focused, from MapML-OpenLayers
// test/scale.test.js and MapML-MapLibre tests/scale.spec.ts and
// tests/viewer-scale-values.spec.ts. Added with the port tests, batch 7,
// from MapML-MapLibre tests/projection-viewer.spec.ts: a key zoom in steps
// one level, to its scale, and (mapml-viewer) a WGS84 map's scale.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../../helpers/capabilities.js';
import { VIEWERS } from '../../../helpers/viewer.js';

const IMPERIAL = '{"announceScale":"imperial"}';

// No event says a map did not move. A move starts within a frame or two of
// the key press that causes it, so a map that hasn't moved after this long
// won't.
const STILL = 600;

/**
 * `projections`, by projection name:
 * - `file`: the fixture; `lat`, `lon`: where it starts;
 * - `metric`, `imperial`: the expected text at the fixture's zoom and at
 *   each zoom above it, in order;
 * - `atMax`: whether the last of those zooms is the layer's maximum, where
 *   zooming in changes nothing;
 * - `moved`: `{ lat, lon, text }`, elsewhere at the fixture's zoom, with a
 *   different metric text.
 */
export default function scale(viewerKind, projections) {
  const viewer = (page) => page.locator(VIEWERS[viewerKind].selector);
  const output = (page) =>
    viewer(page).locator('.mapml-screen-reader-output-scale');

  // Loads `file`. With `options`, the page's <map-options> becomes that JSON
  // (merged into the fixture's own, if it has one) before the
  // implementation reads it: a <map-options> has to be put in <head> by a
  // script, since the parser moves one written there into <body>.
  async function load(page, file, options) {
    if (options) {
      await page.route(`**/${file}`, async (route) => {
        const response = await route.fetch();
        const script = `<script>{
          const o = document.head.querySelector('map-options') ??
            document.head.appendChild(document.createElement('map-options'));
          o.innerHTML = JSON.stringify(
            Object.assign(JSON.parse(o.innerHTML || '{}'), ${options}));
        }</script>`;
        const body = (await response.text()).replace(
          '<script type="module"',
          `${script}<script type="module"`
        );
        await route.fulfill({ response, body });
      });
    }
    await page.goto(file, { waitUntil: 'networkidle' });
    await page.waitForLoadState('load');
    await viewer(page).evaluate((v) => v.whenLayersReady());
  }

  // The live region reads `text`, as does the control's aria-label, and the
  // bar is as long as the distance it announces: as long as the control's
  // box, less up to 6px of border and padding (MapML.js has 5, the others
  // none), give or take the distance's rounding to a tenth. The bar may be
  // animated to its new length (MapML-OpenLayers' is), so its length is
  // waited for.
  async function expectScale(page, text) {
    await expect(output(page)).toHaveText(text);
    const control = viewer(page).getByTestId('scale-control');
    await expect(control).toHaveAttribute('aria-label', text);
    const [distance, unit] = text.split(' ');
    const perUnit = await page.evaluate(
      (cm) => (96 * devicePixelRatio) / (cm ? 2.54 : 1),
      unit === 'centimeters'
    );
    const bar = +distance * perUnit;
    const rounding = 0.05 * perUnit;
    await expect
      .poll(async () => {
        const { width } = await control.boundingBox();
        return width >= bar - rounding && width <= bar + rounding + 6
          ? 'as long as announced'
          : `${width}px, announced ${bar}px`;
      })
      .toBe('as long as announced');
  }

  // Runs `act` and waits for the map-moveend it causes. The listener is in
  // place before `act` starts, or a quick move could end before it is.
  async function moved(page, act) {
    await viewer(page).evaluate((v) => {
      window.moved = new Promise((resolve) =>
        v.addEventListener('map-moveend', resolve, { once: true })
      );
    });
    await act();
    await page.evaluate(() => window.moved);
  }

  const zoomTo = (page, lat, lon, zoom) =>
    moved(page, () =>
      viewer(page).evaluate(
        (v, [lat, lon, zoom]) => v.zoomTo(lat, lon, zoom),
        [lat, lon, zoom]
      )
    );

  for (const [projection, p] of Object.entries(projections)) {
    test.describe(
      `${viewerKind} scale bar (${projection})`,
      { tag: [`@${projection}`, `@${viewerKind}`] },
      () => {
        requires(test, projection, ...viewerNeeds(viewerKind));
        // the fixture's zoom
        let start;

        test.beforeEach(async ({ page }) => {
          await load(page, p.file);
          start = +(await viewer(page).getAttribute('zoom'));
        });

        test('Output values are correct during zoom in', async ({ page }) => {
          await expectScale(page, p.metric[0]);
          await viewer(page).getByTestId('zoom-in-button').focus();
          for (let i = 1; i < p.metric.length; i++) {
            await moved(page, () => page.keyboard.press('Enter'));
            await expect(viewer(page)).toHaveAttribute('zoom', `${start + i}`);
            await expectScale(page, p.metric[i]);
          }
          if (p.atMax) {
            // At the layer's maximum zoom, zoom in is disabled (CONTRACT.md,
            // "Zoom limits") and does nothing.
            await expect(
              viewer(page).getByTestId('zoom-in-button')
            ).toBeDisabled();
            await page.keyboard.press('Enter');
            await page.waitForTimeout(STILL);
            await expect(viewer(page)).toHaveAttribute(
              'zoom',
              `${start + p.metric.length - 1}`
            );
            await expectScale(page, p.metric.at(-1));
          }
        });

        // Added, from MapML-MapLibre tests/projection-viewer.spec.ts: a
        // keyboard zoom steps one level, to that level's scale.
        test('A key zoom in gives the next level and its scale', async ({
          page
        }) => {
          await expectScale(page, p.metric[0]);
          // the first Tab focuses the map
          await page.keyboard.press('Tab');
          await moved(page, () => page.keyboard.press('Equal'));
          await expect(viewer(page)).toHaveAttribute('zoom', `${start + 1}`);
          await expectScale(page, p.metric[1]);
        });

        test('Output values are correct during zoom out', async ({ page }) => {
          const last = p.metric.length - 1;
          await zoomTo(page, p.lat, p.lon, start + last);
          await expectScale(page, p.metric[last]);
          await viewer(page).getByTestId('zoom-out-button').focus();
          for (let i = last - 1; i >= 0; i--) {
            await moved(page, () => page.keyboard.press('Enter'));
            await expect(viewer(page)).toHaveAttribute('zoom', `${start + i}`);
            await expectScale(page, p.metric[i]);
          }
        });

        test('Output follows a move that keeps the zoom', async ({ page }) => {
          await expectScale(page, p.metric[0]);
          await zoomTo(page, p.moved.lat, p.moved.lon, start);
          await expectScale(page, p.moved.text);
        });

        test('The scale is announced again when the map is focused', async ({
          page
        }) => {
          await expectScale(page, p.metric[0]);
          await expect(output(page)).toHaveAttribute('role', 'status');
          await expect(output(page)).toHaveAttribute('aria-live', 'polite');
          await expect(output(page)).toHaveAttribute('aria-atomic', 'true');
          await expect(
            viewer(page).getByTestId('scale-control')
          ).toHaveAttribute('tabindex', '0');
          // The live region is emptied, then given the text again, so that a
          // screen reader reads it out even though it hasn't changed.
          await output(page).evaluate((o) => {
            window.scaleTexts = [];
            new MutationObserver(() =>
              window.scaleTexts.push(o.textContent)
            ).observe(o, {
              childList: true,
              characterData: true,
              subtree: true
            });
          });
          await page.keyboard.press('Tab');
          await expect
            .poll(() => page.evaluate(() => window.scaleTexts))
            .toEqual(['', p.metric[0]]);
        });
      }
    );

    test.describe(
      `${viewerKind} scale bar, imperial (${projection})`,
      { tag: [`@${projection}`, `@${viewerKind}`] },
      () => {
        requires(test, projection, ...viewerNeeds(viewerKind));

        test('M.options.announceScale "imperial" gives inches and miles', async ({
          page
        }) => {
          await load(page, p.file, IMPERIAL);
          const start = +(await viewer(page).getAttribute('zoom'));
          await expectScale(page, p.imperial[0]);
          for (let i = 1; i < p.imperial.length; i++) {
            await zoomTo(page, p.lat, p.lon, start + i);
            await expectScale(page, p.imperial[i]);
          }
        });
      }
    );
  }
}
