// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-link/map-link-security.test.js.
//
// Regression suite for script injection through author-supplied URLs and
// text: a <map-layer src> document, a pasted layer or a <map-feature> can
// arrive from anyone. The fixture's payloads all call window.__mark(), which
// sets window.__pwn; nothing may set it.
//
// Upstream read Leaflet's attribution control (_map.attributionControl) and
// the layer's _legendUrl, and called M.Util._pasteLayer and M.Util._handleLink
// directly. Here each goes through what a user does with it, as the contract
// defines it (docs/CONTRACT.md, "Licenses and legends", "Context menus" and
// "Feature focus stops"): the attribution-control's links are clicked, the
// layer control's names are read, the clipboard is pasted with the map menu,
// and <map-a> links are followed with Enter on their focus stop (the
// fixture's "JS links" layer). Upstream's pan-only link (#zoom,lon,lat),
// which it checked the scheme guard let through, is core/linkTypes.test.js's
// "a link to a location only moves the map there". Its pasted GeoJSON went
// through the viewer's geojson2mapml(), as Paste does.
//
// Upstream's three describes each shared one page across their tests and
// ended with a "final sentinel" test; here each test loads its own page and
// checks the sentinel itself (D4). OSMTILE only: nothing here depends on the
// projection.
//
// Moved in from MapML-MapLibre tests/xss-security.spec.ts: a javascript:
// license href shows its title as text. From MapML-OpenLayers
// test/legend.test.js and MapML-MapLibre tests/legend-link.spec.ts: a
// legend link, inline or in a <map-layer src> document, is a link to it in
// the layer's settings, and a layer without one has none. (Until
// Maps4HTML/MapML.js#1055's legend, see layers/layerLegend.test.js, it made
// the layer's name a link; the name is now plain text, with or without a
// legend.) Added with it: the legend's image is loaded without a Referer,
// as the link is followed, and markup in the layer's label stays text in
// the image's alt. From MapML-MapLibre tests/wms-query.spec.ts: a checked
// layer's license shows whatever it draws (here a query link or inline
// features), and a query response's scripts don't run. With the port
// tests, batch 9, from MapML-MapLibre tests/remote-layer.spec.ts: a license
// in a <map-layer src> document's <map-head> shows too.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const VIEWER = '[data-testid="viewer"]';

const viewer = (page) => page.locator(VIEWER);
const attribution = (page) => viewer(page).getByTestId('attribution-control');
const layerGroup = (page, name) =>
  viewer(page)
    .getByTestId('layer-control')
    .getByRole('group', { name, exact: true, includeHidden: true });
// A layer's legend (CONTRACT.md, "Licenses and legends").
const legendDisclosure = (group) =>
  group
    .locator('details')
    .filter({ has: group.page().getByText('Legend', { exact: true }) });
// The map menu (CONTRACT.md, "Context menus").
const MENU =
  '.mapml-contextmenu:not(.mapml-layer-menu):not(.mapml-extent-menu):not(#mapml-copy-submenu)';
const pwned = (page) => page.evaluate(() => window.__pwn);

