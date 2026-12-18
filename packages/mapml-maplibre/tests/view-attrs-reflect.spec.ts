// Port-specific, kept (test/docs/PLAN.md, D1): a fractional zoom, driven
// through MapLibre's jumpTo (internals); no MapML API asks for one. The rest of
// what it tested is in the cross-port suite, test/e2e.
import { expect, test, type Page, type Route } from './hermetic-test';

/**
 * A fractional MapLibre zoom reflects as the nearest whole level, as
 * MapML.js's Leaflet snaps every zoom (`zoomSnap: 1`). Driven through
 * `renderer.map.jumpTo`: no MapML API asks for a fractional zoom. The rest
 * of the `lat` / `lon` / `zoom` reflection (kept as written until the map
 * moves, written once it has, the setters) is tested for every
 * implementation by mapml-test api/general/domApi.js and
 * mapml-viewer/general/mapml-viewer.js (port tests batch 10).
 */

const FIXTURE = '/demo/';

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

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

/**
 * Programmatically move the map to (lon, lat, zoom) via
 * `map.jumpTo`, and resolve once MapLibre has fired the `moveend`
 * event (and therefore our reflection handler has run). Returns
 * synchronously to Playwright once the promise inside the page
 * resolves.
 */
async function jumpAndAwaitMoveend(
  page: Page,
  lon: number,
  lat: number,
  zoom: number
): Promise<void> {
  await page.evaluate(
    async ({ lon, lat, zoom }) => {
      const v = document.querySelector('mapml-viewer') as unknown as {
        renderer: {
          map: {
            once(e: string, cb: () => void): void;
            jumpTo(o: { center: [number, number]; zoom: number }): void;
          };
          toNativeZoom(z: number): number;
        };
      };
      // `zoom` is a MapML zoom; MapLibre's own zoom scale is the renderer's.
      await new Promise<void>((resolve) => {
        v.renderer.map.once('moveend', () => resolve());
        v.renderer.map.jumpTo({ center: [lon, lat], zoom: v.renderer.toNativeZoom(zoom) });
      });
    },
    { lon, lat, zoom }
  );
}

test.describe('lat / lon / zoom attribute reflection', () => {
  test.beforeEach(async ({ page }) => {
    // Stub OSM tile server so the fixture loads without hitting the network.
    await page.route('**/tile.openstreetmap.org/**', (route: Route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: ONE_PIXEL_PNG })
    );
    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await waitForReady(page);
  });


  test('a fractional zoom lands on the nearest whole level (Leaflet zoomSnap: 1)', async ({
    page
  }) => {
    // MapML.js's Leaflet map snaps every zoom to a whole level
    // (`_limitZoom` rounds), so a jump to 4.7 shows — and reflects — 5.
    await jumpAndAwaitMoveend(page, 0, 0, 4.7);
    const zoomAttr = await page.locator('mapml-viewer').evaluate((el) => el.getAttribute('zoom'));
    expect(zoomAttr).toBe('5');
  });
});
