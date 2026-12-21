// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/mapml-viewer/localization.test.js.
//
// localization.html has three viewers: lang="fr" (M.options.localeFr),
// lang="en" (M.options.localeEn), and lang="browser-language", which
// matches neither, so it takes M.options.locale, here mapml-extension's
// Ukrainian catalogue, injected through a <map-options> in <head>
// (CONTRACT.md, "Localization"). Each test checks that a part of the
// viewer's chrome is in its viewer's language.
//
// Upstream opened the page once, in a headed persistent context, and let
// each test build on the state the previous ones left (the popups were
// opened by one test for all three maps). Each test now loads the page
// itself (D4), and runs once per viewer, so a string missing from one
// language doesn't hide the others. The fixture's <layer-> elements are
// now <map-layer>s. Upstream found its elements by Leaflet's class names
// (.leaflet-control-fullscreen-button, the locate control's
// .leaflet-bar-part, the tooltip pane); they are found here through the
// contract: control testids, menu data-ids, roles, names and titles. The
// location marker's labels are what a user sees: the following tooltip's
// text, and, hovering the marker after a drag, a tooltip or the marker's
// title. Upstream counted the shortcuts dialog's headings and items in the
// loop that checked them, so a dialog missing some passed; here the whole
// list must be there.
//
// Added: the layer and extent context menus, the opacity sliders' names,
// the attribution toggle's name and the popup's "Zoom to here" link are
// localized too, and so are the chrome that had no message until
// mapml-test docs/OPEN-ISSUES.md issue 4: the layer control's button, the
// group of a layer's extents, the popup's and the shortcuts dialog's close
// buttons, the Community Group logo and link and the scale bar's description
// (metric and imperial), and a <map-options> locale that lacks a message
// gets English's for it; the English and French locales are
// mapml-extension's own catalogues (each implementation's build reads them,
// as MapML.js's load-locales.js does); and no English message (one the
// viewer's locale translates differently) is left anywhere in a French or
// Ukrainian viewer's chrome. A viewer without lang inside a lang="fr" or
// lang="en" element is French or English (moved in from MapML-OpenLayers
// test/i18n.test.js), and inside an element in any other language takes
// M.options.locale; without a <map-options>, that is English, whatever the
// browser's language.
//
// Projections: the strings don't depend on the projection, so this runs
// in upstream's CBMTILE only (D3).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { requires } from '../../helpers/capabilities.js';

// A mapml-extension catalogue, flattened as the implementations flatten
// theirs (MapML.js load-locales.js), knowing its language.
function loadLocale(lang) {
  const file = createRequire(import.meta.url).resolve(
    `mapml-extension/src/_locales/${lang}/messages.json`
  );
  const messages = JSON.parse(fs.readFileSync(file, 'utf-8'));
  return {
    lang,
    ...Object.fromEntries(
      Object.entries(messages)
        .filter(([key]) => key !== 'extName' && key !== 'extDescription')
        .map(([key, { message }]) => [key, message])
    )
  };
}

const browserLocale = loadLocale('uk');

// Each viewer's data-testid, and how to get its locale in the page.
const VIEWERS = {
  french: () => M.options.localeFr,
  english: () => M.options.localeEn,
  ukrainian: null
};

const LOCATION = { longitude: -73.56766530667056, latitude: 45.5027789304487 };
test.use({ geolocation: LOCATION, permissions: ['geolocation'] });

