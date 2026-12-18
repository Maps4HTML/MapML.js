// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-extent/map-extent-api.test.js.
//
// The <map-extent> methods: zoomTo(), getMapEl(), getLayerEl() and
// getMeta(), for an inline extent and for one in a <map-layer src>'s shadow
// root (remote-layer.mapml).
//
// zoomTo() centres the map on the extent at the deepest zoom that shows all
// of it, even when that is below the extent's own zoom range: ext1 fits only
// at the starting zoom, under its minimum, so the map just moves. Upstream
// compared the map's extent to the metre; the implementations agree on the
// view to within a pixel (MapML.js and MapML-MapLibre round the map's top
// left to a whole pixel, MapML-OpenLayers doesn't), so extents are compared
// to within one.
//
// Upstream's tests built on each other's page and only tried getMapEl() in
// a <map is="web-map">; here each test loads its own page (D4), every test
// runs in both viewers, and in CBMTILE on upstream's fixtures and in OSMTILE
// on counterparts (D3). The getMeta() cases of MapML-MapLibre's
// tests/map-extent-api.spec.ts (unknown and mixed-case names, a remote
// extent falling back to its layer's <map-head>) are added.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../../helpers/capabilities.js';

const PROJECTIONS = {
  CBMTILE: {
    files: {
      'mapml-viewer': 'map-extent-api.html',
      'web-map': 'map-extent-api-web-map.html'
    },
    remote: 'remote-layer.mapml',
    // metres per pixel at the map's zoom, before and after zoomTo()
    pixel: 38364.660062653464,
    before: {
      zoom: 0,
      xmin: -9373489,
      ymin: -11714997,
      xmax: 9808841,
      ymax: 11303798
    },
    after: {
      zoom: 0,
      xmin: -10716252,
      ymin: -7763437,
      xmax: 8466077,
      ymax: 15255358
    }
  },
  OSMTILE: {
    files: {
      'mapml-viewer': 'map-extent-apiOSMTILE.html',
      'web-map': 'map-extent-api-web-mapOSMTILE.html'
    },
    remote: 'remote-layerOSMTILE.mapml',
    pixel: 39135.75848201024,
    before: {
      zoom: 2,
      xmin: -20037508,
      ymin: -5792092,
      xmax: -469629,
      ymax: 17689362
    },
    after: {
      zoom: 2,
      xmin: -17298005,
      ymin: -6731350,
      xmax: 2269873,
      ymax: 16750104
    }
  }
};

// The map's zoom and extent as a pcrs box.
const mapView = (viewer) =>
  viewer.evaluate((map) => ({
    zoom: +map.zoom,
    xmin: map.extent.topLeft.pcrs.horizontal,
    ymin: map.extent.bottomRight.pcrs.vertical,
    xmax: map.extent.bottomRight.pcrs.horizontal,
    ymax: map.extent.topLeft.pcrs.vertical
  }));

const expectView = (received, expected, pixel) => {
  expect(received.zoom).toBe(expected.zoom);
  for (const edge of ['xmin', 'ymin', 'xmax', 'ymax']) {
    expect(
      Math.abs(received[edge] - expected[edge]),
      `${edge}: ${received[edge]}, expected ${expected[edge]}`
    ).toBeLessThanOrEqual(pixel);
  }
};

// Append a <map-layer src> to the viewer and wait for its content, which is
// then in the layer's shadow root.
const addRemoteLayer = (viewer, src) =>
  viewer.evaluate(async (map, src) => {
    map.insertAdjacentHTML(
      'beforeend',
      `<map-layer data-testid="remote-layer" src="${src}" checked></map-layer>`
    );
    await map.querySelector('[data-testid=remote-layer]').whenReady();
  }, src);

