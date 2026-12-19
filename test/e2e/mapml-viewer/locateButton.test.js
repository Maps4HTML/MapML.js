// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/mapml-viewer/locateButton.test.js.
//
// Upstream opened one page in a persistent context and let its second test
// (a test.fixme: it read Leaflet's control container) start from the state
// the first left. Each test now builds its own viewer (D4), in OSMTILE and
// again in CBMTILE (D3). The button is found through the contract's
// `locate-control`, the location marker's labels by their text or title
// (docs/CONTRACT.md, "Locate control"), instead of Leaflet's tooltip.
// Starting at zoom 2, the map flies or jumps to the location, so the view is
// polled for (MapML-MapLibre flies there in about 4.5s).
//
// Added: where the button goes (zoom 16, upstream asserted only the centre),
// what a click does with the location on and off the map once the map has
// been moved away from it, that a zoom stops following, as a drag does, and,
// from MapML-OpenLayers test/locate.test.js, that the control is in the
// map's bottom-right corner, and, from MapML-MapLibre tests/i18n.spec.ts
// (port tests, batch 10), that the location marker is a tab stop between the
// map and the controls.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { createViewer, addLayer } from '../../helpers/viewer.js';

const FIX = { longitude: -73.56766530667056, latitude: 45.5027789304487 };

test.use({
  geolocation: FIX,
  permissions: ['geolocation']
});

// Per projection: a layer the local tiles cover there, whose zoom range
// reaches the button's zoom 16 (the map's zoom range is its layers').
const PROJECTIONS = {
  OSMTILE: { layer: 'tiles/osmtile/osmtile-z18.mapml', label: 'OSMTILE' },
  CBMTILE: { layer: 'tiles/cbmt/cbmt.mapml', label: 'CBMT' }
};

// The viewer's zoom and centre, the centre rounded as upstream rounds it.
const view = (viewer) =>
  viewer.evaluate((v) => ({
    zoom: +v.zoom,
    lat: parseFloat(v.lat).toFixed(3),
    lon: parseFloat(v.lon).toFixed(3)
  }));
const AT_LOCATION = { lat: '45.503', lon: '-73.568' };

