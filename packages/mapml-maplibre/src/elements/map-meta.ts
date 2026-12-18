import { isMapMetaName } from '../core/mapMeta';

const CS_VALUES = ['tcrs', 'tilematrix', 'pcrs', 'gcrs', 'map', 'tile'];

/**
 * `<map-meta>` — author-supplied default for `projection` / `extent` / `cs` /
 * `zoom`. Mirrors MapML.js's element of the same name but stays intentionally
 * minimal: it carries `name` and `content` attributes and exposes them as
 * typed getters. Consumers (`<mapml-viewer>`, `<map-layer>`) look up child
 * `<map-meta>` elements and pull the relevant content via the parsers in
 * `src/core/mapMeta.ts`.
 *
 * `<map-meta>` produces no visible output and registers no MapLibre layer.
 */
export class MapMeta extends HTMLElement {
  static readonly observedAttributes = ['name', 'content'] as const;

  /** Returns the `name` attribute, or `null` if absent. */
  get name(): string | null {
    return this.getAttribute('name');
  }
  /** As MapML.js `map-meta.js`: only `projection`, `extent`, `cs` and `zoom` are set. */
  set name(value: string) {
    if (isMapMetaName(value)) this.setAttribute('name', value);
  }

  /** Raw `content` attribute value, or `null` if absent. */
  get content(): string | null {
    return this.getAttribute('content');
  }
  /** As MapML.js `map-meta.js`: a `cs` meta takes only a coordinate system. */
  set content(value: string) {
    if (this.name === 'cs' && !CS_VALUES.includes(value)) return;
    this.setAttribute('content', value);
  }
}
