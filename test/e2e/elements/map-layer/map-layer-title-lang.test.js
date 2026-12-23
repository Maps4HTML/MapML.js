// New for all implementations (test/docs/PLAN.md); MapML.js has no spec of
// its own for it.
//
// <map-title lang>: a layer's <map-title>s may be in different languages, and
// the one that names the layer (its label, and its name in the layer control)
// is the one whose language best suits the map's, as for <map-link hreflang>:
// the map's language or its prefix, else the same primary language, else a
// title in no language (as x-default), else English, else the first; of
// several in that language, the first. A title's language is that of its
// lang attribute or an ancestor's, as in HTML: inline, the layer's or the
// page's; in a remote document, its <mapml->'s, never the page's. A
// <map-title> still names the layer over its label attribute
// (docs/CONTRACT.md, "Layer control").
//
// The map's language is set as the map-link-hreflang spec sets it: the
// viewer's lang (?lang), and for a language other than English or French,
// the locale of a <map-options> (?locale).
//
// Projections: choosing a language doesn't depend on the projection, so this
// runs in OSMTILE only (D3).
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';

const FILE = 'map-layer-title-lang.html';

// For each map language, the query that sets it and the name of each layer
// (by its data-testid) in it.
const LANGUAGES = {
  English: {
    query: {},
    names: {
      // the page's language
      inline: 'Lakes',
      'inline-fr': 'Forests',
      // a title, though in another language, over the label
      label: 'Parcs',
      // Routes is French, the document's language: neither is English
      'remote-fr': 'Carreteras',
      // the title in no language
      'remote-default': 'Rivers'
    }
  },
  French: {
    query: { lang: 'fr' },
    names: {
      // both are in the viewer's language: the first
      inline: 'Lakes',
      'inline-fr': 'Forêts',
      label: 'Parcs',
      'remote-fr': 'Routes',
      'remote-default': 'Rivières'
    }
  },
  Spanish: {
    query: { lang: 'es', locale: 'es' },
    names: {
      inline: 'Lakes',
      'remote-fr': 'Carreteras',
      'remote-default': 'Ríos'
    }
  },
  German: {
    query: { lang: 'de', locale: 'de' },
    names: {
      // English, of French and English
      'inline-fr': 'Forests',
      // neither French nor Spanish suits: the first
      'remote-fr': 'Carreteras',
      'remote-default': 'Rivers'
    }
  }
};

async function open(page, query) {
  await page.goto(`${FILE}?${new URLSearchParams(query)}`, {
    waitUntil: 'networkidle'
  });
  await page.waitForLoadState('load');
  await page.getByTestId('viewer').evaluate((v) => v.whenLayersReady());
}

test.describe('<map-title lang>', { tag: '@OSMTILE' }, () => {
  requires(test, 'OSMTILE');

  for (const [language, { query, names }] of Object.entries(LANGUAGES)) {
    test.describe(`${language} map`, () => {
      test.beforeEach(async ({ page }) => open(page, query));

      for (const [layer, name] of Object.entries(names)) {
        test(`${layer} layer is named ${name}`, async ({ page }) => {
          await expect
            .poll(() =>
              page
                .locator(`map-layer[data-testid="${layer}"]`)
                .evaluate((l) => l.label)
            )
            .toBe(name);
        });
      }
    });
  }

  test('The layer control shows the title in the map language', async ({
    page
  }) => {
    await open(page, LANGUAGES.French.query);
    const layerControl = page.getByTestId('layer-control');
    await layerControl.hover();
    for (const name of ['Forêts', 'Routes', 'Rivières']) {
      await expect(
        layerControl.getByRole('group', { name, exact: true })
      ).toBeVisible();
    }
    for (const name of ['Forests', 'Carreteras', 'Rivers']) {
      await expect(
        layerControl.getByRole('group', { name, exact: true })
      ).toHaveCount(0);
    }
  });
});
