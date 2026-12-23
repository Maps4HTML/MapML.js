// New for all implementations (test/docs/PLAN.md); MapML.js has no spec of
// its own for it.
//
// <map-caption lang>: a viewer's <map-caption>s may be in different
// languages, and the one that names the map (its aria-label, unless the
// author gave one) is the one whose language best suits the map's, as for a
// layer's <map-title lang> (elements/map-layer/map-layer-title-lang.test.js):
// the map's language or its prefix, else the same primary language, else a
// caption in no language (as x-default), else English, else the first; of
// several in that language, the first. A caption's language is that of its
// lang attribute or an ancestor's, as in HTML. Only the viewer's own
// <map-caption>s take part.
//
// What mapml-viewer/general/caption.js says of the first caption is true of
// that one: editing it renames the map, editing another doesn't, removing it
// removes the name (removing another doesn't), and a caption added later
// doesn't rename the map, even one in a better language.
//
// The map's language is set as the map-link-hreflang spec sets it: the
// viewers' lang (?lang), and for a language other than English or French,
// the locale of a <map-options> (?locale).
//
// Projections: choosing a language doesn't depend on the projection, so this
// runs in OSMTILE only (D3).
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { VIEWERS } from '../../helpers/viewer.js';

const FILE = 'mapml-viewer-caption-lang.html';
const CAPTIONS = {
  en: "Canada's capitals",
  fr: 'Les capitales du Canada',
  es: 'Las capitales de Canadá'
};

async function open(page, query) {
  await page.goto(`${FILE}?${new URLSearchParams(query)}`, {
    waitUntil: 'networkidle'
  });
  await page.waitForLoadState('load');
  await page.evaluate(() =>
    Promise.all(
      Array.from(
        document.querySelectorAll('mapml-viewer, map[is="web-map"]'),
        (v) => v.whenReady?.()
      )
    )
  );
}

// Long enough for the captions and the viewer to react to a change (their
// MutationObservers and setTimeout(0)s), before checking they didn't.
const settle = (page) =>
  page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));

for (const kind of Object.keys(VIEWERS)) {
  const VIEWER = VIEWERS[kind].selector;
  test.describe(
    `<map-caption lang> in ${kind}`,
    { tag: ['@OSMTILE', `@${kind}`] },
    () => {
      requires(test, 'OSMTILE', ...viewerNeeds(kind));
      const viewer = (page) => page.locator(`body > ${VIEWER}`);
      const caption = (page, lang) =>
        viewer(page).locator(`:scope > map-caption[lang="${lang}"]`);

      for (const [language, query, lang] of [
        ['English', {}, 'en'],
        ['French', { lang: 'fr' }, 'fr'],
        ['Spanish', { lang: 'es', locale: 'es' }, 'es'],
        // none in German: English
        ['German', { lang: 'de', locale: 'de' }, 'en']
      ]) {
        test(`A ${language} map is named by its ${lang} caption`, async ({
          page
        }) => {
          await open(page, query);
          await expect(viewer(page)).toHaveAttribute('aria-label', CAPTIONS[lang]);
        });
      }

      test.describe('In a French map', () => {
        test.beforeEach(async ({ page }) => {
          await open(page, { lang: 'fr' });
          await expect(viewer(page)).toHaveAttribute('aria-label', CAPTIONS.fr);
        });

        test('Changing the French caption changes aria-label', async ({
          page
        }) => {
          await caption(page, 'fr').evaluate((c) => (c.textContent = 'Capitales'));
          await expect(viewer(page)).toHaveAttribute('aria-label', 'Capitales');
        });

        test("Changing the first, English, caption doesn't change aria-label", async ({
          page
        }) => {
          await caption(page, 'en').evaluate((c) => (c.textContent = 'Capitals'));
          await settle(page);
          await expect(viewer(page)).toHaveAttribute('aria-label', CAPTIONS.fr);
        });

        test("Removing the English caption doesn't remove aria-label", async ({
          page
        }) => {
          await caption(page, 'en').evaluate((c) => c.remove());
          await settle(page);
          await expect(viewer(page)).toHaveAttribute('aria-label', CAPTIONS.fr);
        });

        test('Removing the French caption removes aria-label', async ({
          page
        }) => {
          await caption(page, 'fr').evaluate((c) => c.remove());
          await expect(viewer(page)).not.toHaveAttribute('aria-label');
        });
      });

      test("A caption added later doesn't change aria-label", async ({
        page
      }) => {
        await open(page, { lang: 'de', locale: 'de' });
        await expect(viewer(page)).toHaveAttribute('aria-label', CAPTIONS.en);
        // a better match than en for a German map, but too late
        await viewer(page).evaluate((v) => {
          const c = document.createElement('map-caption');
          c.lang = 'de';
          c.textContent = 'Die Hauptstädte Kanadas';
          v.prepend(c);
        });
        await settle(page);
        await expect(viewer(page)).toHaveAttribute('aria-label', CAPTIONS.en);
      });

      // A viewer created with captions that have no lang of their own.
      async function captioned(page, lang) {
        await page.evaluate(
          async ({ kind, lang }) => {
            let v;
            if (kind === 'web-map') {
              v = document.createElement('map', { is: kind });
              v.setAttribute('is', kind);
            } else {
              v = document.createElement(kind);
            }
            v.id = 'untagged';
            for (const [name, value] of Object.entries({
              projection: 'OSMTILE',
              zoom: '2',
              lat: '30',
              lon: '0',
              lang,
              style: 'width: 300px; height: 300px'
            })) {
              v.setAttribute(name, value);
            }
            v.innerHTML =
              '<map-caption>Capitals</map-caption>' +
              '<map-caption lang="fr">Capitales</map-caption>';
            document.body.appendChild(v);
            await v.whenReady();
          },
          { kind, lang }
        );
        return page.locator('#untagged');
      }

      test("A caption without lang is in its viewer's language", async ({
        page
      }) => {
        await open(page, {});
        // both captions are French: the first
        await expect(await captioned(page, 'fr')).toHaveAttribute(
          'aria-label',
          'Capitals'
        );
      });

      test('A caption in no language is the default', async ({ page }) => {
        // lang="": the viewer's content is in no language, the map in the
        // browser's
        await open(page, { locale: 'de' });
        await expect(await captioned(page, '')).toHaveAttribute(
          'aria-label',
          'Capitals'
        );
      });

      test('A caption in the map language beats the default', async ({
        page
      }) => {
        await open(page, { locale: 'fr' });
        await expect(await captioned(page, '')).toHaveAttribute(
          'aria-label',
          'Capitales'
        );
      });
    }
  );
}
