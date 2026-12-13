// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-extent/map-extent-checked-ordering.test.js,
// the regression test for MapML.js #935: unchecking and re-checking a
// <map-extent> in the layer control drew it on top of the extents that follow
// it, instead of in its own place.
//
// Upstream read each extent's Leaflet container z-index
// (`_extentLayer._container.style.zIndex`). Here the order is judged from the
// map itself (D5): Extent One draws an opaque image over the middle of the
// map, Extent Two 70%-opaque state fills over most of it. With Extent One on
// top, the map looks as it does with Extent Two unchecked; with Extent Two on
// top, it looks like neither extent on its own. The references are captured
// on pages of their own, so making them can't disturb the order under test.
// The layer control is used by role and name, as a user meets it. Each test
// loads its own page (D4), in OSMTILE on upstream's fixture and again in
// CBMTILE on a counterpart (map-extent-checkedCBMTILE.html) (D3). Upstream's
// layer is remote (<map-layer src>), so its extents are in the layer's shadow
// root; the same extents inline (map-extent-checked-inline.html) are tested
// too, as MapML-MapLibre's own version of this spec did.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import {
  differingPixels,
  mapPixels,
  settledMapPixels
} from '../../../helpers/render.js';

const FIXTURES = [
  { projection: 'OSMTILE', file: 'map-extent-checked.html' },
  { projection: 'CBMTILE', file: 'map-extent-checkedCBMTILE.html' },
  {
    projection: 'OSMTILE',
    file: 'map-extent-checked-inline.html',
    inline: true
  }
];

const VIEWER = 'mapml-viewer';
const LAYER = 'North America sample imagery,USA Population';
const IMAGERY = 'Extent One';
const STATES = 'Extent Two';
const SIZE = 100;
const HALF = (SIZE * SIZE) / 2;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const TOLERANCE = 2;

// Load the fixture, with the extents checked as given.
async function open(page, file, checked = {}) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate(async (viewer, checked) => {
    const layer = viewer.querySelector('map-layer');
    await layer.whenReady();
    const content = layer.src ? layer.shadowRoot : layer;
    for (const [testid, on] of Object.entries(checked)) {
      content.querySelector(`[data-testid=${testid}]`).checked = on;
    }
  }, checked);
}

// What the map looks like with no extent, with only the imagery and with
// only the states.
async function references(page, file) {
  await open(page, file, { ext1: false, ext2: false });
  const blank = await settledMapPixels(page, VIEWER, SIZE);
  const drawn = async (checked) => {
    await open(page, file, checked);
    // The images may be fetched after the page is network-idle: wait for
    // the extent to draw over most of the middle of the map.
    await expect
      .poll(
        async () =>
          (
            await differingPixels(
              page,
              await mapPixels(page, VIEWER, SIZE),
              blank,
              TOLERANCE
            )
          ).length,
        { timeout: 15000 }
      )
      .toBeGreaterThan(HALF);
    return settledMapPixels(page, VIEWER, SIZE);
  };
  return {
    imagery: await drawn({ ext2: false }),
    states: await drawn({ ext1: false })
  };
}

// Which extent the map shows on top.
async function onTop(page, refs) {
  const now = await mapPixels(page, VIEWER, SIZE);
  const unlike = async (ref) =>
    (await differingPixels(page, now, ref, TOLERANCE)).length;
  const unlikeImagery = await unlike(refs.imagery);
  // The imagery is opaque: drawn on top, it hides the states entirely.
  if (unlikeImagery === 0) return IMAGERY;
  // The states are translucent: drawn on top, they tint the imagery.
  if (unlikeImagery > HALF && (await unlike(refs.states)) > HALF) {
    return STATES;
  }
  return 'neither';
}

// Wait for the map to show `name` on top. Each look takes a capture and two
// comparisons, slow on a busy machine, so allow for a few.
const expectOnTop = (page, refs, name) =>
  expect.poll(() => onTop(page, refs), { timeout: 15000 }).toBe(name);

// Open the layer control and the layer's settings, where its extents are.
async function openLayerSettings(page) {
  const layerControl = page.getByTestId('layer-control');
  await layerControl.hover();
  const layer = layerControl.getByRole('group', { name: LAYER, exact: true });
  // Found by its aria-expanded, not its (localized) title; the layer's
  // settings button comes before its extents'.
  await layer.getByRole('button', { expanded: false }).first().click();
  const extent = (name) => ({
    group: layer.getByRole('group', { name, exact: true }),
    checkbox: layer.getByRole('checkbox', { name, exact: true })
  });
  return { imagery: extent(IMAGERY), states: extent(STATES) };
}

// The extents' names, top to bottom, as the layer control lists them.
async function listed(extents) {
  const top = async (name) => (await extents[name].group.boundingBox()).y;
  const tops = { [IMAGERY]: await top('imagery'), [STATES]: await top('states') };
  return Object.keys(tops).sort((a, b) => tops[a] - tops[b]);
}

async function cycle(checkbox) {
  await checkbox.click();
  await expect(checkbox).not.toBeChecked();
  await checkbox.click();
  await expect(checkbox).toBeChecked();
}

// Drag the extent listed at `from` (a group's bounding box) down past the
// one below it, as upstream did.
async function dragDown(page, from) {
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + from.height * 1.1);
  await page.mouse.up();
}

for (const { projection, file, inline } of FIXTURES) {
  test.describe(
    `map-extent checked order tests (${projection}${inline ? ', inline layer' : ''})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);
      // four page loads (three references and the test's own) and many
      // captures
      test.slow();

      test('Unchecking and re-checking an extent keeps its place', async ({
        page
      }) => {
        const refs = await references(page, file);
        await open(page, file);
        await expectOnTop(page, refs, STATES);
        const extents = await openLayerSettings(page);
        expect(await listed(extents)).toEqual([IMAGERY, STATES]);

        await cycle(extents.imagery.checkbox);

        await expectOnTop(page, refs, STATES);
        expect(await listed(extents)).toEqual([IMAGERY, STATES]);
      });

      test('Re-ordering extents in the layer control changes the drawing order, which a re-check keeps', async ({
        page
      }) => {
        const refs = await references(page, file);
        await open(page, file);
        await expectOnTop(page, refs, STATES);
        const extents = await openLayerSettings(page);
        const from = await extents.imagery.group.boundingBox();

        await dragDown(page, from);
        await expect.poll(() => listed(extents)).toEqual([STATES, IMAGERY]);
        await expectOnTop(page, refs, IMAGERY);

        // the states extent is now where the imagery was: drag it back down
        await dragDown(page, from);
        await expect.poll(() => listed(extents)).toEqual([IMAGERY, STATES]);
        await cycle(extents.imagery.checkbox);

        await expectOnTop(page, refs, STATES);
        expect(await listed(extents)).toEqual([IMAGERY, STATES]);
      });
    }
  );
}
