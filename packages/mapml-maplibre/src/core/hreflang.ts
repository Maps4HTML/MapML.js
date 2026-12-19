/**
 * `hreflang`: choosing between alternatives in different languages.
 *
 * Ported from MapML.js: `Util.getOperatingLanguage` and
 * `Util.selectHreflang` (src/mapml/utils/Util.js), and the rel
 * comparison of `<map-link>` (src/map-link.js).
 */
import { M } from '../i18n/locale';

/** An hreflang value as {@link selectHreflang} returns them. */
export const languageTag = (tag: string | null | undefined): string =>
  (tag ?? '').trim().toLowerCase();

/** rel's link types, lowercased and in a set order, to compare rels by. */
export const normalizeRel = (rel: string | null | undefined): string =>
  (rel ?? '').toLowerCase().split(/\s+/).filter(Boolean).sort().join(' ');

/**
 * The language a viewer chooses hreflang alternatives by: lang="fr" or
 * lang="en" on the viewer or an ancestor (the languages of its UI, as
 * in `getViewerLocale`), else the language of the locale a
 * `<map-options>` provides (the browser's, injected by
 * mapml-extension), else the browser's preferred language, else English.
 */
export function operatingLanguage(viewer: Element): string {
  if (viewer.matches(':lang(fr)')) return 'fr';
  if (viewer.matches(':lang(en)')) return 'en';
  return (
    M.options.locale.lang ||
    (typeof navigator !== 'undefined' ? navigator.language : '') ||
    'en'
  );
}

/**
 * Which of a group's hreflang values (BCP 47 tags) suits the language
 * `lang` best, lowercased: `lang` itself or its shortest prefix (fr for
 * fr-CA), else a tag with the same primary subtag (fr-FR for fr-CA),
 * else x-default, else English, else — if `fallbackToFirst` — the first
 * tag. `null` when none is chosen.
 */
export function selectHreflang(
  tags: ReadonlyArray<string | null | undefined>,
  lang: string,
  fallbackToFirst = true
): string | null {
  const primary = (tag: string): string => tag.split('-')[0] ?? '';
  const values = tags.map(languageTag).filter((tag) => tag);
  const subtags = languageTag(lang).split('-');
  const first = subtags[0] ?? '';
  for (let i = subtags.length; i > 0; i--) {
    const prefix = subtags.slice(0, i).join('-');
    if (values.includes(prefix)) return prefix;
  }
  return (
    values.find((tag) => primary(tag) === first) ??
    values.find((tag) => tag === 'x-default') ??
    values.find((tag) => tag === 'en') ??
    values.find((tag) => primary(tag) === 'en') ??
    (fallbackToFirst ? values[0] : undefined) ??
    null
  );
}
