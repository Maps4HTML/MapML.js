// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-a/map-a-inline-or-remote-templated.test.js.
// Upstream ran in one persistent context (its last test removed three of the
// four layers for good), judged "rendered" by Leaflet's private _groupEl, and
// read the link preview's text without checking it was shown. Here each test
// loads its own page (D4), in OSMTILE on upstream's fixture and again in
// CBMTILE on a counterpart, map-aCBMTILE.html (the same features in gcrs)
// (D3). A feature is judged rendered by its focus stop (CONTRACT.md "Feature
// focus stops"), with the other layers removed so the stops are the layer's
// own, and the link preview by CONTRACT.md "Link preview". The pointer is put
// on a feature by hovering its stop, which is located on it.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';

const PROJECTIONS = {
  OSMTILE: { file: 'map-a.html' },
  CBMTILE: { file: 'map-aCBMTILE.html' }
};

const LONG_URL =
  'http://localhost:8080/geoserver/tiger/wms?service=WMS&version=1.1.0&request=GetMap&layers=tiger%3Atiger_roads&bbox=-74.02722%2C40.684221%2C-73.907005%2C40.878178&width=476&height=768&srs=EPSG%3A4326&styles=&format=text%2Fmapml';

// Each layer of the fixture holds two features, of which the second is
// wrapped in a <map-a>: `layer` is its testid, `root` that of the element
// whose content they are (a templated link's response is in the link's
// shadow root), and `link` the linked feature's stop name and href.
const LOCATIONS = {
  inline: {
    direct: {
      layer: 'inline-features',
      root: 'inline-features',
      link: { name: 'Long href', href: LONG_URL }
    },
    templated: {
      layer: 'inline-templated',
      root: 'inline-templated-link',
      link: { name: 'Feature', href: 'https://example.org/' }
    }
  },
  remote: {
    direct: {
      layer: 'remote-features',
      root: 'remote-features',
      link: { name: 'Feature', href: 'https://example.org/' }
    },
    templated: {
      layer: 'remote-templated',
      root: 'remote-templated-link',
      link: { name: 'Feature', href: 'https://example.org/' }
    }
  }
};

const viewer = (page) => page.getByTestId('viewer');
const preview = (page) =>
  page.locator('.mapml-link-preview').filter({ visible: true });

// The <map-feature>s of an element's content: in its shadow root for a
// remote layer or a templated link, else its children.
const featureCounts = (page, root) =>
  page.getByTestId(root).evaluate((el) => {
    const inline = el.localName === 'map-layer' && !el.hasAttribute('src');
    const node = inline ? el : el.shadowRoot;
    return {
      features: node.querySelectorAll('map-feature').length,
      linked: node.querySelectorAll('map-feature:has(map-a)').length
    };
  });

// Remove every layer but `keep`.
const keepOnly = (page, keep) =>
  viewer(page).evaluate((map, keep) => {
    for (const layer of [...map.layers]) {
      if (layer.dataset.testid !== keep) layer.remove();
    }
  }, keep);

// The linked and the unlinked feature's stops (the unlinked one has no
// caption, so it is named "Feature").
const linkedStop = (page, { name }) =>
  page.getByRole('link', { name, exact: true });
const unlinkedStop = (page) =>
  page.getByRole('button', { name: 'Feature', exact: true });

const focusedName = (page) =>
  page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el.getAttribute('aria-label');
  });

for (const [projection, config] of Object.entries(PROJECTIONS)) {
  test.describe(
    `map-a loaded inline or remote, directly or via templated map-link tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await page.goto(config.file, { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        await viewer(page).evaluate((map) => map.whenLayersReady());
      });

      for (const [inlineOrRemote, ways] of Object.entries(LOCATIONS)) {
        for (const [way, location] of Object.entries(ways)) {
          const loaded =
            way === 'direct' ? 'loaded directly' : 'loaded via templated map-link';

          test(`${inlineOrRemote} map-a-wrapped-map-geometry ${loaded} creates a hyperlink`, async ({
            page
          }) => {
            // a templated link's response arrives after the map has moved
            await expect
              .poll(() => featureCounts(page, location.root))
              .toEqual({ features: 2, linked: 1 });
            // both are rendered: each is a focus stop, the linked one a link
            await keepOnly(page, location.layer);
            await expect(linkedStop(page, location.link)).toHaveCount(1);
            await expect(unlinkedStop(page)).toHaveCount(1);
          });

          // For the inline layer, this is upstream's "Long map-a href is
          // actionable, does not cause client to hang".
          test(`${inlineOrRemote} map-a-wrapped-map-geometry ${loaded}: hovering it shows its href in the link preview`, async ({
            page
          }) => {
            await keepOnly(page, location.layer);
            await expect(preview(page)).toHaveCount(0);
            // the stops are pointer-events: none on the canvas renderers
            await linkedStop(page, location.link).hover({ force: true });
            await expect(preview(page)).toHaveText(location.link.href);
            await unlinkedStop(page).hover({ force: true });
            await expect(preview(page)).toHaveCount(0);
            await linkedStop(page, location.link).hover({ force: true });
            await expect(preview(page)).toHaveText(location.link.href);
            // an empty part of the map, clear of the controls
            await viewer(page).hover({ position: { x: 150, y: 350 }, force: true });
            await expect(preview(page)).toHaveCount(0);
          });
        }
      }

      test('a linked feature shows its href in the link preview when hovered after its layer is checked again', async ({
        page
      }) => {
        // Unchecking and checking a layer adds its features to the map again
        // after their links were set up: the pointer entering the map and
        // the link with one move still shows the preview.
        const { layer, link } = LOCATIONS.inline.direct;
        await keepOnly(page, layer);
        await page.getByTestId(layer).evaluate((l) => (l.checked = false));
        await expect(linkedStop(page, link)).toHaveCount(0);
        await page.getByTestId(layer).evaluate((l) => (l.checked = true));
        await expect(linkedStop(page, link)).toHaveCount(1);
        await linkedStop(page, link).hover({ force: true });
        await expect(preview(page)).toHaveText(link.href);
      });

      test('a linked feature shows its href in the link preview while it has keyboard focus', async ({
        page
      }) => {
        const { link } = LOCATIONS.inline.direct;
        await keepOnly(page, LOCATIONS.inline.direct.layer);
        // the map, then the stop nearest its centre: the unlinked feature
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        expect(await focusedName(page)).toEqual('Feature');
        await expect(preview(page)).toHaveCount(0);
        await page.keyboard.press('ArrowDown');
        expect(await focusedName(page)).toEqual(link.name);
        await expect(preview(page)).toHaveText(link.href);
        await page.keyboard.press('ArrowDown');
        expect(await focusedName(page)).toEqual('Feature');
        await expect(preview(page)).toHaveCount(0);
      });
    }
  );
}
