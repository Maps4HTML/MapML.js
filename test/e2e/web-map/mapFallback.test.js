// New for all implementations (test/docs/PLAN.md). A <mapml-viewer> in a
// <map is="web-map"> is that map's JavaScript fallback: where the <map>
// becomes a viewer, the fallback and its MapML stay inert, and the <map>'s
// layers are its own; where it doesn't (WebKit, which has no customized
// built-ins), the fallback is the map, and the <map>'s own MapML, its
// <map-caption> among it, isn't page content.
//
// mapFallbackNotUpgraded.html builds its <map> with a script, which is how
// Chromium leaves a <map is="web-map"> unupgraded too (see the fixture).
//
// Inert means quiet, too: the MapML elements of a map that never runs mustn't
// wait for it and give up, so the tests wait out MapML.js's 10 second
// whenReady() timeouts and expect nothing on the console.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { trackRequests } from '../../helpers/render.js';

function trackConsole(page) {
  const messages = [];
  page.on('pageerror', (e) => messages.push(e.message));
  page.on('console', (m) => {
    // Chromium's own GPU driver diagnostics, for a WebGL renderer's reads.
    if (/GL Driver Message/.test(m.text())) return;
    messages.push(`${m.type()}: ${m.text()}`);
  });
  return messages;
}

const settle = (page) => page.waitForTimeout(11000);

test.describe('A mapml-viewer fallback in a web-map', () => {
  requires(test, 'web-map');

  test('Stays inert while the web-map is the viewer', async ({ page }) => {
    test.setTimeout(40000);
    const messages = trackConsole(page);
    const requests = trackRequests(page, /fallback/);

    await page.goto('mapFallback.html', { waitUntil: 'networkidle' });
    await page.waitForLoadState('load');
    const map = page.getByTestId('map');
    expect(
      await map.evaluate(async (m) => {
        await m.whenLayersReady();
        return [...m.layers].map((l) => l.label);
      })
    ).toEqual(["The map's layer"]);

    const control = map.getByTestId('layer-control');
    await control.hover();
    await expect(
      control.getByRole('group', { name: "The map's layer", exact: true })
    ).toBeVisible();
    await expect(control.getByRole('group', { name: /fallback/ })).toHaveCount(
      0
    );

    await settle(page);
    expect(requests.urls).toEqual([]);
    expect(messages).toEqual([]);
  });

  test('Is the map where the web-map never upgrades', async ({ page }) => {
    test.setTimeout(40000);
    const messages = trackConsole(page);
    const requests = trackRequests(page, /fallback/);
    const mapRequests = trackRequests(page, /\?map/);

    await page.goto('mapFallbackNotUpgraded.html', {
      waitUntil: 'networkidle'
    });
    await page.waitForLoadState('load');
    const map = page.getByTestId('map');
    expect(await map.evaluate((m) => m.constructor === HTMLMapElement)).toBe(
      true
    );

    const fallback = page.getByTestId('fallback');
    expect(
      await fallback.evaluate(async (v) => {
        await v.whenLayersReady();
        return [...v.layers].map((l) => l.label);
      })
    ).toEqual(["The fallback's layer"]);
    await expect(fallback).toBeVisible();
    await expect.poll(() => requests.urls.length).toBeGreaterThan(0);

    const control = fallback.getByTestId('layer-control');
    await control.hover();
    await expect(
      control.getByRole('group', { name: "The fallback's layer", exact: true })
    ).toBeVisible();

    // The <map>'s caption names a map that isn't drawn: it isn't page content.
    await expect(map.locator(':scope > map-caption')).toBeHidden();
    await settle(page);
    expect(mapRequests.urls).toEqual([]);
    expect(messages).toEqual([]);
  });
});
