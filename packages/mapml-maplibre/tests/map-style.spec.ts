// Port-specific, kept (test/docs/PLAN.md, D1): features carry their classes in
// GeoJSON properties for the paint expressions, the author CSS is mirrored in
// the shadow root, and selectors MapLibre paint can't express log a warning
// (internals). The rest of what it tested is in the cross-port suite, test/e2e.
import { expect, test, type Page } from './hermetic-test';

/**
 * `<map-style>` — MapML-MapLibre's internals.
 *
 * Covers:
 *   - features bake `classNames` into GeoJSON properties (what the
 *     paint case-expressions key off);
 *   - Track A: mirrored `<style>` in the viewer shadow root so
 *     shadow-DOM chrome (popups, controls) picks up author CSS;
 *   - non-class selectors (which MapLibre paint can't express) warn.
 *
 * What a `<map-style>` paints (classes on features and geometries, lines
 * and points, edits, adding and removing styles) is tested in mapml-test
 * test/e2e/elements/map-style/map-style.test.js.
 *
 * Fixture: [demo/map-style.html](../demo/map-style.html) — four
 * classed features (Polygon `.a`, Polygon `.b`, LineString `.c`,
 * Point `.d`) plus one unclassed Polygon (falls back to baseline).
 */

const FIXTURE = '/demo/map-style.html';

async function waitForComposite(page: Page): Promise<string> {
  return page.waitForFunction(() => {
    const v = document.querySelector('mapml-viewer') as unknown as {
      renderer?: { map?: { getStyle?(): { layers?: Array<{ id: string }> } } };
    };
    const layers = v?.renderer?.map?.getStyle?.()?.layers ?? [];
    for (const l of layers) {
      const m = /^(map-features-\d+):fill$/.exec(l.id);
      if (m) return m[1];
    }
    return null;
  }).then((h) => h.jsonValue() as Promise<string>);
}

test.describe('<map-style>', () => {
  test('features bake `classNames` as an array into GeoJSON properties', async ({
    page
  }) => {
    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
    const composite = await waitForComposite(page);

    const classes = await page.evaluate((id) => {
      const v = document.querySelector('mapml-viewer') as unknown as {
        renderer: {
          map: { getSource(id: string): { serialize?(): { data?: { features?: Array<{ properties?: Record<string, unknown> }> } } } };
        };
      };
      const data = v.renderer.map.getSource(id).serialize?.().data;
      return (data?.features ?? []).map((f) => f.properties?.classNames);
    }, composite);

    // Fixture has features in DOM order: .a, .b, .c, .d, unclassed.
    expect(classes).toEqual([['a'], ['b'], ['c'], ['d'], undefined]);
  });

  test('mirrored <style> appears in the viewer shadow root (Track A)', async ({
    page
  }) => {
    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();

    const mirrored = await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer') as HTMLElement & {
        shadowRoot: ShadowRoot;
      };
      const el = v.shadowRoot.querySelector('style[data-mapml-style="mirror"]');
      return el?.textContent ?? null;
    });

    expect(mirrored).not.toBeNull();
    expect(mirrored).toContain('#d7191c');
    expect(mirrored).toContain('#7b3294');
  });

  test('non-class selectors log a warning and do not apply', async ({
    page
  }) => {
    const warnings: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warnings.push(msg.text());
    });

    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
    const composite = await waitForComposite(page);
    await page.waitForFunction(
      (id) => {
        const v = document.querySelector('mapml-viewer') as unknown as {
          renderer: { map: { getPaintProperty(id: string, p: string): unknown } };
        };
        const fc = v.renderer.map.getPaintProperty(`${id}:fill`, 'fill-color');
        return Array.isArray(fc);
      },
      composite
    );

    await page.evaluate(() => {
      const s = document.querySelector('map-style')!;
      // Type + descendant selectors — both should be rejected.
      s.textContent = 'circle { fill: red } .x .y { fill: blue }';
    });

    // Give the microtask + rebuild a beat.
    await page.waitForTimeout(100);
    const anyRejection = warnings.some((w) =>
      /class selectors are supported/i.test(w)
    );
    expect(anyRejection).toBe(true);
  });
});
