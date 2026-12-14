// Port-specific, kept (test/docs/PLAN.md, D1): on a narrow (240px) map the
// search panel's close button stays on the map, this port's design experiment
// DE-3 (DESIGN-EXPERIMENTS.md); the other implementations hang it off a map
// that narrow. The rest of what it tested is in the cross-port suite, test/e2e.
import { expect, test } from '@playwright/test';

/**
 * `controlslist="search"` — the opt-in top-left magnifier ({@link SearchButton})
 * and its slide-in panel. Only the responsive close affordance (DE-3) is
 * tested here: on a map that is narrower than the panel + close ledge — e.g. a
 * phone-sized map that isn't the full width of the screen — the close button
 * must stay on-screen so the panel can always be dismissed without reloading.
 * MapML.js and MapML-MapLibre put it past the map's edge, so this is not in
 * the cross-port suite; the rest of the control is tested there (mapml-test
 * test/e2e/core/search*.test.js).
 *
 * The fixture map is 240px wide (< the upstream 250px panel + 24px ledge), so a
 * fixed-width panel would clip the close button off the right edge.
 */
const FIXTURE = '/test/fixtures/search.html';

async function gotoFixture(page) {
  await page.goto(FIXTURE, { waitUntil: 'load' });
  await page.waitForFunction(
    () => !!document.querySelector('mapml-viewer')?.shadowRoot?.querySelector(
      '.mapml-search-button'
    )
  );
}

test.beforeEach(async ({ page }) => {
  await gotoFixture(page);
});

test('the close affordance stays on-screen and dismisses the panel on a narrow map', async ({
  page
}) => {
  // Open the panel.
  await page.evaluate(() =>
    document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-search-button')
      .click()
  );
  await page.waitForFunction(() =>
    document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-search-panel')
      ?.classList.contains('mapml-search-panel-open')
  );

  // The close button must be fully inside the map area (not clipped off the
  // right edge), and actually visible.
  const rects = await page.evaluate(() => {
    const shadow = document.querySelector('mapml-viewer').shadowRoot;
    const close = shadow.querySelector('.mapml-search-close');
    const map = shadow.querySelector('.mapml-container');
    const c = close.getBoundingClientRect();
    const m = map.getBoundingClientRect();
    return {
      visibility: getComputedStyle(close).visibility,
      closeLeft: c.left,
      closeRight: c.right,
      closeWidth: c.width,
      mapLeft: m.left,
      mapRight: m.right
    };
  });
  expect(rects.visibility).toBe('visible');
  expect(rects.closeWidth).toBeGreaterThan(0);
  expect(rects.closeLeft).toBeGreaterThanOrEqual(rects.mapLeft);
  // The trap this guards against: close.right spilling past the map's right edge.
  expect(rects.closeRight).toBeLessThanOrEqual(rects.mapRight + 0.5);

  // Clicking it dismisses the panel — proving it is reachable and usable.
  await page.evaluate(() =>
    document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-search-close')
      .click()
  );
  await page.waitForFunction(() =>
    document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-search-panel')
      ?.hasAttribute('hidden')
  );
});
