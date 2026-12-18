// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/mapFeature.test.js. Upstream ran each describe in one
// persistent context where each test started from the page, map position and
// focus the previous one left, read the map's zoom right after zoomTo() (only
// Leaflet moves synchronously), and judged popups, focus and visited links by
// Leaflet's panes, SVG <g>/<path>s and private _groupEl / _map (so five tests
// were quarantined). Here each test loads its own page (D4). The tests of the
// element's API and events run in both projections (D3): mapFeature.html and
// mapFeature1CBMTILE.html in CBMTILE, mapFeatureOSMTILE.html and
// mapFeature1.html in OSMTILE. The extents, zoomTo() and mapml2geojson() of
// upstream's CBMTILE features stay CBMTILE. Focus is read as the feature's
// focus stop and popups as .mapml-popup-content (CONTRACT.md, "Feature focus
// stops", "Feature popups", "Feature elements"). Remote tiles are not
// requested. Upstream's features fixtures are <map is="web-map">s; their
// tests run again on <mapml-viewer> counterparts (mapFeatureMapmlViewer*.html),
// since <map-feature> isn't the viewer element's own (D3).
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { VIEWERS } from '../../helpers/viewer.js';
import data from './mapFeature.data.js';

// GeoJSON coordinates are produced by proj4's inverse projection, whose
// transcendental math varies in the last ulp or two between browser/V8
// versions. Round every number to 9 decimal places (sub-millimetre for
// degrees) so the structure can still be compared with deep equality.
const roundCoordinates = (value) =>
  JSON.parse(
    JSON.stringify(value, (key, v) =>
      typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(9)) : v
    )
  );

// Per projection: the fixture of each describe, and the label of the layer
// the link feature's own link adds.
const PROJECTIONS = {
  CBMTILE: {
    features: {
      'web-map': 'mapFeature.html',
      'mapml-viewer': 'mapFeatureMapmlViewer.html'
    },
    events: 'mapFeature1CBMTILE.html',
    linkedLayer: 'Canada Base Map - Geometry'
  },
  OSMTILE: {
    features: {
      'web-map': 'mapFeatureOSMTILE.html',
      'mapml-viewer': 'mapFeatureMapmlViewerOSMTILE.html'
    },
    events: 'mapFeature1.html',
    linkedLayer: 'OpenStreetMap (test tiles, north-west)'
  }
};

async function open(page, file, selector) {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  const viewer = page.locator(selector);
  await viewer.evaluate((map) => map.whenLayersReady());
  return viewer;
}

const popups = (viewer) =>
  viewer.locator('.mapml-popup-content').filter({ visible: true });

// The accessible name of the feature focus stop that has focus, or null when
// focus is not on a stop.
const focusedStop = (page) =>
  page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    const role =
      el?.getAttribute('role') ?? (el?.tagName === 'BUTTON' ? 'button' : null);
    return role === 'button' || role === 'link'
      ? el.getAttribute('aria-label')
      : null;
  });

// Whether focus is on the map itself: inside the viewer, not on a stop.
const mapFocused = async (viewer) =>
  (await viewer.evaluate((map) => map.matches(':focus-within'))) &&
  (await focusedStop(viewer.page())) === null;

// Call zoomTo() on the feature matching `selector` and return the map's zoom
// once the map has moved (or, if it hasn't within 5s, as it is then).
const zoomToFeature = (viewer, selector) =>
  viewer.evaluate(
    (map, selector) =>
      new Promise((resolve) => {
        const done = () => resolve(+map.zoom);
        map.addEventListener('map-moveend', done, { once: true });
        setTimeout(done, 5000);
        map.querySelector(selector).zoomTo();
      }),
    selector
  );

