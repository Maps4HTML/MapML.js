// New for all implementations (mapml-test docs/PLAN.md); MapML.js has no
// spec of its own for it.
//
// <map-link hreflang>: links of the same rel with hreflang, in one parent,
// are alternatives in different languages, and only those in the language
// that best suits the viewer's are enabled; the others are `disabled`. A
// layer whose content links rel=alternate documents with hreflang loads the
// one in that language instead of its content. The viewer's language is
// lang="fr" or lang="en" on it or an ancestor, else the browser's: that of a
// <map-options> locale (as mapml-extension gives it), else navigator.language,
// else English (docs/CONTRACT.md, "Link elements: hreflang"). What a stylesheet does is
// checked by the colour it gives, which nothing else on the map has (D5);
// which tile link draws, by the tiles requested; which license is the
// layer's, by the attribution.
//
// Projections: choosing a language doesn't depend on the projection, so this
// runs in OSMTILE only (D3).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { requires } from '../../../helpers/capabilities.js';
import {
  countPixelsOfColour,
  mapPixels,
  trackRequests
} from '../../../helpers/render.js';

const TILE = readFileSync(
  new URL('../../data/tiles/green-tile.png', import.meta.url)
);
const VIEWER = '[data-testid="viewer"]';
// The middle of the map, clear of the controls, all of it in the area.
const SIZE = 200;
const SAME = 2;
const LICENCES = { en: 'English licence', fr: 'Licence française' };
const COLOURS = {
  en: [0, 255, 255], // stylesheet-cyan.css
  fr: [255, 0, 255], // stylesheet-magenta.css
  'x-default': [255, 255, 0] // stylesheet-yellow.css
};

// Answer the tile links' requests; the documents are the server's.
async function serveTiles(page) {
  await page.route('**/hreflang/tiles/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: TILE })
  );
}

async function open(page, file, query, viewer) {
  await serveTiles(page);
  await page.goto(`${file}?${new URLSearchParams(query)}`, {
    waitUntil: 'networkidle'
  });
  await page.waitForLoadState('load');
  await page.locator(viewer).evaluate((v) => v.whenLayersReady());
}

const stylesheet = (page, lang) =>
  page.locator(`map-link[rel=stylesheet][hreflang="${lang}"]`);

// Wait until the whole middle of the map is `colour`.
async function expectArea(page, colour) {
  await expect
    .poll(async () =>
      countPixelsOfColour(
        page,
        await mapPixels(page, VIEWER, SIZE),
        colour,
        SAME
      )
    )
    .toBe(SIZE * SIZE);
}

