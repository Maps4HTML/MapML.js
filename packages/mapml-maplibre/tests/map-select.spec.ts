// Port-specific, kept (test/docs/PLAN.md, D1): this port's own API and
// internals: the MapSelect.value setter (MapML-Leaflet's <map-select> has
// none), getInputs() surfacing the select as a hidden input, and the <select>
// surviving the layer control's rebuild. The rest of what it tested is in the
// cross-port suite, test/e2e.
import { expect, test, type Page, type Request, type Route } from './hermetic-test';

/**
 * `<map-select>` pipeline tests: MapML-MapLibre's own API and internals (the
 * `MapSelect.value` setter, which MapML.js doesn't have, `getInputs()`, and the
 * `<select>` node surviving the layer control's rebuild). The layer control's
 * select, the fetches it makes and what they draw are tested for every
 * implementation in mapml-test layers/templatedFeaturesFilter.test.js.
 *
 * Exercises the layer-control dropdown pattern: an author declares
 * `<map-select name="cuisine">` alongside `<map-input>`s inside a
 * `<map-extent>`. The extent's layer-control fieldset renders it as
 * a `<details><summary><label>cuisine</label></summary><select>\u2026</select></details>`
 * block. On `change`, every child `<map-link>` tears down and re-
 * applies with the new value baked into the template.
 *
 * Fixture: [demo/map-select.html](../demo/map-select.html).
 */

const FIXTURE = '/demo/map-select.html';

function buildMapmlFor(cuisine: string): string {
  // One feature per response; the caption encodes the cuisine so
  // the aggregated source can be inspected to prove which fetch
  // response landed.
  return `<?xml version="1.0" encoding="UTF-8"?>
<mapml- xmlns="http://www.w3.org/1999/xhtml">
  <map-head>
    <map-title>Restaurants \u2014 ${cuisine}</map-title>
    <map-meta name="cs" content="gcrs"/>
  </map-head>
  <map-body>
    <map-feature id="poi-${cuisine}">
      <map-featurecaption>${cuisine}</map-featurecaption>
      <map-geometry>
        <map-point>
          <map-coordinates>-75 45</map-coordinates>
        </map-point>
      </map-geometry>
    </map-feature>
  </map-body>
</mapml->`;
}

async function stubHost(page: Page): Promise<void> {
  await page.route('**/features.example.test/**', (route: Route) => {
    const url = new URL(route.request().url());
    const cuisine = url.searchParams.get('cuisine') ?? 'unknown';
    route.fulfill({
      status: 200,
      contentType: 'text/mapml',
      body: buildMapmlFor(cuisine)
    });
  });
}

async function waitForMapReady(page: Page): Promise<void> {
  await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
  await page.evaluate(async () => {
    const v = document.querySelector('mapml-viewer') as unknown as {
      renderer: { map: { loaded(): boolean; once(e: string, cb: () => void): void } };
    };
    if (v.renderer.map.loaded()) return;
    await new Promise<void>((resolve) => v.renderer.map.once('idle', resolve));
  });
}

async function waitForCaption(page: Page, caption: string): Promise<void> {
  await page.waitForFunction(
    (expected) => {
      const v = document.querySelector('mapml-viewer') as unknown as {
        renderer: {
          map: {
            getStyle(): { layers: Array<{ id: string }> };
            getSource(id: string): {
              serialize(): {
                data?: { features?: Array<{ properties?: { caption?: unknown } }> };
              };
            } | undefined;
          };
        };
      };
      for (const l of v.renderer.map.getStyle().layers) {
        const m = /^(map-features-\d+):(fill|line|circle)$/.exec(l.id);
        if (m) {
          const src = v.renderer.map.getSource(m[1]!);
          const feats = src?.serialize?.().data?.features ?? [];
          return feats.some(
            (f) =>
              typeof f.properties?.caption === 'string' &&
              f.properties!.caption === expected
          );
        }
      }
      return false;
    },
    caption
  );
}

