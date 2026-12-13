// The scenarios of mapml-viewer/mapml-viewer.test.js (<mapml-viewer>) and
// web-map/map.test.js (<map is="web-map">), which upstream (MapML.js
// test/e2e/mapml-viewer/mapml-viewer.test.js and test/e2e/web-map/map.test.js)
// duplicated, web-map's with fewer tests. Each spec gives its fixtures and
// what MapML.js does on them; the tests are the same.
//
// Upstream ran in one persistent context where each test went on from the
// state the previous one left (the map's position, its controlslist, the
// layers pasted so far), slept after loading and moving, compared the extent
// exactly, read the attribution control through the private _map, found
// controls by Leaflet's control markup and menu items by position, and
// pasted from <textarea>s through the system clipboard. Those that read
// Leaflet internals (the attribution, Toggle Controls leaving controlslist's
// controls hidden, the search control's place among the controls) and
// zoomToExtent, filed under them, were quarantined as Leaflet-only.
//
// Here each test loads its own page (D4), in CBMTILE on upstream's fixture
// and again in OSMTILE on a counterpart (D3), and waits for moves on
// map-moveend. The extent is checked as in core/mapElement.test.js, to within
// a pixel at the map's zoom, and gcrs in OSMTILE only. zoomToExtent is
// checked against what MapML.js does (Leaflet's fitBounds): the zoom exactly,
// the centre to within a pixel. Controls are the contract's testids, judged
// by visibility, and Toggle Controls is the map menu's toggle-controls item.
// The search control's place is judged by where it is drawn: below zoom,
// above reload, in their column. Pasted text is written to the clipboard
// directly; upstream's https://example.com is answered by the test with an
// HTML page, so the test doesn't depend on the network. Upstream only
// counted layers, which a URL wrongly taken for a MapML document passes for
// a moment (its layer is added, fails to load and is removed), so each paste
// is judged by the layer it adds, once that is ready: a MapML URL's `src`, or
// GeoJSON's <map-feature>s. An invalid paste is left to settle for a second,
// as upstream did, and adds nothing; a valid paste after it still adds its
// layer.
//
// Added: a link whose JSON content-type has a parameter (charset), without
// a .json extension; zoomToExtent in OSMTILE stays within the layers' zoom
// range; the search control is hidden by default; Space scrolls the page
// when the map doesn't have focus, so its test can't pass because the page
// can't scroll. For web-map, every test of mapml-viewer's that its upstream
// lacked (the attribution, the extent, the zoom, reload, fullscreen and
// layer controls).
//
// Added in port tests batch 10 (from MapML-OpenLayers test/attribution.test.js
// and MapML-MapLibre tests/attribution.spec.ts, tests/smoke.spec.ts,
// tests/view-attrs-reflect.spec.ts and tests/web-map.spec.ts): the
// attribution starts collapsed and, opened, credits the Maps for HTML
// Community Group, with its logo, before the layers' licenses, in order
// (CONTRACT.md "Attribution"); the viewer's projection and layers; the
// author's lat, lon and zoom kept until the map moves, and the attributes
// written once it has; the viewer's MapML children not displayed.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../../helpers/capabilities.js';
import { expectControls, VIEWERS } from '../../../helpers/viewer.js';

// The attribution control's label, the locale's btnAttribution.
const ATTRIBUTION = 'Map data attribution';

