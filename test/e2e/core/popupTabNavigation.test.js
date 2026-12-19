// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/popupTabNavigation.test.js. Upstream ran in one
// persistent context where each test started from the popup and focus the
// previous one left; it found the popup by Leaflet's .leaflet-popup, the
// focused feature by the `d` of Leaflet's SVG path, and its tooltip by
// counting the children of Leaflet's tooltip pane (so all but the last three
// were quarantined). Here each test loads its own page (D4), in CBMTILE on
// upstream's fixture and again in OSMTILE on a counterpart,
// popupTabNavigationOSMTILE.html (D3). Features are identified by their
// accessible names (popupTabNavigation.html's features gained a
// <map-featurecaption>), and the popup and tooltip are read through the
// contract (CONTRACT.md, "Feature popups" and "Feature focus stops").
// Remote tiles are not requested.
import { test, expect } from '@playwright/test';
import { impl, requires } from '../../helpers/capabilities.js';

const PROJECTIONS = {
  CBMTILE: {
    file: 'popupTabNavigation.html',
    // the zoom tests start one zoom out from the page's, where the "Zoom to
    // here" links of all three features lead back to
    zoomedOut: 1,
    featureZoom: 2
  },
  OSMTILE: {
    file: 'popupTabNavigationOSMTILE.html',
    zoomedOut: 2,
    featureZoom: 3
  }
};

const SQUARE = 'Tilematrix square'; // nearest the map centre; its popup has a link
const TRAPEZOID = 'TCRS trapezoid'; // next after it
const POLYGON = 'PCRS polygon'; // no zoom attribute

const viewer = (page) => page.getByTestId('viewer');

async function open(page, file) {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate(async (map) => {
    // as upstream's first test did, for all that followed it
    document.getElementById('vector').removeAttribute('checked');
    document.getElementById('query').removeAttribute('checked');
    await map.whenLayersReady();
  });
}

// The name (aria-label, else title) of the element with focus, inside the
// viewer's shadow root.
const focusedName = (page) =>
  page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return (el.getAttribute('aria-label') ?? el.title)?.trim() || null;
  });

const tooltips = (page) =>
  viewer(page).locator('[role="tooltip"]').filter({ visible: true });

const popups = (page) =>
  viewer(page).locator('.mapml-popup-content').filter({ visible: true });

// the popup itself, which holds its content and its navigation bar
const dialogs = (page) =>
  viewer(page).getByRole('dialog').filter({ visible: true });

const button = (page, name) =>
  viewer(page).getByRole('button', { name }).filter({ visible: true });

// Tab onto the map, then onto the feature nearest its centre; then, if
// `name` is given, arrow down to the feature of that name.
async function tabToFeature(page, name = SQUARE) {
  await expect(
    viewer(page).getByRole('button', { name: SQUARE, exact: true })
  ).toBeAttached();
  await page.click('body');
  await page.keyboard.press('Tab'); // the map
  await page.keyboard.press('Tab'); // the nearest feature
  for (let i = 0; i < 3 && (await focusedName(page)) !== name; i++) {
    await page.keyboard.press('ArrowDown');
  }
  await expect.poll(() => focusedName(page)).toEqual(name);
}

// Turn the controls off from the map's context menu, as upstream did.
async function controlsOff(page) {
  await page.click('body');
  await page.keyboard.press('Tab'); // the map
  await page.keyboard.press('Shift+F10');
  await page.keyboard.press('t');
  await expect(viewer(page)).not.toHaveAttribute('controls');
}

// Focus is on the feature named `name`, which shows it in its tooltip, the
// only one.
async function expectFocus(page, name) {
  await expect.poll(() => focusedName(page)).toEqual(name);
  await expect(tooltips(page)).toHaveCount(1);
  await expect(tooltips(page)).toHaveText(name);
}

// The popup is closed and focus is restored to the feature from a
// setTimeout(0) scheduled on keydown; MapML.js only (re)opens the tooltip
// when the matching keyup reaches the feature. So, as upstream does, hold
// the key for a beat, like a real key press.
async function pressHeld(page, key) {
  await page.keyboard.down(key);
  await page.waitForTimeout(100);
  await page.keyboard.up(key);
}

// Open the popup of the focused feature, and wait for it to take focus.
async function openPopup(page) {
  await page.keyboard.press('Enter');
  await expect(popups(page)).toHaveCount(1);
  await expect(popups(page)).toBeFocused();
}

