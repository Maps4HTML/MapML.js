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

/**
 * The language a `<map-layer>` is an alternative in, lowercased: with
 * `src`, its `srclang`; without, its own `lang` (not one it inherits).
 * `''` if it has none: the layer is then no alternative, and always
 * used.
 *
 * Ported from MapML.js `Util.layerLanguage`.
 */
export function layerLanguage(layer: Element): string {
  return languageTag(
    layer.getAttribute('src')
      ? layer.getAttribute('srclang')
      : layer.getAttribute('lang')
  );
}

/**
 * Whether a `<map-layer>` is left out of its map for its language: of
 * the languages of the viewer's layers ({@link layerLanguage}),
 * {@link selectHreflang} chooses the one that suits the map's best, and
 * the layer isn't in it.
 *
 * Ported from MapML.js `Util.isLayerLanguageExcluded`.
 */
export function isLayerLanguageExcluded(
  layer: Element,
  viewer: Element | null
): boolean {
  const own = layerLanguage(layer);
  if (!own || !viewer) return false;
  const tags = Array.from(viewer.children)
    .filter((el) => el.localName === 'map-layer')
    .map(layerLanguage);
  return selectHreflang(tags, operatingLanguage(viewer)) !== own;
}

/**
 * The languages of remote layers' content: for each `<map-layer src>`'s
 * shadow root, the `lang` of the `<mapml->` element its document's
 * content was grafted from (which it leaves behind). Set by
 * `<map-layer>` as it grafts a document.
 */
const remoteLanguages = new WeakMap<ShadowRoot, string | null>();

/** Record `lang` as the language of the content of `root`, a remote layer's shadow root. */
export function setRemoteLanguage(root: ShadowRoot, lang: string | null): void {
  remoteLanguages.set(root, lang);
}

/**
 * An element's language, as HTML defines it: its `lang` attribute or
 * its nearest ancestor's, past shadow roots to their hosts, but not
 * past a remote layer's shadow root, which holds a MapML document's
 * content: its language is that document's (see
 * {@link setRemoteLanguage}). `''` if unknown.
 *
 * Ported from MapML.js `Util.languageOf`.
 */
export function languageOf(el: Node): string {
  let node: Node | null = el;
  while (node) {
    if (node instanceof Element && node.hasAttribute('lang')) {
      return node.getAttribute('lang') ?? '';
    }
    if (node instanceof ShadowRoot) {
      if (remoteLanguages.has(node)) return remoteLanguages.get(node) ?? '';
      node = node.host;
    } else {
      node = node.parentNode;
    }
  }
  return '';
}

/**
 * Of `elements` that are alternatives in different languages, the one
 * whose language (`language(element)`) suits `lang` best, as
 * {@link selectHreflang} chooses: one without a language is the
 * default, as `x-default` is, and of several in the chosen language,
 * the first. `undefined` when there are none.
 *
 * Ported from MapML.js `Util.selectByLanguage`.
 */
export function selectByLanguage<T>(
  elements: ReadonlyArray<T>,
  language: (element: T) => string,
  lang: string
): T | undefined {
  const tags = elements.map((el) => languageTag(language(el)) || 'x-default');
  const selected = selectHreflang(tags, lang);
  return selected === null ? undefined : elements[tags.indexOf(selected)];
}

/**
 * The `<map-caption>` that names a viewer: of its own (its child
 * `<map-caption>`s), the one in the language that best suits the
 * map's, as for a layer's `<map-title>`. `null` when it has none.
 *
 * Ported from MapML.js `Util.mapCaption`.
 */
export function mapCaption(viewer: Element): Element | null {
  const captions = Array.from(viewer.children).filter(
    (child) => child.tagName.toLowerCase() === 'map-caption'
  );
  return (
    selectByLanguage(
      captions,
      (el) => languageOf(el),
      operatingLanguage(viewer)
    ) ?? null
  );
}

/**
 * The `<map-featurecaption>` that names a feature: of its own (its
 * child `<map-featurecaption>`s), the one in the language that best
 * suits `lang`, the map's, as for a layer's `<map-title>`. `null` when
 * it has none. Works on a feature in an XML document (a query
 * response's, a tile's) as on one in the page.
 *
 * Ported from MapML.js `Util.featureCaption`.
 */
export function featureCaption(feature: Element, lang: string): Element | null {
  const captions = Array.from(feature.children).filter(
    (child) => child.tagName.toLowerCase() === 'map-featurecaption'
  );
  return selectByLanguage(captions, (el) => languageOf(el), lang) ?? null;
}
