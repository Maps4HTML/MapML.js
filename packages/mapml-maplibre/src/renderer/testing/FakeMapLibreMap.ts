import type * as maplibregl from 'maplibre-gl';
import type { MapLibreMapLike } from '../mapLibreMap';

/**
 * Spy `MapLibreMapLike` for handle-class unit tests. Records every
 * mutation as a labelled entry in `callLog` so tests can assert the
 * exact sequence, and maintains just enough internal state
 * (`sources`, `layers`, `#layerOrder`) to satisfy the handles'
 * follow-up reads (`getLayer`, `getSource`, `getPaintProperty`,
 * `getLayoutProperty`, `getLayersOrder()`).
 *
 * Not a full MapLibre emulation — it deliberately omits WebGL,
 * projection, events beyond the ones handles bind, and any tile
 * loading. The bar is: satisfy every call `MapLibreLayers.ts` makes.
 */

/** Payload for an addSource / addLayer / setXProperty / on / off entry. */
export interface CallEntry {
  method: string;
  args: readonly unknown[];
}

interface FakeSource {
  id: string;
  spec: maplibregl.SourceSpecification;
  /** GeoJSON sources record setData payloads; other kinds ignore. */
  data?: GeoJSON.FeatureCollection;
  /** Image sources record updateImage payloads; other kinds ignore. */
  imageUpdates?: Array<{
    url?: string;
    coordinates?: unknown;
  }>;
}

interface FakeLayer {
  id: string;
  spec: maplibregl.LayerSpecification;
  layout: Record<string, unknown>;
  paint: Record<string, unknown>;
}

interface HoverBinding {
  type: string;
  layerId: string;
  listener: (e: maplibregl.MapLayerMouseEvent) => void;
}

export class FakeMapLibreMap implements MapLibreMapLike {
  readonly callLog: CallEntry[] = [];
  readonly sources = new Map<string, FakeSource>();
  readonly layers = new Map<string, FakeLayer>();
  readonly hoverBindings: HoverBinding[] = [];
  /** Insertion order of `addLayer`; permuted by `moveLayer`. */
  #layerOrder: string[] = [];

