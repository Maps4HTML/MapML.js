/**
 * `@playwright/test`, with OpenStreetMap's tile server stubbed out.
 *
 * Several demo pages draw live `tile.openstreetmap.org` tiles. A spec
 * must not wait on a live server: `networkidle` then depends on it, and
 * at low zooms (where a wide map shows world copies and MapLibre fetches
 * each copy's tiles) Chromium can leave a duplicate tile request open
 * for 30 s. Every spec imports `test` from here; the tiles are served
 * as a 1x1 PNG (their requests still fire), and a spec's own
 * `page.route` for them still takes precedence.
 */
import { test as base, type BrowserContext, type Page, type Route } from '@playwright/test';

export * from '@playwright/test';

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

/** The stub, for a spec that opens its own page or context. */
export async function stubOsmTiles(target: Page | BrowserContext): Promise<void> {
  await target.route('**/tile.openstreetmap.org/**', (route: Route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: ONE_PIXEL_PNG })
  );
}

export const test = base.extend<{ stubOsmTiles: void }>({
  stubOsmTiles: [
    async ({ page }, use) => {
      await stubOsmTiles(page);
      await use();
    },
    { auto: true }
  ]
});