for (const [projection, config] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Playwright Keyboard Navigation + Query Layer Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, config.file);
      });

      test.describe('Feature Popup Tab Navigation Tests', () => {
        test('Inline features popup focus order', async ({ page }) => {
          await tabToFeature(page);
          await openPopup(page); // the popup with a link in it
          // (moved in from MapML-OpenLayers test/feature-a11y.test.js and
          // MapML-MapLibre tests/map-feature.spec.ts: a feature's popup
          // counts itself as the one feature it shows)
          await expect(dialogs(page)).toHaveCount(1);
          await expect(dialogs(page)).toContainText('1/1');

          await page.keyboard.press('Tab'); // focus link
          // there are 2 copies of the testid (the <map-properties> and the
          // popup's), so we scope relative to the popup
          await expect(popups(page).getByTestId('anchor')).toBeFocused();

          await page.keyboard.press('Tab'); // focus on "zoom to here" link
          await expect(
            viewer(page).getByRole('link', { name: 'Zoom to here' })
          ).toBeFocused();

          for (const name of [
            'Focus Map', // |<
            'Previous Feature', // <
            'Next Feature', // >
            'Focus Controls', // >|
            'Close popup' // X
          ]) {
            await page.keyboard.press('Tab');
            await expect(button(page, name)).toBeFocused();
          }
        });

        // Added: as in MapML.js, the popup's content is the feature's
        // properties alone; "Zoom to here" and the navigation bar follow it,
        // the link centred on its own line (mapml.css .mapml-zoom-link).
        test('The popup content holds the properties only, and Zoom to here is centred below it', async ({
          page
        }) => {
          await tabToFeature(page);
          await openPopup(page);
          const link = dialogs(page).getByRole('link', { name: 'Zoom to here' });
          await expect(link).toBeVisible();
          await expect(
            popups(page).getByRole('link', { name: 'Zoom to here' })
          ).toHaveCount(0);
          await expect(popups(page).getByRole('button')).toHaveCount(0);
          await expect(popups(page)).not.toContainText('1/1');
          // Below the content, on a line of its own, with its text in the
          // middle of the popup: within 8px, as a vertical scrollbar takes up
          // to 10px of the width it is centred in (left-aligned, it would be
          // some 70px off). Measured in one frame, until the popup settles.
          const layout = () =>
            link.evaluate((a) => {
              const popup = a.closest('[role="dialog"]');
              const dialog = popup.getBoundingClientRect();
              const contentEl = popup.querySelector('.mapml-popup-content');
              // What shows of the content: a popup whose content is taller
              // than it allows scrolls it (gcds-ext-map's larger type).
              let bottom = contentEl.getBoundingClientRect().bottom;
              for (
                let e = contentEl.parentElement;
                e && e !== popup;
                e = e.parentElement
              ) {
                if (getComputedStyle(e).overflowY !== 'visible') {
                  bottom = Math.min(bottom, e.getBoundingClientRect().bottom);
                }
              }
              const content = { bottom };
              const box = a.getBoundingClientRect();
              const range = document.createRange();
              range.selectNodeContents(a);
              const text = range.getBoundingClientRect();
              return {
                below: box.top >= content.bottom - 1,
                ownLine: box.width > dialog.width * 0.75,
                centred:
                  Math.abs(
                    text.x + text.width / 2 - (dialog.x + dialog.width / 2)
                  ) <= 8
              };
            });
          await expect
            .poll(layout)
            .toEqual({ below: true, ownLine: true, centred: true });
        });

        // Added: the navigation bar is one row, its buttons and count side
        // by side in order (mapml.css .mapml-focus-buttons); moved in from
        // MapML-MapLibre tests/map-feature.spec.ts.
        test('The navigation bar is one row', async ({ page }) => {
          await tabToFeature(page);
          await openPopup(page);
          const parts = [
            button(page, 'Focus Map'),
            button(page, 'Previous Feature'),
            dialogs(page).locator('.mapml-feature-count'),
            button(page, 'Next Feature'),
            button(page, 'Focus Controls')
          ];
          const boxes = [];
          for (const part of parts) boxes.push(await part.boundingBox());
          for (let i = 1; i < boxes.length; i++) {
            const [a, b] = [boxes[i - 1], boxes[i]];
            expect(b.x + b.width / 2).toBeGreaterThan(a.x + a.width);
            expect(
              Math.abs(b.y + b.height / 2 - (a.y + a.height / 2))
            ).toBeLessThanOrEqual(4);
          }
        });

        // Added: a popup opened by the pointer closes on Escape and focus
        // goes to its feature's stop, as from a keyboard-opened one
        // (MapML.js MapLayer._attachSkipButtons focusFeature).
        test('Escape in a popup opened by the pointer focuses its feature', async ({
          page
        }) => {
          await viewer(page)
            .getByRole('button', { name: SQUARE, exact: true })
            .click({ force: true });
          await expect(popups(page)).toHaveCount(1);
          await page.keyboard.press('Escape');
          await expect(popups(page)).toHaveCount(0);
          await expect.poll(() => focusedName(page)).toEqual(SQUARE);
        });

        // Added: Space opens the focused feature's popup, as Enter does
        // (MapML.js geometry.js _handleFocus); moved in from MapML-MapLibre
        // tests/map-feature.spec.ts.
        test('Space opens the popup of the focused feature', async ({
          page
        }) => {
          await tabToFeature(page);
          await page.keyboard.press(' ');
          await expect(popups(page)).toHaveCount(1);
          await expect(popups(page)).toBeFocused();
        });

        // Added: opening the popup closes the feature's tooltip, which stays
        // closed while the popup is open (MapML.js geometry.js _handleFocus
        // calls closeTooltip() before openPopup()); moved in from
        // MapML-MapLibre tests/map-feature.spec.ts.
        test('No tooltip shows while the popup is open', async ({ page }) => {
          await tabToFeature(page);
          await expectFocus(page, SQUARE);
          await pressHeld(page, 'Enter');
          await expect(popups(page)).toHaveCount(1);
          await expect(tooltips(page)).toHaveCount(0);
          await page.waitForTimeout(500);
          await expect(tooltips(page)).toHaveCount(0);
        });

        test('Tab to next feature after tabbing out of popup', async ({
          page
        }) => {
          await tabToFeature(page);
          await openPopup(page);
          for (let i = 0; i < 7; i++) await page.keyboard.press('Tab');
          await expect(button(page, 'Close popup')).toBeFocused();

          await page.keyboard.press('Escape'); // focus back on feature
          await expect.poll(() => focusedName(page)).toEqual(SQUARE);
          await expect(popups(page)).toHaveCount(0);
          // upstream had to do this to get the tooltip back (MapML.js #681)
          await page.keyboard.press('Shift+Tab');
          await page.keyboard.press('Tab');
          await expectFocus(page, SQUARE);
        });

        test('Shift + Tab to current feature while popup open', async ({
          page
        }) => {
          await tabToFeature(page);
          await openPopup(page);
          await page.keyboard.press('Shift+Tab');
          await expectFocus(page, SQUARE);
          await expect(popups(page)).toHaveCount(0);
        });

        test('Previous feature button focuses previous feature', async ({
          page
        }) => {
          await tabToFeature(page, TRAPEZOID);
          await openPopup(page);
          await page.keyboard.press('Tab'); // focus zoomto link
          await page.keyboard.press('Tab'); // focus |< affordance
          await page.keyboard.press('Tab'); // focus < affordance
          await expect(button(page, 'Previous Feature')).toBeFocused();
          await page.keyboard.press('Enter');
          await expectFocus(page, SQUARE);
        });

        // Added (moved in from MapML-OpenLayers test/feature-a11y.test.js and
        // MapML-MapLibre tests/map-feature.spec.ts): |< closes the popup and
        // focuses the map, not a feature.
        test('Focus Map button focuses the map', async ({ page }) => {
          await tabToFeature(page);
          await openPopup(page);
          for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
          await expect(button(page, 'Focus Map')).toBeFocused();
          await page.keyboard.press('Enter');
          await expect(popups(page)).toHaveCount(0);
          await expect
            .poll(() =>
              viewer(page).evaluate((v) => document.activeElement === v)
            )
            .toBe(true);
          expect([SQUARE, TRAPEZOID, POLYGON]).not.toContain(
            await focusedName(page)
          );
        });

        test('Tooltip appears after pressing esc key', async ({ page }) => {
          await tabToFeature(page);
          await openPopup(page);
          await pressHeld(page, 'Escape'); // focus back on feature
          await expectFocus(page, SQUARE);
          await expect(popups(page)).toHaveCount(0);
        });

        test('Tooltip appears after pressing enter on close button', async ({
          page
        }) => {
          await tabToFeature(page);
          await openPopup(page);
          for (let i = 0; i < 7; i++) await page.keyboard.press('Tab');
          await expect(button(page, 'Close popup')).toBeFocused();
          await pressHeld(page, 'Enter');
          await expectFocus(page, SQUARE);
          await expect(popups(page)).toHaveCount(0);
        });

        test('Next feature button focuses next feature', async ({ page }) => {
          await tabToFeature(page);
          await openPopup(page); // popup with link
          for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
          await expect(button(page, 'Next Feature')).toBeFocused();
          await page.keyboard.press('Enter');
          await expectFocus(page, TRAPEZOID);
        });

        // Upstream's own test: with the controls off, the attribution is the
        // only control left. Upstream got there from the page the earlier
        // tests left, and its first steps (click the map, eight Tabs, Enter)
        // were what expanded the attribution; they are spelled out here.
        // Focus Controls goes to the controls' first focus stop, where Tab
        // from the features goes: the attribution's toggle. (Upstream
        // expected the first link inside the expanded attribution, which is
        // where MapML.js's first visible <a> happened to be.)
        test('Focus Controls focuses the first <button> child in control div', async ({
          page
        }) => {
          await page.click('body');
          await page.keyboard.press('Tab'); // the map
          for (const name of [
            SQUARE,
            'Zoom in',
            'Zoom out',
            'Reload', // disabled, but a focus stop (CONTRACT.md, "Controls")
            'View fullscreen',
            'Layers',
            null, // the scale bar
            'Map data attribution'
          ]) {
            await page.keyboard.press('Tab');
            if (name) await expect.poll(() => focusedName(page)).toEqual(name);
          }
          await page.keyboard.press('Enter'); // expand the attribution
          await expect(
            viewer(page).getByText('Maps for HTML Community Group')
          ).toBeVisible();

          await controlsOff(page);
          await tabToFeature(page);
          await openPopup(page);
          for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
          await expect(button(page, 'Focus Controls')).toBeFocused();
          await page.keyboard.press('Enter');
          await expect
            .poll(() => focusedName(page))
            .toEqual('Map data attribution');
          await expect(popups(page)).toHaveCount(0);
        });

        // Added: the same with the attribution collapsed (MapML.js used to
        // lose focus to the page).
        test('Focus Controls focuses the collapsed attribution when the controls are off', async ({
          page
        }) => {
          await controlsOff(page);
          await tabToFeature(page);
          await openPopup(page);
          for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
          await expect(button(page, 'Focus Controls')).toBeFocused();
          await page.keyboard.press('Enter');
          await expect
            .poll(() => focusedName(page))
            .toEqual('Map data attribution');
          await expect(popups(page)).toHaveCount(0);
        });

        // Added: Tab out of the popup, from its close button, goes back to
        // the feature (MapML.js MapLayer.js focusFeature).
        test('Tab from the close button goes back to the feature', async ({
          page
        }) => {
          await tabToFeature(page);
          await openPopup(page);
          for (let i = 0; i < 7; i++) await page.keyboard.press('Tab');
          await expect(button(page, 'Close popup')).toBeFocused();
          await pressHeld(page, 'Tab');
          await expectFocus(page, SQUARE);
          await expect(popups(page)).toHaveCount(0);
        });

        // Upstream zoomed the map out (to test the second) and back in by
        // these links; here both start zoomed out, so each link has to move
        // the map.
        test.describe('Zoom to here', () => {
          test.beforeEach(async ({ page }) => {
            await viewer(page).getByTestId('zoom-out-button').click();
            await expect(viewer(page)).toHaveAttribute(
              'zoom',
              String(config.zoomedOut)
            );
          });

          async function followZoomLink(page, name) {
            await tabToFeature(page, name);
            await openPopup(page);
            const link = viewer(page).getByRole('link', {
              name: 'Zoom to here'
            });
            // the trapezoid's and polygon's popups have no link before it
            for (
              let i = 0;
              i < 2 && !(await link.evaluate((a) => a.matches(':focus')));
              i++
            ) {
              await page.keyboard.press('Tab');
            }
            await expect(link).toBeFocused();
            await page.keyboard.press('Enter');
          }

          test('Zoom link zooms to the zoom level = zoom attribute', async ({
            page
          }) => {
            await followZoomLink(page, SQUARE);
            await expect(viewer(page)).toHaveAttribute(
              'zoom',
              String(config.featureZoom)
            );
            // Added: as MapML.js, the popup closes and focus goes to the map
            // (the viewer, not a feature).
            await expect(popups(page)).toHaveCount(0);
            await expect
              .poll(() =>
                viewer(page).evaluate((v) => document.activeElement === v)
              )
              .toBe(true);
            expect([SQUARE, TRAPEZOID, POLYGON]).not.toContain(
              await focusedName(page)
            );
          });

          // Added: this feature would fit whole one zoom further in, so it
          // is its zoom attribute that decides.
          test('Zoom link zooms to the zoom attribute even where the feature fits further in', async ({
            page
          }) => {
            await followZoomLink(page, TRAPEZOID);
            await expect(viewer(page)).toHaveAttribute(
              'zoom',
              String(config.featureZoom)
            );
          });

          test('Zoom link zooms to the maximum zoom level that can show the feature completely when zoom attribute does not present', async ({
            page
          }) => {
            await followZoomLink(page, POLYGON);
            await expect(viewer(page)).toHaveAttribute(
              'zoom',
              String(config.featureZoom)
            );
          });
        });
      });
    }
  );
}

