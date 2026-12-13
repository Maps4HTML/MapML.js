// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/tms.test.js, which read the src of the <img>s in
// Leaflet's first four .mapml-tile-group elements, in one persistent context,
// on tiles fetched from maps4html.org.
//
// What it meant: a <map-link tms> counts tile rows up from the bottom (the
// Tile Map Service convention), so each tile is drawn in its place. Now judged
// by what the viewers paint (D5), on tms.html (WGS84, upstream's projection)
// and tmsOSMTILE.html: the same view of a TMS tileset (vendored in
// data/tiles/tms) through the tms link, through <map-tile>s placed at their
// top-origin rows, and through the link without tms, which must paint like
// <map-tile>s with the rows swapped.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import {
  differingPixels,
  settledMapPixels,
  trackRequests
} from '../../helpers/render.js';

const PROJECTIONS = {
  WGS84: 'tms.html',
  OSMTILE: 'tmsOSMTILE.html'
};

// The middle 200px of each 300px viewer: it straddles the boundaries between
// the four tiles, so swapping the rows changes every quarter of it.
const SIZE = 200;
// How far (0-255, in any channel) two pixels may differ and still be the
// same (MapLibre's GPU rounding); misplaced tiles differ by far more.
const SAME = 2;
const TILE = /\/tiles\/tms\/\d+\/\d+\/\d+\.png$/;

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(`TMS tile rows (${projection})`, { tag: `@${projection}` }, () => {
    requires(test, projection);

    test('a tms link draws each tile in its place', async ({ page }) => {
      const requests = trackRequests(page, TILE);
      await page.goto(file, { waitUntil: 'networkidle' });
      await page.waitForLoadState('load');
      await page.evaluate(() =>
        Promise.all(
          [...document.querySelectorAll('mapml-viewer')].map((v) =>
            v.whenLayersReady()
          )
        )
      );
      const tms = await settledMapPixels(page, '#tms', SIZE);
      const reference = await settledMapPixels(page, '#reference', SIZE);
      const xyz = await settledMapPixels(page, '#xyz', SIZE);
      const swapped = await settledMapPixels(page, '#swapped', SIZE);
      // Every tile the viewers asked for exists: the view is the painting's
      // four zoom 1 tiles.
      expect(requests.count(TILE), 'tile requests').toBeGreaterThan(0);
      expect(requests.failed, 'failed tile requests').toEqual([]);

      // The tms link paints the painting the way <map-tile>s at the matching
      // top-origin rows do...
      expect(
        (await differingPixels(page, tms, reference, SAME)).length,
        'pixels differing from the placed tiles'
      ).toBe(0);
      // ...while without tms the same link counts rows from the top, and
      // paints them swapped...
      expect(
        (await differingPixels(page, xyz, swapped, SAME)).length,
        'pixels differing without tms from the swapped tiles'
      ).toBe(0);
      // ...which the comparison tells apart.
      expect(
        (await differingPixels(page, swapped, reference, SAME)).length,
        'pixels differing between the swapped and placed tiles'
      ).toBeGreaterThan(0);
    });
  });
}