test.describe('<map-link hreflang>', { tag: '@OSMTILE' }, () => {
  requires(test, 'OSMTILE');

  test.describe('Alternatives of the same rel', () => {
    const FILE = 'map-link-hreflang.html';
    let tiles;
    // the languages whose tiles were requested
    const tileLanguages = () => [
      ...new Set(
        tiles.urls.map((url) => url.match(/\/hreflang\/tiles\/([^/]+)\//)[1])
      )
    ];

    test.beforeEach(({ page }) => {
      tiles = trackRequests(page, /\/hreflang\/tiles\//);
    });

    // Each by the viewer's lang, the <map-options> locale's language (as
    // mapml-extension gives the browser's; '' for a locale without one) and
    // the browser's preferred language (navigator.language), and the
    // language chosen.
    const CASES = [
      ['a lang="fr" viewer', { lang: 'fr' }, 'en-US', 'fr'],
      [
        'a lang="en" viewer, whatever the browser\'s language',
        { lang: 'en', locale: 'fr' },
        'fr-CA',
        'en'
      ],
      [
        'a viewer in another language, without <map-options>',
        { lang: 'de' },
        'en-US',
        'en'
      ],
      [
        'a viewer in another language, whose <map-options> locale is fr-CA',
        { lang: 'de', locale: 'fr-CA' },
        'en-US',
        'fr'
      ],
      [
        'a viewer in another language, whose <map-options> locale is in neither',
        { lang: 'de', locale: 'ja' },
        'fr-CA',
        'en'
      ],
      [
        'a viewer in another language, without <map-options>',
        { lang: 'de' },
        'fr-CA',
        'fr'
      ],
      [
        'a viewer in another language, whose <map-options> locale has no language',
        { lang: 'de', locale: '' },
        'fr-CA',
        'fr'
      ]
    ];
    for (const [where, query, browserLanguage, chosen] of CASES) {
      const other = chosen === 'en' ? 'fr' : 'en';
      test.describe(`In a browser in ${browserLanguage}`, () => {
        test.use({ locale: browserLanguage });
        test(`In ${where}, the alternatives in ${chosen} are enabled`, async ({
          page
        }) => {
          await open(page, FILE, query, VIEWER);
          for (const link of await page
            .locator(`map-link[hreflang="${chosen}"]`)
            .all()) {
            await expect(link).not.toHaveAttribute('disabled');
          }
          for (const link of await page
            .locator(`map-link[hreflang="${other}"]`)
            .all()) {
            await expect(link).toHaveAttribute('disabled');
          }
          await expectArea(page, COLOURS[chosen]);
          await expect.poll(tileLanguages).toEqual([chosen]);
          const attribution = page
            .locator(VIEWER)
            .getByTestId('attribution-control');
          await expect(
            attribution.getByText(LICENCES[chosen], { exact: true })
          ).toHaveCount(1);
          await expect(
            attribution.getByText(LICENCES[other], { exact: true })
          ).toHaveCount(0);
        });
      });
    }

    test('An x-default alternative is chosen before English', async ({
      page
    }) => {
      await open(page, FILE, { lang: 'de', locale: 'ja' }, VIEWER);
      await expectArea(page, COLOURS.en);
      await page.getByTestId('areas').evaluate((layer) => {
        const link = document.createElement('map-link');
        link.setAttribute('rel', 'stylesheet');
        link.setAttribute('hreflang', 'x-default');
        link.setAttribute('href', 'stylesheet-yellow.css');
        layer.querySelector('map-feature').before(link);
      });
      await expect(stylesheet(page, 'en')).toHaveAttribute('disabled');
      await expect(stylesheet(page, 'x-default')).not.toHaveAttribute(
        'disabled'
      );
      await expectArea(page, COLOURS['x-default']);
    });

    test('Removing the chosen alternative enables the next best', async ({
      page
    }) => {
      await open(page, FILE, { lang: 'fr' }, VIEWER);
      await expectArea(page, COLOURS.fr);
      await stylesheet(page, 'fr').evaluate((link) => link.remove());
      await expect(stylesheet(page, 'en')).not.toHaveAttribute('disabled');
      await expectArea(page, COLOURS.en);
    });

    test('Changing the language of the chosen alternative chooses again', async ({
      page
    }) => {
      await open(page, FILE, { lang: 'fr' }, VIEWER);
      await expectArea(page, COLOURS.fr);
      await stylesheet(page, 'fr').evaluate((link) =>
        link.setAttribute('hreflang', 'de')
      );
      await expect(stylesheet(page, 'de')).toHaveAttribute('disabled');
      await expect(stylesheet(page, 'en')).not.toHaveAttribute('disabled');
      await expectArea(page, COLOURS.en);
    });
  });

  test.describe('rel=alternate documents', () => {
    const FILE = 'map-link-hreflang-alternate.html';
    let documents;
    // the documents requested under hreflang/, in order
    const requested = () =>
      documents.urls.map((url) => new URL(url).pathname.split('/hreflang/')[1]);

    test.beforeEach(({ page }) => {
      documents = trackRequests(page, /\/hreflang\/[^/]*\.mapml/);
    });

    const layer = (page, viewer) =>
      page.getByTestId(viewer).locator('map-layer');

    async function expectLayer(page, viewer, src, label) {
      await expect
        .poll(() =>
          layer(page, viewer).evaluate((l) => ({
            src: l.getAttribute('src'),
            label: l.label
          }))
        )
        .toEqual({
          src:
            src &&
            expect.stringMatching(
              new RegExp(`(^|/)${src.replaceAll('.', '\\.')}$`)
            ),
          label
        });
    }

    // Each by the viewer, its query, the documents requested and the
    // layer's src and label after.
    const CASES = [
      [
        'A layer in English, in a lang="fr" viewer, loads its French alternate',
        'remote',
        { lang: 'fr' },
        ['en.mapml', 'fr.mapml'],
        ['hreflang/fr.mapml', 'Français']
      ],
      [
        'A layer in English, in a lang="en" viewer, stays in English',
        'remote',
        { lang: 'en' },
        ['en.mapml'],
        ['hreflang/en.mapml', 'English']
      ],
      [
        'A layer in French, in a viewer in neither, loads its English alternate',
        'remote',
        { lang: 'de', locale: 'ja', src: 'fr.mapml' },
        ['fr.mapml', 'en.mapml'],
        ['hreflang/en.mapml', 'English']
      ],
      [
        'Inline content in English, in a lang="fr" viewer, loads its French alternate',
        'inline',
        { lang: 'fr' },
        ['fr.mapml'],
        ['hreflang/fr.mapml', 'Français']
      ],
      [
        'Inline content in English, in a lang="en" viewer, stays',
        'inline',
        { lang: 'en' },
        [],
        [null, 'Inline English']
      ],
      [
        'A document that doesn\'t list itself is left for one in the viewer\'s language, once',
        'remote',
        { lang: 'fr', src: 'unlisted-en.mapml' },
        ['unlisted-en.mapml', 'unlisted-fr.mapml'],
        ['hreflang/unlisted-fr.mapml', 'Français, pas listé']
      ],
      [
        'A document that doesn\'t list itself isn\'t left for the default',
        'remote',
        { lang: 'de', locale: 'ja', src: 'unlisted-fr.mapml' },
        ['unlisted-fr.mapml'],
        ['hreflang/unlisted-fr.mapml', 'Français, pas listé']
      ]
    ];
    for (const [title, viewer, query, expected, [src, label]] of CASES) {
      test(title, async ({ page }) => {
        await open(
          page,
          FILE,
          { [viewer]: '', ...query },
          `[data-testid="${viewer}"]`
        );
        await expectLayer(page, viewer, src, label);
        await page.waitForLoadState('networkidle');
        expect(requested()).toEqual(expected);
      });
    }
  });
});