async function open(page) {
  await page.goto('map-link-security.html', { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

// Whatever a regressed implementation would run is queued as a task (an
// <img onerror>, a javascript: navigation), so a check that nothing ran
// gives it time to.
const settle = (page) => page.waitForTimeout(300);

// Add, on top, a layer with `content` and the license "Layer license".
async function addLicensedLayer(page, content) {
  await viewer(page).evaluate(async (v, content) => {
    const layer = document.createElement('map-layer');
    layer.setAttribute('label', 'Licensed');
    layer.setAttribute('data-testid', 'licensed');
    layer.setAttribute('checked', '');
    layer.innerHTML = `
      <map-link rel="license" href="https://example.com/layer"
        title="Layer license"></map-link>${content}`;
    v.appendChild(layer);
    await layer.whenReady();
  }, content);
  return page.getByTestId('licensed');
}

// Add, on top, a layer whose only content is a query link, answered with
// `body` as text/html.
async function addQueryLayer(page, body) {
  await page.route('**/query/security*', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body })
  );
  await addLicensedLayer(
    page,
    `<map-extent units="OSMTILE" checked hidden>
      <map-link rel="query" tref="query/security"></map-link>
    </map-extent>`
  );
}

test.describe('map-link security: XSS via <map-link rel=license|legend>', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  test('malicious license title/href does not execute on layer check', async ({
    page
  }) => {
    // the title is shown, as text
    await expect(
      attribution(page).getByText('"><img src=x onerror="window.__mark()">', {
        exact: true
      })
    ).toHaveCount(1);
    await expect(attribution(page).locator('img[src="x"]')).toHaveCount(0);
    await expect(attribution(page).locator('[onclick*="__mark"], [onerror*="__mark"]')).toHaveCount(0);
    await settle(page);
    expect(await pwned(page)).toBe(0);
  });

  test('malicious license title/href does not execute on attribution click', async ({
    page
  }) => {
    // Click every link in the attribution, but don't let the page navigate
    // away, which would take the sentinel with it.
    await page.evaluate(() =>
      window.addEventListener('click', (e) => e.preventDefault(), {
        capture: true
      })
    );
    const links = attribution(page).locator('a');
    expect(await links.count()).toBeGreaterThan(0);
    for (const link of await links.all()) {
      await link.dispatchEvent('mousedown');
      await link.dispatchEvent('click');
    }
    await settle(page);
    expect(await pwned(page)).toBe(0);
  });

  test('legitimate https license still renders as an anchor', async ({
    page
  }) => {
    const link = attribution(page).getByRole('link', {
      name: 'Terms of service',
      exact: true,
      includeHidden: true
    });
    await expect(link).toHaveAttribute('href', 'https://example.com/tos');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('title', 'Terms of service');
    expect((await link.getAttribute('rel')).split(/\s+/)).toEqual(
      expect.arrayContaining(['noopener', 'noreferrer'])
    );
  });

  test('javascript: license href shows its title as text, not a link', async ({
    page
  }) => {
    await expect(attribution(page)).toContainText('Evil license');
    await expect(
      attribution(page).getByRole('link', {
        name: 'Evil license',
        includeHidden: true
      })
    ).toHaveCount(0);
    await expect(
      viewer(page).locator('a[href^="javascript:" i]')
    ).toHaveCount(0);
  });

  test('javascript: legend href is dropped, layer row renders as plain text', async ({
    page
  }) => {
    const group = layerGroup(page, 'JS legend');
    await expect(group).toHaveCount(1);
    await expect(group.getByRole('link', { includeHidden: true })).toHaveCount(
      0
    );
    await expect(
      viewer(page).locator('a[href^="javascript:" i]')
    ).toHaveCount(0);
    await expect(legendDisclosure(group)).toHaveCount(0);
    await expect(group.locator('img')).toHaveCount(0);
    expect(await pwned(page)).toBe(0);
  });

  for (const [name, href] of [
    ['Good legend', 'https://example.com/legend.png'],
    ['Legend from a document', 'https://example.com/remote-legend.png']
  ]) {
    test(`a legend link is a link to it in the layer's settings, the layer's name plain text (${name})`, async ({
      page
    }) => {
      const group = layerGroup(page, name);
      const link = legendDisclosure(group).getByRole('link', {
        includeHidden: true
      });
      await expect(link).toHaveAttribute('href', href);
      await expect(link).toHaveAttribute('target', '_blank');
      expect((await link.getAttribute('rel')).split(/\s+/)).toEqual(
        expect.arrayContaining(['noopener', 'noreferrer'])
      );
      await expect(link.locator('img')).toHaveAttribute('src', href);
      // the legend's is the layer's only link
      await expect(
        group.getByRole('link', { includeHidden: true })
      ).toHaveCount(1);
    });
  }

  test('a legend image is loaded without a Referer', async ({ page }) => {
    const requested = new Promise((resolve) =>
      page.route('https://example.com/legend.png', (route) => {
        resolve(route.request().headers());
        route.fulfill({
          body: readFileSync(
            new URL('../../data/tiles/osmtile/0/0/0.png', import.meta.url)
          ),
          contentType: 'image/png'
        });
      })
    );
    await viewer(page).getByTestId('layer-control').hover();
    const group = layerGroup(page, 'Good legend');
    await group.getByTitle('Layer Settings', { exact: true }).click();
    await legendDisclosure(group)
      .getByText('Legend', { exact: true })
      .click();
    const headers = await requested;
    expect(headers.referer).toBeUndefined();
    await expect(
      legendDisclosure(group).getByRole('img', { name: 'Good legend Legend' })
    ).toBeVisible();
  });

  test("markup in a layer's label stays text in its legend image's alt", async ({
    page
  }) => {
    const label = '"><img src=x onerror="window.__mark()">';
    const group = layerGroup(page, label);
    await expect(group).toHaveCount(1);
    const images = group.locator('img');
    await expect(images).toHaveCount(1);
    await expect(images).toHaveAttribute('alt', `${label} Legend`);
    await expect(viewer(page).locator('img[src="x"]')).toHaveCount(0);
    await settle(page);
    expect(await pwned(page)).toBe(0);
  });

  test("a layer without a legend link has a plain name", async ({ page }) => {
    const group = layerGroup(page, 'Baseline');
    await expect(group).toHaveCount(1);
    await expect(group.getByRole('link', { includeHidden: true })).toHaveCount(
      0
    );
  });

  // Added (moved from MapML-MapLibre tests/wms-query.spec.ts): as in
  // MapML.js, a checked layer's license shows whatever the layer draws: here
  // nothing, its only content a query link, or only inline features.
  for (const [what, content] of [
    [
      'a query link',
      `<map-extent units="OSMTILE" checked hidden>
        <map-link rel="query" tref="query/security"></map-link>
      </map-extent>`
    ],
    [
      'inline features',
      `<map-feature>
        <map-featurecaption>Ottawa</map-featurecaption>
        <map-geometry><map-point><map-coordinates>-75.7 45.4</map-coordinates></map-point></map-geometry>
      </map-feature>`
    ]
  ]) {
    test(`a layer's license shows while it is checked, its only content ${what}`, async ({
      page
    }) => {
      const layer = await addLicensedLayer(page, content);
      const link = attribution(page).getByRole('link', {
        name: 'Layer license',
        exact: true,
        includeHidden: true
      });
      await expect(link).toHaveAttribute('href', 'https://example.com/layer');
      await layer.evaluate((l) => (l.checked = false));
      await expect(link).toHaveCount(0);
      await layer.evaluate((l) => (l.checked = true));
      await expect(link).toHaveCount(1);
    });
  }

  test("a license in a <map-layer src> document's map-head shows while the layer is checked", async ({
    page
  }) => {
    const link = attribution(page).getByRole('link', {
      name: 'Remote license',
      exact: true,
      includeHidden: true
    });
    await expect(link).toHaveAttribute(
      'href',
      'https://example.com/remote-license'
    );
    const layer = page.getByTestId('remote_legend');
    await layer.evaluate((l) => (l.checked = false));
    await expect(link).toHaveCount(0);
    await layer.evaluate((l) => (l.checked = true));
    await expect(link).toHaveCount(1);
  });
});

