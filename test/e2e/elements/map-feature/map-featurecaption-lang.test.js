// New for all implementations (test/docs/PLAN.md); MapML.js has no spec of
// its own for it.
//
// <map-featurecaption lang>: a feature's <map-featurecaption>s may be in
// different languages, and the one that names the feature (its focus stop's
// aria-label and its tooltip: docs/CONTRACT.md, "Feature focus stops") is
// the one whose language best suits the map's, as for a layer's <map-title
// lang> (elements/map-layer/map-layer-title-lang.test.js); of several in that
// language, the first. A caption's language is that of its lang attribute
// or an ancestor's, as in HTML: inline, the layer's, the viewer's or the
// page's; in a remote document, its <mapml->'s, never the page's.
//
// The map's language is the viewer's lang (?lang), as in the
// map-link-hreflang spec.
//
// Projections: choosing a language doesn't depend on the projection, so this
// runs in OSMTILE only (D3).
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';

const FILE = 'map-featurecaption-lang.html';

// Each feature's name in each map language.
const LANGUAGES = {
  English: {
    query: {},
    names: {
      tagged: 'Parliament Hill',
      // the page's language
      untagged: 'Rideau Canal',
      // its untagged caption is French, the document's language
      remote: 'Notre-Dame Cathedral Basilica'
    }
  },
  French: {
    query: { lang: 'fr' },
    names: {
      tagged: 'Colline du Parlement',
      // both captions are in the viewer's language: the first
      untagged: 'Rideau Canal',
      remote: 'Basilique-cathédrale Notre-Dame'
    }
  }
};

async function open(page, query) {
  await page.goto(`${FILE}?${new URLSearchParams(query)}`, {
    waitUntil: 'networkidle'
  });
  await page.waitForLoadState('load');
  await page.locator('mapml-viewer').evaluate((v) => v.whenLayersReady());
}

// Focus the feature's stop (its focus(): docs/CONTRACT.md, "Feature
// elements") and return the stop's aria-label once it has focus.
async function stopName(page, feature) {
  await page.evaluate((feature) => {
    const el =
      feature === 'remote'
        ? document.getElementById('remote').shadowRoot.querySelector('map-feature')
        : document.getElementById(feature);
    el.focus();
  }, feature);
  return page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el?.getAttribute('aria-label') ?? null;
  });
}

test.describe('<map-featurecaption lang>', { tag: '@OSMTILE' }, () => {
  requires(test, 'OSMTILE');

  for (const [language, { query, names }] of Object.entries(LANGUAGES)) {
    test.describe(`${language} map`, () => {
      test.beforeEach(async ({ page }) => open(page, query));

      for (const [feature, name] of Object.entries(names)) {
        test(`The ${feature} feature is named ${name}`, async ({ page }) => {
          await expect.poll(() => stopName(page, feature)).toBe(name);
        });
      }
    });
  }

  test('The tooltip shows the caption in the map language', async ({
    page
  }) => {
    await open(page, LANGUAGES.French.query);
    // Tab onto the map, then onto the feature nearest its centre, as a
    // keyboard user does: MapML.js shows a tooltip for that, not for focus()
    await page.click('body');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect
      .poll(() =>
        page.evaluate(() => {
          let el = document.activeElement;
          while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
          return el?.getAttribute('aria-label') ?? null;
        })
      )
      .toBe('Colline du Parlement');
    const tooltips = page
      .locator('mapml-viewer')
      .locator('[role="tooltip"]')
      .filter({ visible: true });
    await expect(tooltips).toHaveCount(1);
    await expect(tooltips).toHaveText('Colline du Parlement');
  });
});
