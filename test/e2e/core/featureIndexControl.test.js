// The controlslist="featureindex" control: a button that toggles the feature
// index overlay, and the viewer's featureindex attribute and featureIndex
// property behind it (docs/CONTRACT.md). MapML-MapLibre added the control,
// MapML-OpenLayers ported it, and MapML.js took it from them (before that it
// switched the overlay on only through M.options.featureIndexOverlayOption).
// Moved in from MapML-MapLibre tests/feature-index-control.spec.ts and
// MapML-OpenLayers test/feature-index.test.js; what the overlay lists is left
// to core/featureIndexOverlayResults.test.js. As in MapML.js, the overlay
// shows only while the map has focus, which the button hands back to it.
// Every test runs on <mapml-viewer> and on <map is="web-map">, whose code
// MapML.js keeps in a separate copy.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { expectOverlay } from '../../helpers/featureIndex.js';
import { glyph, likeness, pixels } from '../../helpers/render.js';

// Per projection, the fixture for each viewer element.
const PROJECTIONS = {
  CBMTILE: {
    'mapml-viewer': 'featureIndexControl.html',
    'web-map': 'featureIndexControlWebMap.html'
  },
  OSMTILE: {
    'mapml-viewer': 'featureIndexControlOSMTILE.html',
    'web-map': 'featureIndexControlWebMapOSMTILE.html'
  }
};
const SELECTORS = {
  'mapml-viewer': 'mapml-viewer',
  'web-map': 'map[is="web-map"]'
};

// Whether a pixel is within `tolerance` of colour `of` in every channel.
const near =
  (of, tolerance = 3) =>
  (rgb) =>
    rgb.every((c, i) => Math.abs(c - of[i]) <= tolerance);
const brightness = (rgb) => rgb[0] + rgb[1] + rgb[2];

// The colours the implementation draws its disabled buttons in, read from
// its reload button, which is disabled at load (nothing to reload yet): the
// commonest colour inside its rounded corners is the background, and the
// darkest is the glyph's. MapML.js's (mapml.css) are a #bbb glyph on
// #f4f4f4; gcds-ext-map's are its design system's.
async function disabledColours(viewer) {
  const reload = viewer.getByTestId('reload-control').getByRole('button');
  await expect(reload).toHaveAttribute('aria-disabled', 'true');
  const px = await pixels(reload, 4);
  const counts = new Map();
  for (const rgb of px) counts.set(`${rgb}`, (counts.get(`${rgb}`) ?? 0) + 1);
  const [commonest] = [...counts].sort((a, b) => b[1] - a[1])[0];
  return {
    background: commonest.split(',').map(Number),
    glyph: px.reduce((d, rgb) => (brightness(rgb) < brightness(d) ? rgb : d))
  };
}

