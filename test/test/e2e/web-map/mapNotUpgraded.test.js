// New for all implementations (mapml-test docs/PLAN.md). In a browser without
// customized built-ins (WebKit), a <map is="web-map"> never upgrades, but the
// MapML elements in it are autonomous custom elements and still connect. They
// must leave the page as it is, so that the <img usemap> image map the <map>
// also holds is the fallback: no errors, no requests, no changes.
//
// mapNotUpgraded.html builds its <map> with a script, which is how Chromium
// leaves a <map is="web-map"> unupgraded too (see the fixture).
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { trackRequests } from '../../helpers/render.js';

const TAGS = [
  'map-caption',
  'map-layer',
  'map-meta',
  'map-style',
  'map-extent',
  'map-input',
  'map-link',
  'map-feature',
  'map-a'
];

test.describe('A web-map that never upgrades', () => {
  requires(test, 'web-map');

  test('Its MapML elements leave its image map as it is', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const requests = trackRequests(page, /\.mapml|\/osmtile\//);

    await page.goto('mapNotUpgraded.html', { waitUntil: 'networkidle' });
    await page.waitForLoadState('load');
    await page.evaluate(async (tags) => {
      await Promise.all(tags.map((t) => customElements.whenDefined(t)));
      // Let every connectedCallback and what it awaits run its course.
      await new Promise((r) => requestAnimationFrame(() => r()));
      await new Promise((r) => setTimeout(r, 6000));
    }, TAGS);

    const map = page.locator('map[name="fallback"]');
    expect(
      await map.evaluate((m) => m.constructor === HTMLMapElement)
    ).toBe(true);
    expect(errors).toEqual([]);
    expect(requests.urls).toEqual([]);
    await expect(map.locator('.mapml-web-map')).toHaveCount(0);
    await expect(page.locator('img[usemap="#fallback"]')).toBeVisible();
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(() => document.activeElement.getAttribute('alt'))
    ).toBe('An area of the image map');
  });
});
