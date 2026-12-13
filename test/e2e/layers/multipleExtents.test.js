// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/multipleExtents.test.js.
//
// A <map-layer> with two <map-extent>s, a tile extent ("cbmt") and a features
// extent ("alabama_feature"), beside a layer with one hidden image extent: each
// extent draws, keeps its opacity when it or its layer is unchecked and checked
// again, draws in its place (DOM order, changed by dragging it in the layer
// control), has its bounds drawn in debug mode, and is disabled, and shown so
// in the layer control, when the map leaves its bounds or zoom range.
//
// Upstream ran each describe in one persistent context (slowMo 500) where each
// test went on from the state the previous one left, and read Leaflet's DOM:
// its layer-control fieldsets by position, its layer containers' count,
// z-index and opacity, and the debug overlay's SVG paths (most tests were
// quarantined as Leaflet-only). Here each test loads its own page (D4), in
// CBMTILE on upstream's fixture and again in OSMTILE (D3) on a counterpart,
// multipleExtentsOSMTILE.html, whose extents are placed so the same moves
// lead to the same states. The layer control is used by role and name, as a
// user meets it (CONTRACT.md, "Layer control", "Extent elements", "Link
// elements"), and the map is judged by pixels (D5), against captures from the
// same run, of the part of the map ("clip") the tiles cover and the features
// extent's largest polygon overlaps:
//
// - an extent draws: unchecking it changes the map;
// - an extent at opacity 0.5 is drawn half over what is under it
//   (countUnblendedPixels), and unchecking and checking it (or its layer)
//   again draws the map as before (MapML-MapLibre fades a feature's fill and
//   outline separately, so the blend of the features extent is fixme there);
// - with the features on top, the clip shows them over the tiles; with the
//   (opaque) tiles on top, it looks as it does with the features unchecked;
// - debug mode draws each extent's bounds (CONTRACT.md, "Debug mode"): a
//   strip of the map along the features link's bounds changes when debug
//   mode is turned on, and when that extent is unchecked or checked again
//   (with debug mode turned off and on, as upstream, since MapML.js doesn't
//   redraw it for an extent). The tiles and features are not fetched there,
//   so the overlay is all that changes.
//
// The layer with the hidden image extent covers the whole map, so the tests
// that judge the map uncheck it first.
//
// Moved in: MapML-OpenLayers test/extent-reorder.test.js (dragging an extent
// back up) and test/disabled-cascade.test.js (moving back into bounds enables
// everything again; an extent out of its zoom range is disabled in bounds).
import { test, expect } from '@playwright/test';
import { impl, requires } from '../../helpers/capabilities.js';
import {
  countDifferingPixels,
  countUnblendedPixels,
  differingPixels,
  trackRequests
} from '../../helpers/render.js';

const PROJECTIONS = {
  CBMTILE: {
    file: 'multipleExtents.html',
    // the part of the map (in CSS px from its top left) the tiles cover and
    // the features' largest polygon overlaps
    clip: { x: 100, y: 100, width: 300, height: 180 },
    tiles: /\/data\/cbmt\/\d+\/c\d+_r\d+\.png$/,
    features: /\/data\/alabama_feature\.mapml/,
    featureCount: 4,
    // both extents' links in bounds, the tiles' out of its zoom range
    tilesTooDeep: [33, -75, 4],
    // the features extent in view, the tiles extent just out of it (upstream)
    featuresOnly: [1.6, -90, 2],
    // neither extent in view (upstream)
    neither: [-11, -120, 1]
  },
  OSMTILE: {
    file: 'multipleExtentsOSMTILE.html',
    clip: { x: 100, y: 260, width: 300, height: 180 },
    tiles: /\/data\/osmtile\/\d+\/\d+\/\d+\.png$/,
    features: /\/data\/multipleExtents_features\.mapml/,
    featureCount: 4,
    tilesTooDeep: [50, -70, 4],
    featuresOnly: [-10, -70, 3],
    neither: [-40, -70, 3]
  }
};

