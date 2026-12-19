// The scenarios of mapml-viewer/staticAttribute.test.js (<mapml-viewer>) and
// web-map/mapStatic.test.js (<map is="web-map">), which upstream (MapML.js
// test/e2e/mapml-viewer/staticAttribute.test.js and
// test/e2e/web-map/mapStatic.test.js) duplicated.
//
// Upstream set and removed `static` in one page and read Leaflet's handler
// flags (`_map.dragging._enabled`, `touchZoom`, `doubleClickZoom`,
// `scrollWheelZoom`, `boxZoom`, `keyboard`) and `_zoomControl._disabled`.
// Here each test loads its own page (D4), in CBMTILE on upstream's fixtures
// and in OSMTILE on counterparts (D3), and the handlers are judged by what a
// user meets: a drag, a wheel notch, a double click, a Shift-drag box and the
// arrow and plus keys either move the map or don't, and the zoom buttons are
// disabled or not. Touch is left out: headless Chromium has no pinch.
//
// Added: a static map stays static when a script moves it or adds a layer
// (MapML-MapLibre's zoom buttons came back to life on any move), and at the
// minimum zoom, removing static leaves zoom out disabled (MapML-MapLibre
// enabled both buttons).
//
// Added: a static map isn't static while fullscreen, which is for using the
// map. Entering fullscreen removes `static`, and exiting puts back the state
// the map had before, whatever was set while it was fullscreen.
import { test, expect } from '@playwright/test';
import { VIEWERS } from '../../../helpers/viewer.js';
import { requires, viewerNeeds } from '../../../helpers/capabilities.js';

// Where each projection's fixture starts, somewhere else to send it, and its
// layer's minimum zoom.
const PROJECTIONS = {
  CBMTILE: {
    lat: 45,
    lon: -90,
    zoom: 2,
    elsewhere: { lat: 50, lon: -100 },
    minZoom: 0
  },
  OSMTILE: {
    lat: 30,
    lon: 10,
    zoom: 2,
    elsewhere: { lat: 40, lon: 20 },
    minZoom: 1
  }
};

// No event says a map did not move. A move starts within a frame or two of
// the input that causes it (Leaflet defers a wheel zoom 40ms), so a map that
// hasn't moved after this long won't.
const STILL = 600;

/**
 * `fixtures`: the fixture file for each projection, e.g.
 * `{ CBMTILE: 'staticAttribute.html', OSMTILE: 'staticAttributeOSMTILE.html' }`.
 */
