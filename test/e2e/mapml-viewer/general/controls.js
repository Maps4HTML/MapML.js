// The scenarios of mapml-viewer/mapml-viewerControls.test.js (<mapml-viewer>)
// and web-map/mapControls.test.js (<map is="web-map">), which upstream (MapML.js
// test/e2e/mapml-viewer/mapml-viewerControls.test.js and
// test/e2e/web-map/mapControls.test.js) duplicated. Upstream read the private
// `_map.contextMenu._items[8]` to find Toggle Controls.
//
// Here the item is found by its contract data-id in the map menu, opened with
// a right-click, as a user would see it; each test loads its own page (D4), in
// CBMTILE on upstream's fixtures and again in OSMTILE on counterparts (D3).
//
// Added: what happens to the item afterwards (contract "Context menus", from
// MapML.js's _toggleControls, which sets it when the map is created and when
// controlslist changes): adding `controls` shows the controls but leaves the
// item disabled, and a controlslist change once controls are on enables it.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../../helpers/capabilities.js';
import { VIEWERS, expectControls } from '../../../helpers/viewer.js';

const MENU =
  '.mapml-contextmenu:not(.mapml-layer-menu):not(.mapml-extent-menu):not(#mapml-copy-submenu)';

// The fixtures' maps have no layers, so their layer control stays hidden.
const hidden = {
  zoom: 'hidden',
  reload: 'hidden',
  fullscreen: 'hidden',
  layer: 'hidden',
  scale: 'hidden'
};
const shown = {
  ...hidden,
  zoom: 'shown',
  reload: 'shown',
  fullscreen: 'shown',
  scale: 'shown'
};

/**
 * `fixtures`: for each projection, the fixture file, whose <body> has one
 * viewer of `viewerKind` with no `controls` and no layers.
 */
export default function controls(viewerKind, fixtures) {
  const viewer = (page) =>
    page.locator(`body > ${VIEWERS[viewerKind].selector}`);
  const toggleControls = (page) =>
    viewer(page).locator(`${MENU} [data-id="toggle-controls"]`);

  async function openMenu(page) {
    await viewer(page).click({ button: 'right' });
    await expect(viewer(page).locator(MENU)).toBeVisible();
  }

  for (const [projection, file] of Object.entries(fixtures)) {
    test.describe(
      `Playwright ${viewerKind} Element Controls Test (${projection})`,
      { tag: [`@${projection}`, `@${viewerKind}`] },
      () => {
        requires(test, projection, ...viewerNeeds(viewerKind));
        test.beforeEach(async ({ page }) => {
          await page.goto(file, { waitUntil: 'networkidle' });
          await page.waitForLoadState('load');
          await viewer(page).evaluate((v) => v.whenReady());
        });

        test('Toggle controls context menu disabled when map created with no controls', async ({
          page
        }) => {
          await expectControls(page, hidden, viewer(page));
          await openMenu(page);
          await expect(toggleControls(page)).toBeDisabled();
        });

        test('Adding controls shows them but leaves Toggle Controls disabled', async ({
          page
        }) => {
          await viewer(page).evaluate((v) => v.setAttribute('controls', ''));
          await expectControls(page, shown, viewer(page));
          await openMenu(page);
          await expect(toggleControls(page)).toBeDisabled();
        });

        test('Changing controlslist once controls are on enables Toggle Controls', async ({
          page
        }) => {
          await viewer(page).evaluate((v) => v.setAttribute('controls', ''));
          await expectControls(page, shown, viewer(page));
          await viewer(page).evaluate((v) =>
            v.setAttribute('controlslist', 'noreload')
          );
          await expectControls(
            page,
            { ...shown, reload: 'hidden' },
            viewer(page)
          );
          await openMenu(page);
          await expect(toggleControls(page)).toBeEnabled();
        });
      }
    );
  }
}
