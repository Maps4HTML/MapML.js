// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/mapml-viewer/mapml-viewer-unknown-projection.test.js
// (issue 980).
//
// Setting a viewer's projection property to a name no projection is defined
// by waits for one to be defined (5 seconds), then reports the uncaught
// error "Undefined projection: <name>", and leaves the viewer as it was
// (docs/CONTRACT.md, "Custom projections"). Upstream slept 6 seconds in one
// persistent context and checked only the error; here each test loads its
// own page (D4), in CBMTILE on upstream's fixture and in OSMTILE on a
// counterpart (D3), waits for the error itself, and checks that the
// projection and what the map draws (D5) are unchanged.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import {
  countDifferingPixels,
  settledMapPixels
} from '../../../helpers/render.js';

const PROJECTIONS = {
  CBMTILE: 'mapml-viewer-unknown-projection.html',
  OSMTILE: 'mapml-viewer-unknown-projectionOSMTILE.html'
};

const VIEWER = '[data-testid="testviewer"]';
// The middle of the map, clear of the controls.
const SIZE = 360;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const SAME = 2;

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Playwright mapml-viewer issue-980 test (${projection})`,
    { tag: `@${projection}` },
    () => {
      test.beforeEach(async ({ page }) => {
        requires(test, projection);
        await page.goto(file, { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
      });

      test('mapml-viewer projection set to unknown prj errors to console', async ({
        page
      }) => {
        const viewer = page.getByTestId('testviewer');
        const before = await settledMapPixels(page, VIEWER, SIZE);

        const error = page.waitForEvent('pageerror', { timeout: 10000 });
        await viewer.evaluate((v) => (v.projection = 'unknown'));
        expect((await error).message).toBe('Undefined projection: unknown');

        // the viewer is as it was
        await expect(viewer).toHaveAttribute('projection', projection);
        await expect(viewer).toHaveJSProperty('projection', projection);
        const after = await settledMapPixels(page, VIEWER, SIZE);
        expect(await countDifferingPixels(page, before, after, SAME)).toBe(0);
      });
    }
  );
}