for (const [projection, config] of Object.entries(PROJECTIONS)) {
  for (const [viewerName, file] of Object.entries(config.files)) {
    test.describe(
      `map-extent API tests (${projection}, ${viewerName})`,
      { tag: [`@${projection}`, `@${viewerName}`] },
      () => {
        requires(test, projection, ...viewerNeeds(viewerName));

        let viewer;
        test.beforeEach(async ({ page }) => {
          await page.goto(file, { waitUntil: 'networkidle' });
          await page.waitForLoadState('load');
          viewer = page.getByTestId('firstmap');
          await viewer.evaluate((map) => map.whenLayersReady());
        });

        test('map-extent.zoomTo() works', async ({ page }) => {
          expectView(await mapView(viewer), config.before, config.pixel);

          await page.getByTestId('ext1').evaluate((me) => me.zoomTo());
          await expect
            .poll(() => viewer.evaluate((map) => +map.zoom))
            .toBe(config.after.zoom);
          expectView(await mapView(viewer), config.after, config.pixel);
        });

        // From MapML-MapLibre tests/extent-derivation.spec.ts (port tests,
        // batch 9): ext1's inputs give it a box, so its layer's extent
        // <map-meta> doesn't move it.
        test("map-extent.zoomTo() goes to its own box, not its layer's extent map-meta", async ({
          page
        }) => {
          const ext1 = page.getByTestId('ext1');
          const before = await ext1.evaluate((me) => me.extent);
          await page
            .getByTestId('cbmt1')
            .evaluate((l) =>
              l.insertAdjacentHTML(
                'afterbegin',
                '<map-meta name="extent" content="top-left-longitude=-20,top-left-latitude=70,bottom-right-longitude=-10,bottom-right-latitude=60"></map-meta>'
              )
            );
          expect(await ext1.evaluate((me) => me.extent)).toEqual(before);
          await ext1.evaluate((me) => me.zoomTo());
          await expect
            .poll(() => viewer.evaluate((map) => +map.zoom))
            .toBe(config.after.zoom);
          expectView(await mapView(viewer), config.after, config.pixel);
        });

        // From MapML-MapLibre tests/layer-context-menu.spec.ts (port tests,
        // batch 9): an extent whose location inputs have no min and max
        // takes its box from its layer's extent <map-meta> (MapML.js
        // map-link.getFallbackBounds), and its zoomTo() and its menu's Zoom
        // To go there.
        test("an extent whose inputs have no bounds takes its layer's extent map-meta", async ({
          page
        }) => {
          const META =
            '<map-meta name="extent" content="top-left-longitude=-80,top-left-latitude=50,bottom-right-longitude=-70,bottom-right-latitude=40"></map-meta>';
          await viewer.evaluate(
            async (v, { projection, META }) => {
              const add = async (testid, html) => {
                const l = document.createElement('map-layer');
                l.setAttribute('data-testid', testid);
                l.setAttribute('label', testid);
                l.setAttribute('checked', '');
                l.innerHTML = `<map-meta name="projection" content="${projection}"></map-meta>${META}${html}`;
                v.appendChild(l);
                await l.whenReady();
              };
              // the box the meta alone gives a layer
              await add('meta-only', '');
              await add(
                'meta-box',
                `<map-extent data-testid="unbounded" label="Unbounded" units="${projection}" checked>
                  <map-input name="z" type="zoom" min="0" max="10" value="10"></map-input>
                  <map-input name="x" type="location" axis="column" units="tilematrix"></map-input>
                  <map-input name="y" type="location" axis="row" units="tilematrix"></map-input>
                  <map-link rel="query" tref="query?z={z}&amp;x={x}&amp;y={y}"></map-link>
                </map-extent>`
              );
            },
            { projection, META }
          );
          const box = (el) =>
            el.evaluate(({ extent: e }) => [
              e.topLeft.pcrs.horizontal,
              e.bottomRight.pcrs.vertical,
              e.bottomRight.pcrs.horizontal,
              e.topLeft.pcrs.vertical
            ]);
          const expected = await box(page.getByTestId('meta-only'));
          let actual;
          await expect
            .poll(async () => {
              try {
                actual = await box(page.getByTestId('unbounded'));
                return true;
              } catch {
                return false;
              }
            })
            .toBe(true);
          for (const [i, value] of expected.entries()) {
            expect(actual[i]).toBeCloseTo(value, 0);
          }

          // zoomTo() shows the box, centred
          const start = await viewer.evaluate((v) => [+v.lat, +v.lon, +v.zoom]);
          const view = () =>
            viewer.evaluate((v) => ({
              lat: +v.lat,
              lon: +v.lon,
              zoom: +v.zoom
            }));
          await page.getByTestId('unbounded').evaluate((me) => me.zoomTo());
          await expect.poll(async () => (await view()).zoom).not.toBe(start[2]);
          const zoomed = await view();
          const { center, contains } = await viewer.evaluate((v, [x0, y0, x1, y1]) => {
            const { topLeft: tl, bottomRight: br } = v.extent;
            const res =
              (br.pcrs.horizontal - tl.pcrs.horizontal) /
              (br.tcrs[+v.zoom].horizontal - tl.tcrs[+v.zoom].horizontal);
            return {
              center: Math.max(
                Math.abs((tl.pcrs.horizontal + br.pcrs.horizontal) / 2 - (x0 + x1) / 2),
                Math.abs((tl.pcrs.vertical + br.pcrs.vertical) / 2 - (y0 + y1) / 2)
              ) / res,
              contains:
                tl.pcrs.horizontal <= x0 + res &&
                br.pcrs.vertical <= y0 + res &&
                br.pcrs.horizontal >= x1 - res &&
                tl.pcrs.vertical >= y1 - res
            };
          }, expected);
          // within a pixel or two of the box's centre
          expect(center).toBeLessThan(2);
          expect(contains).toBe(true);

          // the extent menu's Zoom To goes to the same view; back to the
          // start first, waiting for the move to end (MapML.js sets lat,
          // lon and zoom at once, and animates)
          await viewer.evaluate(
            (v, [lat, lon, zoom]) =>
              new Promise((resolve) => {
                v.addEventListener('map-moveend', resolve, { once: true });
                v.zoomTo(lat, lon, zoom);
              }),
            start
          );
          const layerControl = viewer.getByTestId('layer-control');
          await layerControl.hover();
          const group = layerControl.getByRole('group', {
            name: 'meta-box',
            exact: true
          });
          await group.getByRole('button', { expanded: false }).click();
          await group
            .getByRole('group', { name: 'Unbounded' })
            .getByRole('checkbox')
            .click({ button: 'right' });
          await page
            .locator('.mapml-extent-menu [data-id="zoom-to-extent"]')
            .click();
          await expect.poll(view).toEqual(zoomed);
        });

        test('map-extent.getMapEl() works', async ({ page }) => {
          expect(
            await viewer.evaluate(
              (map) => map.querySelector('[data-testid=ext1]').getMapEl() === map
            )
          ).toBe(true);

          // a remote extent is in its layer's shadow root
          await addRemoteLayer(viewer, config.remote);
          expect(
            await page
              .getByTestId('remote-map-extent')
              .evaluate(
                (me) =>
                  me.getMapEl() ===
                  document.querySelector('[data-testid=firstmap]')
              )
          ).toBe(true);
        });

        test('map-extent.getLayerEl() works', async ({ page }) => {
          expect(
            await page
              .getByTestId('cbmt1')
              .evaluate(
                (layer) =>
                  layer.querySelector('[data-testid=ext1]').getLayerEl() ===
                  layer
              )
          ).toBe(true);

          await addRemoteLayer(viewer, config.remote);
          expect(
            await page
              .getByTestId('remote-map-extent')
              .evaluate(
                (me) =>
                  me.getLayerEl() ===
                  document.querySelector('[data-testid=remote-layer]')
              )
          ).toBe(true);
        });

        test('map-extent.getMeta() works', async ({ page }) => {
          // The extent's own <map-meta>s come first, in document order, then
          // its layer's; <map-meta>s inside its <map-link> are never found:
          //    <map-layer data-testid="cbmt1" ...>
          //      <map-meta data-testid="meta-zoom-1" name="zoom" ...>
          //      <map-meta data-testid="meta-zoom-1-1" name="zoom" ...>
          //      <map-extent data-testid="ext1" ...>
          //        <map-meta data-testid="meta-zoom-2" name="zoom" ...>
          //        <map-meta data-testid="meta-zoom-2-1" name="zoom" ...>
          //        ...
          //        <map-link rel='tile' ...>
          //          <map-meta data-testid="meta-zoom-3" name="zoom" ...>
          //          <map-meta data-testid="meta-zoom-3-1" name="zoom" ...>
          const ext1 = page.getByTestId('ext1');
          const found = (name) =>
            ext1.evaluate(
              (me, name) => me.getMeta(name)?.getAttribute('data-testid'),
              name
            );
          const remove = (id) =>
            page.getByTestId(id).evaluate((meta) => meta.remove());

          // names are case-insensitive, and only extent, zoom and cs are
          // looked up
          expect(await found('ZoOm')).toEqual('meta-zoom-2');
          expect(
            await ext1.evaluate((me) => me.getMeta('projection') ?? 'none')
          ).toEqual('none');

          expect(await found('zoom')).toEqual('meta-zoom-2');
          await remove('meta-zoom-2');
          expect(await found('zoom')).toEqual('meta-zoom-2-1');
          await remove('meta-zoom-2-1');
          expect(await found('zoom')).toEqual('meta-zoom-1');
          await remove('meta-zoom-1');
          expect(await found('zoom')).toEqual('meta-zoom-1-1');
          await remove('meta-zoom-1-1');
          expect(await ext1.evaluate((me) => me.getMeta('zoom'))).toBeNull();
        });

        test("a remote map-extent.getMeta() falls back to its layer's <map-head>", async ({
          page
        }) => {
          await addRemoteLayer(viewer, config.remote);
          // Playwright's locators pierce the layer's open shadow root
          const remote = page.getByTestId('remote-map-extent');
          const found = () =>
            remote.evaluate(
              (me) => me.getMeta('zoom')?.getAttribute('data-testid') ?? null
            );
          const remove = (id) =>
            page.getByTestId(id).evaluate((meta) => meta.remove());

          expect(await found()).toEqual('remote-meta-zoom-2');
          await remove('remote-meta-zoom-2');
          expect(await found()).toEqual('remote-meta-zoom-1');
          await remove('remote-meta-zoom-1');
          expect(await found()).toBeNull();
        });
      }
    );
  }
}
