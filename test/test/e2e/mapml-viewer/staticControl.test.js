// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/mapml-viewer/staticControl.test.js.
//
// The controlslist="static" control: a button that toggles the viewer's
// static attribute. MapML-MapLibre added it and MapML.js and
// MapML-OpenLayers took it from it. What static does to the map is
// staticAttribute.test.js's; here a drag stands for it.
//
// Upstream shared one page between its tests, found the control by its
// .mapml-static-button class (on the button in MapML.js, on the control's
// container in the ports) and read its hidden attribute, and checked the
// map's interaction through Leaflet's _map.dragging._enabled. Now each test
// loads its own page (D4), in CBMTILE on upstream's fixture and in OSMTILE on
// a counterpart, on <mapml-viewer> and on <map is="web-map">, whose code
// MapML.js keeps in a separate copy (D3); the control is found by its
// contract testid and judged by visibility, its button by its role and name,
// and the map's interaction by whether a drag moves it (viewer.extent).
//
// Moved in from MapML-OpenLayers test/static.test.js and MapML-MapLibre
// tests/static-control.spec.ts: the button's place in the top right (below
// the layer control) and aria-pressed following a script's changes both
// ways. Added: the button's name and title, its icon (a lock, open while the
// map is not static), and toggling it with Enter.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { glyph, likeness } from '../../helpers/render.js';
import { VIEWERS } from '../../helpers/viewer.js';

// Per projection, the fixture for each viewer element.
const PROJECTIONS = {
  CBMTILE: {
    'mapml-viewer': 'staticControl.html',
    'web-map': 'staticControlWebMap.html'
  },
  OSMTILE: {
    'mapml-viewer': 'staticControlOSMTILE.html',
    'web-map': 'staticControlWebMapOSMTILE.html'
  }
};

// No event says a map did not move. A drag moves it within a frame or two,
// so a map that hasn't moved after this long won't.
const STILL = 600;

// Load the page and wait for its layers.
async function open(page, file, element) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  const viewer = page.locator(VIEWERS[element].selector);
  await viewer.evaluate((v) => v.whenLayersReady());
  return viewer;
}

const control = (viewer) => viewer.getByTestId('static-control');
const button = (viewer) =>
  control(viewer).getByRole('button', { name: 'Toggle static map' });

// What the map shows: its extent in PCRS.
const view = (viewer) =>
  viewer.evaluate((v) => {
    const { topLeft, bottomRight } = v.extent;
    return [
      topLeft.pcrs.horizontal,
      topLeft.pcrs.vertical,
      bottomRight.pcrs.horizontal,
      bottomRight.pcrs.vertical
    ];
  });

// Drag the map from its centre, 80px right and 40px down.
async function drag(page, viewer) {
  const box = await viewer.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let step = 1; step <= 8; step++)
    await page.mouse.move(x + step * 10, y + step * 5);
  await page.mouse.up();
}

// Whether a drag moves the map.
async function dragMoves(page, viewer) {
  const before = await view(viewer);
  await drag(page, viewer);
  await page.waitForTimeout(STILL);
  const after = await view(viewer);
  return after.some((edge, i) => edge !== before[i]);
}

for (const [projection, files] of Object.entries(PROJECTIONS)) {
  for (const [element, file] of Object.entries(files)) {
    test.describe(
      `Static control (${projection}, ${element})`,
      { tag: [`@${projection}`, `@${element}`] },
      () => {
        requires(test, projection, ...viewerNeeds(element));

        test('The control is shown only with the static token', async ({
          page
        }) => {
          const viewer = await open(page, file, element);
          await expect(control(viewer)).toBeVisible();

          await viewer.evaluate((v) => (v.controlsList = ''));
          await expect(control(viewer)).toBeHidden();

          await viewer.evaluate((v) => (v.controlsList = 'static'));
          await expect(control(viewer)).toBeVisible();
        });

        test('The button is named and titled, and not pressed', async ({
          page
        }) => {
          const viewer = await open(page, file, element);
          await expect(button(viewer)).toHaveAttribute(
            'aria-label',
            'Toggle static map'
          );
          await expect(button(viewer)).toHaveAttribute(
            'title',
            'Toggle static map'
          );
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'false');
        });

        test('Clicking the button toggles static and the map\'s interaction', async ({
          page
        }) => {
          const viewer = await open(page, file, element);
          await expect(viewer).not.toHaveAttribute('static');

          await button(viewer).click();
          await expect(viewer).toHaveAttribute('static');
          expect(await viewer.evaluate((v) => v.static)).toBe(true);
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'true');
          expect(await dragMoves(page, viewer), 'a drag moved the map').toBe(
            false
          );

          await button(viewer).click();
          await expect(viewer).not.toHaveAttribute('static');
          expect(await viewer.evaluate((v) => v.static)).toBe(false);
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'false');
          expect(await dragMoves(page, viewer), 'a drag left the map still').toBe(
            true
          );
        });

        test('The button toggles static from the keyboard', async ({
          page
        }) => {
          const viewer = await open(page, file, element);
          await button(viewer).focus();
          await page.keyboard.press('Enter');
          await expect(viewer).toHaveAttribute('static');
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'true');

          // Enter, not Space: MapML.js's viewer swallows every Space not
          // aimed at an <input>, so Space activates none of its buttons.
          await button(viewer).focus();
          await page.keyboard.press('Enter');
          await expect(viewer).not.toHaveAttribute('static');
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'false');
        });

        test('aria-pressed follows static set by a script', async ({
          page
        }) => {
          const viewer = await open(page, file, element);
          await viewer.evaluate((v) => (v.static = true));
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'true');

          await viewer.evaluate((v) => v.removeAttribute('static'));
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'false');

          await viewer.evaluate((v) => v.setAttribute('static', ''));
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'true');

          await viewer.evaluate((v) => (v.static = false));
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'false');
        });

        test('The icon shows whether the map is static', async ({ page }) => {
          const viewer = await open(page, file, element);
          const unlocked = await glyph(button(viewer));

          await viewer.evaluate((v) => (v.static = true));
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'true');
          const locked = await glyph(button(viewer));
          expect(likeness(locked, unlocked)).toBeLessThan(0.9);

          await viewer.evaluate((v) => (v.static = false));
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'false');
          expect(likeness(await glyph(button(viewer)), unlocked)).toBeGreaterThan(
            0.95
          );
        });

        test('The control is in the top right, below the layer control', async ({
          page
        }) => {
          const viewer = await open(page, file, element);
          const layerControl = viewer.getByTestId('layer-control');
          await expect(layerControl).toBeVisible();
          await expect(control(viewer)).toBeVisible();

          const map = await viewer.boundingBox();
          const above = await layerControl.boundingBox();
          const box = await control(viewer).boundingBox();
          expect(box.x + box.width / 2).toBeGreaterThan(map.x + map.width / 2);
          expect(box.y + box.height / 2).toBeLessThan(map.y + map.height / 2);
          expect(box.y).toBeGreaterThanOrEqual(above.y + above.height);
        });
      }
    );
  }
}