export default function staticAttribute(viewerKind, fixtures) {
  const VIEWER = VIEWERS[viewerKind].selector;
  const viewer = (page) => page.locator(VIEWER);
  const zoomButtons = (page) => [
    viewer(page).getByTestId('zoom-in-button'),
    viewer(page).getByTestId('zoom-out-button')
  ];

  // What the map shows: its extent in PCRS. Not lat/lon/zoom: a wheel notch
  // can leave MapML-OpenLayers between zoom levels, which the integer zoom
  // attribute doesn't show.
  const view = (page) =>
    viewer(page).evaluate((v) => {
      const { topLeft, bottomRight } = v.extent;
      return [
        topLeft.pcrs.horizontal,
        topLeft.pcrs.vertical,
        bottomRight.pcrs.horizontal,
        bottomRight.pcrs.vertical
      ];
    });
  // The same to within a few pixels (half a percent of the width): MapML.js
  // measures the extent in whole pixels, and zoomTo() round-trips the centre
  // through lat/lon. The smallest move here, an 80px arrow-key pan, is far
  // more.
  const same = (a, b) => {
    const tolerance = Math.abs(b[2] - b[0]) * 0.005;
    return a.every((edge, i) => Math.abs(edge - b[i]) < tolerance);
  };

  // Run `action` and wait until the map has moved and come to rest (the same
  // extent twice running), so that the next move doesn't land mid-animation.
  // Polled, not awaited as a map-moveend: a move can end in more than one
  // (OpenLayers sends one more once its frame is drawn), and a late one would
  // end the wait early.
  async function moves(page, action, message) {
    const before = await view(page);
    await action();
    let last = null;
    await expect
      .poll(
        async () => {
          const now = await view(page);
          const resting = last !== null && now.every((edge, i) => edge === last[i]);
          last = now;
          return resting && !same(now, before);
        },
        { message, timeout: 10000 }
      )
      .toBe(true);
  }

  // Load the page and wait for its layer.
  async function open(page, file) {
    await page.goto(file, { waitUntil: 'networkidle' });
    await viewer(page).evaluate((v) => v.whenLayersReady());
  }

  // Focus the map as a keyboard user does: it is the page's first tab stop.
  // Done once static is set: MapML.js's keyboard handler (Leaflet's) binds
  // its keys when the map gains focus, so a map that was focused while static
  // stays deaf to them until it is focused again.
  const focusMap = (page) => page.keyboard.press('Tab');

  // Back to where the fixture starts, showing `initial`, and at rest. Each
  // zoomTo() is followed by its map-moveend, and repeated until it takes:
  // MapML.js (Leaflet) drops a setView, and then a double-click zoom, made
  // while a zoom animation is still finishing, which the extent alone
  // doesn't show.
  async function reset(page, start, initial, after) {
    if (same(await view(page), initial)) return;
    await expect
      .poll(
        async () => {
          await viewer(page).evaluate(
            (v, { lat, lon, zoom }) =>
              new Promise((resolve) => {
                v.addEventListener('map-moveend', resolve, { once: true });
                setTimeout(resolve, 2000);
                v.zoomTo(lat, lon, zoom);
              }),
            start
          );
          return same(await view(page), initial);
        },
        {
          message: `zoomTo() didn't return the map to its start after ${after}`,
          timeout: 10000
        }
      )
      .toBe(true);
  }

  async function centre(page) {
    const box = await viewer(page).boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  // The ways a user moves the map; the keyboard first, while the map still
  // has the focus focusMap() gave it.
  const INTERACTIONS = {
    'the arrow keys': (page) => page.keyboard.press('ArrowUp'),
    'the plus key': (page) => page.keyboard.press('Equal'),
    'a drag': async (page) => {
      const { x, y } = await centre(page);
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let step = 1; step <= 8; step++)
        await page.mouse.move(x + step * 10, y + step * 5);
      await page.mouse.up();
    },
    'a wheel notch': async (page) => {
      const { x, y } = await centre(page);
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, -100);
    },
    'a double click': async (page) => {
      const { x, y } = await centre(page);
      await page.mouse.dblclick(x, y);
    },
    'a Shift-drag box': async (page) => {
      const { x, y } = await centre(page);
      await page.keyboard.down('Shift');
      await page.mouse.move(x - 60, y - 60);
      await page.mouse.down();
      for (let step = 1; step <= 8; step++)
        await page.mouse.move(x - 60 + step * 10, y - 60 + step * 10);
      await page.mouse.up();
      await page.keyboard.up('Shift');
    }
  };

  async function expectStill(page) {
    const before = await view(page);
    for (const [name, interact] of Object.entries(INTERACTIONS)) {
      await interact(page);
      await page.waitForTimeout(STILL);
      expect(same(await view(page), before), `${name} moved the map`).toBe(true);
    }
  }

  async function expectZoomButtons(page, disabled) {
    for (const button of zoomButtons(page)) {
      if (disabled) await expect(button).toBeDisabled();
      else await expect(button).toBeEnabled();
    }
  }

  const fullscreenButton = (page) =>
    viewer(page).getByTestId('fullscreen-control').getByRole('button');
  // Whether the viewer is the fullscreen element, once the Fullscreen API,
  // which is asynchronous, has settled, and the viewer has handled its
  // fullscreenchange (document.fullscreenElement changes a frame before it),
  // as the button's title shows.
  const expectFullscreen = async (page, on) => {
    await expect
      .poll(() => viewer(page).evaluate((v) => document.fullscreenElement === v))
      .toBe(on);
    await expect(fullscreenButton(page)).toHaveAttribute(
      'title',
      on ? 'Exit fullscreen' : 'View fullscreen'
    );
  };

  for (const [projection, start] of Object.entries(PROJECTIONS)) {
    test.describe(`static attribute, ${viewerKind}, ${projection}`, { tag: `@${viewerKind}` }, () => {
      requires(test, ...viewerNeeds(viewerKind));
      test.beforeEach(async ({ page }) => {
        await open(page, fixtures[projection]);
      });

      test('Setting static stops the map moving', async ({ page }) => {
        await viewer(page).evaluate((v) => (v.static = true));
        await expect(viewer(page)).toHaveAttribute('static');
        await expectZoomButtons(page, true);
        await focusMap(page);
        await expectStill(page);
      });

      test('Removing static lets the map move again', async ({ page }) => {
        // Six moves, each waited out and undone: on a busy machine
        // MapML-MapLibre's CBMTILE map takes about 50s, past the default
        // timeout (which then expires inside a poll, reporting the poll's
        // message, e.g. "a double click left the map still").
        test.slow();
        await viewer(page).evaluate((v) => {
          v.static = true;
          v.static = false;
        });
        await expect(viewer(page)).not.toHaveAttribute('static');
        await expectZoomButtons(page, false);
        await focusMap(page);
        const initial = await view(page);
        for (const [name, interact] of Object.entries(INTERACTIONS)) {
          await moves(page, () => interact(page), `${name} left the map still`);
          await reset(page, start, initial, name);
        }
      });

      test('At the minimum zoom, removing static leaves zoom out disabled', async ({
        page
      }) => {
        await viewer(page).evaluate((v) => (v.static = true));
        await viewer(page).evaluate(
          (v, { lat, lon, minZoom }) => v.zoomTo(lat, lon, minZoom),
          start
        );
        await expect
          .poll(() => viewer(page).evaluate((v) => +v.zoom))
          .toBe(start.minZoom);
        await viewer(page).evaluate((v) => (v.static = false));
        const [zoomIn, zoomOut] = zoomButtons(page);
        await expect(zoomIn).toBeEnabled();
        await expect(zoomOut).toBeDisabled();
      });

      test('A static map stays static when a script moves it', async ({
        page
      }) => {
        await viewer(page).evaluate((v) => v.setAttribute('static', ''));
        expect(await viewer(page).evaluate((v) => v.static)).toBe(true);
        await viewer(page).evaluate(
          (v, { lat, lon, zoom }) => v.zoomTo(lat, lon, zoom),
          { ...start.elsewhere, zoom: start.zoom + 1 }
        );
        await expect
          .poll(() => viewer(page).evaluate((v) => +v.zoom))
          .toBe(start.zoom + 1);
        await expectZoomButtons(page, true);
        await focusMap(page);
        await expectStill(page);
      });

      test('A static map stays static when a layer is added', async ({
        page
      }) => {
        await viewer(page).evaluate((v) => (v.static = true));
        await viewer(page).evaluate(async (v, projection) => {
          const layer = document.createElement('map-layer');
          layer.setAttribute('label', 'Added');
          layer.setAttribute('checked', '');
          layer.innerHTML = `<map-meta name="projection" content="${projection}"></map-meta>
            <map-meta name="cs" content="gcrs"></map-meta>
            <map-meta name="zoom" content="min=0,max=5"></map-meta>
            <map-feature><map-geometry><map-point>
              <map-coordinates>${v.lon} ${v.lat}</map-coordinates>
            </map-point></map-geometry></map-feature>`;
          v.appendChild(layer);
          await layer.whenReady();
        }, projection);
        await expectZoomButtons(page, true);
        await focusMap(page);
        await expectStill(page);
      });

      test('A static map is not static while fullscreen, and is static again after', async ({
        page
      }) => {
        await viewer(page).evaluate((v) => (v.static = true));
        await fullscreenButton(page).click();
        await expectFullscreen(page, true);
        await expect(viewer(page)).not.toHaveAttribute('static');
        expect(await viewer(page).evaluate((v) => v.static)).toBe(false);
        await expectZoomButtons(page, false);
        await moves(
          page,
          () => INTERACTIONS['a drag'](page),
          'a drag left the fullscreen map still'
        );
        await fullscreenButton(page).click();
        await expectFullscreen(page, false);
        await expect(viewer(page)).toHaveAttribute('static');
        await expectZoomButtons(page, true);
        // the map has focus again after fullscreen (CONTRACT.md)
        await expectStill(page);
      });

      test('Leaving fullscreen by script makes a static map static again', async ({
        page
      }) => {
        await viewer(page).evaluate((v) => (v.static = true));
        await fullscreenButton(page).click();
        await expectFullscreen(page, true);
        await expect(viewer(page)).not.toHaveAttribute('static');
        // as the browser does when the user presses Escape
        await page.evaluate(() => document.exitFullscreen());
        await expectFullscreen(page, false);
        await expect(viewer(page)).toHaveAttribute('static');
        await expectZoomButtons(page, true);
      });

      test('Leaving fullscreen restores the state from before it', async ({
        page
      }) => {
        // not static before: made static while fullscreen, not static after
        await fullscreenButton(page).click();
        await expectFullscreen(page, true);
        await viewer(page).evaluate((v) => (v.static = true));
        await expect(viewer(page)).toHaveAttribute('static');
        await expectZoomButtons(page, true);
        await fullscreenButton(page).click();
        await expectFullscreen(page, false);
        await expect(viewer(page)).not.toHaveAttribute('static');
        await expectZoomButtons(page, false);
        // static before: made static and not again while fullscreen, static
        // after
        await viewer(page).evaluate((v) => (v.static = true));
        await fullscreenButton(page).click();
        await expectFullscreen(page, true);
        await viewer(page).evaluate((v) => {
          v.static = true;
          v.static = false;
        });
        await fullscreenButton(page).click();
        await expectFullscreen(page, false);
        await expect(viewer(page)).toHaveAttribute('static');
        await expectZoomButtons(page, true);
      });

      test('A static map removed while fullscreen is static again', async ({
        page
      }) => {
        await viewer(page).evaluate((v) => (v.static = true));
        await fullscreenButton(page).click();
        await expectFullscreen(page, true);
        await expect(viewer(page)).not.toHaveAttribute('static');
        // removing the fullscreen element takes the document out of fullscreen
        await viewer(page).evaluate((v) => {
          const parent = v.parentNode;
          v.remove();
          window.removedViewer = { v, parent };
        });
        await expect
          .poll(() => page.evaluate(() => document.fullscreenElement))
          .toBe(null);
        expect(
          await page.evaluate(() => window.removedViewer.v.hasAttribute('static'))
        ).toBe(true);
        await page.evaluate(() => {
          const { v, parent } = window.removedViewer;
          parent.appendChild(v);
        });
        await expect(viewer(page)).toHaveAttribute('static');
        await expectZoomButtons(page, true);
      });
    });
  }
}
