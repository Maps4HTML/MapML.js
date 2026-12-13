// The feature index overlay, read through the contract (docs/CONTRACT.md,
// "Feature index overlay"): a reticle judged by visibility, a live region
// that is visually hidden by the class mapml-screen-reader-output, and the
// rows of its results list.
import { expect } from '@playwright/test';

export const RETICLE = '.mapml-feature-index-box';
export const OVERLAY = 'output.mapml-feature-index';
export const SR_ONLY = /(^|\s)mapml-screen-reader-output(\s|$)/;

/**
 * Expect `viewer`'s reticle to be visible and its overlay's live region not
 * visually hidden (or, with `shown` false, the reverse).
 */
export async function expectOverlay(viewer, shown = true) {
  const reticle = viewer.locator(RETICLE);
  const overlay = viewer.locator(OVERLAY);
  if (shown) {
    await expect(reticle).toBeVisible();
    await expect(overlay).not.toHaveClass(SR_ONLY);
  } else {
    await expect(reticle).toBeHidden();
    await expect(overlay).toHaveClass(SR_ONLY);
  }
}

/**
 * The rows of `viewer`'s results list: one per numbered feature or paging
 * key (`1 Vermont`, `9 More results`), or the single "No features found".
 */
export function results(viewer) {
  return viewer.locator(`${OVERLAY} .mapml-feature-index-content > span`);
}

/** Load `file` and wait for every viewer's layers. */
export async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.evaluate(() =>
    Promise.all(
      [...document.querySelectorAll('mapml-viewer')].map((v) =>
        v.whenLayersReady()
      )
    )
  );
}

/**
 * Run `action` (by default, press `key` with focus in `viewer`'s map) and
 * wait for the move it makes. The listener is in place before it runs.
 */
export async function move(
  viewer,
  key,
  action = () => viewer.page().keyboard.press(key)
) {
  await viewer.evaluate((v) => {
    window.moved = new Promise((resolve) =>
      v.addEventListener('map-moveend', resolve, { once: true })
    );
  });
  await action();
  await viewer.page().evaluate(() => window.moved);
}
