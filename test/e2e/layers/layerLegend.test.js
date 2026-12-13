// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/layerLegend.test.js, from Maps4HTML/MapML.js#1055
// (its legend only, not its layer control that opens and closes on a
// click).
//
// A layer with a <map-link rel="legend"> has a "Legend" disclosure (the
// locale's lmLegend) in its layer-control settings, after its opacity,
// holding a link to the legend that shows it as an image; when the image
// can't be shown, the link reads lmOpenInNewTab ("Open Legend") instead
// (CONTRACT.md, "Licenses and legends"). The layer's name is plain text.
//
// Upstream shared one persistent context (slowMo) across its tests and
// found the layers' rows, settings and disclosures by Leaflet's and MapML.js's
// classes (.leaflet-control-layers-overlays > fieldset,
// details.mapml-layer-item-legend, a.mapml-layer-item-legend-link), and the
// legend as the settings' second <details>. Here each test loads its own
// page (D4) and finds the layer's group by role and name, its settings with
// its settings button and the disclosure by its summary (CONTRACT.md,
// "Layer control"). Upstream's fixture loaded its legends from
// maps.geogratis.gc.ca and maps4html.org; here they are answered locally,
// with a PNG and an HTML page. Its check that the HTML legend's link reads
// "Open Legend", left commented out because the image only loads once the
// disclosure is opened, now opens it. Added: the legend image is shown when
// the disclosure is opened, a lang="fr" viewer's strings are French, and,
// for a legend taller than the map, the layer control fits the map and
// scrolls as soon as the legend opens (CONTRACT.md, "Layer control"; MapML.js
// did so only the next time the control opened, as Leaflet's expand()).
// CBMTILE only, upstream's projection: nothing here depends on it.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// A real tile, as the legend image.
const LEGEND_PNG = readFileSync(
  new URL('../data/tiles/cbmt/2/c11_r10.png', import.meta.url)
);
const TOPORAMA_LEGEND =
  'http://maps.geogratis.gc.ca/wms/toporama_en?SERVICE=WMS&REQUEST=GetLegendGraphic&LAYER=WMS-Toporama&VERSION=1.1&FORMAT=image/png';
const HTML_LEGEND = 'https://maps4html.org/web-map-doc/';

const LOCALES = {
  en: {
    viewer: 'viewer',
    settings: 'Layer Settings',
    opacity: 'Opacity',
    legend: 'Legend',
    open: 'Open Legend'
  },
  fr: {
    viewer: 'viewer-fr',
    settings: 'Paramètres de la couche',
    opacity: 'Opacité',
    legend: 'Légende',
    open: 'Ouvrir la légende'
  }
};
const en = LOCALES.en;

const layerGroup = (page, name, l = en) =>
  page
    .getByTestId(l.viewer)
    .getByTestId('layer-control')
    .getByRole('group', { name, exact: true, includeHidden: true });
const legendDisclosure = (group, l = en) =>
  group
    .locator('details')
    .filter({ has: group.page().getByText(l.legend, { exact: true }) });

// Open the layer control and the layer's settings.
async function openSettings(page, name, l = en) {
  await page.getByTestId(l.viewer).getByTestId('layer-control').hover();
  const group = layerGroup(page, name, l);
  await group.getByTitle(l.settings, { exact: true }).click();
  return group;
}