// Load the page (with `query`, e.g. '?preference') and wait for its layers.
async function open(page, file, element, query = '') {
  await page.goto(file + query, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  const viewer = page.locator(SELECTORS[element]);
  await viewer.evaluate((v) => v.whenLayersReady());
  return viewer;
}

const control = (viewer) => viewer.getByTestId('feature-index-control');
const button = (viewer) =>
  control(viewer).getByRole('button', { name: 'Feature index' });
const featureIndex = (viewer) => viewer.evaluate((v) => v.featureIndex);

for (const [projection, files] of Object.entries(PROJECTIONS)) {
  for (const [element, file] of Object.entries(files)) {
    test.describe(
      `Feature index control (${projection}, ${element})`,
      { tag: [`@${projection}`, `@${element}`] },
      () => {
        requires(test, projection, ...viewerNeeds(element));

        test('The control is shown only with the featureindex token', async ({
          page
        }) => {
          const viewer = await open(page, file, element);
          await expect(control(viewer)).toBeVisible();

          await viewer.evaluate((v) => v.setAttribute('controlslist', ''));
          await expect(control(viewer)).toBeHidden();

          await viewer.evaluate((v) =>
            v.setAttribute('controlslist', 'featureindex')
          );
          await expect(control(viewer)).toBeVisible();
        });

        test('The button is labelled and toggles aria-pressed', async ({
          page
        }) => {
          const viewer = await open(page, file, element);
          await expect(button(viewer)).toHaveAttribute(
            'aria-label',
            'Feature index'
          );
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'false');

          await button(viewer).click();
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'true');

          await button(viewer).click();
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'false');
        });

        test('The control is in the top right, below the static control', async ({
          page
        }) => {
          const viewer = await open(page, file, element);
          await viewer.evaluate((v) =>
            v.setAttribute('controlslist', 'static featureindex')
          );
          const staticControl = viewer.getByTestId('static-control');
          await expect(staticControl).toBeVisible();
          await expect(control(viewer)).toBeVisible();

          const map = await viewer.boundingBox();
          const below = await staticControl.boundingBox();
          const box = await control(viewer).boundingBox();
          expect(box.x + box.width / 2).toBeGreaterThan(map.x + map.width / 2);
          expect(box.y + box.height / 2).toBeLessThan(map.y + map.height / 2);
          expect(box.y).toBeGreaterThanOrEqual(below.y + below.height);
        });

        test('The icon shows whether the index is on', async ({ page }) => {
          const viewer = await open(page, file, element);
          const off = await glyph(button(viewer));

          await viewer.evaluate((v) => (v.featureIndex = true));
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'true');
          const on = await glyph(button(viewer));
          expect(likeness(on, off)).toBeLessThan(0.9);

          await viewer.evaluate((v) => (v.featureIndex = false));
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'false');
          expect(likeness(await glyph(button(viewer)), off)).toBeGreaterThan(0.95);
        });

        test('Clicking the button shows and hides the feature index overlay', async ({
          page
        }) => {
          const viewer = await open(page, file, element);
          await expectOverlay(viewer, false);
          expect(await featureIndex(viewer)).toBe(false);

          await button(viewer).click();
          await expectOverlay(viewer);
          expect(await featureIndex(viewer)).toBe(true);

          await button(viewer).click();
          await expectOverlay(viewer, false);
          expect(await featureIndex(viewer)).toBe(false);
        });

        test('The button does not add a featureindex attribute; one set later is reflected', async ({
          page
        }) => {
          const viewer = await open(page, file, element);
          await button(viewer).click();
          await expectOverlay(viewer);
          await expect(viewer).not.toHaveAttribute('featureindex');
          await button(viewer).click();
          await expectOverlay(viewer, false);

          // The map has focus (the button handed it back), so the overlay shows.
          await viewer.evaluate((v) => v.setAttribute('featureindex', ''));
          await expectOverlay(viewer);
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'true');

          await viewer.evaluate((v) => (v.featureIndex = false));
          await expect(viewer).not.toHaveAttribute('featureindex');
          await expectOverlay(viewer, false);
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'false');
        });

        test('A featureindex attribute turns the overlay on', async ({ page }) => {
          const viewer = await open(page, file, element, '?featureindex');
          expect(await featureIndex(viewer)).toBe(true);
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'true');
          // Shown once the map has focus.
          await expectOverlay(viewer, false);
          await page.keyboard.press('Tab');
          await expectOverlay(viewer);
        });

        // Added: the feature index control (top right) and the locate
        // control (bottom right) take their places in the controls' tab
        // order, corner by corner (CONTRACT.md "Tab order"); moved in from
        // MapML-OpenLayers test/feature-index.test.js.
        test('Tab reaches the control in its corner', async ({ page }) => {
          const viewer = await open(page, file, element);
          await viewer.evaluate((v) =>
            v.setAttribute('controlslist', 'static featureindex geolocation')
          );
          await expect(control(viewer)).toBeVisible();
          await expect(viewer.getByTestId('locate-control')).toBeVisible();
          const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
          const stops = [];
          await page.keyboard.press('Tab'); // the map
          for (let i = 0; i < 30; i++) {
            await page.keyboard.press('Tab');
            const stop = await viewer.evaluate((v) => {
              let el = document.activeElement;
              if (el !== v && !v.contains(el)) return null;
              while (el.shadowRoot?.activeElement)
                el = el.shadowRoot.activeElement;
              let c = el.closest('[data-testid]');
              while (c && !c.dataset.testid.endsWith('-control'))
                c = c.parentElement?.closest('[data-testid]');
              const map = v.getBoundingClientRect();
              const box = el.getBoundingClientRect();
              const x = box.x + box.width / 2 - map.x;
              const y = box.y + box.height / 2 - map.y;
              return {
                control: c?.dataset.testid ?? null,
                corner: `${y < map.height / 2 ? 'top' : 'bottom'}-${
                  x < map.width / 2 ? 'left' : 'right'
                }`
              };
            });
            if (!stop) break;
            stops.push(stop);
          }
          const controls = stops.map((s) => s.control);
          expect(controls).toContain('feature-index-control');
          expect(controls).toContain('locate-control');
          const ranks = stops.map((s) => CORNERS.indexOf(s.corner));
          expect(ranks).toEqual(ranks.toSorted((a, b) => a - b));
          for (const [testid, corner] of [
            ['feature-index-control', 'top-right'],
            ['locate-control', 'bottom-right']
          ]) {
            expect(stops.find((s) => s.control === testid).corner).toBe(
              corner
            );
          }
        });

        test('A user preference forces the overlay on and disables the button', async ({
          page
        }) => {
          const viewer = await open(page, file, element, '?preference');
          expect(await featureIndex(viewer)).toBe(true);
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'true');
          await expect(button(viewer)).toBeDisabled();
          await expect(button(viewer)).toHaveAttribute('aria-disabled', 'true');
          await page.keyboard.press('Tab');
          await expectOverlay(viewer);

          // The preference can't be overridden from the map.
          await button(viewer).click({ force: true });
          await viewer.evaluate((v) => (v.featureIndex = false));
          expect(await featureIndex(viewer)).toBe(true);
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'true');
          await viewer.click();
          await expectOverlay(viewer);
        });

        test('Clicking a forced button leaves the map alone', async ({
          page
        }) => {
          const viewer = await open(page, file, element, '?preference');
          await expectOverlay(viewer, false);
          // aria-disabled only, so the button itself takes the click and
          // ignores it, rather than the map around it taking focus. force: a
          // real click, which Playwright won't make on an aria-disabled
          // button otherwise. (Whether a click focuses a button at all
          // varies by browser, so only the map is checked.)
          await button(viewer).click({ force: true });
          await expectOverlay(viewer, false);
          // Not natively disabled: it can still take keyboard focus.
          await button(viewer).focus();
          await expect(button(viewer)).toBeFocused();
          await expectOverlay(viewer, false);
          expect(await featureIndex(viewer)).toBe(true);
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'true');
        });

        test('A disabled button is drawn as the other disabled buttons are', async ({
          page
        }) => {
          const viewer = await open(page, file, element, '?preference');
          await expect(button(viewer)).toBeDisabled();
          const { background, glyph } = await disabledColours(viewer);
          // Inside the rounded corners: the disabled background and the glyph
          // in the disabled colour, antialiased only towards the background,
          // so nothing darker.
          const px = await pixels(button(viewer), 4);
          expect(px.filter(near(background)).length).toBeGreaterThan(
            px.length / 2
          );
          expect(px.filter(near(glyph)).length).toBeGreaterThan(20);
          expect(
            px.filter((rgb) => rgb.some((c, i) => c < glyph[i] - 3)).length
          ).toBe(0);
          await expect(button(viewer)).toHaveCSS('cursor', 'not-allowed');
        });

        test('A forced button shows the icon of the state it is forced to', async ({
          page
        }) => {
          let viewer = await open(page, file, element);
          const off = await glyph(button(viewer));
          await viewer.evaluate((v) => (v.featureIndex = true));
          await expect(button(viewer)).toHaveAttribute('aria-pressed', 'true');
          const on = await glyph(button(viewer));

          // The preference forces the index on: the on icon, greyed.
          viewer = await open(page, file, element, '?preference');
          await expect(button(viewer)).toBeDisabled();
          const forced = await glyph(button(viewer));
          expect(likeness(forced, on)).toBeGreaterThan(0.9);
          expect(likeness(forced, off)).toBeLessThan(0.9);
        });
      }
    );
  }
}
