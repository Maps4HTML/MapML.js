// The search control (CONTRACT.md, "Search control"), for the core/search*
// specs. Every element is found by its contract class; Playwright's CSS
// locators pierce the viewer's shadow root.
import { expect } from '@playwright/test';

// Load a fixture and wait for its viewer's layers (docs/PLAN.md, D4).
export async function openSearchPage(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.evaluate(() =>
    document.querySelector('mapml-viewer').whenLayersReady()
  );
}

export const searchButton = (page) =>
  page.getByTestId('search-control').locator('.mapml-search-button');
export const searchPanel = (page) => page.locator('.mapml-search-panel');
export const searchInput = (page) => page.locator('.mapml-search-input');
export const searchClose = (page) => page.locator('.mapml-search-close');
export const searchResults = (page) => page.locator('.mapml-search-result');

export const expectSearchEnabled = (page, enabled = true) =>
  expect(searchButton(page)).toHaveAttribute(
    'aria-disabled',
    enabled ? 'false' : 'true'
  );

// Open the panel with the button; it opens with the input focused.
export async function openSearchPanel(page) {
  await searchButton(page).click();
  await expect(searchPanel(page)).toHaveClass(/mapml-search-panel-open/);
  await expect(searchInput(page)).toBeFocused();
}

export async function expectPanelClosed(page) {
  await expect(searchPanel(page)).not.toHaveClass(/mapml-search-panel-open/);
  await expect(searchPanel(page)).toHaveAttribute('hidden', '');
}

// The viewer's public view: its centre and its zoom.
export const viewOf = (page) =>
  page.evaluate(() => {
    const v = document.querySelector('mapml-viewer');
    return { lat: +v.lat, lon: +v.lon, zoom: +v.zoom };
  });

// Wait for the map to be fitted to a [west, south, east, north] box from a
// zoom below it: centred on it (to upstream's precision, half a degree) and
// zoomed in past `fromZoom`. The fixtures start within half a degree of the
// places they search for, so it's the zoom that shows the map moved.
export async function expectFittedTo(
  page,
  [west, south, east, north],
  fromZoom
) {
  const lat = (south + north) / 2;
  const lon = (west + east) / 2;
  await expect
    .poll(async () => {
      const v = await viewOf(page);
      return (
        Math.abs(v.lat - lat) < 0.5 &&
        Math.abs(v.lon - lon) < 0.5 &&
        v.zoom > fromZoom
      );
    })
    .toBe(true);
}

// Wait for the map to be centred on a point at `zoom`.
export async function expectCentredOn(page, { lat, lon }, zoom) {
  await expect
    .poll(async () => {
      const v = await viewOf(page);
      return (
        Math.abs(v.lat - lat) < 0.05 &&
        Math.abs(v.lon - lon) < 0.05 &&
        v.zoom === zoom
      );
    })
    .toBe(true);
}

// Count the requests to the endpoints whose path contains `path`, keeping
// their URLs.
export function countRequests(page, path) {
  const urls = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes(path))
      urls.push(request.url());
  });
  return urls;
}
