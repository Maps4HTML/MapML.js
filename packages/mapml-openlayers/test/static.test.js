// Port-specific, kept (test/docs/PLAN.md, D1): how a static map's frozen zoom
// buttons look (this port's styling). The rest of what it tested is in the
// cross-port suite, test/e2e.
import { expect, test } from '@playwright/test';

/**
 * How a static map's zoom buttons look. The static attribute and the
 * `controlslist="static"` control are tested in mapml-test's
 * test/e2e/mapml-viewer/staticAttribute.test.js and staticControl.test.js.
 */
const FIXTURE = '/test/fixtures/static.html';

async function gotoFixture(page) {
  await page.goto(FIXTURE, { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
}

// The greyed-out look Leaflet gets from `.leaflet-disabled`; without it the
// frozen zoom buttons are indistinguishable from live ones.
function zoomButtonColors(page) {
  return page.evaluate(() => {
    const shadow = document.querySelector('mapml-viewer').shadowRoot;
    return [...shadow.querySelectorAll('.ol-zoom button')].map((b) => {
      const style = getComputedStyle(b);
      return [
        b.getAttribute('aria-disabled'),
        style.color,
        style.backgroundColor
      ];
    });
  });
}

test.beforeEach(async ({ page }) => {
  await gotoFixture(page);
});

// What the static attribute does to the map is tested in mapml-test's
// test/e2e/mapml-viewer/staticAttribute.test.js; how the frozen zoom buttons
// look is this port's styling.
test('a static map greys its zoom buttons out', async ({ page }) => {
  await page.evaluate(
    () => (document.querySelector('mapml-viewer').static = true)
  );
  expect(await zoomButtonColors(page)).toEqual([
    ['true', 'rgb(187, 187, 187)', 'rgb(244, 244, 244)'],
    ['true', 'rgb(187, 187, 187)', 'rgb(244, 244, 244)']
  ]);

  await page.evaluate(
    () => (document.querySelector('mapml-viewer').static = false)
  );
  expect(await zoomButtonColors(page)).toEqual([
    ['false', 'rgb(51, 51, 51)', 'rgb(255, 255, 255)'],
    ['false', 'rgb(51, 51, 51)', 'rgb(255, 255, 255)']
  ]);
});