const VIEWER = 'mapml-viewer';
const LAYER = 'Multiple Extents';
const TILES = 'cbmt';
const FEATURES = 'alabama_feature';
const TESTIDS = { [TILES]: 'cbmt-extent', [FEATURES]: 'alabama-extent' };
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const TOLERANCE = 2;
// How far (per channel) a pixel may be from an exact 0.5 blend: the
// renderers round the blended layer to whole levels.
const BLEND_TOLERANCE = 3;

const viewer = (page) => page.locator(VIEWER);
const extentEl = (page, name) => page.getByTestId(TESTIDS[name]);
const featuresLink = (page) =>
  page.locator('map-extent[data-testid=alabama-extent] > map-link');

// Load the fixture with the extents named in `unchecked` unchecked, and the
// hidden-extent layer too unless `allLayers`.
// Unless `blocked`, wait for the features to be fetched.
async function open(
  page,
  { file, featureCount },
  { unchecked = [], allLayers = false, blocked = false } = {}
) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate(
    async (v, { unchecked, allLayers, testids }) => {
      await v.whenLayersReady();
      if (!allLayers) {
        document.querySelector('[data-testid=single-extent]').checked = false;
      }
      for (const name of unchecked) {
        document.querySelector(`[data-testid=${testids[name]}]`).checked = false;
      }
    },
    { unchecked, allLayers, testids: TESTIDS }
  );
  if (!blocked && !unchecked.includes(FEATURES)) {
    await expect
      .poll(() =>
        featuresLink(page).evaluate(
          (l) => l.shadowRoot?.querySelectorAll('map-feature').length ?? 0
        )
      )
      .toBe(featureCount);
  }
}

// A screenshot of `clip` (CSS px from the map's top left).
async function capture(page, clip) {
  const box = await viewer(page).boundingBox();
  return page.screenshot({
    clip: { ...clip, x: box.x + clip.x, y: box.y + clip.y }
  });
}

// A capture of `clip` once it has looked the same for most of a second (a
// layer or extent checked again briefly leaves the map before it draws), with
// the layer control closed.
async function steady(page, clip) {
  await closeControl(page);
  let previous = null;
  let same = 0;
  for (let i = 0; i < 80; i++) {
    const current = await capture(page, clip);
    same = previous?.equals(current) ? same + 1 : 0;
    if (same === 3) return current;
    previous = current;
    await page.waitForTimeout(250);
  }
  throw new Error('the map kept changing');
}

// Wait for `clip` to differ from `before` by more than `min` pixels (or, with
// `same`, to look like it), and return it.
async function expectChange(page, clip, before, { same = false, min } = {}) {
  let now;
  const differing = async () => {
    now = await steady(page, clip);
    return countDifferingPixels(page, before, now, TOLERANCE);
  };
  const poll = expect.poll(differing, { timeout: 20000 });
  await (same
    ? poll.toBe(0)
    : poll.toBeGreaterThan(min ?? (clip.width * clip.height) / 20));
  return now;
}

const layerControl = (page) => viewer(page).getByTestId('layer-control');
const layerGroup = (page) =>
  layerControl(page).getByRole('group', { name: LAYER, exact: true });
const extentGroup = (page, name) =>
  layerGroup(page).getByRole('group', { name, exact: true });
const checkbox = (group, name) =>
  group.getByRole('checkbox', { name, exact: true });

// Click a checkbox in the layer control, opening it first, and wait for it to
// be `checked`.
async function setChecked(page, box, checked) {
  await openSettings(page);
  await box.click();
  await (checked
    ? expect(box).toBeChecked()
    : expect(box).not.toBeChecked());
}

// Open the layer control (by hovering it, which leaves focus where it is).
// It closes when the map moves, also under the pointer, so the pointer
// leaves it first.
async function showControl(page) {
  if (!(await layerGroup(page).isVisible())) {
    await pointerOff(page);
    await layerControl(page).hover();
  }
  await expect(layerGroup(page)).toBeVisible();
}