  #log(method: string, ...args: unknown[]): void {
    this.callLog.push({ method, args });
  }

  // ── sources ─────────────────────────────────────────────────────

  addSource(id: string, source: maplibregl.SourceSpecification): void {
    this.#log('addSource', id, source);
    if (this.sources.has(id)) {
      throw new Error(`FakeMapLibreMap: duplicate source id "${id}"`);
    }
    const entry: FakeSource = { id, spec: source };
    // Wire the setData / updateImage side-effects into our proxy
    // source so handles receive back an object with the expected
    // mutation methods. The `Source` returned by `getSource` must
    // carry the appropriate subclass shape.
    if (source.type === 'geojson') {
      entry.data =
        typeof source.data === 'object' &&
        source.data !== null &&
        (source.data as GeoJSON.FeatureCollection).type === 'FeatureCollection'
          ? (source.data as GeoJSON.FeatureCollection)
          : { type: 'FeatureCollection', features: [] };
    } else if (source.type === 'image') {
      entry.imageUpdates = [];
    }
    this.sources.set(id, entry);
  }

  getSource(id: string): maplibregl.Source | undefined {
    const entry = this.sources.get(id);
    if (!entry) return undefined;
    const log = (m: string, ...a: unknown[]): void => this.#log(m, id, ...a);
    if (entry.spec.type === 'geojson') {
      return {
        type: 'geojson',
        setData(data: GeoJSON.FeatureCollection) {
          entry.data = data;
          log('geojson.setData', data);
        }
      } as unknown as maplibregl.Source;
    }
    if (entry.spec.type === 'image') {
      return {
        type: 'image',
        updateImage(payload: { url?: string; coordinates?: unknown }) {
          entry.imageUpdates!.push(payload);
          log('image.updateImage', payload);
        }
      } as unknown as maplibregl.Source;
    }
    if (entry.spec.type === 'raster') {
      return {
        type: 'raster',
        setTiles(tiles: string[]) {
          log('raster.setTiles', tiles);
        }
      } as unknown as maplibregl.Source;
    }
    return { type: entry.spec.type } as unknown as maplibregl.Source;
  }

  removeSource(id: string): void {
    this.#log('removeSource', id);
    this.sources.delete(id);
  }

  // ── layers ──────────────────────────────────────────────────────

  addLayer(
    spec: maplibregl.LayerSpecification,
    beforeId?: string
  ): void {
    this.#log('addLayer', spec, beforeId);
    if (this.layers.has(spec.id)) {
      throw new Error(`FakeMapLibreMap: duplicate layer id "${spec.id}"`);
    }
    const layoutSrc = (spec as { layout?: Record<string, unknown> }).layout ?? {};
    const paintSrc = (spec as { paint?: Record<string, unknown> }).paint ?? {};
    this.layers.set(spec.id, {
      id: spec.id,
      spec,
      layout: { ...layoutSrc },
      paint: { ...paintSrc }
    });
    if (beforeId !== undefined) {
      const idx = this.#layerOrder.indexOf(beforeId);
      if (idx >= 0) {
        this.#layerOrder.splice(idx, 0, spec.id);
        return;
      }
    }
    this.#layerOrder.push(spec.id);
  }

  getLayer(id: string): maplibregl.StyleLayer | undefined {
    const l = this.layers.get(id);
    if (!l) return undefined;
    return { id: l.id, type: (l.spec as { type: string }).type } as unknown as maplibregl.StyleLayer;
  }

  removeLayer(id: string): void {
    this.#log('removeLayer', id);
    this.layers.delete(id);
    const idx = this.#layerOrder.indexOf(id);
    if (idx >= 0) this.#layerOrder.splice(idx, 1);
  }

  moveLayer(id: string, beforeId?: string): void {
    this.#log('moveLayer', id, beforeId);
    const idx = this.#layerOrder.indexOf(id);
    if (idx < 0) return;
    this.#layerOrder.splice(idx, 1);
    if (beforeId === undefined) {
      // No anchor → top of stack (last in order).
      this.#layerOrder.push(id);
      return;
    }
    const beforeIdx = this.#layerOrder.indexOf(beforeId);
    if (beforeIdx < 0) {
      // Unknown anchor → top of stack, matches MapLibre's behaviour.
      this.#layerOrder.push(id);
      return;
    }
    this.#layerOrder.splice(beforeIdx, 0, id);
  }

  /** Layer ids in current stacking order, bottom → top. */
  layerOrder(): readonly string[] {
    return this.#layerOrder;
  }

  setLayoutProperty(id: string, prop: string, value: unknown): void {
    this.#log('setLayoutProperty', id, prop, value);
    const l = this.layers.get(id);
    if (l) l.layout[prop] = value;
  }

  getLayoutProperty(id: string, prop: string): unknown {
    return this.layers.get(id)?.layout[prop];
  }

  setPaintProperty(id: string, prop: string, value: unknown): void {
    this.#log('setPaintProperty', id, prop, value);
    const l = this.layers.get(id);
    if (l) l.paint[prop] = value;
  }

  getPaintProperty(id: string, prop: string): unknown {
    return this.layers.get(id)?.paint[prop];
  }

  // ── events ──────────────────────────────────────────────────────

  /** Map-level listeners (`on(type, listener)`), by event type. */
  readonly mapListeners = new Map<string, Array<() => void>>();
  /** What {@link getZoom} answers. */
  zoom = 0;

  on(type: string, listener: () => void): void;
  on(
    type: string,
    layer: string,
    listener: (e: maplibregl.MapLayerMouseEvent) => void
  ): void;
  on(
    type: string,
    layerOrListener: string | (() => void),
    listener?: (e: maplibregl.MapLayerMouseEvent) => void
  ): void {
    if (typeof layerOrListener === 'function') {
      this.#log('on', type);
      this.mapListeners.set(type, [...(this.mapListeners.get(type) ?? []), layerOrListener]);
      return;
    }
    this.#log('on', type, layerOrListener);
    this.hoverBindings.push({ type, layerId: layerOrListener, listener: listener! });
  }

  off(type: string, listener: () => void): void;
  off(
    type: string,
    layer: string,
    listener: (e: maplibregl.MapLayerMouseEvent) => void
  ): void;
  off(
    type: string,
    layerOrListener: string | (() => void),
    listener?: (e: maplibregl.MapLayerMouseEvent) => void
  ): void {
    if (typeof layerOrListener === 'function') {
      this.#log('off', type);
      this.mapListeners.set(
        type,
        (this.mapListeners.get(type) ?? []).filter((l) => l !== layerOrListener)
      );
      return;
    }
    this.#log('off', type, layerOrListener);
    const idx = this.hoverBindings.findIndex(
      (b) => b.type === type && b.layerId === layerOrListener && b.listener === listener
    );
    if (idx >= 0) this.hoverBindings.splice(idx, 1);
  }

  /** Call the map-level listeners for `type`. */
  fire(type: string): void {
    for (const l of this.mapListeners.get(type) ?? []) l();
  }

  getZoom(): number {
    return this.zoom;
  }

  getLayersOrder(): string[] {
    return [...this.#layerOrder];
  }

  setGlyphs(glyphsUrl: string | null | undefined): void {
    this.#log('setGlyphs', glyphsUrl);
  }

  setSprite(spriteUrl: unknown): void {
    this.#log('setSprite', spriteUrl);
  }

  // ── helpers for tests ───────────────────────────────────────────

  /**
   * Filter `callLog` down to entries whose method name matches the
   * predicate. Convenient in `expect(map.calls('addLayer')).toHaveLength(3)`.
   */
  calls(method: string): CallEntry[] {
    return this.callLog.filter((c) => c.method === method);
  }

  /** Convenience: was `setLayoutProperty(id, 'visibility', 'none')` ever called? */
  visibilityOf(id: string): 'visible' | 'none' | undefined {
    return this.layers.get(id)?.layout['visibility'] as
      | 'visible'
      | 'none'
      | undefined;
  }
}
