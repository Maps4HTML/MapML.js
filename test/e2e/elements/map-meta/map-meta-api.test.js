// New for all implementations (mapml-test docs/PLAN.md, port tests batch 9),
// from MapML-OpenLayers test/meta.test.js: the <map-meta> element's API
// (CONTRACT.md "Meta elements: <map-meta>"), and a viewer's own <map-meta>s
// ignored (test/docs/history/FINISHING.md 1d, from MapML-MapLibre tests/smoke.spec.ts).
import { test, expect } from '@playwright/test';

test.describe('<map-meta> API', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('map-meta-api.html', { waitUntil: 'networkidle' });
    await page.waitForLoadState('load');
    await page.getByTestId('viewer').evaluate((v) => v.whenLayersReady());
  });

  test('<map-meta> is a defined element', async ({ page }) => {
    expect(
      await page
        .getByTestId('zoom-meta')
        .evaluate((m) => m.constructor === customElements.get('map-meta'))
    ).toBe(true);
  });

  test('name and content return their attributes', async ({ page }) => {
    const meta = await page
      .getByTestId('zoom-meta')
      .evaluate((m) => ({ name: m.name, content: m.content }));
    expect(meta).toEqual({ name: 'zoom', content: 'min=2,max=6' });
    const empty = await page.evaluate(() => {
      const m = document.createElement('map-meta');
      return { name: m.name, content: m.content };
    });
    expect(empty).toEqual({ name: null, content: null });
  });

  test('name sets the attribute to projection, extent, cs or zoom only', async ({
    page
  }) => {
    const names = await page.evaluate(() => {
      const m = document.createElement('map-meta');
      const set = (v) => {
        m.name = v;
        return m.getAttribute('name');
      };
      return [
        set('projection'),
        set('extent'),
        set('cs'),
        set('zoom'),
        set('not-a-name'),
        set('Zoom')
      ];
    });
    // An unknown name leaves the attribute as it was.
    expect(names).toEqual([
      'projection',
      'extent',
      'cs',
      'zoom',
      'zoom',
      'zoom'
    ]);
  });

  test('content sets the attribute; a cs meta takes only a coordinate system', async ({
    page
  }) => {
    const result = await page.getByTestId('cs-meta').evaluate((m) => {
      const set = (v) => {
        m.content = v;
        return m.getAttribute('content');
      };
      const cs = ['tcrs', 'tilematrix', 'pcrs', 'gcrs', 'map', 'tile'].map(set);
      const bogus = set('bogus');
      const zoom = document.createElement('map-meta');
      zoom.name = 'zoom';
      zoom.content = 'min=1,max=3';
      return { cs, bogus, zoom: zoom.getAttribute('content') };
    });
    expect(result.cs).toEqual([
      'tcrs',
      'tilematrix',
      'pcrs',
      'gcrs',
      'map',
      'tile'
    ]);
    // Rejected: the attribute keeps its last value.
    expect(result.bogus).toEqual('tile');
    expect(result.zoom).toEqual('min=1,max=3');
  });

  test("A <map-meta> child of the viewer sets neither its view nor its zoom range", async ({
    page
  }) => {
    // A viewer with no lat, lon or zoom, whose <map-meta>s name a box far
    // from 0,0 and a zoom range that isn't its layer's (MapML.js reads
    // neither; web-map-doc permits <map-meta> in a <map-layer>).
    await page.evaluate(() => {
      document.querySelector('mapml-viewer').remove();
      const v = document.createElement('mapml-viewer');
      v.dataset.testid = 'bare';
      v.setAttribute('projection', 'OSMTILE');
      v.setAttribute('controls', '');
      v.style.cssText = 'width: 300px; height: 300px';
      v.innerHTML = `
        <map-meta name="extent" content="top-left-longitude=-100,top-left-latitude=50,bottom-right-longitude=-50,bottom-right-latitude=20"></map-meta>
        <map-meta name="zoom" content="min=3,max=4"></map-meta>
        <map-layer label="Metas" checked>
          <map-meta name="zoom" content="min=0,max=6"></map-meta>
          <map-feature>
            <map-geometry cs="gcrs"><map-point><map-coordinates>-75 45</map-coordinates></map-point></map-geometry>
          </map-feature>
        </map-layer>`;
      document.body.appendChild(v);
    });
    const viewer = page.getByTestId('bare');
    await viewer.evaluate((v) => v.whenLayersReady());
    await expect
      .poll(() => viewer.evaluate((v) => v.extent.zoom))
      .toEqual({ minZoom: 0, maxZoom: 6 });
    const view = await viewer.evaluate((v) => ({
      lat: v.lat,
      lon: v.lon,
      zoom: v.zoom
    }));
    expect(view.lat).toBeCloseTo(0, 6);
    expect(view.lon).toBeCloseTo(0, 6);
    expect(view.zoom).toBe(0);
  });
});
