// New for all implementations (mapml-test docs/PLAN.md, port tests batch 9),
// from MapML-OpenLayers test/meta.test.js: a zoom <map-input>'s min and max
// (CONTRACT.md "Input elements: <map-input>").
import { test, expect } from '@playwright/test';

test.describe('<map-input type="zoom"> min and max', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('map-input-api.html', { waitUntil: 'networkidle' });
    await page.waitForLoadState('load');
    await page.getByTestId('viewer').evaluate((v) => v.whenLayersReady());
  });

  const minMax = (page, testid) =>
    page.getByTestId(testid).evaluate((i) => [i.min, i.max]);

  test('are its min and max attributes', async ({ page }) => {
    expect(await minMax(page, 'own')).toEqual(['2', '9']);
  });

  test("fall back to its extent's zoom map-meta", async ({ page }) => {
    expect(await minMax(page, 'extent-meta')).toEqual(['1', '5']);
  });

  test("fall back to its layer's extent zoom", async ({ page }) => {
    // The layer's zoom <map-meta> gives its extent's zoom.
    expect(await minMax(page, 'layer-meta')).toEqual(['3', '7']);
  });
});
