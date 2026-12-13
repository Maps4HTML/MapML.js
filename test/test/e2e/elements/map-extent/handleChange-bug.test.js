// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-extent/handleChange-bug.test.js, the
// regression test for MapML.js #952: removing a <map-layer> and adding it back
// made its <map-extent> throw ("Cannot read properties of undefined (reading
// 'removeLayer')"), because the re-added extent's mutation observer
// re-validated it while the layer was still being set up.
//
// Upstream started listening for errors after the page had loaded and checked
// them as soon as the layer was re-inserted, before the extent had validated
// itself, so it passed even with the bug back in. Here errors are collected
// from the start and checked once the re-added layer is ready, and the layer
// must come back as it was. Run in OSMTILE on upstream's
// fixture and again in CBMTILE on a counterpart, handleChange-bugCBMTILE.html
// (D3).
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';

const PROJECTIONS = {
  OSMTILE: { file: 'handleChange-bug.html' },
  CBMTILE: { file: 'handleChange-bugCBMTILE.html' }
};

// What an author can see of the layer and its extent, once the layer is
// ready (the bug threw before it was).
const layerState = (page) =>
  page.getByTestId('viewer').evaluate(async (map) => {
    const layer = map.querySelector('[data-testid=problem-layer]');
    await layer.whenReady();
    const extent = layer.querySelector('map-extent');
    // let anything scheduled on the layer becoming ready run
    await new Promise((resolve) => setTimeout(resolve));
    return {
      layers: map.layers.length,
      label: layer.label,
      checked: layer.checked,
      disabled: layer.disabled,
      extent: layer.extent,
      extentChecked: extent.checked,
      extentDisabled: extent.disabled
    };
  });

for (const [projection, config] of Object.entries(PROJECTIONS)) {
  test.describe(
    `map-extent tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test("Removing a layer and adding it back doesn't throw errors", async ({
        page
      }) => {
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(config.file, { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        const before = await layerState(page);
        expect(before).toMatchObject({
          layers: 1,
          label: 'Countries',
          checked: true,
          disabled: false,
          extentChecked: true,
          extentDisabled: false
        });

        await page.getByTestId('viewer').evaluate((map) => {
          const layer = map.querySelector('[data-testid=problem-layer]');
          const html = layer.outerHTML;
          layer.remove();
          map.insertAdjacentHTML('afterbegin', html);
        });

        expect(await layerState(page)).toEqual(before);
        expect(errors).toEqual([]);
      });
    }
  );
}