// Two animation frames: long enough for a MutationObserver and a render.
const frames = (viewer) =>
  viewer.evaluate(async () => {
    for (let i = 0; i < 2; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  });

for (const [projection, config] of Object.entries(PROJECTIONS)) {
  for (const [is, file] of Object.entries(config.features)) {
    test.describe(
      `Playwright MapFeature Custom Element Tests (${projection}, ${is})`,
      { tag: [`@${projection}`, `@${is}`] },
      () => {
        requires(test, projection, ...viewerNeeds(is));
        let viewer;

        test.beforeEach(async ({ page }) => {
          viewer = await open(page, file, `body > ${VIEWERS[is].selector}`);
        });

        test('Shadowroot tests of <map-layer > with src attribute', async () => {
          let shadowAttached = await viewer.evaluate(
            (map) => map.layers[1].shadowRoot !== null
          );
          expect(shadowAttached).toEqual(true);

          // remove and then re-add <map-layer > element
          shadowAttached = await viewer.evaluate((map) => {
            let layer = map.layers[1];
            map.removeChild(layer);
            map.appendChild(layer);
            return layer.shadowRoot !== null;
          });
          expect(shadowAttached).toEqual(true);
        });

        test('MapFeature interactivity tests', async ({ page }) => {
          await expect(page.locator('map-feature.button')).toHaveCount(1);
          await expect(viewer.getByLabel("feature, role='button'")).toHaveCount(
            1
          );

          // change <map-feature> attributes
          await viewer.evaluate((map) =>
            map.querySelector('.button').setAttribute('zoom', '4')
          );
          expect(await zoomToFeature(viewer, '.button')).toEqual(4);

          // change <map-coordinates>: the extent follows, once the change has
          // been observed (upstream compared two objects with ===, which
          // always differ)
          const bottomRight = () =>
            viewer.evaluate(
              (map) => map.querySelector('.table').extent.bottomRight.pcrs
            );
          const before = await bottomRight();
          await viewer.evaluate((map) => {
            const coordinates = map.querySelector('.table map-coordinates');
            const values = coordinates.textContent
              .trim()
              .split(/\s+/)
              .map(Number);
            // move the feature's southern edge further south
            coordinates.textContent = values
              .map((v, i) =>
                i % 2 ? v + (map.projection === 'CBMTILE' ? 0.5 : -0.5) : v
              )
              .join(' ');
          });
          await expect
            .poll(async () => (await bottomRight()).vertical)
            .toBeLessThan(before.vertical);
          expect((await bottomRight()).horizontal).toBeCloseTo(
            before.horizontal,
            6
          );

          // remove <map-properties>: click() opens no popup
          await viewer.evaluate((map) =>
            map.querySelector('.button map-properties').remove()
          );
          await frames(viewer);
          await viewer.evaluate((map) => map.querySelector('.button').click());
          await frames(viewer);
          await expect(popups(viewer)).toHaveCount(0);
        });

        test('Default click method test', async () => {
          // <map-feature> with role="button" should have popup opened after click
          await viewer.evaluate((map) => map.querySelector('.button').click());
          await expect(popups(viewer)).toHaveCount(1);
          await expect(popups(viewer)).toContainText('Test');

          // (moved in from MapML-OpenLayers test/feature-interaction.test.js)
          // a second click() closes it, and a third opens it again
          await viewer.evaluate((map) => map.querySelector('.button').click());
          await expect(popups(viewer)).toHaveCount(0);
          await viewer.evaluate((map) => map.querySelector('.button').click());
          await expect(popups(viewer)).toHaveCount(1);

          // <map-feature> with role="link" follows its link, which adds a
          // layer. (MapML.js also follows the link of the feature's linked
          // point, as it simulates a click on every part of the feature, so it
          // adds two; upstream counted them. It then marks the parts visited,
          // which only the renderer shows.)
          await viewer.evaluate((map) => map.querySelector('.link').click());
          await expect
            .poll(() =>
              viewer.evaluate((map) => [...map.layers].map((l) => l.label))
            )
            .toContain(config.linkedLayer);
        });

        test('click() on a linked feature with <map-properties> opens no popup', async () => {
          // As MapML.js binds a popup only to a geometry without a link, a
          // linked feature's click() just follows the link (here, a zoom in at
          // the same place), even when the feature has properties.
          const zoom = await viewer.evaluate(async (map) => {
            const layer = document.createElement('map-layer');
            layer.setAttribute('label', 'Linked, with properties');
            layer.setAttribute('checked', '');
            layer.innerHTML = `<map-meta name="projection" content="${map.projection}"></map-meta>
            <map-meta name="cs" content="gcrs"></map-meta>
            <map-feature class="linked">
              <map-featurecaption>Linked, with properties</map-featurecaption>
              <map-properties><p>Properties</p></map-properties>
              <map-geometry>
                <map-a href="#${+map.zoom + 1},${map.lon},${map.lat}">
                  <map-point><map-coordinates>${map.lon} ${map.lat}</map-coordinates></map-point>
                </map-a>
              </map-geometry>
            </map-feature>`;
            map.appendChild(layer);
            await layer.whenReady();
            return +map.zoom;
          });
          await viewer.evaluate((map) => map.querySelector('.linked').click());
          await expect
            .poll(() => viewer.evaluate((map) => +map.zoom))
            .toBe(zoom + 1);
          await frames(viewer);
          await expect(popups(viewer)).toHaveCount(0);
        });

        test('Custom click method test', async () => {
          const isClicked = await viewer.evaluate((map) => {
            let mapFeature = map.querySelector('map-feature');
            // define custom click method
            mapFeature.onclick = function (e) {
              document
                .querySelector('map-feature')
                .classList.add('customClick');
            };
            mapFeature.click();
            return mapFeature.classList.contains('customClick');
          });
          expect(isClicked).toEqual(true);
        });

        test('Default focus method test', async ({ page }) => {
          // focus method test
          await viewer.evaluate((map) => map.querySelector('.button').focus());
          expect(await focusedStop(page)).toEqual("feature, role='button'");

          // focus state will be removed when users change focus to the other elements
          await viewer.evaluate((map) =>
            map.querySelectorAll('map-feature')[1].focus()
          );
          expect(await focusedStop(page)).toEqual(
            'feature with table properties'
          );
        });

        test('Default blur method test', async ({ page }) => {
          await viewer.evaluate((map) =>
            map.querySelector('map-feature').focus()
          );
          expect(await focusedStop(page)).toEqual("feature, role='button'");
          await viewer.evaluate((map) =>
            map.querySelector('map-feature').blur()
          );
          expect(await mapFocused(viewer)).toBe(true);
        });

        test('Custom focus method test', async () => {
          const isFocused = await viewer.evaluate((map) => {
            let mapFeature = map.querySelector('map-feature');
            // define custom focus method
            mapFeature.onfocus = function (e) {
              map.querySelector('map-feature').classList.add('customFocus');
            };
            mapFeature.focus();
            return mapFeature.classList.contains('customFocus');
          });
          expect(isFocused).toEqual(true);
        });

        test('Add event handler via HTML', async () => {
          const test = await viewer.evaluate((map) => {
            let mapFeature = map.querySelector('.event');
            mapFeature.setAttribute('onfocus', 'test_1()');
            mapFeature.focus();
            return mapFeature.classList.contains('test_1');
          });
          expect(test).toEqual(true);
        });

        test('Add event handler via Script', async () => {
          const test = await viewer.evaluate((map) => {
            let mapFeature = map.querySelector('.event');
            mapFeature.focus();
            mapFeature.blur();
            return (
              mapFeature.classList.contains('blur_property_test') &&
              mapFeature.classList.contains('blur_addEvtLsn_test')
            );
          });
          expect(test).toEqual(true);
        });
      }
    );
  }

  test.describe(
    `MapFeature Events (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);
      let viewer;

      test.beforeEach(async ({ page }) => {
        viewer = await open(page, config.events, 'mapml-viewer');
      });

      test('Custom Click event - stopPropagation', async ({ page }) => {
        // Click on polygon, at the map centre
        await viewer.click();
        // custom click property displaying on div
        await expect(page.locator('#property')).toHaveText('This is a Polygon');
        // expect no popup is binded
        await frames(viewer);
        await expect(popups(viewer)).toHaveCount(0);
      });

      test('click() method - stopPropagation', async ({ page }) => {
        // click() method on line feature
        await viewer.evaluate((map) => map.querySelector('#line').click());
        // custom click property displaying on div
        await expect(page.locator('#property')).toHaveText('This is a Line');
        // expect no popup is binded
        await frames(viewer);
        await expect(popups(viewer)).toHaveCount(0);
      });
    }
  );
}

// The extents, zoomTo() and GeoJSON of upstream's CBMTILE features.

// Upstream's expected GeoJSON recorded a MapML.js bug: Util.mapml2geojson
// unprojected every coordinate from the map's CRS as if it were pcrs,
// whatever the feature's cs, so its tilematrix and tcrs features came out a
// few metres from CBMTILE's origin (-95, 49), e.g. tilematrix 11 11 at zoom 2
// as [-94.99985, 49.0001] instead of [-45.04355, 57.93724]. mapFeature.data.js
// holds the coordinates transformed from their cs at the features' zoom
// (CONTRACT.md, "Feature elements"); MapML.js and MapML-OpenLayers were fixed
// in their `cross-port: port tests — quarantined bugs` commits.

for (const [is, file] of Object.entries(PROJECTIONS.CBMTILE.features)) {
  test.describe(
    `Playwright MapFeature Custom Element Tests: extent, zoomTo, mapml2geojson (CBMTILE, ${is})`,
    { tag: ['@CBMTILE', `@${is}`] },
    () => {
      requires(test, 'CBMTILE', ...viewerNeeds(is));
      let viewer;

      test.beforeEach(async ({ page }) => {
        viewer = await open(page, file, `body > ${VIEWERS[is].selector}`);
      });

      test('Get extent of <map-point> with zoom attribute = 2', async () => {
        const extent = await viewer.evaluate(
          (map) => map.querySelector('.point_1').extent
        );
        expect(extent).toEqual(data.pointExtentwithZoom);
      });

      test('Zoom to <map-point> with zoom attribute = 2', async () => {
        // start from elsewhere, so that zoomTo() has somewhere to go
        await viewer.evaluate(
          (map) =>
            new Promise((resolve) => {
              map.addEventListener('map-moveend', resolve, { once: true });
              map.zoomTo(45, -90, 4);
            })
        );
        expect(await zoomToFeature(viewer, '.point_1')).toEqual(2);
      });

      test('Get extent of <map-point> with no zoom attribute', async () => {
        const extent = await viewer.evaluate(
          (map) => map.querySelector('.point_2').extent
        );
        expect(extent).toEqual(data.pointExtentNoZoom);
      });

      test('Zoom to <map-point> with no zoom attribute', async () => {
        expect(await zoomToFeature(viewer, '.point_2')).toEqual(3);
      });

      test('Get geojson representation of <map-geometry> with single geometry', async () => {
        // options = {propertyFunction: null, transform: true} (default)
        let geojson = await viewer.evaluate((map) =>
          map.querySelector('map-feature').mapml2geojson()
        );
        expect(roundCoordinates(geojson)).toEqual(
          roundCoordinates(data.geojsonData.withDefOptions)
        );

        // options = {propertyFunction: null, transform: false}
        geojson = await viewer.evaluate((map) =>
          map.querySelector('map-feature').mapml2geojson({ transform: false })
        );
        expect(roundCoordinates(geojson)).toEqual(
          roundCoordinates(data.geojsonData.withNoTransform)
        );

        // options = {propertyFunction: function (properties) {...}, transform: true}
        geojson = await viewer.evaluate((map) => {
          return map.querySelector('.table').mapml2geojson({
            propertyFunction: function (properties) {
              let obj = {},
                count = 0;
              properties.querySelectorAll('th').forEach((th) => {
                obj[th.innerHTML] = [];
                properties.querySelectorAll('tr').forEach((tr) => {
                  let data = tr.querySelectorAll('td')[count]?.innerHTML;
                  if (data) {
                    obj[th.innerHTML].push(data);
                  }
                });
                count++;
              });
              return obj;
            }
          });
        });
        expect(roundCoordinates(geojson)).toEqual(
          roundCoordinates(data.geojsonData.withPropertyFunc)
        );
      });

      test('Get geojson representation of <map-geometry> with multiple geometries', async () => {
        // multiple geometries (<map-geometrycollection>)
        let geojson = await viewer.evaluate((map) =>
          map.querySelector('.link').mapml2geojson()
        );
        expect(roundCoordinates(geojson)).toEqual(
          roundCoordinates(data.geojsonData.withMultiGeo)
        );
      });
    }
  );
}
