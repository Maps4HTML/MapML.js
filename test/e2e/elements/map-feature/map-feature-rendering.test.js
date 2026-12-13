// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-feature/map-feature-rendering.test.js.
//
// Upstream compared its zinger test's viewer with a Leaflet screenshot
// baseline, and (quarantined) judged a removed <map-feature> by Leaflet's
// private _featureLayer._container and _groupEl. Now both are judged by what
// the viewers paint (D5), compared only with other captures from the same run:
//
// - render-bug.html: a GeoServer polygon whose ring starts with its tile-clip
//   edges in a hidden <map-span class="bbox"> is drawn exactly like
//   #reference, the same polygon filled with no stroke plus a line along the
//   rest of its ring: no stray stroke (the "zinger"), and nothing along the
//   hidden edges. #closed, the polygon stroked all the way round, shows the
//   comparison would see them. OSMTILE only, as upstream; core/mapSpan covers
//   hidden spans in WGS84 too.
// - static-features.html (CBMTILE) and static-featuresOSMTILE.html: removing
//   a <map-feature> from the DOM erases its square and leaves the others as
//   they were; removing them all leaves the map as blank as with the layer
//   unchecked.
// - The same fixtures (added with the port tests, batch 1): the MapML
//   content takes no room on the page; a square whose coordinates are edited
//   is drawn in its new shape; and the squares (min="2" max="2") aren't drawn,
//   nor focus stops, at zoom 3. And (batch 5) a point's marker is the same
//   size with a CSS `r` as without.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import {
  boxOfColour,
  countDifferingPixels,
  differingPixels,
  mapPixels,
  pixelsOfColour,
  settledMapPixels
} from '../../../helpers/render.js';

// How far (0-255, in any channel) two pixels may differ and still be the
// same: MapLibre's GPU fill rounds differently by a level between markups
// that draw the same shape (see core/mapSpan).
const SAME = 2;

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.evaluate(() =>
    Promise.all(
      [...document.querySelectorAll('mapml-viewer')].map((v) =>
        v.whenLayersReady()
      )
    )
  );
}

test.describe('map-feature rendering tests', { tag: '@OSMTILE' }, () => {
  requires(test, 'OSMTILE');
  // Three 500px viewers side by side.
  test.use({ viewport: { width: 1600, height: 560 } });

  test('Test for zingers', async ({ page }) => {
    await open(page, 'render-bug.html');
    const SIZE = 200;
    const viewer = await settledMapPixels(page, '[data-testid=viewer]', SIZE);
    const reference = await settledMapPixels(
      page,
      '[data-testid=reference]',
      SIZE
    );
    // The polygon is drawn: its orange outline...
    expect(
      (await pixelsOfColour(page, viewer, [255, 165, 0], 64)).length,
      'orange pixels'
    ).toBeGreaterThan(0);
    // ...just as the fill and the line draw it.
    expect(
      (await differingPixels(page, viewer, reference, SAME)).length,
      'pixels differing from the fill and line'
    ).toBe(0);
    // Which isn't how it looks stroked all the way round.
    const closed = await settledMapPixels(page, '[data-testid=closed]', SIZE);
    expect(
      (await differingPixels(page, reference, closed, SAME)).length,
      'pixels differing from the closed polygon'
    ).toBeGreaterThan(0);
  });
});

const PROJECTIONS = {
  CBMTILE: 'static-features.html',
  OSMTILE: 'static-featuresOSMTILE.html'
};
// The captures: the middle 400px of the 500px viewer, which take in part of
// every square (the controls in them don't change).
const SIZE = 400;
// How far (CSS px) a square's drawing reaches past its edges: half its
// stroke, plus antialiasing and the border some viewers draw inside their box.
const MARGIN = 4;

// The capture of the viewer once it has changed from `before` and
// settled.
async function changedPixels(page, before) {
  await expect
    .poll(async () =>
      (await mapPixels(page, '[data-testid=viewer]', SIZE)).equals(
        before
      )
    )
    .toBe(false);
  return settledMapPixels(page, '[data-testid=viewer]', SIZE);
}

// The map, captured with the inline layer unchecked, and checked again.
async function blankPixels(page, drawn) {
  const layer = page.locator('map-layer').first();
  await layer.evaluate((l) => (l.checked = false));
  const blank = await changedPixels(page, drawn);
  await layer.evaluate((l) => (l.checked = true));
  await changedPixels(page, blank);
  return blank;
}

