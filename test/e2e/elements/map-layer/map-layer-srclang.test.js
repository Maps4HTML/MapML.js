// New for all implementations (test/docs/PLAN.md); MapML.js has no spec of
// its own for it.
//
// <map-layer srclang> and <map-layer lang>: the viewer's layers with src and
// srclang, and those without src with a lang of their own, are alternatives
// in different languages. Of their languages, the one that suits the map's
// best is chosen, as for <map-link hreflang> (the map's language or its
// prefix, else the same primary language, else x-default, else English, else
// the first), and only the layers in it are used: the others aren't fetched,
// drawn or in the layer control, whatever their media, src or checked, and
// their whenReady() rejects. A layer is chosen or not as it connects, against
// the viewer's layers then, and for good: a change of the map's language
// doesn't choose again. A layer without srclang (with src) or its own lang
// (without), or with an empty one, is an alternative to nothing, and always
// used. A document that doesn't link to itself as an alternate is in its
// layer's srclang, which decides whether one of its alternates suits the map
// better (docs/CONTRACT.md, "Layer languages").
//
// The map's language is set as the map-link-hreflang spec sets it: the
// viewer's lang (?lang), and for a language other than English or French,
// the locale of a <map-options> (?locale). Which inline layers are drawn is
// told by their colours, which nothing else on the map has (D5); which
// layers fetch anything, by the documents and tiles requested.
//
// Projections: choosing a language doesn't depend on the projection, so this
// runs in OSMTILE only (D3).
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import { countPixelsOfColour, mapPixels } from '../../../helpers/render.js';

const VIEWER = '[data-testid="viewer"]';
const SIZE = 200;
const SAME = 2;
const COLOURS = { en: [0, 255, 255], fr: [255, 0, 255] };
// Each alternative's name in the layer control, by language.
const NAMES = { en: ['Roads', 'Lakes'], fr: ['Routes', 'Lacs'] };
// The layers that are alternatives to nothing: always used.
const ALWAYS = ['Parks', 'Places', 'Rivers'];

// The documents requested under srclang/, in order.
function trackDocuments(page) {
  const urls = [];
  page.on('request', (request) => {
    const match = request.url().match(/\/srclang\/([^/?]+\.mapml)/);
    if (match) urls.push(match[1]);
  });
  return urls;
}

// A transparent tile, to answer the inline layers' tile links: what they
// draw is told by their features' colours, which tiles mustn't cover.
const TILE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=',
  'base64'
);