// Added (moved from MapML-MapLibre tests/wms-query.spec.ts): a query
// response is shown in a sandboxed <iframe> (CONTRACT.md, "Feature popups"),
// where its scripts don't run.
test.describe('query security: scripts in a query response', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  test("a query response's scripts don't run", async ({ page }) => {
    await addQueryLayer(
      page,
      '<p id="text">Queried</p>' +
        '<script>parent.__mark(); document.getElementById("text").textContent = "ran";</script>' +
        '<img src="x" onerror="parent.__mark()">'
    );
    await viewer(page).click();
    const body = viewer(page)
      .locator('.mapml-popup-content')
      .filter({ visible: true })
      .locator('iframe')
      .contentFrame()
      .locator('body');
    await expect(body).toHaveText('Queried', { useInnerText: true });
    await settle(page);
    expect(await pwned(page)).toBe(0);
  });
});

/**
 * Pasting (the map menu's Paste, as ctrl+v and drag and drop do) adds what is
 * on the clipboard without running any of it:
 *
 *   - URL paste: a URL such as `https://host/"><img src=x onerror=…>` parses
 *     as a URL, so it becomes a `<map-layer src>`; it must not break out of
 *     the attribute. A javascript: URL is dropped.
 *   - GeoJSON paste: a Feature whose `id` is `<img src=x onerror=…>` becomes
 *     the `<map-featurecaption>`'s text, not markup.
 */
