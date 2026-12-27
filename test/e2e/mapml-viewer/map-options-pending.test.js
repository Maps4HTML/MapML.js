// New for all implementations (test/docs/PLAN.md); MapML.js has no spec of
// its own for it.
//
// A <map-options pending>: mapml-extension inserts an empty one as a page
// starts to load, and fills it in, removing pending, once it has read its
// options, which it can only do asynchronously. The map script, which reads
// <map-options> once, as it runs, can run before then (when it is cached),
// so on finding one pending it waits for it, two seconds at most, before
// defining its elements (CONTRACT.md, "Localization"). The map's language,
// which <map-layer srclang> chooses by, is then the filled-in locale's.
//
// Projections: none of this depends on the projection, so this runs in
// OSMTILE only (D3).
import { test, expect } from '@playwright/test';

const FILE = 'map-options-pending.html';

// The documents requested under srclang/.
function trackDocuments(page) {
  const urls = [];
  page.on('request', (request) => {
    const match = request.url().match(/\/srclang\/([^/?]+\.mapml)/);
    if (match) urls.push(match[1]);
  });
  return urls;
}

const defined = (page) =>
  page.evaluate(() => !!customElements.get('mapml-viewer'));

test.describe('<map-options pending>', () => {
  test('The viewer waits for it to be filled in, and uses its options', async ({
    page
  }) => {
    const documents = trackDocuments(page);
    await page.goto(FILE, { waitUntil: 'load' });
    await page.waitForTimeout(500);
    expect(await defined(page)).toBe(false);
    expect(documents).toEqual([]);

    await page.evaluate(() => {
      const options = document.querySelector('map-options');
      options.textContent = JSON.stringify({ locale: { lang: 'fr' } });
      options.removeAttribute('pending');
    });
    await page.evaluate(() => customElements.whenDefined('mapml-viewer'));
    await page.getByTestId('viewer').evaluate((v) => v.whenLayersReady());
    expect(await page.evaluate(() => M.options.locale.lang)).toBe('fr');
    expect(documents).toEqual(['roads-fr.mapml']);
  });

  test('Not filled in, the viewer waits no more than two seconds', async ({
    page
  }) => {
    const documents = trackDocuments(page);
    await page.goto(FILE, { waitUntil: 'load' });
    await page.waitForTimeout(500);
    expect(await defined(page)).toBe(false);
    await expect.poll(() => defined(page), { timeout: 3000 }).toBe(true);
    await page.getByTestId('viewer').evaluate((v) => v.whenLayersReady());
    // the default locale, which has no language: the browser's is the map's
    expect(await page.evaluate(() => M.options.locale.lang ?? null)).toBe(null);
    expect(documents).toEqual(['roads-en.mapml']);
  });
});
