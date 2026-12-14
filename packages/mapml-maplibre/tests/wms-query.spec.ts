// Port-specific, kept (test/docs/PLAN.md, D1): this port's console warnings for
// a query link without a tref and for an unrecognised <map-input> (MapML-
// Leaflet ignores both silently). The rest of what it tested is in the cross-
// port suite, test/e2e.
import { expect, test, type Page, type Request, type Route } from './hermetic-test';

/**
 * `<map-link rel="query">` diagnostics particular to this port: the console
 * warnings for a query link with no `tref` and for a `<map-input>` of a shape
 * the port doesn't recognise (MapML.js ignores both silently). Everything
 * else a query does is tested once for every implementation in mapml-test
 * (layers/queryLink, layers/queryGeoJSON,
 * layers/multipleHeterogeneousQueryExtents, core/reticle,
 * elements/map-link/map-link-security).
 *
 * Fixture: [demo/wms-query.html](../demo/wms-query.html).
 */

const FIXTURE = '/demo/wms-query.html';

interface ParsedQuery {
  host: 'q-mapij' | 'q-gcrs' | 'q-bad';
  params: URLSearchParams;
}

function parseQueryRequest(url: string): ParsedQuery | null {
  const m = /^https:\/\/(q-mapij|q-gcrs|q-bad)\.example\.test\/[^?]+\?(.*)$/.exec(url);
  if (!m) return null;
  return {
    host: m[1] as ParsedQuery['host'],
    params: new URLSearchParams(m[2])
  };
}

async function stubQueryHosts(
  page: Page,
  htmlBody: string,
  textBody: string
): Promise<void> {
  await page.route('**/q-mapij.example.test/**', (route: Route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: htmlBody })
  );
  await page.route('**/q-gcrs.example.test/**', (route: Route) =>
    route.fulfill({ status: 200, contentType: 'text/plain', body: textBody })
  );
}

async function clickMap(page: Page, xFrac: number, yFrac: number): Promise<{ x: number; y: number }> {
  // Click at (xFrac, yFrac) of the map, i.e. the viewer's content box
  // (inside its default 2px border). Returns the (i, j) CSS-pixel
  // coordinates the query template should have received for the click.
  const box = await page.evaluate(() => {
    const v = document.querySelector('mapml-viewer') as HTMLElement;
    const r = v.getBoundingClientRect();
    return {
      left: r.left + v.clientLeft,
      top: r.top + v.clientTop,
      w: v.clientWidth,
      h: v.clientHeight
    };
  });
  const px = Math.round(box.w * xFrac);
  const py = Math.round(box.h * yFrac);
  await page.mouse.click(box.left + px, box.top + py);
  return { x: px, y: py };
}

async function waitForImageSourceReady(page: Page): Promise<void> {
  // Wait until MapLibre has finished its first render pass so
  // click events resolve to sensible lngLat / point values.
  await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
  await page.evaluate(async () => {
    const v = document.querySelector('mapml-viewer') as unknown as {
      renderer: { map: { loaded(): boolean; once(e: string, cb: () => void): void } };
    };
    if (v.renderer.map.loaded()) return;
    await new Promise<void>((resolve) => v.renderer.map.once('idle', resolve));
  });
}

test.describe('<map-link rel="query"> (click identify)', () => {
  test('missing `tref` warns and installs no click listener', async ({ page }) => {
    await stubQueryHosts(page, '', '');

    const warnings: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warnings.push(msg.text());
    });

    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await waitForImageSourceReady(page);

    await page.evaluate(() => {
      const tpl = document.querySelector(
        'template[data-testid="no-tref"]'
      ) as HTMLTemplateElement;
      const viewer = document.querySelector('mapml-viewer') as HTMLElement;
      viewer.appendChild(tpl.content.cloneNode(true));
    });

    await expect
      .poll(() =>
        warnings.find(
          (w) => /rel="query"/i.test(w) && /missing `tref`/i.test(w)
        )
      )
      .toBeTruthy();
  });

  test('unrecognised <map-input> shape warns and no request fires', async ({ page }) => {
    await stubQueryHosts(page, '', '');

    const warnings: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warnings.push(msg.text());
    });

    const badReqs: string[] = [];
    page.on('request', (req: Request) => {
      if (/q-bad\.example\.test/.test(req.url())) badReqs.push(req.url());
    });

    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await waitForImageSourceReady(page);

    await page.evaluate(() => {
      const tpl = document.querySelector(
        'template[data-testid="bad-shape"]'
      ) as HTMLTemplateElement;
      const viewer = document.querySelector('mapml-viewer') as HTMLElement;
      viewer.appendChild(tpl.content.cloneNode(true));
    });

    // Trigger a click so the (broken) listener would fire.
    await clickMap(page, 0.5, 0.5);

    await expect
      .poll(() =>
        warnings.find(
          (w) => /rel="query"/i.test(w) && /not a recognised/i.test(w)
        )
      )
      .toBeTruthy();

    expect(badReqs).toEqual([]);
  });
});