// What upstream pasted, from its <textarea>s, and the layer each adds: a
// MapML URL is its `src`; GeoJSON (each of these has one feature) becomes
// inline <map-feature>s.
const PASTES = {
  geojson: {
    text: '{"type": "FeatureCollection","features": [{"type": "Feature","properties": {},"geometry": {"coordinates": [29.93926429273742,26.465501185936787],"type": "Point"}}]}',
    name: 'Paste geojson Layer to map using ctrl+v',
    layer: { src: null, features: 1 }
  },
  link: {
    text: 'http://localhost:30001/data/query/DouglasFir',
    name: 'Paste Link to map using ctrl+v',
    layer: { src: 'http://localhost:30001/data/query/DouglasFir', features: 0 }
  },
  geojsonContentType: {
    text: 'http://localhost:30001/data/query/geojsonFeature',
    name: 'Paste links with GeoJSON content-type to map using ctrl+v',
    layer: { src: null, features: 1 }
  },
  jsonContentType: {
    text: 'http://localhost:30001/data/query/geojsonPoint',
    name: 'Paste links with JSON content-type to map using ctrl+v',
    layer: { src: null, features: 1 }
  },
  jsonContentTypeCharset: {
    text: 'http://localhost:30001/data/query/geojsonPointCharset',
    name: 'Paste links with JSON content-type and charset to map using ctrl+v',
    layer: { src: null, features: 1 }
  },
  geojsonExt: {
    text: 'http://localhost:30001/data/query/geojsonFeature.geojson',
    name: 'Paste links with GeoJSON extension to map using ctrl+v',
    layer: { src: null, features: 1 }
  },
  jsonExt: {
    text: 'http://localhost:30001/data/query/geojsonPoint.json',
    name: 'Paste links with JSON extension to map using ctrl+v',
    layer: { src: null, features: 1 }
  }
};
const INVALID = {
  text: {
    text: 'asdasdasdadsasd',
    name: 'Paste Invalid text to map using ctrl+v'
  },
  link: {
    text: 'https://example.com',
    name: 'Paste Invalid link to map using ctrl+v'
  }
};

const MENU =
  '.mapml-contextmenu:not(.mapml-layer-menu):not(.mapml-extent-menu):not(#mapml-copy-submenu)';

/**
 * `viewerKind`: 'mapml-viewer' or 'web-map'. `projections`: per projection,
 * the fixture (`file`); the zoom range of its layer (`zooms`); one pixel at
 * zoom 0 in metres (`zero`); where the map starts (`start`) and where
 * `zoomTo(...moved.to)` takes it (`moved`), as its zoom, one pixel there in
 * metres (and in degrees, at the extent's top-left longitude and latitude),
 * and the top-left of its extent in pcrs, gcrs, and tilematrix and tcrs at
 * zoom 0; and zoomToExtent's boxes (`fits`), with where MapML.js takes the
 * map for each: its zoom, one pixel there in metres, and its centre.
 */
