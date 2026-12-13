import { coalesced } from '../coalesce';
import {
  compileMapStyle,
  type CompiledRule
} from '../mapStyleCompiler';
import { compilePaintOverrides } from '../paintExpressions';
import type {
  FeatureRendererLayer,
  FocusItemDraft
} from '../RendererHandles';
import { MapmlLayerGroup, type MapmlLayerGroupOptions } from './MapmlLayerGroup';

/**
 * Anything the aggregator can pull GeoJSON + focus-item drafts from.
 * `<map-feature>` will implement this in Stage 7; Stage 4 tests use
 * a plain-object stub.
 */
export interface MapFeatureLike {
  /**
   * One `<map-feature>` may resolve to zero or more GeoJSON features
   * (e.g. a `<map-geometry>` group with multiple `<map-line>` shapes).
   * Called on every rebuild; return an empty array to opt out of this
   * cycle (e.g. connected but not yet upgraded).
   */
  toGeoJsonFeatures(): GeoJSON.Feature[];
  /**
   * Focus item draft matching the shape `FeatureFocusIndex` expects,
   * minus `sourceId` (assigned by the aggregator). Optional — a
   * feature with no popup + no caption may skip the draft.
   */
  toFocusItemDraft?(): FocusItemDraft | null;
}

/**
 * Anything that contributes CSS text to the layer's paint. Same
 * shape as the existing `StyleContributor` in `map-layer.ts`.
 */
export interface StyleContributor {
  readonly cssText: string;
  readonly isActive: boolean;
}

export interface FeatureAggregatorOptions extends MapmlLayerGroupOptions {
  /** Factory that produces the composite feature handle on first non-empty rebuild. */
  handleFactory: (id: string) => FeatureRendererLayer;
}

let nextHandleId = 0;

/**
 * `MapmlLayerGroup` subclass that owns:
 *   - a `Set<MapFeatureLike>` of registered features,
 *   - a `Set<StyleContributor>` of registered style contributors,
 *   - a lazily-created `FeatureRendererLayer` handle (via the caller-
 *     provided factory).
 *
 * Any register / unregister / manual `invalidate()` schedules a
 * microtask-coalesced rebuild that:
 *   1. Concatenates GeoJSON from every feature (`toGeoJsonFeatures`).
 *   2. Assigns monotonic ids (0..N-1) to match MapLibre's
 *      `queryRenderedFeatures` pop-up nav expectations.
 *   3. Compiles active `<map-style>` contributors into
 *      `PaintOverrides` and pushes via `handle.setStyle`.
 *   4. Publishes focus item drafts via `handle.setFocusItems` — gated
 *      on `effectiveRendered()` so unchecked / disabled groups clear
 *      their proxies from the tab order.
 *   5. Pushes the current `attribution` string (may be `undefined`).
 *
 * When the aggregate becomes empty, the handle is `.remove()`d and
 * dropped; a subsequent register spins up a fresh handle via the
 * factory.
 */
export class FeatureAggregatorGroup extends MapmlLayerGroup {
  #features = new Set<MapFeatureLike>();
  #styles = new Set<StyleContributor>();
  #attribution: string | undefined;
  #handleFactory: (id: string) => FeatureRendererLayer;
  #handle: FeatureRendererLayer | null = null;
  #scheduleRebuild: () => void;

  constructor(id: string, options: FeatureAggregatorOptions) {
    super(id, options);
    this.#handleFactory = options.handleFactory;
    this.#scheduleRebuild = coalesced(() => this.#rebuild());
    // Republish focus items on effective-visibility flip: the visible
    // set of focus proxies must match the visible layer state, and
    // the primitive doesn't know about focus items — only we do.
    this.onEffectiveRenderedChange(() => {
      if (this.#handle !== null) this.invalidate();
    });
  }

  // ── registration ────────────────────────────────────────────────

  registerFeature(f: MapFeatureLike): void {
    if (this.#features.has(f)) return;
    this.#features.add(f);
    this.invalidate();
  }

  unregisterFeature(f: MapFeatureLike): void {
    if (!this.#features.delete(f)) return;
    this.invalidate();
  }

  registerStyle(s: StyleContributor): void {
    if (this.#styles.has(s)) return;
    this.#styles.add(s);
    this.invalidate();
  }

  unregisterStyle(s: StyleContributor): void {
    if (!this.#styles.delete(s)) return;
    this.invalidate();
  }

  setAttribution(attribution: string | undefined): void {
    if (this.#attribution === attribution) return;
    this.#attribution = attribution;
    this.invalidate();
  }

  invalidate(): void {
    this.#scheduleRebuild();
  }

  // ── inspection (for tests + LayerControl integration) ───────────

  get featureCount(): number {
    return this.#features.size;
  }

  get styleCount(): number {
    return this.#styles.size;
  }

  get handle(): FeatureRendererLayer | null {
    return this.#handle;
  }

  // ── internals ───────────────────────────────────────────────────

  #rebuild(): void {
    const features: GeoJSON.Feature[] = [];
    for (const f of this.#features) {
      for (const g of f.toGeoJsonFeatures()) features.push(g);
    }
    // Monotonic ids so MapLibre's `queryRenderedFeatures` hits map
    // back deterministically. Assign in aggregate order — matches
    // MapML.js's `<map-layer>#rebuildFeatures`.
    features.forEach((f, i) => {
      f.id = i;
    });

    // Empty aggregate: tear down the handle (if any) and skip the
    // push path. A follow-up register triggers a fresh factory call.
    if (features.length === 0) {
      if (this.#handle !== null) {
        this.#handle.remove();
        this.removeLayer(this.#handle);
        this.#handle = null;
      }
      return;
    }

    // Lazy handle: first non-empty rebuild.
    if (this.#handle === null) {
      const id = `feat-${++nextHandleId}`;
      this.#handle = this.#handleFactory(id);
      this.addLayer(this.#handle);
    }

    // Aggregate style contributors.
    const rules: CompiledRule[] = [];
    for (const style of this.#styles) {
      if (!style.isActive) continue;
      const compiled = compileMapStyle(style.cssText);
      // Warnings are the compiler's own concern; caller may pipe them
      // to `console.warn` in production. We suppress here to keep
      // tests noise-free.
      rules.push(...compiled.rules);
    }
    const overrides = compilePaintOverrides(rules);

    // Focus items: gated on effective visibility. When invisible we
    // publish an empty list so keyboard-focus proxies come out of
    // the tab order.
    const focusItems: FocusItemDraft[] = [];
    if (this.effectiveRendered()) {
      for (const f of this.#features) {
        const draft = f.toFocusItemDraft?.();
        if (draft !== undefined && draft !== null) focusItems.push(draft);
      }
    }

    // Push in order: geometry first, then style, then focus items,
    // then attribution. Matches `MapLayer.#rebuildFeatures` and keeps
    // the initial paint from flashing default before overrides land.
    this.#handle.setData({ type: 'FeatureCollection', features });
    this.#handle.setStyle(overrides);
    this.#handle.setFocusItems(focusItems);
    this.#handle.setAttribution(this.#attribution);
  }
}
