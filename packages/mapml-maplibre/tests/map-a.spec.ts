// Port-specific, kept (test/docs/PLAN.md, D1): <map-a> links go into the
// layer's aggregated GeoJSON source (linkHref, linkTarget, linkType): MapLibre
// sources and style layers (renderer internals). The rest of what it tested is
// in the cross-port suite, test/e2e.
import { expect, test, type Page } from './hermetic-test';

/**
 * MapLibre internals of `<map-a>`: `<map-a>`-wrapped shapes emit into the
 * layer's aggregated GeoJSON source with `linkHref` / `linkTarget` /
 * `linkType` baked into `properties`.
 *
 * What `<map-a>` does for an author or a user is tested for every
 * implementation by mapml-test: the element's properties
 * (elements/map-a/map-a-api.test.js), link targets
 * (core/linkTypes.test.js), sub-part links, the link preview and the link
 * colours (core/featureLinks.test.js).
 *
 * Fixture: [demo/map-a.html](../demo/map-a.html).
 */

const FIXTURE = '/demo/map-a.html';

async function waitForMapReady(page: Page): Promise<void> {
  await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
  // Two feature layers (OSM tiles + linked features).
  await page.waitForFunction(() => {
    const v = document.querySelector('mapml-viewer') as unknown as {
      renderer?: { map?: { getStyle?(): { layers?: Array<{ id: string }> } | undefined } };
    };
    const layers = v?.renderer?.map?.getStyle?.()?.layers ?? [];
    const composites = new Set<string>();
    for (const l of layers) {
      const m = /^(map-features-\d+):/.exec(l.id);
      if (m) composites.add(m[1]!);
    }
    return composites.size === 1;
  });
}

test.describe('<map-a>', () => {
  test('emits linkHref / linkTarget / linkType into the aggregated GeoJSON source', async ({
    page
  }) => {
    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await waitForMapReady(page);

    // Reach into the layer's aggregated FeatureCollection and pick
    // out the entries for the three linked features.
    const features = await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer') as unknown as {
        renderer: {
          map: {
            getStyle(): { layers: Array<{ id: string }> };
            getSource(id: string): {
              serialize?(): { data?: { features?: Array<Record<string, unknown>> } };
            } | undefined;
          };
        };
      };
      const style = v.renderer.map.getStyle();
      const compositeId = style.layers
        .map((l) => /^(map-features-\d+):/.exec(l.id)?.[1])
        .find((id) => id !== undefined) as string;
      const data = v.renderer.map.getSource(compositeId)?.serialize?.().data;
      const feats = (data?.features ?? []) as Array<{
        properties: Record<string, unknown>;
      }>;
      return feats.map((f) => ({
        caption: String(f.properties.caption ?? ''),
        linkHref: (f.properties.linkHref as string | undefined) ?? null,
        linkTarget: (f.properties.linkTarget as string | undefined) ?? null,
        linkType: (f.properties.linkType as string | undefined) ?? null,
        propertiesHtml:
          (f.properties.propertiesHtml as string | undefined) ?? null
      }));
    });

    const byCaption = new Map(features.map((f) => [f.caption, f]));

    const toronto = byCaption.get('Toronto (pan-only link)');
    expect(toronto).toBeDefined();
    expect(toronto!.linkHref).toBe('#8,-79.38,43.65');
    expect(toronto!.linkTarget).toBeNull();
    expect(toronto!.linkType).toBeNull();

    const ottawa = byCaption.get('Ottawa (opens new tab)');
    expect(ottawa).toBeDefined();
    expect(ottawa!.linkHref).toBe('https://en.wikipedia.org/wiki/Ottawa');
    expect(ottawa!.linkTarget).toBe('_blank');
    expect(ottawa!.linkType).toBe('text/html');

    const montreal = byCaption.get('Montréal (whole-window nav)');
    expect(montreal).toBeDefined();
    expect(montreal!.linkHref).toBe('https://en.wikipedia.org/wiki/Montreal');
    expect(montreal!.linkTarget).toBe('_top');

    // Halifax has properties but no link → linkHref is not baked.
    const halifax = byCaption.get('Halifax (properties popup only)');
    expect(halifax).toBeDefined();
    expect(halifax!.linkHref).toBeNull();
    expect(halifax!.propertiesHtml).toContain('No link on this feature');
  });
});