export default function mapmlViewer(viewerKind, PROJECTIONS) {
  const viewer = (page) => page.locator(VIEWERS[viewerKind].selector);
  const control = (page, testid) => viewer(page).getByTestId(testid);

  // Load the page and wait for its layer.
  async function open(page, file) {
    await page.goto(file, { waitUntil: 'networkidle' });
    await page.waitForLoadState('load');
    await viewer(page).evaluate((v) => v.whenLayersReady());
  }

  // Run `action` and wait for the map to come to rest at `zoom`.
  async function moved(page, action, zoom) {
    await viewer(page).evaluate((v, zoom) => {
      window.moved = new Promise((resolve) => {
        const done = () => {
          if (+v.zoom !== zoom) return;
          v.removeEventListener('map-moveend', done);
          resolve();
        };
        v.addEventListener('map-moveend', done);
      });
    }, zoom);
    await action();
    await page.evaluate(() => window.moved);
  }

  // The map's extent is `projection`'s, with its layer's zoom range, and its
  // top-left is `expected`'s to within a pixel in each coordinate system it
  // gives.
  async function expectExtent(page, projection, expected) {
    const { zooms, zero } = PROJECTIONS[projection];
    const extent = await viewer(page).evaluate((v) => ({
      zoom: +v.zoom,
      projection: v.extent.projection,
      zooms: v.extent.zoom,
      topLeft: v.extent.topLeft
    }));
    expect(extent.zoom).toBe(expected.zoom);
    expect(extent.projection).toBe(projection);
    expect(extent.zooms).toEqual(zooms);
    // one pixel at the map's zoom, in each coordinate system
    const tcrsPixel = expected.pixel / zero;
    const tolerance = {
      pcrs: { horizontal: expected.pixel, vertical: expected.pixel },
      gcrs: expected.degrees,
      tilematrix: { horizontal: tcrsPixel / 256, vertical: tcrsPixel / 256 },
      tcrs: { horizontal: tcrsPixel, vertical: tcrsPixel }
    };
    for (const cs of Object.keys(tolerance)) {
      if (!expected[cs]) continue;
      let actual = extent.topLeft[cs];
      // tilematrix and tcrs are given for every zoom: upstream checked zoom 0
      if (Array.isArray(actual)) actual = actual[0];
      for (const axis of ['horizontal', 'vertical']) {
        expect(
          Math.abs(actual[axis] - expected[cs][axis]),
          `${cs} ${axis} ${actual[axis]}`
        ).toBeLessThanOrEqual(tolerance[cs][axis]);
      }
    }
  }

  // The map is centred on `lat`, `lon` to within `pixel` metres (a degree of
  // latitude is 111 km, one of longitude that times the cosine of the
  // latitude), at `zoom`. The properties are the attributes, which the move
  // wrote.
  async function expectCentre(page, { zoom, pixel, lat, lon }) {
    const at = await viewer(page).evaluate((v) => ({
      zoom: +v.zoom,
      lat: +v.lat,
      lon: +v.lon,
      attributes: [+v.getAttribute('lat'), +v.getAttribute('lon')]
    }));
    expect(at.zoom).toBe(zoom);
    expect(at.attributes).toEqual([at.lat, at.lon]);
    const degree = 111320;
    expect(Math.abs(at.lat - lat), `lat ${at.lat}`).toBeLessThanOrEqual(
      pixel / degree
    );
    expect(Math.abs(at.lon - lon), `lon ${at.lon}`).toBeLessThanOrEqual(
      pixel / (degree * Math.cos((lat * Math.PI) / 180))
    );
  }

  const setControlsList = (page, value) =>
    viewer(page).evaluate((v, value) => {
      if (value === null) v.removeAttribute('controlslist');
      else v.setAttribute('controlslist', value);
    }, value);

  // Choose the map menu's Toggle Controls with the mouse.
  async function toggleControls(page) {
    await viewer(page).click({ button: 'right' });
    await viewer(page).locator(`${MENU} [data-id="toggle-controls"]`).click();
    await expect(viewer(page).locator(MENU)).toBeHidden();
  }

  const layerCount = (page) => viewer(page).evaluate((v) => v.layers.length);

  // A paste added one layer, `expected`, which loads: a URL taken for a MapML
  // document that isn't one is added, fails to load and is removed again, so
  // counting layers alone isn't enough.
  async function expectPasted(page, expected) {
    // pasting is asynchronous
    await expect.poll(() => layerCount(page)).toBe(2);
    const pasted = await viewer(page).evaluate(async (v) => {
      const layer = v.layers[v.layers.length - 1];
      await layer.whenReady();
      return {
        src: layer.getAttribute('src'),
        features: layer.querySelectorAll('map-feature').length
      };
    });
    expect(pasted).toEqual(expected);
  }

  // Paste `text` with Ctrl+V while the map has focus, as upstream did after
  // copying it from a <textarea>.
  async function pasteWithCtrlV(page, text) {
    await page.evaluate((text) => navigator.clipboard.writeText(text), text);
    await viewer(page).click();
    await page.keyboard.press('Control+v');
  }

  // Upstream's https://example.com, answered with an HTML page that a fetch
  // from the test page may read.
  async function routeExample(page) {
    await page.route('https://example.com/', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: '<!DOCTYPE html><title>Example Domain</title><p>Not a map.</p>'
      })
    );
  }

  for (const [projection, p] of Object.entries(PROJECTIONS)) {
    test.describe(
      `Playwright ${viewerKind} Element Tests (${projection})`,
      { tag: [`@${projection}`, `@${viewerKind}`] },
      () => {
        requires(test, projection, ...viewerNeeds(viewerKind));
        test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

        test.beforeEach(async ({ page }) => {
          await open(page, p.file);
        });

        test("Ensure attribution control has role='group' aria-label='Map data attribution'", async ({
          page
        }) => {
          const attribution = control(page, 'attribution-control');
          await expect(attribution).toHaveAttribute('role', 'group');
          await expect(attribution).toHaveAttribute('aria-label', ATTRIBUTION);
        });

        test('Ensure attribution summary has a localized title tooltip', async ({
          page
        }) => {
          // the control's disclosure toggle
          const toggle = control(page, 'attribution-control').getByLabel(
            ATTRIBUTION,
            { exact: true }
          );
          await expect(toggle).toHaveAttribute('title', ATTRIBUTION);
          await expect(toggle).toHaveAttribute('aria-label', ATTRIBUTION);
        });

        test('Initial map element extent', async ({ page }) => {
          await expectExtent(page, projection, p.start);
          // each fixture has one layer
          expect(
            await viewer(page).evaluate((v) => [v.projection, v.layers.length])
          ).toEqual([projection, 1]);
        });

        // From MapML-MapLibre tests/view-attrs-reflect.spec.ts (port tests,
        // batch 10): as in MapML.js, the map writes its centre and zoom only
        // once it moves, so the author's stay as written.
        test('The lat, lon and zoom attributes are kept as written on load', async ({
          page
        }) => {
          const ATTRIBUTES = ['lat', 'lon', 'zoom'];
          const written = await page.evaluate(
            async ({ selector, ATTRIBUTES }) => {
              const html = await (await fetch(location.href)).text();
              const doc = new DOMParser().parseFromString(html, 'text/html');
              const v = doc.querySelector(selector);
              return ATTRIBUTES.map((a) => v.getAttribute(a));
            },
            { selector: VIEWERS[viewerKind].selector, ATTRIBUTES }
          );
          expect(
            await viewer(page).evaluate(
              (v, ATTRIBUTES) => ATTRIBUTES.map((a) => v.getAttribute(a)),
              ATTRIBUTES
            )
          ).toEqual(written);
        });

        // From MapML-MapLibre tests/web-map.spec.ts (port tests, batch 10):
        // the viewer's MapML children are content, not drawn as page
        // elements (MapML.js hides a web-map's with CSS). Children with text,
        // which would otherwise show.
        test("The viewer's MapML children aren't displayed", async ({
          page
        }) => {
          await viewer(page).evaluate((v) => {
            v.insertAdjacentHTML(
              'beforeend',
              `<map-caption>A caption</map-caption>
              <map-layer label="Text" checked>
                <map-feature>
                  <map-properties><p>Some properties</p></map-properties>
                  <map-geometry><map-point><map-coordinates>-75 45</map-coordinates></map-point></map-geometry>
                </map-feature>
              </map-layer>`
            );
          });
          await expect(viewer(page).getByText('A caption')).toBeHidden();
          await expect(viewer(page).getByText('Some properties')).toBeHidden();
          await expect(viewer(page).locator(':scope > map-layer')).toHaveCount(
            2
          );
          for (const layer of await viewer(page)
            .locator(':scope > map-layer')
            .all()) {
            await expect(layer).toBeHidden();
          }
        });

        // From MapML-OpenLayers test/attribution.test.js and MapML-MapLibre
        // tests/attribution.spec.ts and tests/smoke.spec.ts (port tests,
        // batch 10); CONTRACT.md "Attribution".
        test('The attribution starts collapsed and credits the Community Group before the licenses', async ({
          page
        }) => {
          const LICENSES = ['one', 'two'].map((name) => ({
            name,
            href: `https://example.com/${name}/license`
          }));
          await viewer(page).evaluate(async (v, LICENSES) => {
            const layers = LICENSES.map(({ name, href }) => {
              const l = document.createElement('map-layer');
              l.setAttribute('label', name);
              l.setAttribute('checked', '');
              l.innerHTML = `<map-link rel="license" href="${href}" title="Layer ${name}"></map-link>`;
              v.appendChild(l);
              return l;
            });
            await Promise.all(layers.map((l) => l.whenReady()));
          }, LICENSES);
          const attribution = control(page, 'attribution-control');
          const group = attribution.getByRole('link', {
            name: 'Maps for HTML Community Group',
            includeHidden: true
          });
          const logo = attribution.getByAltText(
            'W3C Community and Business Groups logo'
          );
          // collapsed: its contents are there but not shown
          await expect(group).toHaveCount(1);
          await expect(group).toBeHidden();
          await expect(logo).toBeHidden();

          await attribution.getByLabel(ATTRIBUTION, { exact: true }).click();
          await expect(group).toBeVisible();
          await expect(group).toHaveAttribute(
            'href',
            'https://www.w3.org/community/maps4html/'
          );
          await expect(logo).toBeVisible();
          expect(await logo.evaluate((img) => img.naturalWidth)).toBeGreaterThan(
            0
          );
          // the Community Group, then the licenses, in document order
          await expect(
            attribution.getByRole('link', { name: 'Layer two' })
          ).toBeVisible();
          const hrefs = await attribution
            .locator('a')
            .evaluateAll((links) => links.map((a) => a.href));
          const at = (href) => hrefs.indexOf(href);
          expect(at('https://www.w3.org/community/maps4html/')).toBeGreaterThan(
            -1
          );
          expect(at(LICENSES[0].href)).toBeGreaterThan(
            at('https://www.w3.org/community/maps4html/')
          );
          expect(at(LICENSES[1].href)).toBeGreaterThan(at(LICENSES[0].href));
        });

        // From MapML-MapLibre tests/extent-derivation.spec.ts (port tests,
        // batch 9): the viewer's extent's zoom range is its layers'.
        test("The map's extent's zoom range spans its layers'", async ({
          page
        }) => {
          await viewer(page).evaluate(async (v, projection) => {
            for (const l of [...v.layers]) l.remove();
            for (const [min, max] of [
              [2, 5],
              [4, 9]
            ]) {
              const l = document.createElement('map-layer');
              l.setAttribute('checked', '');
              l.innerHTML = `<map-meta name="projection" content="${projection}"></map-meta>
                <map-meta name="zoom" content="min=${min},max=${max}"></map-meta>`;
              v.appendChild(l);
              await l.whenReady();
            }
          }, projection);
          await expect
            .poll(() => viewer(page).evaluate((v) => v.extent.zoom))
            .toEqual(expect.objectContaining({ minZoom: 2, maxZoom: 9 }));
        });

        test("Panned and zoomed initial map's extent", async ({ page }) => {
          await moved(
            page,
            () => viewer(page).evaluate((v, to) => v.zoomTo(...to), p.moved.to),
            p.moved.zoom
          );
          await expectExtent(page, projection, p.moved);
        });

        for (const fit of p.fits) {
          test(`zoomToExtent fits the map to the given bounds (${fit.bbox})`, async ({
            page
          }) => {
            // the map moves even where the zoom stays (OSMTILE's first box)
            await moved(
              page,
              () =>
                viewer(page).evaluate(
                  (v, bbox) => v.zoomToExtent(...bbox),
                  fit.bbox
                ),
              fit.zoom
            );
            await expectCentre(page, fit);
          });

          test(`zoomToExtent right after whenLayersReady() keeps to the layers' zoom range (${fit.bbox})`, async ({
            page
          }) => {
            // A page's script waits for the layers and fits the map, as soon
            // as it loads. MapML.js's waits poll every 200ms, each on its own
            // timer, so whether the page's ended before the map had its
            // layers' zoom range depended on when it asked: these delays
            // cover one period.
            await page.addInitScript(
              ({ name, selector, bbox }) => {
                const delay = new URLSearchParams(location.search).get('delay');
                if (delay === null) return;
                addEventListener('DOMContentLoaded', async () => {
                  await customElements.whenDefined(name);
                  const v = document.querySelector(selector);
                  await new Promise((r) => setTimeout(r, +delay));
                  await v.whenLayersReady();
                  v.addEventListener('map-moveend', () => {
                    window.lastMove = performance.now();
                  });
                  v.zoomToExtent(...bbox);
                });
              },
              {
                name: viewerKind,
                selector: VIEWERS[viewerKind].selector,
                bbox: fit.bbox
              }
            );
            const zooms = [];
            for (let delay = 0; delay < 200; delay += 20) {
              await page.goto(`${p.file}?delay=${delay}`, {
                waitUntil: 'networkidle'
              });
              // where the map comes to rest: in MapML.js, AnnounceMovement
              // took a map zoomed past its layers back where it was
              await page.waitForFunction(
                () => performance.now() - window.lastMove > 1000
              );
              const zoom = await viewer(page).evaluate((v) => v.zoom);
              zooms.push(`after ${delay}ms: ${zoom}`);
            }
            expect(zooms).toEqual(
              zooms.map((z) => z.replace(/\d+$/, fit.zoom))
            );
          });
        }

        test.describe('Attributes Tests', () => {
          const TRIO = {
            nozoom: 'zoom',
            noreload: 'reload',
            nofullscreen: 'fullscreen'
          };
          for (const [option, name] of Object.entries(TRIO)) {
            // the other two stay
            const expected = Object.fromEntries(
              Object.values(TRIO).map((n) => [
                n,
                n === name ? 'hidden' : 'shown'
              ])
            );
            test.describe(`Controls List ${option} Attribute Tests`, () => {
              test(`${option} removes controls`, async ({ page }) => {
                await expectControls(page, {
                  zoom: 'shown',
                  reload: 'shown',
                  fullscreen: 'shown'
                });
                await setControlsList(page, option);
                await expectControls(page, expected);
              });

              test("Toggle controls, controls aren't re-enabled", async ({
                page
              }) => {
                await setControlsList(page, option);
                await toggleControls(page);
                await expectControls(page, {
                  zoom: 'hidden',
                  reload: 'hidden',
                  fullscreen: 'hidden'
                });
                await toggleControls(page);
                await expectControls(page, expected);
              });
            });
          }

          test.describe('Controls List nolayer Attribute Tests', () => {
            test('controlslist=nolayer removes layer control', async ({
              page
            }) => {
              await expectControls(page, { layer: 'shown' });
              await setControlsList(page, 'nolayer');
              await expectControls(page, { layer: 'hidden' });

              await toggleControls(page);
              await toggleControls(page);
              await expectControls(page, { zoom: 'shown', layer: 'hidden' });
            });
          });

          test.describe('Controls List search Attribute Tests', () => {
            test('controlslist=search shows search control', async ({
              page
            }) => {
              await expectControls(page, { search: 'hidden' });
              await setControlsList(page, 'search');
              await expectControls(page, { search: 'shown' });
            });

            test('search control hidden when controlslist does not contain search', async ({
              page
            }) => {
              await setControlsList(page, 'search');
              await expectControls(page, { search: 'shown' });
              await setControlsList(page, 'noreload');
              await expectControls(page, {
                search: 'hidden',
                reload: 'hidden'
              });
            });

            test('search control persists after toggling controls', async ({
              page
            }) => {
              await setControlsList(page, 'search');
              await toggleControls(page);
              await expectControls(page, { search: 'hidden' });
              await toggleControls(page);
              await expectControls(page, { search: 'shown' });
            });

            test('controlsList property reflects search token', async ({
              page
            }) => {
              await setControlsList(page, 'search');
              expect(
                await viewer(page).evaluate((v) =>
                  v.controlsList.contains('search')
                )
              ).toBe(true);
            });

            test('search control inserted between zoom and reload when controlslist="search" is added at runtime', async ({
              page
            }) => {
              // Upstream's regression: the search control, created when
              // controlslist="search" was first seen, went to the end of the
              // top-left corner (after fullscreen).
              await setControlsList(page, 'search');
              await expectControls(page, {
                zoom: 'shown',
                search: 'shown',
                reload: 'shown'
              });
              const box = async (testid) =>
                await control(page, testid).boundingBox();
              const zoom = await box('zoom-control');
              const search = await box('search-control');
              const reload = await box('reload-control');
              // one column, top to bottom: zoom, search, reload
              expect(search.y).toBeGreaterThanOrEqual(zoom.y + zoom.height);
              expect(search.y + search.height).toBeLessThanOrEqual(reload.y);
              const centre = (b) => b.x + b.width / 2;
              expect(centre(search)).toBeGreaterThan(zoom.x);
              expect(centre(search)).toBeLessThan(zoom.x + zoom.width);
              expect(centre(search)).toBeGreaterThan(reload.x);
              expect(centre(search)).toBeLessThan(reload.x + reload.width);
            });
          });
        });

        for (const { text, name, layer } of Object.values(PASTES)) {
          test(name, async ({ page }) => {
            await pasteWithCtrlV(page, text);
            await expectPasted(page, layer);
          });
        }

        for (const { text, name } of Object.values(INVALID)) {
          test(name, async ({ page }) => {
            await routeExample(page);
            await pasteWithCtrlV(page, text);
            // Nothing is added. Allow the paste to settle, as upstream did: a
            // link that isn't MapML is added, fails to load and is removed.
            await page.waitForTimeout(1000);
            await expect.poll(() => layerCount(page)).toBe(1);
            // and a valid paste after it still adds its layer, and only that
            await pasteWithCtrlV(page, PASTES.geojson.text);
            await expectPasted(page, PASTES.geojson.layer);
          });
        }

        test('Press spacebar when focus is on map', async ({ page }) => {
          // the page scrolls (the OSMTILE fixture fits the window)
          await page.evaluate(() => {
            const spacer = document.createElement('div');
            spacer.style.height = '3000px';
            document.body.appendChild(spacer);
          });
          const scrollY = () => page.evaluate(() => window.scrollY);
          await viewer(page).click();
          await page.keyboard.press('Space');
          // key scrolling is animated
          await page.waitForTimeout(300);
          expect(await scrollY()).toBe(0);

          // while the map doesn't have focus, Space scrolls the page
          await page.evaluate(() => document.activeElement?.blur());
          await page.keyboard.press('Space');
          await expect.poll(scrollY).toBeGreaterThan(0);
        });
      }
    );
  }
}