for (const [projection, { layer, label }] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Geolocation control tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      let viewer, button, locale;
      // The location marker's tooltip, shown while the map follows the
      // location.
      const tooltip = (text) => viewer.getByText(text, { exact: true });
      // A label of the location marker, as a user sees it: a tooltip, or the
      // marker's title.
      const marker = (text) =>
        viewer
          .getByText(text, { exact: true })
          .or(viewer.getByTitle(text, { exact: true }))
          .filter({ visible: true });
      // Drag the map `dx` pixels right, starting below its centre (where the
      // location marker is while the map follows it).
      const drag = async (page, dx) => {
        const box = await viewer.boundingBox();
        const x = box.x + box.width / 2 - dx / 2;
        const y = box.y + box.height / 2 + 40;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y, { steps: 20 });
        await page.mouse.up();
      };
      // Click the button and wait until the map follows the location.
      const startFollowing = async () => {
        await button.click();
        await expect(button).toHaveAttribute('title', locale.btnLocTrackOn);
        await expect
          .poll(() => view(viewer), { timeout: 10_000 })
          .toEqual({ zoom: 16, ...AT_LOCATION });
      };

      test.beforeEach(async ({ page }) => {
        await page.goto('locateButton.html', { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        viewer = await createViewer(page, {
          projection,
          zoom: 2,
          lat: 45,
          lon: -90,
          controls: '',
          controlslist: 'geolocation'
        });
        await addLayer(page, { label, src: layer, checked: '' });
        button = viewer.getByTestId('locate-control').getByRole('button');
        locale = await page.evaluate(() => M.options.localeEn);
      });

      test('The geolocation control is in the bottom-right corner', async () => {
        const map = await viewer.boundingBox();
        const control = await button.boundingBox();
        expect(control.x).toBeGreaterThan(map.x + map.width / 2);
        expect(control.y).toBeGreaterThan(map.y + map.height / 2);
        await expect(button).toHaveAttribute('title', locale.btnLocTrackOff);
      });

      test('Using geolocation control to control map', async () => {
        await startFollowing();
        await expect(tooltip(locale.btnMyLocTrackOn)).toBeVisible();
      });

      test('Geolocation control state changes when pressed', async ({
        page
      }) => {
        await startFollowing();

        // A click while following stops: the marker goes.
        await button.click();
        await expect(button).toHaveAttribute('title', locale.btnLocTrackOff);
        await expect(marker(locale.btnMyLocTrackOn)).toHaveCount(0);

        await startFollowing();
        await expect(tooltip(locale.btnMyLocTrackOn)).toBeVisible();

        // Dragging the map stops following; the marker keeps its label only
        // for hovering (see mapml-viewer/localization).
        await drag(page, 100);
        await expect(button).toHaveAttribute(
          'title',
          locale.btnLocTrackLastKnown
        );
        await expect(marker(locale.btnMyLocTrackOn)).toHaveCount(0);

        // Clicking the map changes nothing.
        await viewer.click();
        await expect(button).toHaveAttribute(
          'title',
          locale.btnLocTrackLastKnown
        );
      });

      test('Zooming the map stops following the location', async () => {
        await startFollowing();
        await viewer.getByTestId('zoom-out-button').click();
        await expect(button).toHaveAttribute(
          'title',
          locale.btnLocTrackLastKnown
        );
        await expect.poll(async () => (await view(viewer)).zoom).toBe(15);
      });

      test('Pressed with the last known location on the map, the control stops', async ({
        page
      }) => {
        await startFollowing();
        await drag(page, 100);
        await expect(button).toHaveAttribute(
          'title',
          locale.btnLocTrackLastKnown
        );
        // The title changes as the drag starts, the viewer's centre once the
        // map has moved.
        await expect
          .poll(() => view(viewer))
          .not.toMatchObject(AT_LOCATION);
        const moved = await view(viewer);

        await button.click();
        await expect(button).toHaveAttribute('title', locale.btnLocTrackOff);
        await expect(marker(locale.btnMyLocTrackOn)).toHaveCount(0);
        await expect(marker(locale.btnMyLastKnownLocTrackOn)).toHaveCount(0);
        expect(await view(viewer)).toEqual(moved);
      });

      test('Pressed with the last known location off the map, the control goes back to it', async ({
        page
      }) => {
        await startFollowing();
        // More than half the map's width: the location goes off the map.
        const { width } = await viewer.boundingBox();
        await drag(page, width * 0.7);
        await expect(button).toHaveAttribute(
          'title',
          locale.btnLocTrackLastKnown
        );
        await expect
          .poll(() => view(viewer))
          .not.toMatchObject(AT_LOCATION);

        await button.click();
        await expect(button).toHaveAttribute('title', locale.btnLocTrackOn);
        await expect
          .poll(() => view(viewer), { timeout: 10_000 })
          .toEqual({ zoom: 16, ...AT_LOCATION });
        await expect(tooltip(locale.btnMyLocTrackOn)).toBeVisible();
      });

      // From MapML-MapLibre tests/i18n.spec.ts (port tests, batch 10);
      // CONTRACT.md "Tab order": as in MapML.js (leaflet.locatecontrol's
      // marker is a keyboard-focusable Leaflet marker), the location marker
      // is the stop after the map's features, before the controls.
      test('The location marker is a tab stop before the controls', async ({
        page
      }) => {
        // The focused element, inside any shadow roots: where it is, and
        // whether it is in a control.
        const focused = () =>
          page.evaluate(() => {
            let f = document.activeElement;
            while (f?.shadowRoot?.activeElement) f = f.shadowRoot.activeElement;
            const r = f.getBoundingClientRect();
            return {
              x: r.x + r.width / 2,
              y: r.y + r.height / 2,
              control: f.closest('[data-testid$="-control"]')?.dataset.testid
            };
          });
        const zoomIn = viewer.getByTestId('zoom-in-button');
        // Tab into the map from a button before it, as a keyboard user does.
        const tabToMap = async () => {
          await page.evaluate(() => {
            let before = document.getElementById('before-the-map');
            if (!before) {
              before = document.createElement('button');
              before.id = 'before-the-map';
              before.textContent = 'Before the map';
              document.body.prepend(before);
            }
            before.focus();
          });
          await page.keyboard.press('Tab');
          expect(await viewer.evaluate((v) => v.matches(':focus-within'))).toBe(
            true
          );
          expect((await focused()).control).toBeUndefined();
        };

        // not tracking: no marker, the map is followed by the controls
        await tabToMap();
        await page.keyboard.press('Tab');
        await expect(zoomIn).toBeFocused();

        await startFollowing();
        await tabToMap();
        await page.keyboard.press('Tab');
        // the marker is at the location, the map's centre
        const box = await viewer.boundingBox();
        const marker = await focused();
        expect(marker.control).toBeUndefined();
        expect(Math.abs(marker.x - (box.x + box.width / 2))).toBeLessThan(3);
        expect(Math.abs(marker.y - (box.y + box.height / 2))).toBeLessThan(3);
        await page.keyboard.press('Tab');
        await expect(zoomIn).toBeFocused();
      });
    }
  );
}
