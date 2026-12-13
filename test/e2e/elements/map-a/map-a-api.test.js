// No upstream original: MapML.js's src/map-a.js defined <map-a>'s href,
// target, type and inplace properties but was never registered (and its href
// setter recursed, its inplace setter wrote "inpalce" and its getter returned
// a string). Moved in from MapML-MapLibre tests/map-a.spec.ts (attribute
// reflection); CONTRACT.md "Anchor elements: <map-a>". Runs in OSMTILE and
// CBMTILE (D3) on map-a-api.html / map-a-apiCBMTILE.html: one square linked
// as a whole, in place, to a MapML layer.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';

const PROJECTIONS = {
  OSMTILE: {
    file: 'map-a-api.html',
    // a layer the square doesn't link to, and its label
    other: 'data/osmtile/osmtile-nw.mapml',
    otherLabel: 'OpenStreetMap (test tiles, north-west)'
  },
  CBMTILE: {
    file: 'map-a-apiCBMTILE.html',
    other: 'cbmtgeom.mapml',
    otherLabel: 'Canada Base Map - Geometry'
  }
};

const viewer = (page) => page.locator('mapml-viewer');
const anchor = (page) => page.locator('map-a');
const preview = (page) =>
  page.locator('.mapml-link-preview').filter({ visible: true });

for (const [projection, config] of Object.entries(PROJECTIONS)) {
  test.describe(`<map-a> API (${projection})`, { tag: `@${projection}` }, () => {
    requires(test, projection);

    test.beforeEach(async ({ page }) => {
      // the linked layers' remote tiles aren't needed
      await page.route(/^https:\/\//, (route) => route.abort());
      await page.goto(config.file, { waitUntil: 'networkidle' });
      await page.waitForLoadState('load');
      await viewer(page).evaluate((map) => map.whenLayersReady());
    });

    test('<map-a> is defined, and its properties read its attributes', async ({
      page
    }) => {
      expect(
        await page.evaluate(() => {
          const a = document.querySelector('map-a');
          return {
            defined: customElements.get('map-a') !== undefined,
            upgraded: a instanceof customElements.get('map-a'),
            href: a.href,
            target: a.target,
            type: a.type,
            inplace: a.inplace
          };
        })
      ).toEqual({
        defined: true,
        upgraded: true,
        href: await anchor(page).getAttribute('href'),
        target: '_blank',
        type: '',
        inplace: true
      });
      // without attributes: empty strings, and not in place
      expect(
        await page.evaluate(() => {
          const a = document.createElement('map-a');
          return {
            href: a.href,
            target: a.target,
            type: a.type,
            inplace: a.inplace
          };
        })
      ).toEqual({ href: '', target: '', type: '', inplace: false });
    });

    test("Setting <map-a>'s properties sets its attributes", async ({
      page
    }) => {
      const attributes = await anchor(page).evaluate((a) => {
        const read = () => ({
          href: a.getAttribute('href'),
          target: a.getAttribute('target'),
          type: a.getAttribute('type'),
          inplace: a.getAttribute('inplace')
        });
        a.href = 'https://example.org/';
        a.target = '_self';
        a.type = 'text/html';
        a.inplace = false;
        const set = read();
        a.inplace = true;
        return { set, inplace: read().inplace };
      });
      expect(attributes).toEqual({
        set: {
          href: 'https://example.org/',
          target: '_self',
          type: 'text/html',
          inplace: null
        },
        inplace: ''
      });
    });

    test("Changing <map-a>'s href changes where its feature's link goes", async ({
      page
    }) => {
      await anchor(page).evaluate((a, href) => (a.href = href), config.other);
      // the link preview shows the new href once the feature is drawn again
      // (onto the map first: MapML.js removes a preview shown by a pointer
      // entering the map and a link at once)
      const stop = viewer(page).getByRole('link', { name: 'Linked square' });
      const expected = new URL(config.other, page.url()).href;
      await expect(async () => {
        await viewer(page).hover({ position: { x: 10, y: 290 }, force: true });
        await stop.hover({ force: true });
        await expect(preview(page).locator('p')).toHaveText(expected, {
          timeout: 1000
        });
      }).toPass();
      // and following it adds that layer
      await page.mouse.move(0, 0);
      await stop.focus();
      await page.keyboard.press('Enter');
      await expect
        .poll(() =>
          viewer(page).evaluate((map) => [...map.layers].map((l) => l.label))
        )
        .toEqual(['Linked square', config.otherLabel]);
    });
  });
}
