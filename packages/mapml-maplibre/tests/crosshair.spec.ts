// Port-specific, kept (test/docs/PLAN.md, D1): Shift+ArrowUp doesn't tilt the
// map: MapLibre's own keyboard handler (its Shift+Arrow pitch) is replaced
// (renderer internals). The rest of what it tested is in the cross-port suite,
// test/e2e.
import { expect, test, type Page, type Route } from './hermetic-test';

/**
 * MapLibre's own keyboard handler is replaced by MapML.js's bindings on the
 * map canvas: this guards that its Shift+Arrow pitch binding is gone. The
 * bindings themselves are tested in mapml-test, on every implementation:
 * the pan step in test/e2e/core/history.test.js, Shift and Ctrl with an
 * arrow, and Shift with + or -, in test/e2e/core/kbdAttribution.test.js. The
 * crosshair tests that were here are in test/e2e/core/reticle.test.js.
 */

const FIXTURE = '/demo/wms-query.html';

const EMPTY_FC = JSON.stringify({
  type: 'FeatureCollection',
  features: []
});

/**
 * Route both fixture backends to empty FeatureCollection responses, so
 * the test makes no network requests and opens no popup.
 */
async function stubEmpty(page: Page): Promise<void> {
  const empty = (route: Route): Promise<void> =>
    route.fulfill({
      status: 200,
      contentType: 'application/geo+json',
      body: EMPTY_FC
    });
  await page.route('**/q-mapij.example.test/**', empty);
  await page.route('**/q-gcrs.example.test/**', empty);
}

async function waitForReady(page: Page): Promise<void> {
  await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
  await page.evaluate(async () => {
    const v = document.querySelector('mapml-viewer') as unknown as {
      renderer: { map: { loaded(): boolean; once(e: string, cb: () => void): void } };
    };
    if (v.renderer.map.loaded()) return;
    await new Promise<void>((resolve) => v.renderer.map.once('idle', resolve));
  });
}

async function focusCanvas(page: Page): Promise<void> {
  // MapLibre's canvas has `tabindex="0"`. Focus it directly rather
  // than through Tab so the test is deterministic across host-page
  // tab-order variation.
  await page.evaluate(() => {
    const v = document.querySelector('mapml-viewer') as HTMLElement;
    const canvas = v.shadowRoot!.querySelector<HTMLElement>('.maplibregl-canvas');
    canvas?.focus();
  });
}

/**
 * MapLibre's default keyboard handler is disabled at renderer init, and
 * MapML.js's bindings are installed on the canvas `keydown` instead, so
 * MapLibre's stock Shift+Arrow (change bearing / pitch) is intentionally
 * shadowed — authors who want tilt/rotate use the NavigationControl
 * compass or the API instead.
 */
test.describe('MapLibre keyboard handler', () => {
  test('Shift+ArrowUp does NOT tilt the map (MapLibre default is shadowed)', async ({
    page
  }) => {
    // MapLibre's stock keyboard handler binds Shift+Arrow to
    // pitch/bearing changes. Our replacement pans instead. Assert
    // pitch stays 0 after Shift+ArrowUp.
    await stubEmpty(page);
    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await waitForReady(page);
    await focusCanvas(page);

    const initialPitch = await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer') as unknown as {
        renderer: { map: { getPitch(): number; once(e: string, cb: () => void): void } };
      };
      (window as unknown as { __pitchPromise: Promise<void> }).__pitchPromise =
        new Promise<void>((resolve) => {
          v.renderer.map.once('idle', () => resolve());
        });
      return v.renderer.map.getPitch();
    });

    await page.keyboard.press('Shift+ArrowUp');
    // Give MapLibre a full render frame — if our handler panned
    // instead of pitching, moveend fires and idle follows. If (bug)
    // MapLibre's stock handler applied a pitch change, idle also
    // follows. Either way idle settles the assertion.
    await page.evaluate(() =>
      Promise.race([
        (window as unknown as { __pitchPromise: Promise<void> }).__pitchPromise,
        new Promise<void>((r) => setTimeout(r, 300))
      ])
    );

    const finalPitch = await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer') as unknown as {
        renderer: { map: { getPitch(): number } };
      };
      return v.renderer.map.getPitch();
    });
    expect(finalPitch).toBe(initialPitch);
  });
});