test.describe('Layer legend tests', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/GetLegendGraphic/, (route) =>
      route.fulfill({ body: LEGEND_PNG, contentType: 'image/png' })
    );
    await page.route(HTML_LEGEND, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!DOCTYPE html><title>Legend</title><p>Legend</p>'
      })
    );
    await page.goto('layerLegend.html', { waitUntil: 'networkidle' });
    await page.waitForLoadState('load');
    for (const v of await page.locator('mapml-viewer').all()) {
      await v.evaluate((v) => v.whenLayersReady());
    }
  });

  test('Legend layer has legend details in layer settings', async ({
    page
  }) => {
    const group = await openSettings(page, 'Toporama');
    const legend = legendDisclosure(group);
    await expect(legend).toHaveCount(1);

    // the legend comes right after the opacity
    const summaries = await group.locator('summary').allTextContents();
    expect(summaries.indexOf(en.legend)).toBe(
      summaries.indexOf(en.opacity) + 1
    );

    // a link to the legend, opening in a new tab, holding its image
    const link = legend.getByRole('link', { includeHidden: true });
    await expect(link).toHaveAttribute('href', TOPORAMA_LEGEND);
    await expect(link).toHaveAttribute('target', '_blank');
    expect((await link.getAttribute('rel')).split(/\s+/)).toEqual(
      expect.arrayContaining(['noopener', 'noreferrer'])
    );
    const image = link.locator('img');
    await expect(image).toHaveAttribute('src', TOPORAMA_LEGEND);
    await expect(image).toHaveAttribute('alt', 'Toporama Legend');

    // the layer's name isn't a link: the legend's is the layer's only one
    await expect(group.getByRole('link', { includeHidden: true })).toHaveCount(
      1
    );
    await expect(
      group.getByRole('checkbox', { name: 'Toporama', exact: true })
    ).toBeVisible();
  });

  test('Opening the legend details shows the legend image', async ({
    page
  }) => {
    const group = await openSettings(page, 'Toporama');
    const legend = legendDisclosure(group);
    await legend.getByText(en.legend, { exact: true }).click();
    const image = legend.getByRole('img', { name: 'Toporama Legend' });
    await expect(image).toBeVisible();
    await expect
      .poll(() => image.evaluate((i) => i.complete && i.naturalWidth))
      .toBeGreaterThan(0);
  });

  test('A legend taller than the map makes the layer control scroll', async ({
    page
  }) => {
    await page.route(/GetLegendGraphic/, (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="1000"><rect width="120" height="1000" fill="red"/></svg>'
      })
    );
    const viewer = page.getByTestId(en.viewer);
    const control = viewer.getByTestId('layer-control');
    const bottom = async (locator) => {
      const box = await locator.boundingBox();
      return box.y + box.height;
    };
    const group = await openSettings(page, 'Toporama');
    const closedBottom = await bottom(control);

    const legend = legendDisclosure(group);
    await legend.getByText(en.legend, { exact: true }).click();
    const image = legend.getByRole('img', { name: 'Toporama Legend' });
    await expect
      .poll(() => image.evaluate((i) => i.complete && i.naturalHeight))
      .toBe(1000);
    // the control stays within the map, and scrolls to the legend's end
    await expect.poll(() => bottom(control)).toBeLessThanOrEqual(
      await bottom(viewer)
    );
    await image.evaluate((i) => i.scrollIntoView({ block: 'end' }));
    expect(await bottom(image)).toBeLessThanOrEqual((await bottom(control)) + 1);

    // closed again, the legend leaves the control as it was
    await legend.getByText(en.legend, { exact: true }).click();
    await expect
      .poll(async () => Math.abs((await bottom(control)) - closedBottom))
      .toBeLessThanOrEqual(1);
  });

  test('Layer without legend does not render legend details in settings', async ({
    page
  }) => {
    const group = await openSettings(page, 'Inline No Legend');
    await expect(
      group.getByText(en.opacity, { exact: true })
    ).toBeVisible();
    await expect(legendDisclosure(group)).toHaveCount(0);
    await expect(group.getByRole('link', { includeHidden: true })).toHaveCount(
      0
    );
    await expect(group.locator('img')).toHaveCount(0);
  });

  for (const l of Object.values(LOCALES)) {
    const name = l === en ? 'html legend' : 'Points';
    test(`Layer with a non img legend renders a legend link (${l.viewer})`, async ({
      page
    }) => {
      const group = await openSettings(page, name, l);
      const legend = legendDisclosure(group, l);
      await expect(legend).toHaveCount(1);
      const link = legend.getByRole('link', { includeHidden: true });
      await expect(link).toHaveAttribute('href', HTML_LEGEND);
      await expect(link.locator('img')).toHaveAttribute(
        'alt',
        `${name} ${l.legend}`
      );

      // Once the disclosure is opened the image loads, and as the legend
      // isn't one, the link reads "Open Legend" instead.
      await legend.getByText(l.legend, { exact: true }).click();
      await expect(link).toHaveText(l.open);
      await expect(link).toBeVisible();
      await expect(link.locator('img')).toHaveCount(0);
    });
  }
});
