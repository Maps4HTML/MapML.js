// Port-specific, kept (test/docs/PLAN.md, D1): M.options' keys are frozen
// (MapML-Leaflet freezes nothing). The rest of what it tested is in the cross-
// port suite, test/e2e.
import { expect, test } from './hermetic-test';

/**
 * What stays of MapML-MapLibre's locale tests. The locales themselves (en
 * and fr built in from mapml-extension, `:lang()` resolution, `<map-options>`,
 * English as the default whatever the browser's language) and where their
 * strings appear are tested for every implementation by mapml-test's
 * mapml-viewer/localization.test.js. What remains here is particular to
 * MapML-MapLibre: `M.options` holds `locale`, `localeEn` and `localeFr`, the
 * latter two frozen. (The user-location dot as a tab stop moved to mapml-test
 * mapml-viewer/locateButton.test.js, port tests batch 10.)
 *
 * Fixture: `demo/i18n.html` — 2 viewers, `lang="en"|"fr"`.
 */

test.describe('locale — M globals', () => {
  test('M.options exposes locale + the English and French bundles, frozen', async ({
    page
  }) => {
    await page.goto('/demo/i18n.html', { waitUntil: 'networkidle' });
    await page.waitForFunction(
      () => (window as unknown as { M?: { options: unknown } }).M !== undefined
    );

    const shape = await page.evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const opts = (window as any).M.options;
      return {
        keys: Object.keys(opts).sort(),
        localeIsPlainObject:
          typeof opts.locale === 'object' && typeof opts.locale.cmBack === 'string',
        localeEnFrozen: Object.isFrozen(opts.localeEn),
        localeFrFrozen: Object.isFrozen(opts.localeFr)
      };
    });

    expect(shape.keys).toEqual(
      [
        'announceMovement',
        'announceScale',
        'defaultExtCoor',
        'defaultLocCoor',
        'featureIndexOverlayOption',
        'locale',
        'localeEn',
        'localeFr'
      ].sort()
    );
    expect(shape.localeIsPlainObject).toBe(true);
    expect(shape.localeEnFrozen).toBe(true);
    expect(shape.localeFrFrozen).toBe(true);
  });
});
