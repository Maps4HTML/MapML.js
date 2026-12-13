// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-layer/map-layer-media.test.js.
//
// A <map-layer media> takes part in the map only while its media query
// matches the viewer (viewer.matchMedia): otherwise it is `disabled`, draws
// nothing and is not listed in the layer control. Upstream judged the listing
// from the layer control's private list of Leaflet layers
// (`_layerControl._layers`); here it is the control's group named after the
// layer, as a user meets it (docs/CONTRACT.md, "Layer media").
//
// Upstream's tests built on each other's state (the map left at zoom 4, the
// media left set); here each test loads its own page (D4), in CBMTILE on
// upstream's fixture and again in OSMTILE on a counterpart (D3). Moved in from
// the ports' own tests (MapML-OpenLayers test/map-layer-media.test.js,
// MapML-MapLibre tests/map-layer-media.spec.ts): the map's zoom changing
// whether a query matches, a remote layer gated from the start, and a layer
// whose query matches again drawing its content (features and an inline
// <map-extent>'s tiles) in its own place among the layers, judged by pixels
// (D5). Added: inline <map-tile>s, and a layer whose query doesn't match when
// it is added, which MapML.js drew nothing of.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import {
  differingPixels,
  pixelsOfColour,
  mapPixels,
  settledMapPixels
} from '../../../helpers/render.js';

const VIEWER = 'mapml-viewer';
const MATCHES_AT_2 = '(0 <= map-zoom <=3)';
const NOT_AT_2 = '(map-zoom: 9)';

// Per projection: the fixture, the remote layer's document, an inline
// <map-extent> drawing local test tiles around the map's centre, and the
// same tiles as inline <map-tile>s at the map's zoom.
const PROJECTIONS = {
  CBMTILE: {
    file: 'map-layer-media.html',
    remote: 'dummy-cbmtile-cbmt.mapml',
    tiles: `<map-extent units="CBMTILE" checked hidden>
        <map-input name="z" type="zoom" value="17" min="0" max="17"></map-input>
        <map-input name="y" type="location" units="tilematrix" axis="row" min="29750" max="34475"></map-input>
        <map-input name="x" type="location" units="tilematrix" axis="column" min="26484" max="32463"></map-input>
        <map-link rel="tile" tref="/data/cbmt/{z}/c{x}_r{y}.png"></map-link>
      </map-extent>`,
    mapTiles: [9, 10, 11]
      .flatMap((col) =>
        [10, 11, 12].map(
          (row) =>
            `<map-tile zoom="2" col="${col}" row="${row}" src="/data/cbmt/2/c${col}_r${row}.png"></map-tile>`
        )
      )
      .join('')
  },
  OSMTILE: {
    file: 'map-layer-mediaOSMTILE.html',
    remote: 'data/osmtile/osmtile-z18.mapml',
    tiles: `<map-extent units="OSMTILE" checked hidden>
        <map-input name="z" type="zoom" value="18" min="0" max="18"></map-input>
        <map-input name="x" type="location" units="tilematrix" axis="column" min="0" max="262144"></map-input>
        <map-input name="y" type="location" units="tilematrix" axis="row" min="0" max="262144"></map-input>
        <map-link rel="tile" tref="/data/osmtile/{z}/{x}/{y}.png"></map-link>
      </map-extent>`,
    mapTiles: [0, 1, 2]
      .flatMap((col) =>
        [0, 1].map(
          (row) =>
            `<map-tile zoom="2" col="${col}" row="${row}" src="/data/osmtile/2/${col}/${row}.png"></map-tile>`
        )
      )
      .join('')
  }
};

// Captures of the middle of the map, compared within one run only (D5).
const SIZE = 100;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const SAME = 2;
const BLUE = [0, 0, 255];

// The layer's name, which the layer control lists it by. Read while it is
// enabled: a remote layer's name is its document's <map-title>.
const nameOf = (page, testid) =>
  page.getByTestId(testid).evaluate((l) => l.label);

// The layer's entry in the layer control. Hidden ones count: with no layer
// left to list, the control itself is hidden.
const listing = (page, name) =>
  page
    .getByTestId('layer-control')
    .getByRole('group', { name, exact: true, includeHidden: true });

