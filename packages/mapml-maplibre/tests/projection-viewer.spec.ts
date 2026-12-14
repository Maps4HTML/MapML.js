// Port-specific, kept (test/docs/PLAN.md, D1): an unknown projection falling
// back to OSMTILE (MapML-Leaflet throws and draws nothing) and the
// projection="GLOBE" alias, both this port's own, and MapLibre's zoomSnap
// (internals). The rest of what it tested is in the cross-port suite, test/e2e.
import { expect, test, type Page } from './hermetic-test';

/**
 * MapML-MapLibre's own viewer projection tests: an unknown projection
 * falls back to OSMTILE (MapML.js throws), the deprecated
 * `projection="GLOBE"` alias, and MapLibre's `zoomSnap` per projection.
 * What every implementation does in each projection is tested in
 * mapml-test: the viewer and its layers in
 * test/e2e/layers/templatedLayerProjections.test.js, its scale in
 * mapml-viewer/mapml-viewerScale.test.js (a key zoom too), a wheel zoom in
 * mapml-viewer/viewAttribute.test.js ("zoom levels"), and its `view` in the
 * same spec.
 *
 * Fixture: [demo/projection-viewer.html](../demo/projection-viewer.html),
 * a layer-less 640×480 viewer configured from the query string.
 */

type Probe = HTMLElement & {
  projection: string;
  view: string;
  zoom: number;
  historyLength: number;
  extent: {
    topLeft: { gcrs: { horizontal: number; vertical: number } };
    bottomRight: { gcrs: { horizontal: number; vertical: number } };
  };
  whenReady(): Promise<void>;
  renderer: {
    getZoom(): number;
    isSettlingZoom(): boolean;
    map: {
      getProjection(): { type?: unknown } | undefined;
      getPitch(): number;
      getZoomSnap(): number;
      isMoving(): boolean;
      loaded(): boolean;
      once(e: string, cb: () => void): void;
    };
  };
};

async function open(page: Page, query: string, warnings: string[] = []): Promise<void> {
  page.on('console', (msg) => {
    if (msg.type() === 'warning') warnings.push(msg.text());
  });
  await page.goto(`/demo/projection-viewer.html?${query}`);
  await viewer(page).evaluate(async (el) => {
    const v = el as Probe;
    await v.whenReady();
    if (!v.renderer.map.loaded()) {
      await new Promise<void>((resolve) => v.renderer.map.once('idle', resolve));
    }
  });
}

const viewer = (page: Page) => page.getByTestId('viewer');

function state(page: Page) {
  return viewer(page).evaluate((el) => {
    const v = el as Probe;
    return {
      projection: v.projection,
      view: v.view,
      zoom: v.zoom,
      rendererZoom: v.renderer.getZoom(),
      type: v.renderer.map.getProjection()?.type,
      pitch: v.renderer.map.getPitch(),
      historyLength: v.historyLength
    };
  });
}

test.describe('viewer projections', () => {
  test('an unknown projection still warns and falls back to OSMTILE', async ({ page }) => {
    const warnings: string[] = [];
    await open(page, 'projection=EPSG:2193', warnings);
    expect(warnings.some((w) => /Undefined projection: EPSG:2193/.test(w))).toBe(true);
    const s = await state(page);
    expect(s.projection).toBe('OSMTILE');
    expect(s.type).toBe('mercator');
  });
});

test.describe('projection="GLOBE"', () => {
  test('the deprecated alias resolves the view to globe, drawn in OSMTILE', async ({ page }) => {
    const warnings: string[] = [];
    await open(page, 'projection=GLOBE', warnings);
    expect(warnings.some((w) => /projection="GLOBE" is deprecated/.test(w))).toBe(true);
    const s = await state(page);
    expect(s.view).toBe('globe');
    expect(s.type).toBe('globe');
  });
});

test.describe('whole MapML zoom levels (Leaflet zoomSnap: 1)', () => {
  test('MapLibre snaps by whole levels where they are whole MapLibre zooms', async ({ page }) => {
    for (const [projection, snap] of [
      ['OSMTILE', 1],
      ['WGS84', 1],
      ['APSTILE', 1],
      ['CBMTILE', 0]
    ] as const) {
      await open(page, `projection=${projection}`);
      const zoomSnap = await viewer(page).evaluate((el) => (el as Probe).renderer.map.getZoomSnap());
      expect(zoomSnap, projection).toBe(snap);
    }
  });
});