// Open the layer control and, unless they are, the layer's settings, where
// its extents are. The settings button is found by its aria-expanded, not its
// (localized) title; the layer's comes before its extents'.
async function openSettings(page) {
  await showControl(page);
  if (!(await extentGroup(page, TILES).isVisible())) {
    await layerGroup(page)
      .getByRole('button', { expanded: false })
      .first()
      .click();
  }
  await expect(extentGroup(page, TILES)).toBeVisible();
}

async function pointerOff(page) {
  const box = await viewer(page).boundingBox();
  await page.mouse.move(box.x + box.width + 100, box.y + box.height / 2);
}

// Close the layer control, which covers part of the map when open, by
// moving the pointer off the map.
async function closeControl(page) {
  await pointerOff(page);
  await expect(layerGroup(page)).toBeHidden();
}

// The opacity slider of the layer (no name) or of the named extent, opening
// the extent's settings and the slider's details as a user would. The layer's
// own slider comes before its extents'.
async function slider(page, name) {
  await openSettings(page);
  const group = name ? extentGroup(page, name) : layerGroup(page);
  if (name) {
    const settings = group.getByRole('button', { expanded: false });
    if (await settings.count()) await settings.click();
  }
  // (getByRole skips hidden elements: the layer's slider may be, its
  // extents' not.)
  const s = group
    .getByRole('slider', { name: 'Opacity', includeHidden: true })
    .first();
  if (!(await s.isVisible())) {
    await group.getByText('Opacity', { exact: true }).first().click();
  }
  await expect(s).toBeVisible();
  return s;
}

// Click the middle of a slider, which sets it to 0.5, as upstream did.
async function halfOpacity(page, name) {
  const s = await slider(page, name);
  await s.click();
  await expect(s).toHaveValue('0.5');
}

// The extents' names, top to bottom, as the layer control lists them.
async function listed(page) {
  await openSettings(page);
  const top = async (name) => (await extentGroup(page, name).boundingBox()).y;
  const tops = { [TILES]: await top(TILES), [FEATURES]: await top(FEATURES) };
  return Object.keys(tops).sort((a, b) => tops[a] - tops[b]);
}

// The extents' labels in DOM order.
const domOrder = (page) =>
  page
    .getByTestId('multiple-extents')
    .evaluate((l) =>
      [...l.querySelectorAll(':scope > map-extent')].map((e) => e.label)
    );

// Drag the named extent in the layer control by one place (down if `steps`
// is positive), from its name, where MapML.js's drag starts, by a bit more
// than its height.
async function drag(page, name, steps) {
  await openSettings(page);
  const box = await extentGroup(page, name).boundingBox();
  const label = await extentGroup(page, name)
    .getByText(name, { exact: true })
    .boundingBox();
  const x = label.x + label.width / 2;
  const y = label.y + label.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + Math.sign(steps) * box.height * 1.1);
  await page.mouse.up();
}

const toggleDebug = (page) => viewer(page).evaluate((v) => v.toggleDebug());

// A strip of the map 9 px wide along the left edge of the features link's
// bounds, from its top edge (or the top of the map) to the bottom of the map,
// clear of the corners. Both fixtures have that edge in view.
async function boundsStrip(page) {
  return viewer(page).evaluate((v) => {
    const link = document.querySelector(
      'map-extent[data-testid=alabama-extent] > map-link'
    );
    const { topLeft: vtl, bottomRight: vbr } = v.extent;
    const { topLeft: tl } = link.extent;
    const w = v.clientWidth;
    const h = v.clientHeight;
    const x =
      ((tl.pcrs.horizontal - vtl.pcrs.horizontal) /
        (vbr.pcrs.horizontal - vtl.pcrs.horizontal)) *
      w;
    const top =
      ((vtl.pcrs.vertical - tl.pcrs.vertical) /
        (vtl.pcrs.vertical - vbr.pcrs.vertical)) *
      h;
    const y = Math.max(top, 0) + 6;
    return {
      x: Math.round(x) - 4,
      y: Math.round(y),
      width: 9,
      height: Math.round(h - 40 - y)
    };
  });
}