const setMedia = (page, testid, media) =>
  page.getByTestId(testid).evaluate((l, media) => (l.media = media), media);

// Move the map to `zoom`, staying where it is, and wait until it is there.
async function zoomTo(page, zoom) {
  const viewer = page.locator(VIEWER);
  await viewer.evaluate((v, zoom) => v.zoomTo(v.lat, v.lon, zoom), zoom);
  await expect(viewer).toHaveAttribute('zoom', String(zoom));
}

// Append a <map-layer> built from `html` (its attributes and content) to the
// viewer, and wait for it.
const appendLayer = (page, html) =>
  page.locator(VIEWER).evaluate(async (v, html) => {
    const t = document.createElement('template');
    t.innerHTML = html;
    const layer = t.content.firstElementChild;
    v.appendChild(layer);
    await layer.whenReady();
  }, html);

// A layer of one blue square over the middle of the map, gated by `media`.
const square = (projection, media) =>
  `<map-layer data-testid="square" label="Square" media="${media}" checked>
    <map-meta name="projection" content="${projection}"></map-meta>
    <map-meta name="cs" content="gcrs"></map-meta>
    <map-style>.mq-square { fill: rgb(0, 0, 255); fill-opacity: 1; stroke: none; }</map-style>
    <map-feature class="mq-square">
      <map-geometry>
        <map-polygon>
          <map-coordinates>-93 66 -81 66 -81 70 -93 70 -93 66</map-coordinates>
        </map-polygon>
      </map-geometry>
    </map-feature>
  </map-layer>`;

