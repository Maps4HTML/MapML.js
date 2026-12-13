// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/scroll.test.js. Upstream ran in one persistent
// context, widened a textarea so the page could scroll sideways, then Tabbed
// into the map, pressed ArrowRight and, after fixed sleeps, checked that
// window.scrollX was still 0. It never checked that the page would have
// scrolled, and only ArrowRight could show a scroll from (0,0).
//
// Here each test loads its own page (D4), in CBMTILE on upstream's fixture
// and again in OSMTILE on a counterpart, historyOSMTILE.html (D3). The page is
// made scrollable both ways and scrolled to (100,100), so a scroll in any
// direction shows, and each move is waited for (map-moveend) instead of a
// sleep. Upstream's check is made for all four arrow keys.
//
// Added (moved in from MapML-MapLibre tests/scroll.spec.ts): the mouse wheel
// over the map zooms it without scrolling the page, and, so that neither test
// can pass because the page can't scroll, the same keys and wheel do scroll
// it when the map isn't their target.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { move, open } from '../../helpers/featureIndex.js';

const PROJECTIONS = {
  CBMTILE: 'mapml-viewer.html',
  OSMTILE: 'historyOSMTILE.html'
};

// Where the page is scrolled to before each check.
const SCROLLED = { x: 100, y: 100 };

// The direction the page scrolls for each arrow key when nothing stops it.
const KEYS = {
  ArrowRight: { x: 1, y: 0 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowUp: { x: 0, y: -1 }
};

const viewer = (page) => page.getByTestId('testviewer');

const scrollPosition = (page) =>
  page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }));

const scrollTo = (page, { x, y }) =>
  page.evaluate(([x, y]) => window.scrollTo(x, y), [x, y]);

// Load the page and make it scrollable, in both directions, well beyond the
// map, which stays in view at the top left.
async function openScrollable(page, file) {
  await open(page, file);
  await page.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.style.width = '3000px';
    spacer.style.height = '3000px';
    document.body.appendChild(spacer);
  });
}

// The page has scrolled away from SCROLLED in the direction `d`, and stopped:
// key scrolling is animated, and a scrollTo() during the animation is lost.
async function expectScrolled(page, d) {
  await expect
    .poll(() =>
      page.evaluate(async (from) => {
        const at = () => [window.scrollX, window.scrollY];
        const before = at();
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50)));
        const [x, y] = at();
        if (x !== before[0] || y !== before[1]) return 'scrolling';
        return { x: Math.sign(x - from.x), y: Math.sign(y - from.y) };
      }, SCROLLED)
    )
    .toEqual(d);
}

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Scroll test (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await openScrollable(page, file);
      });

      test('Scrolling the map does not scroll the document', async ({
        page
      }) => {
        // Focus the map before scrolling: focus scrolls a partly hidden
        // element into view.
        await page.keyboard.press('Tab');
        await scrollTo(page, SCROLLED);
        for (const key of Object.keys(KEYS)) {
          await move(viewer(page), key);
          expect(await scrollPosition(page), key).toEqual(SCROLLED);
        }
      });

      test('The mouse wheel over the map moves it and does not scroll the document', async ({
        page
      }) => {
        await scrollTo(page, SCROLLED);
        const box = await viewer(page).boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        // Waiting for the move is what shows the map took the wheel. How far
        // one notch zooms differs (MapML-OpenLayers zooms a third of a level).
        await move(viewer(page), null, () => page.mouse.wheel(0, -100));
        expect(await scrollPosition(page)).toEqual(SCROLLED);
        await move(viewer(page), null, () => page.mouse.wheel(0, 100));
        expect(await scrollPosition(page)).toEqual(SCROLLED);
      });

      test('The arrow keys scroll the document when the map is not focused', async ({
        page
      }) => {
        for (const [key, direction] of Object.entries(KEYS)) {
          await scrollTo(page, SCROLLED);
          await page.keyboard.press(key);
          await expectScrolled(page, direction);
        }
      });

      test('The mouse wheel scrolls the document outside the map', async ({
        page
      }) => {
        await scrollTo(page, SCROLLED);
        const box = await viewer(page).boundingBox();
        await page.mouse.move(box.x + box.width + 200, box.y + box.height / 2);
        await page.mouse.wheel(0, 100);
        await expectScrolled(page, { x: 0, y: 1 });
      });
    }
  );
}
