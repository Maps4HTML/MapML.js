// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/api/domApi-HTMLLayerElement.test.js. Upstream read each
// layer's name from Leaflet's MapLayer (`layer._layer.getName()`); here it is
// read where a user meets it: the layer's group in the layer control, which
// is named by the layer's name (aria-labelledby, as in MapML.js). The fixture
// sets the labels once the layers are ready, so the checks wait for them
// instead of sleeping.
//
// Added with the port tests, batch 9, from MapML-OpenLayers
// test/layer-loadedmetadata.test.js: a layer fires `loadedmetadata` once
// it is ready (web-map-doc layer-api "Events"), and a <map-feature> added
// then is drawn, judged by pixels.
import { test, expect } from '@playwright/test';
import {
  countDifferingPixels,
  settledMapPixels
} from '../../helpers/render.js';

test.describe('HTMLLayerElement DOM API Tests', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('domApi-HTMLLayerElement.html', { waitUntil: 'networkidle' });
    await page.waitForLoadState('load');
    await page
      .locator('mapml-viewer')
      .evaluate((viewer) => viewer.whenLayersReady());
  });

  test('Setting HTMLLayerElement.label sets the layer name per spec', async ({
    page
  }) => {
    // A layer's name comes from its <map-title> when it has one; otherwise
    // HTMLLayerElement.label sets it.
    const expected = {
      '#remote-with-title': 'MapML author-controlled name - unsettable',
      '#remote-no-title': 'Bedtime For Bonzo',
      '#local-with-title':
        'Layer name set via local map-title element - unsettable via HTMLLayerelement.label',
      '#local-no-title': 'Go ahead, make my day!'
    };
    const layerControl = page.getByTestId('layer-control');
    await layerControl.hover();
    for (const [id, name] of Object.entries(expected)) {
      await expect
        .poll(() => page.$eval(id, (layer) => layer.label), { message: id })
        .toEqual(name);
      await expect(
        layerControl.getByRole('group', { name, exact: true }),
        id
      ).toBeVisible();
    }
  });

  // From MapML-OpenLayers test/domApi-HTMLLayerElement.test.js: a layer named
  // by its <map-title> never shows the label it was given, neither the label
  // attribute nor one set later through HTMLLayerElement.label.
  test('the layer control shows the author-controlled titles, not the label attribute', async ({
    page
  }) => {
    const layerControl = page.getByTestId('layer-control');
    await layerControl.hover();
    // Wait until the fixture has set the labels (the settable layers' names
    // change), so the absences below aren't checked too early.
    await expect(
      layerControl.getByRole('group', { name: 'Go ahead, make my day!' })
    ).toBeVisible();
    for (const rejected of [
      'This should not appear in layer control',
      'Unforsettable in every way',
      'No dice, buddy!'
    ]) {
      await expect(
        layerControl.getByRole('group', { name: rejected, exact: true })
      ).toHaveCount(0);
    }
  });

  for (const src of [null, 'no-title.mapml']) {
    test(`a ${src ? 'remote' : 'inline'} layer fires loadedmetadata once, when it is ready`, async ({
      page
    }) => {
      const fired = await page.evaluate(async (src) => {
        const layer = document.createElement('map-layer');
        layer.setAttribute('label', 'Added');
        layer.setAttribute('checked', '');
        if (src) layer.setAttribute('src', src);
        const events = [];
        layer.addEventListener('loadedmetadata', (e) =>
          events.push({
            target: e.detail.target === layer,
            // the layer is ready: it has an extent
            extent: layer.extent !== null
          })
        );
        document.querySelector('mapml-viewer').appendChild(layer);
        await layer.whenReady();
        // anything still to come
        await new Promise((r) => setTimeout(r, 500));
        return events;
      }, src);
      expect(fired).toEqual([{ target: true, extent: true }]);
    });
  }

  test('a map-feature added on loadedmetadata is drawn', async ({ page }) => {
    const before = await settledMapPixels(page, undefined, 200);
    await page.evaluate(() => {
      const layer = document.createElement('map-layer');
      layer.setAttribute('label', 'Added');
      layer.setAttribute('checked', '');
      layer.addEventListener('loadedmetadata', () =>
        layer.insertAdjacentHTML(
          'beforeend',
          `<map-feature data-testid="added">
            <map-geometry cs="gcrs"><map-polygon><map-coordinates>
              -75.7063 45.3968 -75.7043 45.3968 -75.7043 45.3988 -75.7063 45.3988 -75.7063 45.3968
            </map-coordinates></map-polygon></map-geometry>
          </map-feature>`
        )
      );
      document.querySelector('mapml-viewer').appendChild(layer);
    });
    await expect(page.getByTestId('added')).toHaveCount(1);
    await expect
      .poll(async () =>
        countDifferingPixels(
          page,
          before,
          await settledMapPixels(page, undefined, 200)
        )
      )
      .toBeGreaterThan(1000);
  });
});