// Added: "Zoom to here" in a popup opened on a templated feature still goes
// to the feature after the map has moved under the popup. A templated layer
// re-fetches its features on every move, replacing the one the popup shows,
// and opening a popup near the map's edge pans the map to show it. The
// restaurant fixtures are core/featureNavigation's.
const RESTAURANTS = {
  CBMTILE: 'templatedFeaturesFilter.html',
  OSMTILE: 'templatedFeaturesFilterOSMTILE.html'
};
const SUSHI = 'Sushi 88'; // the restaurant nearest the map centre

for (const [projection, file] of Object.entries(RESTAURANTS)) {
  test.describe(
    `Zoom to here after a move re-fetched the feature (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      const map = (page) => page.locator('mapml-viewer');
      const view = (page) =>
        map(page).evaluate((v) => [
          +(+v.lat).toFixed(5),
          +(+v.lon).toFixed(5),
          +v.zoom
        ]);
      // the view, once two reads a beat apart agree
      async function settledView(page) {
        let previous = null;
        await expect
          .poll(async () => {
            const current = JSON.stringify(await view(page));
            const settled = current === previous;
            previous = current;
            return settled;
          })
          .toBe(true);
        return JSON.parse(previous);
      }
      const stop = (page) =>
        map(page).getByRole('button', { name: SUSHI, exact: true });

      test('Zoom to here goes where the feature zooms to', async ({ page }) => {
        await page.route(/^https:\/\//, (route) => route.abort());
        await page.goto(file, { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        await map(page).evaluate((v) => v.whenLayersReady());
        await expect(stop(page)).toBeAttached();
        const start = await view(page);

        // where the feature's zoomTo() goes, from the start view
        await map(page).evaluate((v, name) => {
          const link = v.querySelector('map-link[rel="features"]');
          [...link.shadowRoot.querySelectorAll('map-feature')]
            .find((f) => f.querySelector('map-featurecaption')?.textContent.trim() === name)
            .zoomTo();
        }, SUSHI);
        const expected = await settledView(page);
        // back to the start as the page loads it: moving back would re-fetch
        // the features, and the stop found before the response replaced them
        // would be the old feature's
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        await map(page).evaluate((v) => v.whenLayersReady());
        expect(await view(page)).toEqual(start);
        await expect(stop(page)).toBeAttached();

        await stop(page).focus();
        await page.keyboard.press('Enter');
        const dialog = map(page).getByRole('dialog').filter({ visible: true });
        await expect(dialog).toHaveCount(1);

        // move the map a little, as a popup's pan into view does
        const refetched = page.waitForResponse(/restaurants\.mapml/);
        await map(page).evaluate(
          (v, [lat, lon, zoom]) => v.zoomTo(lat + 0.0005, lon, zoom),
          start
        );
        await refetched;
        await expect(stop(page)).toBeAttached();
        await expect(dialog).toHaveCount(1);

        await dialog.getByRole('link', { name: 'Zoom to here' }).click();
        await expect(dialog).toHaveCount(0);
        expect(await settledView(page)).toEqual(expected);
      });
    }
  );
}