// Wait for the map to have moved after `action` (run on the viewer, or a key
// pressed on the page). The listener is in place before the action runs.
async function moved(page, action) {
  await viewer(page).evaluate((v) => {
    window.moved = new Promise((resolve) =>
      v.addEventListener('map-moveend', resolve, { once: true })
    );
  });
  await action();
  await page.evaluate(() => window.moved);
}
const zoomTo = (page, [lat, lon, zoom]) =>
  moved(page, () =>
    viewer(page).evaluate((v, a) => v.zoomTo(...a), [lat, lon, zoom])
  );

const expectDisabled = async (page, name, disabled) => {
  const el = extentEl(page, name);
  await (disabled
    ? expect(el).toHaveAttribute('disabled')
    : expect(el).not.toHaveAttribute('disabled'));
};
// (A layer's group also holds its extents' names and "Opacity"s; its own
// come first.)
const expectItalic = (group, name, italic) =>
  expect(group.getByText(name, { exact: true }).first()).toHaveCSS(
    'font-style',
    italic ? 'italic' : 'normal'
  );

for (const [projection, fixture] of Object.entries(PROJECTIONS)) {
  const { clip } = fixture;

  test.describe(
    `Adding and Removing Multiple Extents (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test("Layer's multiple extents display on map and in layer control", async ({
        page
      }) => {
        const requests = trackRequests(page);
        await open(page, fixture);
        expect(requests.count(fixture.tiles)).toBeGreaterThan(0);
        expect(requests.count(fixture.features)).toBeGreaterThan(0);

        // each extent draws: unchecking it changes the map
        const both = await steady(page, clip);
        for (const name of [TILES, FEATURES]) {
          await extentEl(page, name).evaluate((e) => (e.checked = false));
          await expectChange(page, clip, both);
          await extentEl(page, name).evaluate((e) => (e.checked = true));
          await expectChange(page, clip, both, { same: true });
        }

        await openSettings(page);
        for (const name of [TILES, FEATURES]) {
          await expect(extentGroup(page, name)).toBeVisible();
          await expect(checkbox(extentGroup(page, name), name)).toBeChecked();
        }
      });

      test('Changing extent opacity, removing and adding extent effects expected changes to map container layer content', async ({
        page
      }) => {
        await open(page, fixture);
        const full = await steady(page, clip);

        await openSettings(page);
        await halfOpacity(page, TILES);
        const half = await expectChange(page, clip, full);

        // remove the cbmt extent by clearing its checkbox
        const tiles = checkbox(extentGroup(page, TILES), TILES);
        await setChecked(page, tiles, false);
        const without = await expectChange(page, clip, half);

        // restore it: it draws at its opacity, under the features, as before
        await setChecked(page, tiles, true);
        await expectChange(page, clip, half, { same: true });
        expect(
          await countUnblendedPixels(
            page,
            half,
            full,
            without,
            0.5,
            BLEND_TOLERANCE
          )
        ).toBe(0);

        await expect(await slider(page)).toHaveValue('1');
        await expect(await slider(page, TILES)).toHaveValue('0.5');
        await expect(await slider(page, FEATURES)).toHaveValue('1');
      });

      test('Changing extent opacity, removing and adding extent effects expected changes to only that specific content', async ({
        page
      }) => {
        await open(page, fixture);
        await openSettings(page);
        // the state upstream's previous test left
        await halfOpacity(page, TILES);
        const full = await steady(page, clip);

        await halfOpacity(page, FEATURES);
        const half = await expectChange(page, clip, full);

        const features = checkbox(extentGroup(page, FEATURES), FEATURES);
        await setChecked(page, features, false);
        await expectChange(page, clip, half);

        // restore alabama to the map: it draws as it did, at its opacity
        await setChecked(page, features, true);
        await expectChange(page, clip, half, { same: true });

        await expect(await slider(page)).toHaveValue('1');
        await expect(await slider(page, TILES)).toHaveValue('0.5');
        await expect(await slider(page, FEATURES)).toHaveValue('0.5');
      });

      test('A features extent at opacity 0.5 is drawn half over what is under it', async ({
        page
      }) => {
        // https://github.com/prushforth/MapML-MapLibre/issues/1
        test.fixme(
          impl.name === 'MapML-MapLibre',
          "MapML-MapLibre fades a feature's fill and outline separately (MapLibre has no group opacity), so where an outline overlaps its fill the fill shows through"
        );
        await open(page, fixture);
        const full = await steady(page, clip);
        await halfOpacity(page, FEATURES);
        const half = await expectChange(page, clip, full);
        await extentEl(page, FEATURES).evaluate((e) => (e.checked = false));
        const without = await expectChange(page, clip, half);
        expect(
          await countUnblendedPixels(
            page,
            half,
            full,
            without,
            0.5,
            BLEND_TOLERANCE
          )
        ).toBe(0);
      });

      test('Extents retain their state when turning layer off and on', async ({
        page
      }) => {
        await open(page, fixture);
        await openSettings(page);
        // the state upstream's previous tests left
        await halfOpacity(page, TILES);
        await halfOpacity(page, FEATURES);
        const full = await steady(page, clip);
        // sets the Multiple Extents layer opacity to 0.5
        await halfOpacity(page);
        const before = await expectChange(page, clip, full);

        // turn the Multiple Extents layer off, then on
        const layer = checkbox(layerGroup(page), LAYER);
        await setChecked(page, layer, false);
        await expectChange(page, clip, before);
        await setChecked(page, layer, true);
        await expectChange(page, clip, before, { same: true });

        await expect(await slider(page)).toHaveValue('0.5');
        await expect(await slider(page, TILES)).toHaveValue('0.5');
        await expect(await slider(page, FEATURES)).toHaveValue('0.5');
      });
    }
  );

  test.describe(
    `Multiple Extents Bounds Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      // Without tiles, images or features, debug mode's overlay is all that
      // the strip can show.
      test.beforeEach(async ({ page }) => {
        await page.route(/\.(png|jpe?g)(\?|$)/, (route) => route.abort());
        await page.route(fixture.features, (route) => route.abort());
      });

      // The strip with debug mode off, and on once it has been drawn.
      async function debugStrip(page, strip) {
        const off = await steady(page, strip);
        await toggleDebug(page);
        const on = await expectChange(page, strip, off, { min: strip.height });
        return { off, on };
      }

      // That a line runs down the strip in one capture and not in the
      // other: they differ in (nearly) every row of it. (Other lines of the
      // overlay may cross the strip, and change colour as rectangles come
      // and go.)
      async function expectEdge(page, strip, a, b) {
        const rows = new Set(
          (await differingPixels(page, a, b, TOLERANCE)).map(([, y]) =>
            Math.floor(y)
          )
        );
        expect(rows.size).toBeGreaterThanOrEqual(0.9 * strip.height);
      }

      // Turn debug mode off and on: MapML.js only draws an extent's bounds
      // anew then.
      async function cycleDebug(page) {
        await toggleDebug(page);
        await toggleDebug(page);
      }

      test('Only Extent Bounds show in debug mode', async ({ page }) => {
        // this test used to be titled "Both Extent Bounds and Layer Bounds
        // show in debug mode", but since the introduction of the map-extent
        // element, only the bounds of what each extent draws are shown
        await open(page, fixture, { allLayers: true, blocked: true });
        const strip = await boundsStrip(page);
        const { off, on } = await debugStrip(page, strip);
        // the features link's bounds are drawn
        await expectEdge(page, strip, off, on);
      });

      test('When unchecked, extent bounds removed from debug layer', async ({
        page
      }) => {
        await open(page, fixture, { allLayers: true, blocked: true });
        const strip = await boundsStrip(page);
        const { on } = await debugStrip(page, strip);

        // uncheck the templated features (alabama) extent
        await extentEl(page, FEATURES).evaluate((e) => (e.checked = false));
        await cycleDebug(page);
        const off = await expectChange(page, strip, on, { min: strip.height });
        await expectEdge(page, strip, on, off);
      });

      test('Checking an extent adds its bounds, unchecking an extent removes its bounds', async ({
        page
      }) => {
        await open(page, fixture, {
          allLayers: true,
          blocked: true,
          unchecked: [FEATURES]
        });
        const strip = await boundsStrip(page);
        const { on: off } = await debugStrip(page, strip);

        await extentEl(page, FEATURES).evaluate((e) => (e.checked = true));
        await cycleDebug(page);
        const on = await expectChange(page, strip, off, { min: strip.height });
        await expectEdge(page, strip, off, on);

        await extentEl(page, FEATURES).evaluate((e) => (e.checked = false));
        await cycleDebug(page);
        const again = await expectChange(page, strip, on, {
          min: strip.height
        });
        await expectEdge(page, strip, on, again);
      });
    }
  );

  test.describe(
    `Multiple Extents Disabled Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, fixture, { allLayers: true });
      });

      test('Layer is disabled in layer control when all extents are out of bounds', async ({
        page
      }) => {
        await page.click(VIEWER);
        const press = () =>
          moved(page, () => page.keyboard.press('ArrowDown'));
        for (let i = 0; i < 7; i++) await press();

        // the layer is still enabled: the map-extents out of bounds are
        // disabled, those that overlap the viewport are enabled. (Hovering
        // the layer control leaves focus on the map.)
        await showControl(page);
        await expect(checkbox(layerGroup(page), LAYER)).toBeEnabled();
        await expectItalic(layerGroup(page), LAYER, false);
        await expectDisabled(page, TILES, true);
        await expectDisabled(page, FEATURES, false);

        await press();
        await openSettings(page);
        await expect(checkbox(layerGroup(page), LAYER)).toBeDisabled();
        await expectItalic(layerGroup(page), LAYER, true);
        for (const name of [TILES, FEATURES]) {
          await expectDisabled(page, name, true);
          await expect(checkbox(extentGroup(page, name), name)).toBeDisabled();
          await expectItalic(extentGroup(page, name), name, true);
        }
      });

      test('Extent is individually disabled in layer control when out of bounds', async ({
        page
      }) => {
        await zoomTo(page, fixture.featuresOnly);
        await openSettings(page);

        // 'alabama' bounds still overlap viewport
        await expectDisabled(page, FEATURES, false);
        await expectItalic(extentGroup(page, FEATURES), FEATURES, false);
        await expect(
          checkbox(extentGroup(page, FEATURES), FEATURES)
        ).toBeEnabled();

        // cbmt bounds slightly outside viewport: the map-extent is disabled,
        // its checkbox too, and its name, which can't be disabled, is shown
        // as disabled, in italics
        await expectDisabled(page, TILES, true);
        await expectItalic(extentGroup(page, TILES), TILES, true);
        await expect(checkbox(extentGroup(page, TILES), TILES)).toBeDisabled();

        // the layer's extents all offscreen: the layer and everything in it
        // is disabled or in italics
        await zoomTo(page, fixture.neither);
        await openSettings(page);
        for (const name of [TILES, FEATURES]) {
          await expectDisabled(page, name, true);
          await expectItalic(extentGroup(page, name), name, true);
        }
        await expect(checkbox(layerGroup(page), LAYER)).toBeDisabled();
        const layerSlider = await slider(page);
        await expect(layerSlider).toBeDisabled();
        await expectItalic(layerGroup(page), 'Opacity', true);

        // the remove and settings buttons, the layer's and its extents',
        // stay enabled
        const buttons = layerGroup(page).getByRole('button');
        expect(await buttons.count()).toBeGreaterThanOrEqual(6);
        for (const button of await buttons.all()) {
          await expect(button).toBeEnabled();
        }
      });

      test('Moving back into bounds enables the layer and its extents again', async ({
        page
      }) => {
        const [lat, lon, zoom] = await viewer(page).evaluate((v) => [
          +v.lat,
          +v.lon,
          +v.zoom
        ]);
        await zoomTo(page, fixture.neither);
        await expect(page.getByTestId('multiple-extents')).toHaveAttribute(
          'disabled'
        );

        await zoomTo(page, [lat, lon, zoom]);
        await expect(page.getByTestId('multiple-extents')).not.toHaveAttribute(
          'disabled'
        );
        await openSettings(page);
        await expect(checkbox(layerGroup(page), LAYER)).toBeEnabled();
        await expectItalic(layerGroup(page), LAYER, false);
        for (const name of [TILES, FEATURES]) {
          await expectDisabled(page, name, false);
          await expect(checkbox(extentGroup(page, name), name)).toBeEnabled();
          await expectItalic(extentGroup(page, name), name, false);
        }
      });

      test('An extent out of its zoom range is disabled, in bounds', async ({
        page
      }) => {
        // the tile link's zoom range ends at 3, the features link's at 18
        await zoomTo(page, fixture.tilesTooDeep);
        await expectDisabled(page, TILES, true);
        await expectDisabled(page, FEATURES, false);
        await expect(page.getByTestId('multiple-extents')).not.toHaveAttribute(
          'disabled'
        );

        const [lat, lon] = fixture.tilesTooDeep;
        await zoomTo(page, [lat, lon, 3]);
        await expectDisabled(page, TILES, false);
        await expectDisabled(page, FEATURES, false);
      });
    }
  );

  test.describe(
    `Multiple Extents Reordering and ZIndices Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      // The clip with only the tiles drawn: what it shows with the opaque
      // tiles on top of the features. Captured on a page of its own, so
      // making it can't disturb the order under test.
      let tilesOnly;

      test.beforeEach(async ({ page }) => {
        await open(page, fixture, { unchecked: [FEATURES] });
        tilesOnly = await steady(page, clip);
        await open(page, fixture);
      });

      // With the features on top, they show over the tiles.
      const expectFeaturesOnTop = (page) =>
        expectChange(page, clip, tilesOnly);
      const expectTilesOnTop = (page) =>
        expectChange(page, clip, tilesOnly, { same: true });

      test('Move extent down in the layer control / up in the zIndex', async ({
        page
      }) => {
        // starting conditions: alabama (templated features) is drawn on top
        // of cbmt
        await openSettings(page);
        expect(await listed(page)).toEqual([TILES, FEATURES]);
        await expectFeaturesOnTop(page);

        // drag cbmt down one notch / up in the drawing order by one
        await drag(page, TILES, 1);

        await expect.poll(() => listed(page)).toEqual([FEATURES, TILES]);
        expect(await domOrder(page)).toEqual([FEATURES, TILES]);
        await expectTilesOnTop(page);
      });

      test('Ensure Same Order When Extent and Layer Checked Off/On', async ({
        page
      }) => {
        await openSettings(page);
        await drag(page, TILES, 1);
        await expect.poll(() => listed(page)).toEqual([FEATURES, TILES]);
        await expectTilesOnTop(page);

        const layer = checkbox(layerGroup(page), LAYER);
        for (let i = 0; i < 2; i++) {
          // turn the Multiple Extents layer off and on
          await setChecked(page, layer, false);
          await setChecked(page, layer, true);

          // having not been re-ordered, alabama remains first
          expect(await listed(page)).toEqual([FEATURES, TILES]);
          expect(await domOrder(page)).toEqual([FEATURES, TILES]);
          await expectTilesOnTop(page);
        }
      });

      test('Move Extent Back Up in the Layer Control', async ({ page }) => {
        const initial = await steady(page, clip);
        await openSettings(page);
        await drag(page, TILES, 1);
        await expect.poll(() => listed(page)).toEqual([FEATURES, TILES]);
        await expectTilesOnTop(page);

        await drag(page, TILES, -1);

        // having been re-ordered, cbmt is first again, drawn under alabama
        await expect.poll(() => listed(page)).toEqual([TILES, FEATURES]);
        expect(await domOrder(page)).toEqual([TILES, FEATURES]);
        await expectChange(page, clip, initial, { same: true });
      });
    }
  );
}