// The languages whose tiles were requested.
async function trackTiles(page) {
  const languages = new Set();
  await page.route('**/srclang/tiles/**', (route) => {
    languages.add(route.request().url().match(/\/srclang\/tiles\/([^/]+)\//)[1]);
    return route.fulfill({ contentType: 'image/png', body: TILE });
  });
  return languages;
}

async function open(page, file, query) {
  await page.goto(`${file}?${new URLSearchParams(query)}`, {
    waitUntil: 'networkidle'
  });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
}

const layerControl = (page) =>
  page.locator(VIEWER).getByTestId('layer-control');
const group = (page, name) =>
  layerControl(page).getByRole('group', { name, exact: true });

// Whether a layer's whenReady() resolves or rejects within a few seconds.
const readiness = (page, testid) =>
  page.getByTestId(testid).evaluate((layer) =>
    Promise.race([
      layer.whenReady().then(
        () => 'ready',
        () => 'rejected'
      ),
      new Promise((resolve) => setTimeout(() => resolve('pending'), 3000))
    ])
  );

const colourCount = async (page, lang) =>
  countPixelsOfColour(
    page,
    await mapPixels(page, VIEWER, SIZE),
    COLOURS[lang],
    SAME
  );

async function expectUsed(page, lang) {
  const other = lang === 'en' ? 'fr' : 'en';
  await layerControl(page).hover();
  for (const name of [...NAMES[lang], ...ALWAYS]) {
    await expect(group(page, name)).toBeVisible();
  }
  for (const name of NAMES[other]) {
    await expect(group(page, name)).toHaveCount(0);
  }
  await page.mouse.move(0, 0);
  await expect.poll(() => colourCount(page, lang)).toBeGreaterThan(0);
  expect(await colourCount(page, other)).toBe(0);
}

test.describe('<map-layer srclang> and <map-layer lang>', { tag: '@OSMTILE' }, () => {
  requires(test, 'OSMTILE');

  test.describe('Alternatives in different languages', () => {
    const FILE = 'map-layer-srclang.html';
    let documents, tiles;

    test.beforeEach(async ({ page }) => {
      documents = trackDocuments(page);
      tiles = await trackTiles(page);
    });

    // Each by the map's language, its query and the language chosen.
    const CASES = [
      ['an English map', {}, 'en'],
      ['a lang="fr" map', { lang: 'fr' }, 'fr'],
      [
        'a map in another language, whose browser language is fr-CA',
        { lang: 'de', locale: 'fr-CA' },
        'fr'
      ],
      [
        'a map in another language, whose browser language is in neither',
        { lang: 'de', locale: 'ja' },
        'en'
      ]
    ];
    for (const [where, query, chosen] of CASES) {
      const other = chosen === 'en' ? 'fr' : 'en';
      test(`In ${where}, the layers in ${chosen} are used, the others aren't`, async ({
        page
      }) => {
        await open(page, FILE, query);
        await expectUsed(page, chosen);
        await page.waitForLoadState('networkidle');
        expect(documents.sort()).toEqual(
          ['rivers.mapml', `roads-${chosen}.mapml`].sort()
        );
        expect([...tiles]).toEqual([chosen]);
        expect(await readiness(page, `remote-${chosen}`)).toBe('ready');
        expect(await readiness(page, `inline-${chosen}`)).toBe('ready');
        expect(await readiness(page, `remote-${other}`)).toBe('rejected');
        expect(await readiness(page, `inline-${other}`)).toBe('rejected');
        for (const testid of ['no-lang', 'empty-lang', 'empty-srclang']) {
          expect(await readiness(page, testid)).toBe('ready');
        }
        // left out, which isn't being disabled
        for (const testid of [`remote-${other}`, `inline-${other}`]) {
          await expect(page.getByTestId(testid)).not.toHaveAttribute(
            'disabled'
          );
        }
      });
    }

    test('An x-default alternative is chosen before English', async ({
      page
    }) => {
      await page.goto(`${FILE}?lang=de&locale=ja`, {
        waitUntil: 'networkidle'
      });
      await page.waitForLoadState('load');
      // An x-default layer added, and the English ones added again: each is
      // chosen against the layers then.
      await page.evaluate(() => {
        const viewer = document.querySelector('mapml-viewer');
        const layer = document.createElement('map-layer');
        layer.setAttribute('lang', 'x-default');
        layer.setAttribute('checked', '');
        layer.innerHTML = '<map-title>Default</map-title>';
        viewer.append(layer);
        for (const testid of ['remote-en', 'inline-en']) {
          const l = viewer.querySelector(`[data-testid="${testid}"]`);
          l.remove();
          viewer.append(l);
        }
      });
      await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
      await layerControl(page).hover();
      await expect(group(page, 'Default')).toBeVisible();
      for (const name of [...NAMES.en, ...NAMES.fr]) {
        await expect(group(page, name)).toHaveCount(0);
      }
    });

    test("A change of the map's language doesn't choose again", async ({
      page
    }) => {
      await open(page, FILE, { lang: 'fr' });
      await expectUsed(page, 'fr');
      await page.locator(VIEWER).evaluate((v) => v.setAttribute('lang', 'en'));
      await page.waitForLoadState('networkidle');
      await expectUsed(page, 'fr');
      expect(documents).not.toContain('roads-en.mapml');
      expect([...tiles]).toEqual(['fr']);
    });

    test("A layer left out stays out, whatever its media, src or checked", async ({
      page
    }) => {
      await open(page, FILE, { lang: 'fr' });
      await expectUsed(page, 'fr');
      await page.evaluate(() => {
        const remote = document.querySelector('[data-testid="remote-en"]');
        const inline = document.querySelector('[data-testid="inline-en"]');
        remote.setAttribute('src', 'srclang/rivers.mapml');
        inline.setAttribute('media', '(0 <= map-zoom <= 22)');
        inline.removeAttribute('checked');
        inline.setAttribute('checked', '');
      });
      await page.waitForLoadState('networkidle');
      await expectUsed(page, 'fr');
      expect(documents.filter((d) => d === 'rivers.mapml')).toHaveLength(1);
      expect([...tiles]).toEqual(['fr']);
    });

    test('A layer added later is chosen against the layers then', async ({
      page
    }) => {
      await open(page, FILE, { lang: 'fr' });
      await expectUsed(page, 'fr');
      const add = (lang, title) =>
        page.locator(VIEWER).evaluate(
          (viewer, [lang, title]) => {
            const layer = document.createElement('map-layer');
            if (lang !== null) layer.setAttribute('lang', lang);
            layer.setAttribute('checked', '');
            layer.innerHTML = `<map-title>${title}</map-title>`;
            viewer.append(layer);
          },
          [lang, title]
        );
      await add('en', 'Late');
      await add('fr', 'Tard');
      await add(null, 'Anyway');
      await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
      await layerControl(page).hover();
      await expect(group(page, 'Tard')).toBeVisible();
      await expect(group(page, 'Anyway')).toBeVisible();
      await expect(group(page, 'Late')).toHaveCount(0);
      await page.mouse.move(0, 0);

      // Without the French layers, the English one, added again, is chosen.
      await page.locator(VIEWER).evaluate((viewer) => {
        for (const layer of viewer.querySelectorAll('map-layer[lang="fr"], [srclang="fr"]')) {
          layer.remove();
        }
        viewer.append(viewer.querySelector('[data-testid="inline-en"]'));
      });
      await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
      await layerControl(page).hover();
      await expect(group(page, 'Lakes')).toBeVisible();
      // the others stay out
      await expect(group(page, 'Roads')).toHaveCount(0);
      await expect(group(page, 'Late')).toHaveCount(0);
      await page.mouse.move(0, 0);
      await expect.poll(() => colourCount(page, 'en')).toBeGreaterThan(0);
    });

    // MapML.js's drop, ordering the viewer's layers, failed on those left
    // out: the layer stayed stuck to the pointer, moving on after the drop.
    test('A layer is moved in the layer control past the layers left out', async ({
      page
    }) => {
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await open(page, FILE, { lang: 'fr' });
      await expectUsed(page, 'fr');
      const names = [...NAMES.fr, ...ALWAYS];
      const listed = async () => {
        const tops = {};
        for (const name of names) {
          tops[name] = (await group(page, name).boundingBox()).y;
        }
        return [...names].sort((a, b) => tops[a] - tops[b]);
      };
      await layerControl(page).hover();
      const before = await listed();
      const [top, next] = before;
      // its name: the middle of a narrow layer's row is a button
      const box = await group(page, top)
        .getByText(top, { exact: true })
        .boundingBox();
      const passed = (await group(page, next).boundingBox()).height;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + passed * 1.1);
      await page.mouse.up();
      const moved = [next, top, ...before.slice(2)];
      await expect.poll(listed).toEqual(moved);

      // dropped: moving on doesn't move it
      const last = await group(page, before.at(-1)).boundingBox();
      await page.mouse.move(x, last.y + last.height / 2, { steps: 5 });
      expect(await listed()).toEqual(moved);
      expect(errors).toEqual([]);
    });
  });

  test.describe("A document's srclang", () => {
    const FILE = 'map-layer-srclang-alternate.html';
    let documents;

    test.beforeEach(({ page }) => {
      documents = trackDocuments(page);
    });

    // Each by the query and the documents requested.
    const CASES = [
      [
        "A document in French, by its srclang, in a map in neither, is left for its English alternate",
        { lang: 'de', locale: 'ja', src: 'unlisted-fr.mapml', srclang: 'fr' },
        ['unlisted-fr.mapml', 'unlisted-en.mapml']
      ],
      [
        'A document in an unknown language, without srclang, in a map in neither, stays',
        { lang: 'de', locale: 'ja', src: 'unlisted-fr.mapml' },
        ['unlisted-fr.mapml']
      ],
      [
        'A document in an unknown language, with srclang="", in a map in neither, stays',
        { lang: 'de', locale: 'ja', src: 'unlisted-fr.mapml', srclang: '' },
        ['unlisted-fr.mapml']
      ],
      [
        'A document in French, by its srclang, in a French map, stays',
        { lang: 'fr', src: 'unlisted-fr.mapml', srclang: 'fr' },
        ['unlisted-fr.mapml']
      ],
      [
        'A document in English, by its srclang, in a French map, is left for its French alternate',
        { lang: 'fr', src: 'unlisted-en.mapml', srclang: 'en' },
        ['unlisted-en.mapml', 'unlisted-fr.mapml']
      ]
    ];
    for (const [title, query, expected] of CASES) {
      test(title, async ({ page }) => {
        await open(page, FILE, query);
        await expect
          .poll(() => page.locator('map-layer').evaluate((l) => l.src))
          .toMatch(new RegExp(`srclang/${expected.at(-1).replace('.', '\\.')}$`));
        await page.waitForLoadState('networkidle');
        expect(documents).toEqual(expected);
      });
    }
  });
});