for (const [projection, { file, remote, tiles, mapTiles }] of Object.entries(
  PROJECTIONS
)) {
  test.describe(
    `map-layer media attribute (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await page.goto(file, { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
      });

      test('On initial load, a matching media queried layer is enabled', async ({
        page
      }) => {
        // map loads at z=2, query matches 0 <= z <= 3
        await expect(page.getByTestId('initial-mq')).not.toHaveAttribute(
          'disabled'
        );
        await expect(listing(page, await nameOf(page, 'initial-mq'))).toHaveCount(
          1
        );
      });

      test('A visible (enabled) map-layer with no media query remains enabled when the map zooms', async ({
        page
      }) => {
        const layer = page.getByTestId('no-initial-mq');
        await expect(layer).not.toHaveAttribute('disabled');
        await zoomTo(page, 4);
        // Wait out the layer's own re-evaluation after the move.
        await page.waitForTimeout(200);
        await expect(layer).not.toHaveAttribute('disabled');
      });

      test('A visible (enabled) map-layer with no media query is disabled when a non-matching media query attribute is set', async ({
        page
      }) => {
        const layer = page.getByTestId('no-initial-mq');
        const name = await nameOf(page, 'no-initial-mq');
        await zoomTo(page, 4);
        await expect(listing(page, name)).toHaveCount(1);
        await expect(layer).not.toHaveAttribute('disabled');
        await setMedia(page, 'no-initial-mq', MATCHES_AT_2);
        await expect(layer).toHaveAttribute('disabled', '');
      });

      test('A mq-disabled layer is removed from the layer control', async ({
        page
      }) => {
        const layer = page.getByTestId('no-initial-mq');
        const name = await nameOf(page, 'no-initial-mq');
        await zoomTo(page, 4);
        await setMedia(page, 'no-initial-mq', MATCHES_AT_2);
        await expect(layer).toHaveAttribute('disabled', '');
        await expect(listing(page, name)).toHaveCount(0);
      });

      test('A layer disabled due to mq that would otherwise be enabled is enabled and added to the layer control when mq removed', async ({
        page
      }) => {
        const layer = page.getByTestId('no-initial-mq');
        const name = await nameOf(page, 'no-initial-mq');
        await zoomTo(page, 4);
        await setMedia(page, 'no-initial-mq', MATCHES_AT_2);
        await expect(layer).toHaveAttribute('disabled', '');
        await layer.evaluate((l) => l.removeAttribute('media'));
        await expect(layer).not.toHaveAttribute('disabled');
        await expect(listing(page, name)).toHaveCount(1);
      });

      test('Setting media sets the attribute at once, so removing it right after leaves the layer enabled', async ({
        page
      }) => {
        const layer = page.getByTestId('no-initial-mq');
        const name = await nameOf(page, 'no-initial-mq');
        await zoomTo(page, 4);
        const attribute = await layer.evaluate((l, media) => {
          l.media = media;
          const attribute = l.getAttribute('media');
          l.removeAttribute('media');
          return attribute;
        }, MATCHES_AT_2);
        expect(attribute).toBe(MATCHES_AT_2);
        // Two frames, for anything the setter left to do.
        await layer.evaluate(
          () =>
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(r))
            )
        );
        await expect(layer).not.toHaveAttribute('media');
        await expect(layer).not.toHaveAttribute('disabled');
        await expect(listing(page, name)).toHaveCount(1);
      });

      test('An empty media query is the same as no media query', async ({
        page
      }) => {
        // Upstream set it on an enabled layer; disabling it first shows the
        // empty query is what enables it.
        const layer = page.getByTestId('no-initial-mq');
        const name = await nameOf(page, 'no-initial-mq');
        await setMedia(page, 'no-initial-mq', NOT_AT_2);
        await expect(layer).toHaveAttribute('disabled', '');
        await setMedia(page, 'no-initial-mq', ' ');
        await expect(layer).not.toHaveAttribute('disabled');
        await expect(listing(page, name)).toHaveCount(1);
      });

      test('An invalid media query is the same as a non-matching media query', async ({
        page
      }) => {
        const layer = page.getByTestId('no-initial-mq');
        const name = await nameOf(page, 'no-initial-mq');
        await setMedia(page, 'no-initial-mq', '(foo ');
        await expect(layer).toHaveAttribute('disabled', '');
        await expect(listing(page, name)).toHaveCount(0);
      });

      test("The map's zoom decides whether a layer's media query matches", async ({
        page
      }) => {
        const layer = page.getByTestId('initial-mq');
        const name = await nameOf(page, 'initial-mq');
        await zoomTo(page, 4);
        await expect(layer).toHaveAttribute('disabled', '');
        await expect(listing(page, name)).toHaveCount(0);
        await zoomTo(page, 2);
        await expect(layer).not.toHaveAttribute('disabled');
        await expect(listing(page, name)).toHaveCount(1);
      });

      test('A remote layer whose media query matches from the start is enabled', async ({
        page
      }) => {
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        const name = await nameOf(page, 'no-initial-mq');
        // The same document again, gated from the start this time.
        await page.getByTestId('no-initial-mq').evaluate((l) => l.remove());
        await appendLayer(
          page,
          `<map-layer data-testid="remote-mq" src="${remote}" media="${MATCHES_AT_2}" checked></map-layer>`
        );
        const layer = page.getByTestId('remote-mq');
        await expect(layer).not.toHaveAttribute('disabled');
        await expect(listing(page, name)).toHaveCount(1);
        expect(errors).toEqual([]);
      });

      test('A layer whose media query matches again draws its content in its own place', async ({
        page
      }) => {
        // Stack two gated layers alone on the map: local tiles (an inline
        // <map-extent>), then a blue square over the middle.
        await page.locator(VIEWER).evaluate((v) => {
          for (const l of [...v.layers]) l.remove();
        });
        const blank = await settledMapPixels(page, VIEWER, SIZE);
        await appendLayer(
          page,
          `<map-layer data-testid="tiles" label="Tiles" media="${MATCHES_AT_2}" checked>${tiles}</map-layer>`
        );
        await appendLayer(
          page,
          square(projection, MATCHES_AT_2)
        );
        const capture = () => mapPixels(page, VIEWER, SIZE);
        const differing = async (a, b) =>
          (await differingPixels(page, a, b, SAME)).length;
        const blue = async (c) =>
          (await pixelsOfColour(page, c, BLUE, SAME)).length;
        // Both drawn: tiles everywhere, and the square on top of them.
        let both;
        await expect
          .poll(
            async () => {
              both = await settledMapPixels(page, VIEWER, SIZE);
              return (
                (await blue(both)) > 0 &&
                (await differing(both, blank)) > (SIZE * SIZE) / 2
              );
            },
            { timeout: 15000 }
          )
          .toBe(true);
        const expectMap = (check) =>
          expect.poll(async () => check(await capture()), { timeout: 15000 });

        // The square stops matching: it goes, and the tiles stay.
        await setMedia(page, 'square', NOT_AT_2);
        await expect(page.getByTestId('square')).toHaveAttribute('disabled', '');
        await expectMap(
          async (c) => (await blue(c)) === 0 && (await differing(c, blank)) > 0
        ).toBe(true);
        // It matches again: it is drawn, on top.
        await setMedia(page, 'square', MATCHES_AT_2);
        await expect(page.getByTestId('square')).not.toHaveAttribute(
          'disabled'
        );
        await expectMap((c) => differing(c, both)).toBe(0);

        // The tiles stop matching: they go, and the square stays.
        await setMedia(page, 'tiles', NOT_AT_2);
        await expect(page.getByTestId('tiles')).toHaveAttribute('disabled', '');
        await expectMap(
          async (c) =>
            (await blue(c)) > 0 &&
            (await differing(c, both)) > (SIZE * SIZE) / 2
        ).toBe(true);
        // They match again: they are drawn, under the square, where they
        // were, not on top of it.
        await setMedia(page, 'tiles', MATCHES_AT_2);
        await expect(page.getByTestId('tiles')).not.toHaveAttribute('disabled');
        await expectMap((c) => differing(c, both)).toBe(0);
      });

      test('A layer of inline <map-tile>s draws nothing while its media query does not match, and draws them again when it does', async ({
        page
      }) => {
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.locator(VIEWER).evaluate((v) => {
          for (const l of [...v.layers]) l.remove();
        });
        const blank = await settledMapPixels(page, VIEWER, SIZE);
        await appendLayer(
          page,
          `<map-layer data-testid="map-tiles" label="Tiles" media="${MATCHES_AT_2}" checked>
            <map-meta name="projection" content="${projection}"></map-meta>
            ${mapTiles}
          </map-layer>`
        );
        const differing = async (a, b) =>
          (await differingPixels(page, a, b, SAME)).length;
        let drawn;
        await expect
          .poll(
            async () => {
              drawn = await settledMapPixels(page, VIEWER, SIZE);
              return differing(drawn, blank);
            },
            { timeout: 15000 }
          )
          .toBeGreaterThan((SIZE * SIZE) / 2);
        const expectMap = (ref) =>
          expect.poll(
            async () => differing(await mapPixels(page, VIEWER, SIZE), ref),
            { timeout: 15000 }
          );

        const layer = page.getByTestId('map-tiles');
        await setMedia(page, 'map-tiles', NOT_AT_2);
        await expect(layer).toHaveAttribute('disabled', '');
        await expectMap(blank).toBe(0);
        await setMedia(page, 'map-tiles', MATCHES_AT_2);
        await expect(layer).not.toHaveAttribute('disabled');
        await expectMap(drawn).toBe(0);
        expect(errors).toEqual([]);
      });

      test("A layer whose media query doesn't match when it is added draws its content once it matches", async ({
        page
      }) => {
        await page.locator(VIEWER).evaluate((v, html) => {
          const t = document.createElement('template');
          t.innerHTML = html;
          v.appendChild(t.content.firstElementChild);
        }, square(projection, NOT_AT_2));
        const layer = page.getByTestId('square');
        await expect(layer).toHaveAttribute('disabled', '');
        // As when a user zooms into a layer's range some time later: MapML.js
        // features gave up waiting for their layer after 5s, and never drew.
        await page.waitForTimeout(6000);
        await setMedia(page, 'square', MATCHES_AT_2);
        await expect(layer).not.toHaveAttribute('disabled');
        await expect
          .poll(
            async () =>
              (
                await pixelsOfColour(
                  page,
                  await mapPixels(page, VIEWER, SIZE),
                  BLUE,
                  SAME
                )
              ).length,
            { timeout: 15000 }
          )
          .toBeGreaterThan(0);
      });
    }
  );
}