// Whether a point of a capture is within `margin` of a feature's
// square, from the viewer's extent: the tilematrix coordinates of its
// top-left corner at its zoom, and 256px tiles.
async function squareOf(page, feature) {
  return page.locator('[data-testid=viewer]').evaluate(
    (v, { feature, SIZE }) => {
      const zoom = +v.zoom;
      const tl = v.extent.topLeft.tilematrix[zoom];
      const [x, y] = v
        .querySelectorAll('map-feature')
        [feature].querySelector('map-coordinates')
        .textContent.trim()
        .split(/\s+/)
        .map(Number);
      const offset = (v.clientWidth - SIZE) / 2;
      return {
        x: (x - tl.horizontal) * 256 - offset,
        y: (y - tl.vertical) * 256 - offset
      };
    },
    { feature, SIZE }
  );
}
const within = (square, margin) => ([x, y]) =>
  x >= square.x - margin &&
  x <= square.x + 256 + margin &&
  y >= square.y - margin &&
  y <= square.y + 256 + margin;

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `map-feature removal (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test('removing a map-feature from DOM removes its rendering', async ({
        page
      }) => {
        const viewer = page.getByTestId('viewer');
        expect(
          await viewer.evaluate((v) => v.querySelectorAll('map-feature').length)
        ).toEqual(5);
        const before = await settledMapPixels(
          page,
          '[data-testid=viewer]',
          SIZE
        );
        const blank = await blankPixels(page, before);
        // upstream's first feature: its square's top-left corner
        const square = await squareOf(page, 0);

        await viewer.evaluate((v) => v.querySelector('map-feature').remove());
        expect(
          await viewer.evaluate((v) => v.querySelectorAll('map-feature').length)
        ).toEqual(4);
        const after = await changedPixels(page, before);
        // Only the removed square changed...
        const changed = await differingPixels(page, before, after, SAME);
        expect(changed.length, 'changed pixels').toBeGreaterThan(0);
        expect(
          changed.filter((p) => !within(square, MARGIN)(p)).length,
          'changed pixels outside the removed square'
        ).toBe(0);
        // ...and inside it nothing is left.
        expect(
          (await differingPixels(page, after, blank, SAME)).filter(
            within(square, -MARGIN)
          ).length,
          'pixels drawn inside the removed square'
        ).toBe(0);
      });

      test('removing last map-feature in a sequence removes rendering container', async ({
        page
      }) => {
        const viewer = page.getByTestId('viewer');
        const before = await settledMapPixels(
          page,
          '[data-testid=viewer]',
          SIZE
        );
        const blank = await blankPixels(page, before);
        expect(
          await viewer.evaluate((v) => {
            v.querySelectorAll('map-feature').forEach((el) => el.remove());
            return v.querySelectorAll('map-feature').length;
          })
        ).toEqual(0);
        const after = await changedPixels(page, before);
        expect(
          (await differingPixels(page, after, blank, SAME)).length,
          'pixels differing from the map with the layer unchecked'
        ).toBe(0);
      });
    }
  );

  test.describe(
    `map-feature rendering (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      // Added: once the viewer is defined, its MapML content takes no room
      // on the page (MapML.js: `mapml-viewer > * {display: none}` in the
      // viewer's styles); moved in from MapML-MapLibre
      // tests/map-feature.spec.ts. The fixture's own `map-layer` style is
      // removed first.
      test('The viewer shows none of its MapML content as page content', async ({
        page
      }) => {
        const shown = await page.getByTestId('viewer').evaluate((v) => {
          document.querySelectorAll('head > style').forEach((s) => s.remove());
          return [...v.querySelectorAll('*')]
            .filter((el) => el.localName.startsWith('map-'))
            .filter((el) => {
              const box = el.getBoundingClientRect();
              return box.width > 0 || box.height > 0;
            })
            .map((el) => el.localName);
        });
        expect(shown).toEqual([]);
      });

      // Added: a feature edited after it was drawn is drawn in its new
      // shape (CONTRACT.md "Feature elements": a change to its content
      // re-renders it); moved in from MapML-MapLibre
      // tests/map-feature.spec.ts. The second square, wholly in view,
      // becomes the triangle of its top-left half.
      test('A feature whose coordinates change is drawn in its new shape', async ({
        page
      }) => {
        const viewer = page.getByTestId('viewer');
        const before = await settledMapPixels(
          page,
          '[data-testid=viewer]',
          SIZE
        );
        const blank = await blankPixels(page, before);
        const square = await squareOf(page, 1);

        await viewer.evaluate((v) => {
          const coords = v
            .querySelectorAll('map-feature')[1]
            .querySelector('map-coordinates');
          const [x, y] = coords.textContent.trim().split(/\s+/).map(Number);
          coords.textContent = `${x} ${y} ${x + 1} ${y} ${x} ${y + 1} ${x} ${y}`;
        });
        const after = await changedPixels(page, before);
        const changed = await differingPixels(page, before, after, SAME);
        expect(
          changed.filter((p) => !within(square, MARGIN)(p)).length,
          'changed pixels outside the edited square'
        ).toBe(0);
        // The triangle is drawn in the top-left of the square, and the
        // bottom-right is blank.
        const drawn = await differingPixels(page, after, blank, SAME);
        const near = (dx, dy) => ([x, y]) =>
          Math.abs(x - (square.x + dx)) <= 16 &&
          Math.abs(y - (square.y + dy)) <= 16;
        expect(drawn.filter(near(64, 64)).length, 'top left').toBeGreaterThan(
          0
        );
        expect(drawn.filter(near(192, 192)).length, 'bottom right').toBe(0);
      });

      // Added: a feature outside its own min and max zoom is not drawn,
      // nor a focus stop, and is again once back in range (MapML.js
      // MapFeatureLayer._validateRendering); moved in from MapML-OpenLayers
      // test/feature.test.js and MapML-MapLibre tests/map-feature.spec.ts.
      // The fixture's squares have min="2" max="2", in a layer of zooms 0
      // to 10; the second, wholly in view, is given a popup, to be a stop.
      test('A feature outside its min and max zoom is not drawn', async ({
        page
      }) => {
        const viewer = page.getByTestId('viewer');
        await viewer.evaluate((v) => {
          const f = v.querySelectorAll('map-feature')[1];
          f.insertAdjacentHTML(
            'afterbegin',
            '<map-featurecaption>Ranged</map-featurecaption>' +
              '<map-properties><p>Ranged</p></map-properties>'
          );
        });
        const stop = viewer.getByRole('button', { name: 'Ranged', exact: true });
        await expect(stop).toBeAttached();
        // The map centre is inside the second square at zooms 2 and 3, so
        // the middle of the map is its fill wherever it is drawn.
        const MIDDLE = 100;
        const middle = () =>
          settledMapPixels(page, '[data-testid=viewer]', MIDDLE);
        const differing = async (a, b) =>
          countDifferingPixels(page, a, b, SAME);
        const filled = await middle();
        const zoomTo = (z) =>
          viewer.evaluate(
            (v, z) =>
              new Promise((resolve) => {
                v.addEventListener('map-moveend', resolve, { once: true });
                v.zoomTo(+v.lat, +v.lon, z);
              }),
            z
          );

        await zoomTo(3);
        await expect(stop).toHaveCount(0);
        expect(await differing(filled, await middle())).toBe(MIDDLE * MIDDLE);

        await zoomTo(2);
        await expect(stop).toBeAttached();
        await expect.poll(async () => differing(filled, await middle())).toBe(0);
      });

      // Added, from MapML-OpenLayers test/spearfish.test.js: a CSS `r`
      // doesn't size a point's marker (MapML.js draws it as an SVG path,
      // which has no `r`; GeoServer's stylesheets give points one).
      test("A point's marker is the same size whatever its CSS r", async ({
        page
      }) => {
        const viewer = page.getByTestId('viewer');
        await viewer.evaluate(async (v) => {
          v.insertAdjacentHTML(
            'beforeend',
            `<map-layer label="Point" checked>
              <map-style>.marker { fill: #ff0000; fill-opacity: 1;
                stroke: #ff0000; stroke-opacity: 1; }</map-style>
              <map-feature class="marker"><map-geometry cs="gcrs"><map-point>
                <map-coordinates>${v.lon} ${v.lat}</map-coordinates>
              </map-point></map-geometry></map-feature>
            </map-layer>`
          );
          await v.lastElementChild.whenReady();
        });
        const MIDDLE = 200;
        const markerBox = async (colour) =>
          boxOfColour(
            page,
            await settledMapPixels(page, '[data-testid=viewer]', MIDDLE),
            colour,
            8
          );
        await expect.poll(() => markerBox([255, 0, 0])).not.toBeNull();
        const plain = await markerBox([255, 0, 0]);

        // and green, to know when the style applies
        await viewer.evaluate((v) => {
          const style = document.createElement('map-style');
          style.textContent =
            '.marker { r: 48px; fill: #00ff00; stroke: #00ff00; }';
          v.lastElementChild.append(style);
        });
        await expect.poll(() => markerBox([0, 255, 0])).not.toBeNull();
        expect(await markerBox([0, 255, 0])).toEqual(plain);
      });
    }
  );
}
