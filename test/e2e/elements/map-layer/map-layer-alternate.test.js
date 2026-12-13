// New for all implementations (mapml-test docs/PLAN.md), port tests batch 8:
// projection negotiation, MapML.js `selectAlternateOrChangeProjection` "Path
// A" (layer.js): a <map-layer> whose content is in another projection than
// its map's, and which links a <map-link rel="alternate"> in the map's
// projection, follows that link. From MapML-OpenLayers
// test/alternate-projection.test.js and MapML-MapLibre
// tests/inline-alternate.spec.ts, remote-alternate.spec.ts and
// projection-alternate.spec.ts (core/linkTypes only checks the label).
//
// map-layer-alternate{,CBMTILE,WGS84,APSTILE}.html: a map in each projection
// (D3), whose only layer is remote (?remote) or inline (?inline). An OSMTILE
// map's layer starts in alternate/cbmtile/doc.mapml (or that content,
// inline), any other map's in alternate/osmtile.mapml, which links an
// alternate in each other projection; each links back. A map's only layer
// in another projection would switch the map to its projection (MapML.js
// "Path B"), but with an alternate in the map's, the layer follows that
// instead. The documents' tile and query trefs are relative, and answered
// here: the tiles with images/toporama_en.jpg (D8), the queries with HTML.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { requires } from '../../../helpers/capabilities.js';
import {
  countDifferingPixels,
  settledMapPixels,
  trackRequests
} from '../../../helpers/render.js';

const IMAGE = readFileSync(
  new URL('../../data/images/toporama_en.jpg', import.meta.url)
);

// By the map's projection: its fixture, the document its layer starts in
// and the alternate it follows, under alternate/.
const PROJECTIONS = {
  OSMTILE: {
    file: 'map-layer-alternate.html',
    from: 'cbmtile/doc.mapml',
    to: 'osmtile.mapml'
  },
  CBMTILE: {
    file: 'map-layer-alternateCBMTILE.html',
    from: 'osmtile.mapml',
    to: 'cbmtile/doc.mapml'
  },
  WGS84: {
    file: 'map-layer-alternateWGS84.html',
    from: 'osmtile.mapml',
    to: 'wgs84/doc.mapml'
  },
  APSTILE: {
    file: 'map-layer-alternateAPSTILE.html',
    from: 'osmtile.mapml',
    to: 'apstile/doc.mapml'
  }
};
// The middle of the map, clear of the controls.
const SIZE = 150;

// The folder of a path under alternate/ ('' or 'wgs84/').
const folder = (path) => path.replace(/[^/]*$/, '');

// Answer the documents' tiles and queries; the documents are the server's.
async function serve(page) {
  await page.route('**/alternate/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.endsWith('.mapml')) return route.continue();
    if (pathname.includes('/tiles/')) {
      return route.fulfill({ contentType: 'image/jpeg', body: IMAGE });
    }
    return route.fulfill({ contentType: 'text/html', body: '<p>queried</p>' });
  });
}