test.describe('paste security: XSS via the map menu Paste', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  async function paste(page, text) {
    await page.evaluate((text) => navigator.clipboard.writeText(text), text);
    await viewer(page).click();
    await page.keyboard.press('Shift+F10');
    await expect(viewer(page).locator(MENU)).toBeVisible();
    await page.keyboard.press('p');
  }

  const lastLayerLabel = (page) =>
    viewer(page).evaluate((v) => v.layers[v.layers.length - 1]?.label);

  test('pasted URL cannot break out of the map-layer src attribute', async ({
    page
  }) => {
    const fetched = page.waitForResponse(/does-not-exist/);
    await paste(
      page,
      (await page.evaluate(() => location.origin)) +
        '/does-not-exist"><img src=x onerror="window.__mark()">'
    );
    await fetched;
    await settle(page);
    expect(await pwned(page)).toBe(0);
    // nothing was injected into the viewer, and every layer's src is
    // http(s)
    const result = await viewer(page).evaluate((v) => ({
      imgs: v.querySelectorAll('img').length,
      badSrc: [...v.querySelectorAll('map-layer[src]')].some(
        (l) =>
          !/^https?:$/.test(
            new URL(l.getAttribute('src'), document.baseURI).protocol
          )
      )
    }));
    expect(result).toEqual({ imgs: 0, badSrc: false });
  });

  test('pasted URL with a javascript: scheme is dropped', async ({ page }) => {
    const children = () =>
      viewer(page).evaluate((v) => [...v.children].map((c) => c.localName));
    const before = await children();
    await paste(page, 'javascript:window.__mark()//https://example.com/x.json');
    // Pasting is asynchronous, and in order: paste a layer after it, and
    // only that layer is added.
    await paste(page, '<map-layer label="After" checked></map-layer>');
    await expect.poll(() => lastLayerLabel(page)).toBe('After');
    expect(await children()).toEqual([...before, 'map-layer']);
    expect(
      await viewer(page).locator('map-layer[src^="javascript:" i]').count()
    ).toBe(0);
    await settle(page);
    expect(await pwned(page)).toBe(0);
  });

  test('pasted GeoJSON id cannot inject markup into the featurecaption', async ({
    page
  }) => {
    await paste(
      page,
      JSON.stringify({
        type: 'Feature',
        id: '<img src=x onerror="window.__mark()">',
        geometry: { type: 'Point', coordinates: [0, 0] },
        properties: {}
      })
    );
    const caption = () =>
      viewer(page).evaluate((v) => {
        const cap = v.layers[v.layers.length - 1].querySelector(
          'map-feature > map-featurecaption'
        );
        return cap && { hasImg: !!cap.querySelector('img'), text: cap.textContent };
      });
    await expect.poll(caption).not.toBeNull();
    const { hasImg, text } = await caption();
    expect(hasImg).toBe(false);
    expect(text).toContain('<img');
    await settle(page);
    expect(await pwned(page)).toBe(0);
  });
});

/**
 * A <map-feature> can be pasted or loaded verbatim, and its geometry may be
 * wrapped in a `<map-a href>`. Following a javascript: link would navigate
 * the page to it (target `_top`) or open it in a new window (`_blank`); it is
 * ignored instead.
 */
test.describe('map-a security: XSS via <map-a href>', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  const follow = async (page, name) => {
    const stop = page.getByRole('link', { name, exact: true });
    await stop.focus();
    await page.keyboard.press('Enter');
  };

  test('javascript: href is dropped at the _top (window.location) sink', async ({
    page
  }) => {
    const url = page.url();
    await follow(page, 'Top link');
    await settle(page);
    expect(await pwned(page)).toBe(0);
    expect(page.url()).toBe(url);
  });

  test('javascript: href is dropped at the _blank (window.open) sink', async ({
    page
  }) => {
    const popups = [];
    page.on('popup', (p) => popups.push(p.url()));
    await follow(page, 'Blank link');
    await settle(page);
    expect(await pwned(page)).toBe(0);
    expect(popups).toEqual([]);
  });
});