async function open(page, mapOptions = {}, locale = browserLocale) {
  // localization.html builds its <map-options> from window.__browserLocale
  // and window.__mapOptions before the viewers connect.
  await page.addInitScript(
    ([locale, options]) => {
      window.__browserLocale = locale;
      window.__mapOptions = options;
    },
    [locale, mapOptions]
  );
  await page.goto('localization.html', { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.evaluate(() =>
    Promise.all(
      [...document.querySelectorAll('mapml-viewer')].map((v) =>
        v.whenLayersReady()
      )
    )
  );
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const startsWith = (text) => new RegExp('^' + escape(text));
const endsWith = (text) => new RegExp(escape(text) + '$');

const MENUS = {
  map: '.mapml-contextmenu:not(.mapml-layer-menu):not(.mapml-extent-menu):not(#mapml-copy-submenu)',
  copy: '#mapml-copy-submenu',
  layer: '.mapml-layer-menu',
  extent: '.mapml-extent-menu'
};

// Append a viewer without lang inside a <div lang="{lang}">.
async function addViewerIn(page, lang) {
  await page.evaluate(async (lang) => {
    const div = document.createElement('div');
    div.lang = lang;
    div.innerHTML = `<mapml-viewer data-testid="inherited" projection="CBMTILE"
        zoom="2" lat="56.8" lon="-90" controls width="500" height="275">
        <map-layer checked>
          <map-feature>
            <map-geometry cs="gcrs">
              <map-point><map-coordinates>-90 45</map-coordinates></map-point>
            </map-geometry>
          </map-feature>
        </map-layer>
      </mapml-viewer>`;
    document.body.appendChild(div);
    await div.querySelector('mapml-viewer').whenLayersReady();
  }, lang);
  return page.getByTestId('inherited');
}

// The viewer's zoom in button, layer control and map menu are in `locale`.
async function expectLocalized(page, viewer, locale) {
  await expect(viewer.getByTestId('zoom-in-button')).toHaveAttribute(
    'title',
    locale.btnZoomIn
  );
  await viewer.getByTestId('layer-control').hover();
  await expect(
    viewer
      .getByTestId('layer-control')
      .getByRole('group', { name: locale.dfLayer, exact: true })
      .first()
      .getByTitle(locale.lmLayerSettings, { exact: true })
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await viewer.click({ button: 'right' });
  await expect(
    viewer.locator(`${MENUS.map} [data-id="back"]`)
  ).toHaveText(startsWith(locale.cmBack));
}

test.describe('<mapml-viewer> localization tests', { tag: '@CBMTILE' }, () => {
  requires(test, 'CBMTILE');

  test('All locales have matching keys', async ({ page }) => {
    await open(page);
    const enLocale = await page.evaluate(() => M.options.localeEn);
    const frLocale = await page.evaluate(() => M.options.localeFr);
    expect(enLocale.cmBack).toBeTruthy();
    expect(frLocale.cmBack).toBeTruthy();
    expect(browserLocale.cmBack).toBeTruthy();
    for (const l in enLocale) {
      expect(frLocale[l], `french locale is missing key "${l}"`).toBeTruthy();
      expect(
        browserLocale[l],
        `ukrainian (browser) locale is missing key "${l}"`
      ).toBeTruthy();
    }
    for (const l in frLocale) {
      expect(enLocale[l], `english locale is missing key "${l}"`).toBeTruthy();
    }
  });

  // Each implementation builds its English and French locales from
  // mapml-extension (MapML.js load-locales.js), so they are the catalogues,
  // not a copy that can fall behind them.
  test('The English and French locales are mapml-extension\'s', async ({
    page
  }) => {
    await open(page);
    expect(await page.evaluate(() => M.options.localeEn)).toEqual(
      loadLocale('en')
    );
    expect(await page.evaluate(() => M.options.localeFr)).toEqual(
      loadLocale('fr')
    );
  });

  // As in MapML.js (_setLocale), a viewer without lang takes its ancestors'
  // (:lang()), and only English and French are built in: in any other
  // language it takes M.options.locale (here the Ukrainian <map-options>).
  const INHERITED = {
    fr: ['is French', () => M.options.localeFr],
    en: ['is English', () => M.options.localeEn],
    ja: ['takes M.options.locale', () => M.options.locale]
  };
  for (const [lang, [outcome, getLocale]] of Object.entries(INHERITED)) {
    test(`A viewer in a lang="${lang}" element ${outcome}`, async ({ page }) => {
      await open(page);
      const locale = await page.evaluate(getLocale);
      const viewer = await addViewerIn(page, lang);
      await expectLocalized(page, viewer, locale);
    });
  }

  // A page's <map-options> locale need not have every message: a key it
  // lacks keeps English's (a page written before the key was added, like
  // the experiments' uk-locale.js, would otherwise show "undefined").
  test('A message a <map-options> locale lacks is English', async ({
    page
  }) => {
    const { btnLayers, attrCG, ...partial } = browserLocale;
    await open(page, {}, partial);
    const en = loadLocale('en');
    expect(await page.evaluate(() => M.options.locale)).toEqual({
      ...en,
      ...partial
    });
    const viewer = page.getByTestId('ukrainian');
    await expect(
      viewer
        .getByTestId('layer-control')
        .getByRole('button', { name: en.btnLayers, exact: true })
    ).toBeVisible();
    const attribution = viewer.getByTestId('attribution-control');
    await attribution.click();
    await expect(
      attribution.getByRole('link', { name: en.attrCG, exact: true })
    ).toBeVisible();
    await expect(viewer.getByTestId('zoom-in-button')).toHaveAttribute(
      'title',
      browserLocale.btnZoomIn
    );
  });

  // Without a <map-options>, M.options.locale is English, whatever the
  // browser's language: MapML.js doesn't read it (a browser that implemented
  // MapML would; mapml-extension stands in for that, with a <map-options>).
  for (const browserLanguage of ['fr-CA', 'uk-UA']) {
    test.describe(`In a ${browserLanguage} browser`, () => {
      test.use({ locale: browserLanguage });

      test('Without <map-options>, other languages are English', async ({
        page
      }) => {
        await page.goto('localization.html', { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        expect(await page.evaluate(() => navigator.language)).toBe(
          browserLanguage
        );
        // English messages, in a language that isn't known
        const { lang, ...english } = loadLocale('en');
        expect(await page.evaluate(() => M.options.locale)).toEqual(english);
        const viewer = page.getByTestId('ukrainian');
        await viewer.evaluate((v) => v.whenLayersReady());
        await expectLocalized(page, viewer, loadLocale('en'));
      });
    });
  }

  for (const [language, getLocale] of Object.entries(VIEWERS)) {
    test.describe(`The ${language} viewer`, () => {
      let locale;
      const viewer = (page) => page.getByTestId(language);
      const layerControl = (page) =>
        viewer(page).getByTestId('layer-control');
      const layerGroup = (page, name) =>
        layerControl(page).getByRole('group', { name, exact: true }).first();

      test.beforeEach(async ({ page }) => {
        await open(page);
        locale = getLocale
          ? await page.evaluate(getLocale)
          : browserLocale;
        expect(locale.cmBack).toBeTruthy();
      });

      test('Messages in context menus match the locale key', async ({
        page
      }) => {
        const items = {
          map: {
            back: 'cmBack',
            forward: 'cmForward',
            reload: 'cmReload',
            fullscreen: 'btnFullScreen',
            copy: 'cmCopyCoords',
            paste: 'cmPasteLayer',
            'toggle-controls': 'cmToggleControls',
            'toggle-debug': 'cmToggleDebug',
            'view-source': 'cmViewSource'
          },
          copy: {
            'copy-map': 'cmCopyMapML',
            'copy-extent': 'cmCopyExtent',
            'copy-location': 'cmCopyLocation'
          }
        };
        await viewer(page).click({ button: 'right' });
        await expect(viewer(page).locator(MENUS.map)).toBeVisible();
        for (const [menu, ids] of Object.entries(items)) {
          for (const [id, key] of Object.entries(ids)) {
            // The map menu's items carry their shortcut after the label
            // (CONTRACT.md, "Context menus").
            await expect(
              viewer(page).locator(`${MENUS[menu]} [data-id="${id}"]`),
              `${menu} menu item ${id}`
            ).toHaveText(startsWith(locale[key]));
          }
        }
      });

      test('Messages in layer and extent context menus match the locale key', async ({
        page
      }) => {
        await layerControl(page).hover();
        const layer = layerGroup(page, locale.dfLayer);
        await layer
          .getByText(locale.dfLayer, { exact: true })
          .click({ button: 'right' });
        await expect(viewer(page).locator(MENUS.layer)).toBeVisible();
        await expect(
          viewer(page).locator(`${MENUS.layer} [data-id="zoom-to-layer"]`)
        ).toHaveText(startsWith(locale.lmZoomToLayer));
        await expect(
          viewer(page).locator(`${MENUS.layer} [data-id="copy-layer"]`)
        ).toHaveText(startsWith(locale.lmCopyLayer));
        await page.keyboard.press('Escape');

        await layerControl(page).hover();
        await layer.getByTitle(locale.lmLayerSettings, { exact: true }).click();
        await layer
          .getByRole('group', { name: locale.dfExtent, exact: true })
          .getByRole('checkbox')
          .click({ button: 'right' });
        await expect(viewer(page).locator(MENUS.extent)).toBeVisible();
        await expect(
          viewer(page).locator(`${MENUS.extent} [data-id="zoom-to-extent"]`)
        ).toHaveText(startsWith(locale.lmZoomToExtent));
        await expect(
          viewer(page).locator(`${MENUS.extent} [data-id="copy-extent"]`)
        ).toHaveText(startsWith(locale.lmCopyExtent));
      });

      test('Messages in layer menus match the locale key', async ({
        page
      }) => {
        await layerControl(page).hover();
        // The inline layer and its extent have no name of their own, so
        // they are named with the locale's defaults.
        const layer = layerGroup(page, locale.dfLayer);
        await expect(layer).toBeVisible();
        await expect(
          layer.getByRole('checkbox', { name: locale.dfLayer, exact: true })
        ).toBeVisible();
        await expect(
          layer.getByTitle(locale.lmRemoveLayer, { exact: true })
        ).toBeVisible();
        const settings = layer.getByTitle(locale.lmLayerSettings, {
          exact: true
        });
        await settings.click();

        // The layer's extents are in a group named with lcSublayers.
        const extent = layer
          .getByRole('group', { name: locale.lcSublayers, exact: true })
          .getByRole('group', {
            name: locale.dfExtent,
            exact: true
          });
        await expect(extent).toBeVisible();
        await expect(
          extent.getByRole('checkbox', { name: locale.dfExtent, exact: true })
        ).toBeVisible();
        await expect(
          extent.getByTitle(locale.lmRemoveExtent, { exact: true })
        ).toBeVisible();
        await expect(
          extent.getByTitle(locale.lmExtentSettings, { exact: true })
        ).toBeVisible();

        // The layer's opacity slider and its extent's are named "Opacity".
        // (They are in closed <details>; getByRole skips hidden elements.)
        await expect(
          layer.getByRole('slider', { includeHidden: true })
        ).toHaveCount(2);
        await expect(
          layer.getByRole('slider', {
            name: locale.lcOpacity,
            exact: true,
            includeHidden: true
          })
        ).toHaveCount(2);

        // The remote layer's alternate styles are listed under "Style".
        const styled = layerGroup(page, 'red layer');
        await styled
          .getByTitle(locale.lmLayerSettings, { exact: true })
          .click();
        await expect(
          styled.getByText(locale.lmStyle, { exact: true })
        ).toBeVisible();
      });

      test('The layer control button matches the locale key', async ({
        page
      }) => {
        const toggle = layerControl(page).getByRole('button', {
          name: locale.btnLayers,
          exact: true
        });
        await expect(toggle).toBeVisible();
        await expect(toggle).toHaveAttribute('title', locale.btnLayers);
      });

      // The scale bar spells itself out (CONTRACT.md, "Scale bar") with the
      // locale's words: its length on screen, scaleCentimetersTo or
      // scaleInchesTo, and the distance with its unit.
      const SCALES = {
        metric: [{}, 'scaleCentimetersTo', ['scaleMeters', 'scaleKilometers']],
        imperial: [
          { announceScale: 'imperial' },
          'scaleInchesTo',
          ['scaleFeet', 'scaleMiles']
        ]
      };
      for (const [units, [options, to, unitKeys]] of Object.entries(SCALES)) {
        test(`The ${units} scale bar's description matches the locale keys`, async ({
          page
        }) => {
          // M.options are the page's, so reload it with them.
          await open(page, options);
          const description = new RegExp(
            `^\\d+(\\.\\d+)? ${escape(locale[to])} \\d+ ` +
              `(${unitKeys.map((k) => escape(locale[k])).join('|')})$`
          );
          await expect(viewer(page).getByTestId('scale-control')).toHaveAttribute(
            'aria-label',
            description
          );
          await expect(
            viewer(page).locator('.mapml-screen-reader-output-scale')
          ).toHaveText(description);
        });
      }

      test('Hover messages in top left control buttons match the locale key', async ({
        page
      }) => {
        await expect(viewer(page).getByTestId('zoom-in-button')).toHaveAttribute(
          'title',
          locale.btnZoomIn
        );
        await expect(
          viewer(page).getByTestId('zoom-out-button')
        ).toHaveAttribute('title', locale.btnZoomOut);
        await expect(
          viewer(page).getByTestId('reload-control').getByRole('button')
        ).toHaveAttribute('title', locale.cmReload);

        const fullscreen = viewer(page)
          .getByTestId('fullscreen-control')
          .getByRole('button');
        await expect(fullscreen).toHaveAttribute('title', locale.btnFullScreen);
        await fullscreen.click();
        await expect(fullscreen).toHaveAttribute(
          'title',
          locale.btnExitFullScreen
        );
        await fullscreen.click();
        await expect(fullscreen).toHaveAttribute('title', locale.btnFullScreen);
      });

      test('Search button and panel messages match the locale key', async ({
        page
      }) => {
        const searchBtn = viewer(page).locator('.mapml-search-button');
        await expect(searchBtn).toHaveAttribute('title', locale.btnSearch);
        await expect(searchBtn).toHaveAccessibleName(locale.btnSearch);

        await searchBtn.click();
        const searchInput = viewer(page).locator('.mapml-search-input');
        await expect(searchInput).toBeFocused();
        await expect(searchInput).toHaveAttribute(
          'placeholder',
          locale.searchPlaceholder
        );
        await expect(searchInput).toHaveAccessibleName(locale.btnSearch);

        const closeBtn = viewer(page).locator('.mapml-search-close');
        await expect(closeBtn).toHaveAttribute('title', locale.btnSearchClose);
        await expect(closeBtn).toHaveAccessibleName(locale.btnSearchClose);
        await closeBtn.click();
        await expect(searchBtn).toBeFocused();
      });

      test('Hover messages for location tracking match the locale key', async ({
        page
      }) => {
        const button = viewer(page)
          .getByTestId('locate-control')
          .getByRole('button');
        await expect(button).toHaveAttribute('title', locale.btnLocTrackOff);

        // Following the user's location, the map is centred on it, and the
        // marker there has a tooltip saying so.
        await button.click();
        await expect(button).toHaveAttribute('title', locale.btnLocTrackOn);
        await expect(
          viewer(page).getByText(locale.btnMyLocTrackOn, { exact: true })
        ).toBeVisible();
        // (MapML-MapLibre flies there, from zoom 2, in about 4.5s.)
        const near = (a, b) => Math.abs(a - b) < 0.01;
        await expect
          .poll(async () => {
            const { lat, lon } = await viewer(page).evaluate((v) => ({
              lat: +v.lat,
              lon: +v.lon
            }));
            return near(lat, LOCATION.latitude) && near(lon, LOCATION.longitude);
          }, { timeout: 10_000 })
          .toBe(true);

        // Dragging the map stops following: the marker moves with the map,
        // 100px right of the centre. The drag starts below the marker, on
        // the map.
        const box = await viewer(page).boundingBox();
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y + 40);
        await page.mouse.down();
        await page.mouse.move(x + 100, y + 40, { steps: 20 });
        await page.mouse.up();
        await expect(button).toHaveAttribute(
          'title',
          locale.btnLocTrackLastKnown
        );

        // Hovering the marker (the pointer moves off it and back) shows its
        // label: a tooltip, or the marker's title.
        await page.mouse.move(x + 40, y - 60, { steps: 5 });
        await page.mouse.move(x + 100, y, { steps: 10 });
        const label = locale.btnMyLastKnownLocTrackOn;
        await expect(
          viewer(page)
            .getByText(label, { exact: true })
            .or(viewer(page).getByTitle(label, { exact: true }))
            .first()
        ).toBeVisible();
      });

      test('Map feature popup messages match the locale key', async ({
        page
      }) => {
        await viewer(page)
          .getByTestId('map-feature')
          .evaluate((feature) => feature.click());
        const popup = viewer(page).getByRole('dialog');
        await expect(popup).toBeVisible();
        for (const key of [
          'kbdFocusMap',
          'kbdPrevFeature',
          'kbdNextFeature',
          'kbdFocusControls'
        ]) {
          await expect(
            popup.getByRole('button').and(popup.getByTitle(locale[key], { exact: true })),
            key
          ).toBeVisible();
        }
        await expect(
          popup.getByRole('link', { name: locale.popupZoom, exact: true })
        ).toBeVisible();
        await expect(
          popup.getByRole('button', { name: locale.btnClosePopup, exact: true })
        ).toBeVisible();
      });

      // As in MapML.js (Util.geojson2mapml), GeoJSON's property tables, from
      // a query response or the viewer's geojson2mapml(), are content, in
      // M.options.locale (here the <map-options>'s Ukrainian), not in the
      // viewer's locale.
      test('GeoJSON property tables match M.options.locale', async ({
        page
      }) => {
        const headings = [
          browserLocale.popupPropName,
          browserLocale.popupPropValue
        ];
        await expect(
          viewer(page)
            .locator('map-layer', { hasText: 'via map.geojson2mapml' })
            .locator('map-properties thead th')
        ).toHaveText(headings);

        await page.route('**/localization.mapml', (route) =>
          route.fulfill({
            status: 200,
            contentType: 'application/geo+json',
            body: JSON.stringify({
              type: 'Feature',
              geometry: null,
              properties: { name: 'A query result' }
            })
          })
        );
        await viewer(page).click({ position: { x: 380, y: 80 } });
        await expect(
          viewer(page)
            .locator('.mapml-popup-content')
            .filter({ visible: true })
            .locator('iframe')
            .contentFrame()
            .locator('thead th')
        ).toHaveText(headings);
      });

      test('Keyboard feature messages in the attribution button match the locale key', async ({
        page
      }) => {
        const attribution = viewer(page).getByTestId('attribution-control');
        await expect(
          attribution.getByTitle(locale.btnAttribution, { exact: true })
        ).toHaveAccessibleName(locale.btnAttribution);
        await attribution.click();
        await expect(
          attribution.getByAltText(locale.altCGLogo, { exact: true })
        ).toBeVisible();
        await expect(
          attribution.getByRole('link', { name: locale.attrCG, exact: true })
        ).toBeVisible();
        await attribution
          .getByRole('button', { name: locale.kbdShortcuts, exact: true })
          .click();
        const dialog = viewer(page).locator('dialog.shortcuts-dialog');
        await expect(dialog).toHaveAttribute('open');
        await expect(
          dialog.getByRole('button', { name: locale.btnClose, exact: true })
        ).toBeVisible();

        // MapML.js's list (AttributionButton.js): its headings, and each
        // shortcut's key(s) then its description.
        await expect(dialog.locator('b')).toHaveText([
          startsWith(locale.kbdShortcuts),
          startsWith(locale.kbdMovement),
          startsWith(locale.kbdFeature)
        ]);
        await expect(dialog.locator('li')).toHaveText(
          [
            'kbdPanUp',
            'kbdPanDown',
            'kbdPanLeft',
            'kbdPanRight',
            'btnZoomIn',
            'btnZoomOut',
            'kbdPanIncrement',
            'kbdPanIncrement',
            'kbdZoom',
            'kbdPrevFeature',
            'kbdNextFeature'
          ].map((key) => endsWith(locale[key]))
        );
      });

      // Every string of the chrome that has a key comes from the viewer's
      // locale: none is the English one (where the two differ), whether
      // shown, a name (aria-label), a title or a placeholder.
      if (language !== 'english') {
        test('No English message is left in the chrome', async ({ page }) => {
          const en = loadLocale('en');
          // Open what is only built when used.
          await viewer(page)
            .getByTestId('map-feature')
            .evaluate((feature) => feature.click());
          await expect(viewer(page).getByRole('dialog')).toBeVisible();
          await viewer(page).locator('.mapml-search-button').click();
          await viewer(page)
            .getByTestId('locate-control')
            .getByRole('button')
            .click();
          await expect(
            viewer(page).getByText(locale.btnMyLocTrackOn, { exact: true })
          ).toBeVisible();
          await layerControl(page).hover();
          await layerGroup(page, locale.dfLayer)
            .getByTitle(locale.lmLayerSettings, { exact: true })
            .click();
          // Last: the dialog is modal. (The open search panel covers its
          // button.)
          const attribution = viewer(page).getByTestId('attribution-control');
          await attribution.click();
          await attribution
            .getByRole('button', { name: locale.kbdShortcuts, exact: true })
            .evaluate((button) => button.click());
          await expect(
            viewer(page).locator('dialog.shortcuts-dialog')
          ).toHaveAttribute('open');

          const strings = await viewer(page).evaluate((v) => {
            const found = new Map();
            const add = (text, where) => {
              // A context menu item's label is followed by " (" and its
              // shortcut.
              const t = text.trim().replace(/\s*\($/, '');
              if (t && !found.has(t)) found.set(t, where);
            };
            const walk = (root) => {
              for (const el of root.querySelectorAll('*')) {
                if (el.localName === 'style' || el.localName === 'script')
                  continue;
                for (const a of ['title', 'aria-label', 'placeholder', 'alt'])
                  if (el.hasAttribute(a))
                    add(el.getAttribute(a), `${el.localName}[${a}]`);
                for (const n of el.childNodes)
                  if (n.nodeType === Node.TEXT_NODE)
                    add(n.textContent, `${el.localName} text`);
                if (el.shadowRoot) walk(el.shadowRoot);
              }
            };
            walk(v.shadowRoot);
            return Object.fromEntries(found);
          });
          const leaks = Object.keys(en)
            // the locale's language, not a message
            .filter((key) => key !== 'lang')
            .filter((key) => en[key] !== locale[key] && en[key] in strings)
            .map((key) => `${key} "${en[key]}" in ${strings[en[key]]}`);
          expect(leaks).toEqual([]);
        });
      }
    });
  }
});