for (const [projection, { file, from, to }] of Object.entries(PROJECTIONS)) {
  for (const kind of ['remote', 'inline']) {
    test.describe(
      `A ${kind} layer in another projection than its ${projection} map`,
      { tag: `@${projection}` },
      () => {
        requires(test, projection);

        const viewer = (page) => page.getByTestId(kind);
        const layer = (page) => viewer(page).locator('map-layer');
        let requests;
        // what was asked for under alternate/, in order, without the query
        const paths = () =>
          requests.urls.map(
            (url) => new URL(url).pathname.split('/alternate/')[1]
          );
        const documents = () => paths().filter((p) => p.endsWith('.mapml'));

        test.beforeEach(async ({ page }) => {
          requests = trackRequests(page, /\/alternate\//);
          await serve(page);
          await page.goto(`${file}?${kind}`, { waitUntil: 'networkidle' });
          await page.waitForLoadState('load');
          await viewer(page).evaluate((v) => v.whenLayersReady());
        });

        test('It follows its alternate in the map projection, once', async ({
          page
        }) => {
          await expect
            .poll(() =>
              layer(page).evaluate((l) => ({
                src: l.getAttribute('src'),
                label: l.label,
                units: l.shadowRoot
                  ?.querySelector('map-extent')
                  ?.getAttribute('units')
              }))
            )
            .toEqual({
              src: expect.stringMatching(
                new RegExp(`/alternate/${to.replace('.', '\\.')}$`)
              ),
              label: `${projection} document`,
              units: projection
            });
          // the map keeps its projection, and draws the layer
          await expect(viewer(page)).toHaveAttribute('projection', projection);
          expect(
            await layer(page).evaluate((l) => ({
              layer: l.disabled,
              extent: l.shadowRoot.querySelector('map-extent').disabled
            }))
          ).toEqual({ layer: false, extent: false });
          // the alternate is fetched once, after the document the layer
          // started in (remote) or none (inline), and its link back to that
          // document isn't followed
          await settledMapPixels(page, `[data-testid=${kind}]`, SIZE);
          expect(documents()).toEqual(kind === 'remote' ? [from, to] : [to]);
        });

        test("It draws the alternate's tiles, and queries it", async ({
          page
        }) => {
          const tiles = () =>
            paths().filter((p) => p.startsWith(`${folder(to)}tiles/`));
          // the view's tiles of the map's tile matrix, at its zoom
          const view = await viewer(page).evaluate((v) => {
            const zoom = +v.zoom;
            const tl = v.extent.topLeft.tilematrix[zoom];
            const br = v.extent.bottomRight.tilematrix[zoom];
            const tiles = [];
            for (
              let row = Math.max(0, Math.floor(tl.vertical));
              row < br.vertical;
              row++
            ) {
              for (
                let col = Math.max(0, Math.floor(tl.horizontal));
                col < br.horizontal;
                col++
              ) {
                tiles.push(`${zoom}/${col}/${row}`);
              }
            }
            return tiles;
          });
          await expect
            .poll(() => {
              const fetched = new Set(
                tiles().map((p) =>
                  p.slice(`${folder(to)}tiles/`.length).replace(/\.png$/, '')
                )
              );
              return view.filter((t) => !fetched.has(t));
            }, 'the tiles in view not fetched from the alternate')
            .toEqual([]);
          // none from the document it started in
          expect(
            paths().filter((p) => p.startsWith(`${folder(from)}tiles/`))
          ).toEqual([]);
          expect(requests.failed).toEqual([]);

          // the layer draws them
          const selector = `[data-testid=${kind}]`;
          const shown = await settledMapPixels(page, selector, SIZE);
          await layer(page).evaluate((l) => (l.checked = false));
          const hidden = await settledMapPixels(page, selector, SIZE);
          expect(
            await countDifferingPixels(page, shown, hidden, 2)
          ).toBeGreaterThan(1000);
          await layer(page).evaluate((l) => (l.checked = true));
          await settledMapPixels(page, selector, SIZE);

          // and a query fetches the alternate's query link, relative to it
          const box = await viewer(page).boundingBox();
          await page.mouse.click(
            box.x + box.width / 2 + 20,
            box.y + box.height / 2 + 20
          );
          await expect
            .poll(() => paths().filter((p) => /(^|\/)query$/.test(p)))
            .toEqual([`${folder(to)}query`]);
        });

        if (kind === 'remote') {
          // From MapML-MapLibre tests/remote-alternate.spec.ts: also when
          // src is set later.
          test('Setting src to a document in another projection follows its alternate', async ({
            page
          }) => {
            await expect(layer(page)).toHaveAttribute(
              'src',
              new RegExp(`/alternate/${to.replace('.', '\\.')}$`)
            );
            await settledMapPixels(page, `[data-testid=${kind}]`, SIZE);
            requests.clear();
            await layer(page).evaluate((l, from) => {
              l.src = new URL(`alternate/${from}`, document.baseURI).href;
            }, from);
            await expect(layer(page)).toHaveAttribute(
              'src',
              new RegExp(`/alternate/${to.replace('.', '\\.')}$`)
            );
            await expect
              .poll(() =>
                layer(page).evaluate((l) =>
                  l.shadowRoot
                    ?.querySelector('map-extent')
                    ?.getAttribute('units')
                )
              )
              .toBe(projection);
            await settledMapPixels(page, `[data-testid=${kind}]`, SIZE);
            expect(documents()).toEqual([from, to]);
            await expect(viewer(page)).toHaveAttribute(
              'projection',
              projection
            );
          });
        }
      }
    );
  }
}
