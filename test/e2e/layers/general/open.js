// Shared by the layers/general suites, which take an upstream fixture and test
// its first viewer, the one upstream's selectors found (docs/PLAN.md, D4:
// every test loads the fixture afresh).
import { expect } from '@playwright/test';
import { ANY_VIEWER } from '../../../helpers/viewer.js';

export const viewer = (page) => page.locator(ANY_VIEWER).first();

/** Load `path` and wait for its viewers' layers. */
export async function open(page, path) {
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page
    .locator(ANY_VIEWER)
    .evaluateAll((viewers) =>
      Promise.all(viewers.map((v) => v.whenLayersReady()))
    );
}

/**
 * Click the zoom-in (`direction` 'in') or zoom-out button `times` times,
 * each time waiting for the map to reach the next zoom.
 */
export async function clickZoom(page, direction, times) {
  const button = viewer(page).getByTestId(`zoom-${direction}-button`);
  const step = direction === 'in' ? 1 : -1;
  for (let i = 0; i < times; i++) {
    const zoom = await viewer(page).evaluate((v) => +v.zoom);
    await button.click();
    await expect
      .poll(() => viewer(page).evaluate((v) => +v.zoom))
      .toBe(zoom + step);
  }
}