test.describe('<map-select>', () => {
  test('programmatic MapSelect.value setter also triggers the refresh cascade', async ({
    page
  }) => {
    await stubHost(page);
    const cuisines: string[] = [];
    page.on('request', (req: Request) => {
      const u = req.url();
      if (u.startsWith('https://features.example.test/')) {
        cuisines.push(new URL(u).searchParams.get('cuisine') ?? '');
      }
    });

    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await waitForMapReady(page);
    await waitForCaption(page, 'all');

    // Setting the `<map-select>` element's `value` property must
    // synthesize the same change event as a user click. Confirms
    // the setter isn't a purely DOM-attribute write.
    await page.evaluate(() => {
      const sel = document.querySelector('map-select') as unknown as {
        value: string;
      };
      sel.value = 'mexican';
    });

    await waitForCaption(page, 'mexican');
    expect(cuisines[cuisines.length - 1]).toBe('mexican');
  });

  test('getInputs() surfaces <map-select> as a hidden-input MapInputDef with the current value', async ({
    page
  }) => {
    await stubHost(page);
    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await waitForMapReady(page);

    const inputs = await page.evaluate(() => {
      const ext = document.querySelector('map-extent') as unknown as {
        getInputs(): Array<{ name: string; type: string; value?: string }>;
      };
      return ext.getInputs().filter((i) => i.name === 'cuisine');
    });
    expect(inputs).toEqual([{ name: 'cuisine', type: 'hidden', value: 'all' }]);
  });

  test('the <select> node identity + drawer state persist across value changes (enables focus retention, MapML.js parity)', async ({
    page
  }) => {
    await stubHost(page);
    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await waitForMapReady(page);
    await waitForCaption(page, 'all');

    // Open the LayerControl + the layer/extent settings drawers so
    // the select is visible. Real click gestures via Playwright
    // locators handle shadow-DOM piercing + trigger the actual
    // handlers (unlike programmatic `.click()` in `page.evaluate`
    // which sometimes bypasses layout).
    const viewer = page.locator('mapml-viewer');
    await viewer.locator('.mapml-layer-control').hover();
    await viewer.locator('button[title="Layer Settings"]').click();
    await viewer.locator('button[title="Sub-layer Settings"]').click();

    // Tag the pre-change `<select>` node with a data-attribute so we
    // can prove the SAME node is in the DOM after the rebuild.
    // MapSelect caches the `<details>` container and its embedded
    // `<select>`; the LayerControl rebuild moves that cached node
    // back into the fresh fieldset. Node identity is what allows the
    // browser to hold focus across the move \u2014 removing + re-adding
    // a different `<select>` would lose focus per the DOM spec.
    // We also record the drawer's `hidden` state to prove the extent
    // preserves `#settingsExpanded` on rebuild.
    await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer') as HTMLElement & {
        shadowRoot: ShadowRoot | null;
      };
      const sel = v.shadowRoot!.querySelector<HTMLSelectElement>(
        'select[name="cuisine"]'
      )!;
      sel.dataset.mapmlIdent = 'stable';
    });

    // Dispatch the change cascade \u2014 tears down + re-applies every
    // child `<map-link>` under this extent, cascades a
    // `notifyLayersChanged`, and rebuilds the LayerControl.
    await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer') as HTMLElement & {
        shadowRoot: ShadowRoot | null;
      };
      const sel = v.shadowRoot!.querySelector<HTMLSelectElement>(
        'select[name="cuisine"]'
      )!;
      sel.value = 'italian';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await waitForCaption(page, 'italian');

    const state = await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer') as HTMLElement & {
        shadowRoot: ShadowRoot | null;
      };
      const root = v.shadowRoot!;
      const sel = root.querySelector<HTMLSelectElement>(
        'select[name="cuisine"]'
      );
      const settings = root.querySelector<HTMLElement>(
        '.mapml-layer-extent .mapml-layer-item-settings'
      );
      return {
        sameNode: sel?.dataset.mapmlIdent === 'stable',
        selValue: sel?.value ?? '',
        drawerHidden: settings?.hidden ?? true,
        // Total number of `<select name="cuisine">` in the shadow \u2014
        // must stay 1 (the rebuild musn't have duplicated it).
        selectCount: root.querySelectorAll('select[name="cuisine"]').length
      };
    });
    // Same DOM node preserved across rebuild.
    expect(state.sameNode).toBe(true);
    // Value reflects the change.
    expect(state.selValue).toBe('italian');
    // Only one select \u2014 no ghost / dupe leftover from rebuild.
    expect(state.selectCount).toBe(1);
    // Settings drawer stayed open.
    expect(state.drawerHidden).toBe(false);
  });

});
