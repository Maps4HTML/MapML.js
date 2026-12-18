import type * as maplibregl from 'maplibre-gl';

import type { RendererLayer } from '../core/LayerGroup';
import type {
  FeatureRendererLayer,
  FocusItemDraft,
  ImageRendererLayer
} from '../core/RendererHandles';
import {
  DEFAULT_FEATURE_PAINT,
  withInlineStyle,
  type PaintOverrides
} from '../core/paintExpressions';
import type { MapLibreMapLike } from './mapLibreMap';
import {
  ensureMapmlWmsTileProtocol,
  MAPML_WMS_TILE_PROTOCOL,
  mapmlWmsTileRegistry
} from './mapLibreWmsProtocol';
import {
  ensureMapmlMapTileProtocol,
  MAPML_MAP_TILE_PROTOCOL,
  mapmlMapTileRegistry,
  mapmlMapTileRegridRegistry,
  mapTileKey,
  prefetchMapTiles
} from './mapLibreMapTileProtocol';
import {
  clearMetaTileCache,
  ensureMapmlMetaTileProtocol,
  MAPML_META_TILE_PROTOCOL,
  mapmlMetaTileRegistry
} from './mapLibreMapmlTileProtocol';
import { ensurePmtilesProtocol } from './mapLibrePmtilesProtocol';
import {
  ensureMapmlZxyTileProtocol,
  MAPML_ZXY_TILE_PROTOCOL,
  mapmlZxyTileRegistry
} from './mapLibreZxyProtocol';
import { tileZoomOffset } from '../core/zoomScale';
import { createRegridContext, regridIsStale, type RegridContext } from './regrid';
import { clampZoom, type TileZoom } from '../core/tileZoom';
import type {
  MapmlTileRendererLayer,
  MapTileRunRendererLayer
} from '../core/RendererHandles';
import type {
  FeatureCollectionLayerOptions,
  ImageLayerOptions,
  ImageLayerUpdate,
  MapmlTileLayerOptions,
  MapTileRunLayerOptions,
  RasterTileLayerOptions,
  WmsTileLayerOptions
} from './MapRenderer';
import type { ImageCrop } from '../core/template';

// Re-export for tests + adapter code that would otherwise reach into
// the internal helpers.
export { mapmlWmsTileRegistry } from './mapLibreWmsProtocol';

/**
 * Compute MapLibre's `beforeId` argument for the semantic "place
 * `movingId` immediately above `belowId`". MapLibre's `moveLayer`
 * signature is "move `id` to be *before* `beforeId`" — where "before"
 * means "beneath" in z-order. So to end up **above** `belowId`, we
 * need to pass the id of the layer currently sitting just above
 * `belowId` as `beforeId`. If nothing sits above `belowId`, we're
 * moving to the top, which is expressed as `beforeId === undefined`.
 *
 * Skips over `movingId` itself when walking the stack — the caller
 * may already be positioned above `belowId`, in which case the next
 * layer above `belowId` is the one currently above the caller.
 *
 * Reads `getLayersOrder()`, never `getStyle()`: `getStyle()` serializes
 * every layer of the style, and a restack calls this once per native
 * layer, so with a large basemap style (hundreds of layers) checking a
 * layer took seconds.
 */
function beforeIdForMoveAbove(
  map: MapLibreMapLike,
  movingId: string,
  belowStackingId: string
): string | undefined {
  const layers = map.getLayersOrder();
  const belowIdx = layers.indexOf(belowStackingId);
  if (belowIdx < 0) return undefined;
  for (let i = belowIdx + 1; i < layers.length; i++) {
    const candidate = layers[i]!;
    if (candidate !== movingId) return candidate;
  }
  return undefined;
}

/** The re-grid `tileLevel` of a link whose tiles have a {@link TileZoom}. */
function tileLevelOption(
  tileZoom: TileZoom | undefined
): { tileLevel?: (level: number) => number } {
  return tileZoom ? { tileLevel: (level) => clampZoom(level, tileZoom) } : {};
}

/**
 * Have a re-gridded source re-request its tiles when the view settles
 * on a level other than the one its cached tiles were drawn from
 * (`regrid.ts` {@link regridIsStale}). `setTiles` with the same URLs
 * reloads every tile in view while the old ones stay on screen until
 * they're replaced. Returns the unsubscribe.
 */
function watchRegridLevel(
  map: MapLibreMapLike,
  ctx: RegridContext,
  sourceTiles: () => Array<[id: string, tiles: string[]]>
): () => void {
  const onMoveEnd = (): void => {
    if (!regridIsStale(ctx)) return;
    for (const [id, tiles] of sourceTiles()) {
      const source = map.getSource(id) as
        | (maplibregl.Source & { setTiles?: (tiles: string[]) => void })
        | undefined;
      source?.setTiles?.(tiles);
    }
  };
  map.on('moveend', onMoveEnd);
  return () => map.off('moveend', onMoveEnd);
}

/**
 * Handle-class family that owns per-layer MapLibre state. Extracted
 * from `MapLibreRenderer`'s id-keyed methods so the tree-owning code
 * in `<map-extent>` / `<map-layer>` (Stages 6–8) can retain a handle
 * instead of a string id + parallel renderer method call.
 *
 * Every handle:
 *   - constructs its MapLibre source + layer in the constructor,
 *   - implements `setVisible` / `setOpacity` / `moveAbove` / `remove`
 *     against the same `MapLibreMapLike` reference,
 *   - is safe to `remove()` more than once (idempotent teardown).
 *
 * The FeatureCollection handle lives in a follow-up commit (its
 * composite fill/line/circle sub-layer semantics warrant a dedicated
 * red→green cycle).
 */

/**
 * `<map-link rel="tile">` \u2192 one raster source + one raster layer.
 * The simplest handle: no per-instance state beyond `id` + the map
 * reference; every op is a one-line MapLibre call.
 */
export class MapLibreRasterTileHandle implements RendererLayer {
  readonly id: string;
  readonly kind = 'raster-tile' as const;
  readonly topStackingId: string;
  #map: MapLibreMapLike;
  #unwatchRegrid: (() => void) | undefined;

  constructor(map: MapLibreMapLike, options: RasterTileLayerOptions) {
    this.#map = map;
    this.id = options.id;
    this.topStackingId = options.id;
    const {
      tiles,
      tileSize = 256,
      scheme = 'xyz',
      attribution,
      minzoom,
      maxzoom,
      bounds,
      visible = true,
      projection = 'OSMTILE',
      tileZoom
    } = options;

    // Where MapLibre's quad tile zoom isn't MapML's (WGS84), or its
    // quad tiles aren't MapML's tiles at all (CBMTILE), the tiles go
    // through `mapmlzxytile://`, which fills the template with MapML's
    // zoom (and row, for TMS), composing CBMTILE's (`regrid.ts`). So do
    // the tiles of a link whose tiles aren't always at the map's zoom,
    // composed out of the zoom they are fetched at.
    const zoomOffset = tileZoomOffset(projection) ?? 0;
    const regrid = createRegridContext(map, projection, {
      tileSize,
      ...tileLevelOption(tileZoom)
    });
    const wrapped = (regrid !== null || zoomOffset !== 0) && tiles.length > 0;
    const wrappedTiles = [
      `${MAPML_ZXY_TILE_PROTOCOL}://${encodeURIComponent(this.id)}/{z}/{x}/{y}`
    ];
    if (wrapped) {
      ensureMapmlZxyTileProtocol();
      mapmlZxyTileRegistry.set(this.id, {
        template: tiles[0]!,
        zoomOffset,
        projection,
        scheme,
        ...(regrid ? { regrid } : {})
      });
      if (regrid) {
        this.#unwatchRegrid = watchRegridLevel(map, regrid, () => [[this.id, wrappedTiles]]);
      }
    }

    const source: maplibregl.RasterSourceSpecification = {
      type: 'raster',
      tiles: wrapped ? wrappedTiles : tiles,
      tileSize,
      scheme: wrapped ? 'xyz' : scheme,
      ...(attribution !== undefined ? { attribution } : {}),
      ...(minzoom !== undefined ? { minzoom } : {}),
      ...(maxzoom !== undefined ? { maxzoom } : {}),
      ...(bounds !== undefined ? { bounds } : {})
    };
    map.addSource(this.id, source);

    map.addLayer({
      id: this.id,
      type: 'raster',
      source: this.id,
      layout: { visibility: visible ? 'visible' : 'none' }
    });
  }

  setVisible(visible: boolean): void {
    if (!this.#map.getLayer(this.id)) return;
    this.#map.setLayoutProperty(
      this.id,
      'visibility',
      visible ? 'visible' : 'none'
    );
  }

  setOpacity(opacity: number): void {
    if (!this.#map.getLayer(this.id)) return;
    this.#map.setPaintProperty(this.id, 'raster-opacity', opacity);
  }

  moveAbove(below?: RendererLayer): void {
    if (!this.#map.getLayer(this.id)) return;
    const beforeId =
      below === undefined
        ? undefined
        : beforeIdForMoveAbove(this.#map, this.id, below.topStackingId);
    this.#map.moveLayer(this.id, beforeId);
  }

  remove(): void {
    if (this.#map.getLayer(this.id)) this.#map.removeLayer(this.id);
    if (this.#map.getSource(this.id)) this.#map.removeSource(this.id);
    mapmlZxyTileRegistry.delete(this.id);
    this.#unwatchRegrid?.();
    this.#unwatchRegrid = undefined;
  }
}

/**
 * `<map-link rel="tile">` WMS-per-tile variant. Shares the raster
 * handle's shape but additionally registers a per-id entry in the
 * module-global {@link mapmlWmsTileRegistry} so the shared
 * `mapmlwmstile://` protocol handler can resolve tile requests.
 */
export class MapLibreWmsTileHandle implements RendererLayer {
  readonly id: string;
  readonly kind = 'wms-tile' as const;
  readonly topStackingId: string;
  #map: MapLibreMapLike;
  #unwatchRegrid: (() => void) | undefined;

  constructor(map: MapLibreMapLike, options: WmsTileLayerOptions) {
    this.#map = map;
    this.id = options.id;
    this.topStackingId = options.id;
    const {
      templateUrl,
      cornerMap,
      tileSize = 256,
      scheme = 'xyz',
      attribution,
      minzoom,
      maxzoom,
      bounds,
      visible = true,
      projection = 'OSMTILE',
      tileZoom
    } = options;

    const zoomOffset = tileZoomOffset(projection) ?? 0;
    const regrid = createRegridContext(map, projection, {
      tileSize,
      ...tileLevelOption(tileZoom)
    });
    // A bbox is the tile's place on screen, so a TMS `y` MapLibre flips
    // is flipped back by the handler. Where MapLibre's quad grid has
    // more rows than MapML's matrix (WGS84), or isn't MapML's tiles at
    // all (CBMTILE), the two flips wouldn't cancel, so neither is made.
    const flipScheme = zoomOffset === 0 && regrid === null ? scheme : 'xyz';
    ensureMapmlWmsTileProtocol();
    mapmlWmsTileRegistry.set(this.id, {
      templateUrl,
      cornerMap,
      scheme: flipScheme,
      tileSize,
      projection,
      zoomOffset,
      ...(regrid ? { regrid } : {})
    });

    // MapLibre expands `{z}/{x}/{y}` (and `{-y}` for tms schemes) in
    // the outer wrapper URL before calling the protocol handler, so
    // the handler receives the concrete numeric coordinates in the
    // URL path.
    const wrappedTiles = [
      `${MAPML_WMS_TILE_PROTOCOL}://${encodeURIComponent(this.id)}/{z}/{x}/{y}`
    ];
    if (regrid) {
      this.#unwatchRegrid = watchRegridLevel(map, regrid, () => [[this.id, wrappedTiles]]);
    }

    const source: maplibregl.RasterSourceSpecification = {
      type: 'raster',
      tiles: wrappedTiles,
      tileSize,
      scheme: flipScheme,
      ...(attribution !== undefined ? { attribution } : {}),
      ...(minzoom !== undefined ? { minzoom } : {}),
      ...(maxzoom !== undefined ? { maxzoom } : {}),
      ...(bounds !== undefined ? { bounds } : {})
    };
    map.addSource(this.id, source);

    map.addLayer({
      id: this.id,
      type: 'raster',
      source: this.id,
      layout: { visibility: visible ? 'visible' : 'none' }
    });
  }

  setVisible(visible: boolean): void {
    if (!this.#map.getLayer(this.id)) return;
    this.#map.setLayoutProperty(
      this.id,
      'visibility',
      visible ? 'visible' : 'none'
    );
  }

  setOpacity(opacity: number): void {
    if (!this.#map.getLayer(this.id)) return;
    this.#map.setPaintProperty(this.id, 'raster-opacity', opacity);
  }

  moveAbove(below?: RendererLayer): void {
    if (!this.#map.getLayer(this.id)) return;
    const beforeId =
      below === undefined
        ? undefined
        : beforeIdForMoveAbove(this.#map, this.id, below.topStackingId);
    this.#map.moveLayer(this.id, beforeId);
  }

  remove(): void {
    if (this.#map.getLayer(this.id)) this.#map.removeLayer(this.id);
    if (this.#map.getSource(this.id)) this.#map.removeSource(this.id);
    mapmlWmsTileRegistry.delete(this.id);
    this.#unwatchRegrid?.();
    this.#unwatchRegrid = undefined;
  }
}

/**
 * `<map-tile>` contiguous-run raster layer. A run of adjacent
 * `<map-tile>` siblings becomes one of these — the MapLibre analog of
 * MapML.js's `MapTileLayer` (a `GridLayer` subclass). Instead of
 * Leaflet's per-tile `<img>` DOM, the run's author-supplied `src`
 * URLs are registered in the module-global {@link mapmlMapTileRegistry}
 * and served on demand by the shared `mapmltile://` protocol handler,
 * keyed by `"z/x/y"` (OSMTILE: `col`/`row`/`zoom` === `x`/`y`/`z`).
 *
 * `setTiles` re-uploads the table on a `<map-tile src>` mutation or a
 * run add/remove and forces MapLibre to reload the affected cells.
 */
export class MapLibreMapTileRunHandle implements MapTileRunRendererLayer {
  readonly id: string;
  readonly kind = 'map-tile-run' as const;
  readonly topStackingId: string;
  #map: MapLibreMapLike;
  /** MapLibre quad tile zoom − the `<map-tile>`s' zoom. */
  #zoomOffset: number;
  #unwatchRegrid: (() => void) | undefined;

  constructor(map: MapLibreMapLike, options: MapTileRunLayerOptions) {
    this.#map = map;
    this.id = options.id;
    this.topStackingId = options.id;
    const {
      tiles,
      tileSize = 256,
      attribution,
      minzoom,
      maxzoom,
      bounds,
      visible = true,
      projection = 'OSMTILE'
    } = options;
    this.#zoomOffset = tileZoomOffset(projection) ?? 0;
    // Floors MapLibre's zoom (see `roundZoom` below).
    const regrid = createRegridContext(map, projection, { tileSize, roundZoom: false });

    ensureMapmlMapTileProtocol();
    if (regrid) {
      // Tables stay keyed by the `<map-tile>`s' own zoom/col/row; the
      // handler composes each quad tile out of the level on screen's.
      mapmlMapTileRegridRegistry.set(this.id, regrid);
      this.#unwatchRegrid = watchRegridLevel(map, regrid, () => [
        [this.id, [`${MAPML_MAP_TILE_PROTOCOL}://${encodeURIComponent(this.id)}/{z}/{x}/{y}`]]
      ]);
    }
    // Re-keyed (so cloned: later external mutation of the caller's Map
    // doesn't silently change what the protocol handler resolves).
    mapmlMapTileRegistry.set(this.id, this.#quadKeyed(tiles));
    // Warm the tile bodies now, in parallel, so the protocol handler
    // serves them from memory instead of opening a fresh connection
    // when MapLibre's scheduler asks for each cell (the port's analog
    // of MapML.js's `<map-tile>` `new Image()` cache-warming trick).
    prefetchMapTiles(tiles.values());

    // MapLibre expands `{z}/{x}/{y}` in the wrapper URL before calling
    // the protocol handler, so the handler receives concrete numeric
    // coordinates in the URL path.
    const wrappedTiles = [
      `${MAPML_MAP_TILE_PROTOCOL}://${encodeURIComponent(this.id)}/{z}/{x}/{y}`
    ];

    const source: maplibregl.RasterSourceSpecification = {
      type: 'raster',
      tiles: wrappedTiles,
      tileSize,
      scheme: 'xyz',
      ...(attribution !== undefined ? { attribution } : {}),
      ...(minzoom !== undefined ? { minzoom } : {}),
      ...(maxzoom !== undefined ? { maxzoom } : {}),
      ...(bounds !== undefined ? { bounds } : {})
    };
    map.addSource(this.id, source);

    map.addLayer({
      id: this.id,
      type: 'raster',
      source: this.id,
      layout: { visibility: visible ? 'visible' : 'none' }
    });

    // Align this source's tile-zoom selection with GeoServer's.
    // GeoServer (mapmlfeatures) *floors* the fractional fit-zoom
    // (`TiledCRS.fitProjectedBoundsToDisplay`): it serves the largest
    // integer zoom whose 256px tiles still fit the requested W×H. A
    // MapLibre raster source defaults to `roundZoom: true`, so at a
    // fractional camera zoom ≥ .5 it *rounds up* and requests one zoom
    // level higher than GeoServer served — the registry misses and the
    // mosaic blanks. Flipping this one source to `roundZoom: false`
    // makes MapLibre floor too, so the requested `z/x/y` always matches
    // the served tiles. `roundZoom` isn't in the public source spec
    // (raster sources hard-set it to `true` in their constructor and
    // ignore it in options), so we set it on the source instance
    // post-add; `TileManager` reads `source.roundZoom` live on the next
    // update. Scoped to THIS source only — every other source (base
    // map, features, images) keeps MapLibre's default rounding.
    const src = map.getSource(this.id) as
      | (maplibregl.Source & { roundZoom?: boolean })
      | undefined;
    if (src) src.roundZoom = false;
  }

  /**
   * `tiles` keyed by the MapLibre quad tile each `<map-tile>` is: its
   * `zoom/col/row` with the zoom moved onto MapLibre's (WGS84's quad
   * grid starts a level above its tile matrix).
   */
  #quadKeyed(tiles: Map<string, string>): Map<string, string> {
    if (this.#zoomOffset === 0) return new Map(tiles);
    const out = new Map<string, string>();
    for (const [key, src] of tiles) {
      const [z, x, y] = key.split('/').map(Number) as [number, number, number];
      out.set(mapTileKey(z + this.#zoomOffset, x, y), src);
    }
    return out;
  }

  setTiles(tiles: Map<string, string>): void {
    mapmlMapTileRegistry.set(this.id, this.#quadKeyed(tiles));
    // Warm the new bodies up front (see the constructor) so the
    // re-request below resolves from memory.
    prefetchMapTiles(tiles.values());
    // The tile-URL template is unchanged, so MapLibre would keep
    // serving cached tiles. `RasterTileSource.setTiles` discards the
    // cache and re-requests every visible cell, picking up the new
    // registry entries. Guarded because the structural
    // `MapLibreMapLike` fake in unit tests may not implement it.
    const source = this.#map.getSource(this.id) as
      | (maplibregl.Source & { setTiles?: (tiles: string[]) => void })
      | undefined;
    source?.setTiles?.([
      `${MAPML_MAP_TILE_PROTOCOL}://${encodeURIComponent(this.id)}/{z}/{x}/{y}`
    ]);
  }

  setVisible(visible: boolean): void {
    if (!this.#map.getLayer(this.id)) return;
    this.#map.setLayoutProperty(
      this.id,
      'visibility',
      visible ? 'visible' : 'none'
    );
  }

  setOpacity(opacity: number): void {
    if (!this.#map.getLayer(this.id)) return;
    this.#map.setPaintProperty(this.id, 'raster-opacity', opacity);
  }

  moveAbove(below?: RendererLayer): void {
    if (!this.#map.getLayer(this.id)) return;
    const beforeId =
      below === undefined
        ? undefined
        : beforeIdForMoveAbove(this.#map, this.id, below.topStackingId);
    this.#map.moveLayer(this.id, beforeId);
  }

  remove(): void {
    if (this.#map.getLayer(this.id)) this.#map.removeLayer(this.id);
    if (this.#map.getSource(this.id)) this.#map.removeSource(this.id);
    mapmlMapTileRegistry.delete(this.id);
    mapmlMapTileRegridRegistry.delete(this.id);
    this.#unwatchRegrid?.();
    this.#unwatchRegrid = undefined;
  }
}

/**
 * `<map-link rel="tile" type="text/mapml">` → N stacked raster runs.
 *
 * The tref points at a per-tile MapML *document* rather than an image.
 * The `mapmlmetatile://` protocol handler fetches + parses each tile
 * and serves the k-th `<map-tile src>`'s bytes for run source `k`, so
 * a single fetched tile can back several stacked raster layers (one
 * per `<map-tile>` run in document order — painter order, bottom run
 * first). Raster runs are *not* composited into one mosaic: each run
 * is its own MapLibre source + layer.
 *
 * The run set starts at `runCount` (default 1) and grows via
 * {@link setRunCount} when a parsed tile reveals more runs than
 * modelled. Growth inserts each new run layer directly above the
 * current top run so the run substack stays contiguous and below any
 * sibling (e.g. the link's harvested feature) layers.
 *
 * `<map-feature>`s in each tile are surfaced to the caller's
 * `onTileParsed` (registered in the shared meta-tile registry) rather
 * than reparented — the owning `<map-link>` harvests them into its own
 * GeoJSON source.
 */
export class MapLibreMapmlTileHandle implements MapmlTileRendererLayer {
  readonly id: string;
  readonly kind = 'mapml-tile' as const;
  topStackingId: string;
  #map: MapLibreMapLike;
  #tileSize: number;
  #attribution: string | undefined;
  #minzoom: number | undefined;
  #maxzoom: number | undefined;
  #bounds: [number, number, number, number] | undefined;
  #visible: boolean;
  #opacity = 1;
  #runCount = 0;
  /** {@link setLevels}. */
  #levels: (RendererLayer | undefined)[] = [];
  /** What the group last placed this handle above ({@link moveAbove}). */
  #below: RendererLayer | undefined;
  #placed = false;
  #unwatchRegrid: (() => void) | undefined;

  constructor(map: MapLibreMapLike, options: MapmlTileLayerOptions) {
    this.#map = map;
    this.id = options.id;
    this.topStackingId = options.id;
    const {
      template,
      runCount = 1,
      tileSize = 256,
      attribution,
      minzoom,
      maxzoom,
      bounds,
      visible = true,
      onTileParsed,
      cornerMap,
      scheme,
      projection = 'OSMTILE',
      tileZoom
    } = options;
    this.#tileSize = tileSize;
    this.#attribution = attribution;
    this.#minzoom = minzoom;
    this.#maxzoom = maxzoom;
    this.#bounds = bounds;
    this.#visible = visible;

    // Floors MapLibre's zoom (see `roundZoom` in `#addRunSource`). With a
    // `tileZoom`, the documents are those of the link's tile zoom.
    const regrid = createRegridContext(map, projection, {
      tileSize,
      roundZoom: false,
      ...tileLevelOption(tileZoom)
    });
    ensureMapmlMetaTileProtocol();
    mapmlMetaTileRegistry.set(this.id, {
      template,
      ...(cornerMap ? { cornerMap } : {}),
      ...(scheme ? { scheme } : {}),
      ...(onTileParsed ? { onTileParsed } : {}),
      projection,
      zoomOffset: tileZoomOffset(projection) ?? 0,
      ...(regrid ? { regrid } : {})
    });
    if (regrid) {
      this.#unwatchRegrid = watchRegridLevel(map, regrid, () =>
        Array.from({ length: this.#runCount }, (_, k) => [this.#runId(k), [this.#runTiles(k)]])
      );
    }

    // At least one run source so MapLibre starts fetching immediately;
    // the first parsed tile calls back with the real run count.
    this.setRunCount(Math.max(1, runCount));
  }

  /** MapLibre source + layer id for run index `k`. */
  #runId(k: number): string {
    return `${this.id}::run${k}`;
  }

  /**
   * Run `k`'s tile URL. MapLibre expands `{z}/{x}/{y}` before invoking
   * the handler, so it receives concrete numeric coordinates plus the
   * run index.
   */
  #runTiles(k: number): string {
    return `${MAPML_META_TILE_PROTOCOL}://${encodeURIComponent(this.id)}/${k}/{z}/{x}/{y}`;
  }

  #addRunSource(k: number, beforeId?: string): void {
    const runId = this.#runId(k);
    const wrappedTiles = [this.#runTiles(k)];
    const source: maplibregl.RasterSourceSpecification = {
      type: 'raster',
      tiles: wrappedTiles,
      tileSize: this.#tileSize,
      scheme: 'xyz',
      ...(this.#attribution !== undefined
        ? { attribution: this.#attribution }
        : {}),
      ...(this.#minzoom !== undefined ? { minzoom: this.#minzoom } : {}),
      ...(this.#maxzoom !== undefined ? { maxzoom: this.#maxzoom } : {}),
      ...(this.#bounds !== undefined ? { bounds: this.#bounds } : {})
    };
    this.#map.addSource(runId, source);
    this.#map.addLayer(
      {
        id: runId,
        type: 'raster',
        source: runId,
        layout: { visibility: this.#visible ? 'visible' : 'none' },
        ...(this.#opacity !== 1
          ? { paint: { 'raster-opacity': this.#opacity } }
          : {})
      },
      beforeId
    );
    // Match GeoServer's floor-based tile-zoom selection (see the note in
    // `MapLibreMapTileRunHandle`'s constructor).
    const src = this.#map.getSource(runId) as
      | (maplibregl.Source & { roundZoom?: boolean })
      | undefined;
    if (src) src.roundZoom = false;
  }

  setRunCount(count: number): void {
    if (count <= this.#runCount) return;
    for (let k = this.#runCount; k < count; k++) {
      // Insert directly above the current top run so the run substack
      // stays contiguous. `undefined` beforeId for the first source
      // lands it on top of the map (fine — nothing else exists yet).
      const beforeId =
        k === 0
          ? undefined
          : beforeIdForMoveAbove(this.#map, this.#runId(k), this.#runId(k - 1));
      this.#addRunSource(k, beforeId);
    }
    this.#runCount = count;
    this.topStackingId = this.#runId(count - 1);
    // The levels over the new runs go back above them.
    if (this.#levels.length > 0) this.#stack(this.#below, this.#placed);
  }

  setLevels(levels: readonly (RendererLayer | undefined)[]): void {
    this.#levels = [...levels];
    for (const level of this.#levels) {
      level?.setVisible(this.#visible);
      level?.setOpacity(this.#opacity);
    }
    this.#stack(this.#below, this.#placed);
  }

  setVisible(visible: boolean): void {
    this.#visible = visible;
    const value = visible ? 'visible' : 'none';
    for (let k = 0; k < this.#runCount; k++) {
      const runId = this.#runId(k);
      if (this.#map.getLayer(runId)) {
        this.#map.setLayoutProperty(runId, 'visibility', value);
      }
    }
    for (const level of this.#levels) level?.setVisible(visible);
  }

  setOpacity(opacity: number): void {
    this.#opacity = clampOpacity(opacity);
    for (let k = 0; k < this.#runCount; k++) {
      const runId = this.#runId(k);
      if (this.#map.getLayer(runId)) {
        this.#map.setPaintProperty(runId, 'raster-opacity', this.#opacity);
      }
    }
    for (const level of this.#levels) level?.setOpacity(this.#opacity);
  }

  moveAbove(below?: RendererLayer): void {
    this.#below = below;
    this.#placed = true;
    this.#stack(below, true);
  }

  /**
   * Stack the runs and the levels among them in painter order, bottom
   * first: `levels[0]`, run 0, `levels[1]`, run 1, … Each lands above
   * the one before; the first above `below`, or, while this handle
   * hasn't been placed by its group (`placeFirst` false), where it is.
   */
  #stack(below: RendererLayer | undefined, placeFirst: boolean): void {
    const map = this.#map;
    const run = (k: number): RendererLayer | undefined => {
      const id = this.#runId(k);
      if (!map.getLayer(id)) return undefined;
      return {
        id,
        kind: 'mapml-tile',
        topStackingId: id,
        moveAbove: (anchor?: RendererLayer) =>
          map.moveLayer(
            id,
            anchor === undefined
              ? undefined
              : beforeIdForMoveAbove(map, id, anchor.topStackingId)
          ),
        setVisible: () => {},
        setOpacity: () => {},
        remove: () => {}
      };
    };
    const sequence: (RendererLayer | undefined)[] = [this.#levels[0]];
    const top = Math.max(this.#runCount, this.#levels.length - 1);
    for (let k = 0; k < top; k++) sequence.push(run(k), this.#levels[k + 1]);
    let anchor = below;
    let first = true;
    for (const layer of sequence) {
      if (layer === undefined) continue;
      if (!first || placeFirst) layer.moveAbove(anchor);
      first = false;
      anchor = layer;
    }
    if (anchor !== undefined && anchor !== below) {
      this.topStackingId = anchor.topStackingId;
    }
  }

  remove(): void {
    for (let k = 0; k < this.#runCount; k++) {
      const runId = this.#runId(k);
      if (this.#map.getLayer(runId)) this.#map.removeLayer(runId);
      if (this.#map.getSource(runId)) this.#map.removeSource(runId);
    }
    this.#runCount = 0;
    mapmlMetaTileRegistry.delete(this.id);
    clearMetaTileCache(this.id);
    this.#unwatchRegrid?.();
    this.#unwatchRegrid = undefined;
  }
}


/**
 * `<map-link rel="image">` \u2192 one MapLibre `image` source + one
 * raster layer with `raster-fade-duration: 0`. `update()` refreshes
 * the source's URL + corner coordinates on the per-`moveend` cadence
 * driven by `<map-link>`'s move listener.
 *
 * Attribution routes through the *layer* metadata rather than the
 * source spec because `ImageSourceSpecification` doesn't declare an
 * `attribution` field \u2014 our `MapmlAttributionControl` walks raster
 * layers looking for a `mapml:attribution` metadata key.
 */
export class MapLibreImageHandle implements ImageRendererLayer {
  readonly id: string;
  readonly kind = 'image' as const;
  readonly topStackingId: string;
  #map: MapLibreMapLike;
  /** The latest update; an older crop that finishes later is dropped. */
  #update = 0;
  /** The `blob:` url of the cropped image drawn now, if any. */
  #croppedUrl: string | undefined;

  constructor(map: MapLibreMapLike, options: ImageLayerOptions) {
    this.#map = map;
    this.id = options.id;
    this.topStackingId = options.id;
    const { url, coordinates, crop, visible = true, attribution } = options;

    // A cropped image is drawn once it has been cropped (see update).
    const source: maplibregl.ImageSourceSpecification = {
      type: 'image',
      url: crop ? TRANSPARENT_IMAGE_URL : url,
      coordinates
    };
    map.addSource(this.id, source);
    if (crop) this.update({ url, coordinates, crop });

    const layerSpec: maplibregl.RasterLayerSpecification = {
      id: this.id,
      type: 'raster',
      source: this.id,
      layout: { visibility: visible ? 'visible' : 'none' },
      paint: { 'raster-fade-duration': 0 }
    };
    if (attribution !== undefined) {
      layerSpec.metadata = { 'mapml:attribution': attribution };
    }
    map.addLayer(layerSpec);
  }

  setVisible(visible: boolean): void {
    if (!this.#map.getLayer(this.id)) return;
    this.#map.setLayoutProperty(
      this.id,
      'visibility',
      visible ? 'visible' : 'none'
    );
  }

  setOpacity(opacity: number): void {
    if (!this.#map.getLayer(this.id)) return;
    this.#map.setPaintProperty(this.id, 'raster-opacity', opacity);
  }

  moveAbove(below?: RendererLayer): void {
    if (!this.#map.getLayer(this.id)) return;
    const beforeId =
      below === undefined
        ? undefined
        : beforeIdForMoveAbove(this.#map, this.id, below.topStackingId);
    this.#map.moveLayer(this.id, beforeId);
  }

  update(payload: ImageLayerUpdate): void {
    const update = ++this.#update;
    if (!payload.crop) {
      this.#show(payload.url, payload.coordinates);
      return;
    }
    void cropImage(payload.url, payload.crop).then(
      (url) => {
        if (update !== this.#update) {
          URL.revokeObjectURL(url);
          return;
        }
        this.#show(url, payload.coordinates);
        this.#croppedUrl = url;
      },
      (error: unknown) => console.warn('<map-link rel="image">: could not load', payload.url, error)
    );
  }

  #show(url: string, coordinates: ImageLayerUpdate['coordinates']): void {
    if (this.#croppedUrl) URL.revokeObjectURL(this.#croppedUrl);
    this.#croppedUrl = undefined;
    const source = this.#map.getSource(this.id);
    if (!source) return;
    // `updateImage` accepts either `{ url }`, `{ coordinates }`, or
    // both. Passing both in a single call skips the intermediate
    // fetch-with-stale-coords state.
    (source as maplibregl.ImageSource).updateImage({ url, coordinates });
  }

  remove(): void {
    this.#update++;
    if (this.#croppedUrl) URL.revokeObjectURL(this.#croppedUrl);
    this.#croppedUrl = undefined;
    if (this.#map.getLayer(this.id)) this.#map.removeLayer(this.id);
    if (this.#map.getSource(this.id)) this.#map.removeSource(this.id);
  }
}

/** A transparent 1x1 PNG, drawn while there is nothing else to draw. */
const TRANSPARENT_IMAGE_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

/**
 * Fetch the image at `url` and return a `blob:` url of its rows `crop`
 * names (fractions of its height from its top), or a transparent image
 * when that is less than a row.
 */
async function cropImage(url: string, crop: ImageCrop): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const image = await createImageBitmap(await response.blob());
  const top = Math.round(crop.top * image.height);
  const height = Math.round(crop.bottom * image.height) - top;
  const canvas = new OffscreenCanvas(image.width, Math.max(1, height));
  if (height > 0) {
    canvas.getContext('2d')!.drawImage(image, 0, top, image.width, height, 0, 0, image.width, height);
  }
  image.close();
  return URL.createObjectURL(await canvas.convertToBlob({ type: 'image/png' }));
}

// ─── Vector-tile handle (pmtiles + XYZ MVT) ─────────────────────

/**
 * Which paint properties MapLibre associates with each style layer
 * type. Used by {@link MapLibreVectorTileHandle.setOpacity} to fan a
 * single `opacity` value across every applicable property on every
 * style layer the handle owns \u2014 mirroring how a `<map-layer>` /
 * `<map-extent>`'s `opacity` cascade lands on the raster / image
 * handles' `raster-opacity` in one push.
 *
 * Values are the exhaustive set of `*-opacity` properties for that
 * layer type per the MapLibre style spec
 * (https://maplibre.org/maplibre-style-spec/layers/). Types not listed
 * (background, sky, hillshade, heatmap) are permissible in a
 * stylesheet but currently receive no opacity cascade \u2014 authors
 * needing that can bake `*-opacity` values into the stylesheet itself.
 */
const VECTOR_TILE_OPACITY_PROPS: Record<string, readonly string[]> = {
  fill: ['fill-opacity'],
  line: ['line-opacity'],
  circle: ['circle-opacity', 'circle-stroke-opacity'],
  symbol: ['text-opacity', 'icon-opacity'],
  'fill-extrusion': ['fill-extrusion-opacity'],
  raster: ['raster-opacity']
};

/**
 * `<map-link rel="tile" type="application/pmtiles">` or `<map-link
 * rel="tile" type="application/vnd.mapbox-vector-tile">` \u2192 one
 * MapLibre `type: "vector"` source plus one style layer per entry
 * in the sibling `<map-link rel="stylesheet"
 * type="application/vnd.maplibre-style+json">`'s `layers[]`.
 *
 * Two source shapes, discriminated by
 * {@link ../renderer/MapRenderer.VectorTileLayerOptions.source}:
 *   - `'pmtiles'` \u2192 `{ type: 'vector', url: 'pmtiles://...' }`,
 *     backed by the `pmtiles://` protocol handler.
 *   - `'xyz-mvt'` \u2192 `{ type: 'vector', tiles: [...] }`, plain
 *     HTTP delivery.
 *
 * The handle owns:
 *   - one MapLibre source (id === `options.id`),
 *   - the list of style layer ids it added (all namespaced with
 *     `options.id` so they don't collide with other vector-tile
 *     handles).
 *
 * `topStackingId` is the last layer added (top of the sub-stack in
 * painter order); `moveAbove` re-inserts each of our layers above
 * the anchor, preserving their internal relative order.
 *
 * `setOpacity` fans across every `*-opacity` property MapLibre
 * associates with the style layer's type, matching how raster /
 * image handles cascade opacity onto their single `raster-opacity`
 * slot.
 */
export class MapLibreVectorTileHandle implements RendererLayer {
  readonly id: string;
  readonly kind = 'vector-tile' as const;
  readonly topStackingId: string;
  #map: MapLibreMapLike;
  #layerIds: readonly string[];
  /**
   * Baseline paint values captured at construction time \u2014 what the
   * stylesheet's `paint` block declared for each `*-opacity` property.
   * Used by {@link setOpacity} to scale the author's declared opacity
   * by the cascade value, rather than clobbering it. Keyed by
   * `${layerId}::${propName}`.
   */
  #baselineOpacity = new Map<string, number>();
  /**
   * Layer types keyed by layer id, so {@link setOpacity} can look up
   * which `*-opacity` properties apply without re-parsing the style
   * layer specs on every call.
   */
  #layerTypes = new Map<string, string>();

  constructor(
    map: MapLibreMapLike,
    options: import('./MapRenderer').VectorTileLayerOptions
  ) {
    this.#map = map;
    this.id = options.id;
    const {
      styleLayers,
      glyphs,
      sprite,
      attribution,
      minzoom,
      maxzoom,
      bounds,
      visible = true
    } = options;

    // Build the MapLibre source spec from the discriminator. The
    // pmtiles branch registers the `pmtiles://` protocol handler on
    // first use; the XYZ MVT branch relies on MapLibre's native
    // HTTP loader with no additional handler.
    let source: maplibregl.SourceSpecification;
    if (options.source === 'pmtiles') {
      ensurePmtilesProtocol();
      source = {
        type: 'vector',
        // MapLibre's pmtiles source consumes `pmtiles://` URLs via
        // the registered protocol handler. If `tileUrl` already
        // carries the scheme (unusual but not impossible \u2014
        // authors mirroring a stock MapLibre style) leave it alone;
        // otherwise prefix it.
        url: options.tileUrl.startsWith('pmtiles://')
          ? options.tileUrl
          : `pmtiles://${options.tileUrl}`,
        ...(attribution !== undefined ? { attribution } : {}),
        ...(minzoom !== undefined ? { minzoom } : {}),
        ...(maxzoom !== undefined ? { maxzoom } : {}),
        ...(bounds !== undefined ? { bounds } : {})
      };
    } else {
      // XYZ MVT: plain HTTP delivery. Tref-substitution already
      // rewrote author-named tokens to MapLibre-native
      // `{x}`/`{y}`/`{z}` by the time we're called.
      source = {
        type: 'vector',
        tiles: [...options.tiles],
        scheme: options.scheme ?? 'xyz',
        ...(attribution !== undefined ? { attribution } : {}),
        ...(minzoom !== undefined ? { minzoom } : {}),
        ...(maxzoom !== undefined ? { maxzoom } : {}),
        ...(bounds !== undefined ? { bounds } : {})
      };
    }

    // Propagate the stylesheet's `glyphs` URL to the map so that
    // `symbol` layers with a `text-field` can resolve their font
    // ranges. Multiple vector-tile handles on the same page with
    // the same URL cost one glyph fetch per range (MapLibre
    // dedupes).
    if (glyphs !== undefined) {
      map.setGlyphs(glyphs);
    }
    // Likewise the `sprite`, for `icon-image` and `*-pattern` paint.
    if (sprite !== undefined) {
      map.setSprite(sprite);
    }

    map.addSource(this.id, source);

    const layerIds: string[] = [];
    for (const styleLayer of styleLayers) {
      // Namespace the layer id with our composite id so multiple
      // vector-tile handles on the same page don't clash on style-
      // layer ids. Authors write short, meaningful ids in their
      // stylesheet ("water", "roads") and we bury them under a
      // unique prefix.
      const originalId = String(styleLayer['id'] ?? `layer-${layerIds.length}`);
      const namespacedId = `${this.id}::${originalId}`;
      const layerType = String(styleLayer['type'] ?? '');
      // Overwrite `source` with our composite id \u2014 the stylesheet's
      // author-declared source (if any) is ignored so it doesn't need
      // to know the MapML-side id.
      const spec = {
        ...styleLayer,
        id: namespacedId,
        source: this.id
      } as unknown as maplibregl.LayerSpecification;

      // Layout: preserve any author layout keys but force
      // visibility from the caller's `visible` flag.
      const layoutIn =
        (styleLayer['layout'] as Record<string, unknown> | undefined) ?? {};
      (spec as { layout: Record<string, unknown> }).layout = {
        ...layoutIn,
        visibility: visible ? 'visible' : 'none'
      };

      // Capture baseline opacity values from the author's paint
      // block so setOpacity can scale, not clobber.
      const paint =
        (styleLayer['paint'] as Record<string, unknown> | undefined) ?? {};
      const opacityProps = VECTOR_TILE_OPACITY_PROPS[layerType] ?? [];
      for (const prop of opacityProps) {
        const declared = paint[prop];
        const baseline =
          typeof declared === 'number' && Number.isFinite(declared)
            ? declared
            : 1;
        this.#baselineOpacity.set(`${namespacedId}::${prop}`, baseline);
      }
      this.#layerTypes.set(namespacedId, layerType);

      map.addLayer(spec);
      layerIds.push(namespacedId);
    }
    this.#layerIds = layerIds;
    this.topStackingId =
      layerIds.length > 0 ? layerIds[layerIds.length - 1]! : this.id;
  }

  setVisible(visible: boolean): void {
    const value = visible ? 'visible' : 'none';
    for (const id of this.#layerIds) {
      if (this.#map.getLayer(id)) {
        this.#map.setLayoutProperty(id, 'visibility', value);
      }
    }
  }

  setOpacity(opacity: number): void {
    const clamped = clampOpacity(opacity);
    for (const id of this.#layerIds) {
      if (!this.#map.getLayer(id)) continue;
      const layerType = this.#layerTypes.get(id) ?? '';
      const props = VECTOR_TILE_OPACITY_PROPS[layerType] ?? [];
      for (const prop of props) {
        const baseline = this.#baselineOpacity.get(`${id}::${prop}`) ?? 1;
        this.#map.setPaintProperty(id, prop, baseline * clamped);
      }
    }
  }

  moveAbove(below?: RendererLayer): void {
    // Walk our owned layers in painter order and re-insert each above
    // the previous anchor. First layer lands above `below`; subsequent
    // layers land above the layer we just moved. Result: our substack
    // sits contiguously above `below.topStackingId`, preserving its
    // internal relative order.
    if (this.#layerIds.length === 0) return;
    let anchorId = below?.topStackingId;
    let previousId: string | undefined;
    for (const id of this.#layerIds) {
      if (!this.#map.getLayer(id)) continue;
      const beforeId =
        previousId === undefined
          ? anchorId === undefined
            ? undefined
            : beforeIdForMoveAbove(this.#map, id, anchorId)
          : beforeIdForMoveAbove(this.#map, id, previousId);
      this.#map.moveLayer(id, beforeId);
      previousId = id;
    }
  }

  remove(): void {
    for (const id of this.#layerIds) {
      if (this.#map.getLayer(id)) this.#map.removeLayer(id);
    }
    if (this.#map.getSource(this.id)) this.#map.removeSource(this.id);
  }
}

/**
 * Sub-layer ids derived from a composite feature-collection `id`. Each
 * concrete MapLibre layer suffixes its geometry role (`:fill`, `:line`,
 * `:circle`) so the composite `id` alone identifies the source and the
 * whole stack; the caller never needs to know the sub-layer names.
 */
export function featureSubLayerIds(
  id: string
): { fill: string; line: string; circle: string } {
  return {
    fill: `${id}:fill`,
    line: `${id}:line`,
    circle: `${id}:circle`
  };
}

/**
 * Global-state property holding the whole MapML zoom level on screen
 * ({@link wholeMapmlZoom}); the renderer keeps it current.
 */
export const MAPML_ZOOM_STATE = 'mapmlZoom';

/**
 * Wrap a geometry-role filter with per-feature zoom gating. Each
 * `<map-feature>` bakes its resolved `min` / `max` into its GeoJSON
 * `properties`, so a data-driven filter reproduces MapML.js's
 * per-feature `_checkRender` gate. MapLibre evaluates `["zoom"]` in a
 * filter at the tile's integer zoom, which can't tell MapML levels
 * apart where they sit at fractional MapLibre zooms (CBMTILE: two
 * levels can even share a tile zoom), so the gate compares the MapML
 * level kept in global state instead.
 */
function featureZoomFilter(
  geomFilter: maplibregl.ExpressionSpecification
): maplibregl.ExpressionSpecification {
  return [
    'all',
    geomFilter,
    ['>=', ['global-state', MAPML_ZOOM_STATE], ['get', 'min']],
    ['<=', ['global-state', MAPML_ZOOM_STATE], ['get', 'max']]
  ] as unknown as maplibregl.ExpressionSpecification;
}

const EMPTY_OVERRIDES: PaintOverrides = { fill: {}, line: {}, circle: {} };

/**
 * Environment passed into every `MapLibreFeatureHandle` so it can
 * delegate cross-cutting concerns (hover / click event handling,
 * keyboard-focus publication, "last composite gone" cleanup) back to
 * the owning renderer without importing it.
 */
export interface FeatureHandleEnvironment {
  onFeatureEnter: (e: maplibregl.MapLayerMouseEvent) => void;
  onFeatureMove: (e: maplibregl.MapLayerMouseEvent) => void;
  onFeatureLeave: (e: maplibregl.MapLayerMouseEvent) => void;
  onFeatureClick: (e: maplibregl.MapLayerMouseEvent) => void;
  /**
   * Publisher for keyboard-focus items. Called with `(sourceId,
   * items)` on every `setFocusItems` and with `(sourceId, [])` on
   * `remove` so proxies drop out of the tab order. Optional so
   * unit tests that don't exercise focus can skip it.
   */
  publishFocusItems?: (
    sourceId: string,
    items: readonly FocusItemDraft[]
  ) => void;
  /**
   * Fired after `remove()` if the map no longer carries any composite
   * feature sub-layer (`*:fill|:line|:circle`). Renderers use this to
   * retract shared hover / content popups that would otherwise linger
   * over an empty map.
   */
  onLastCompositeRemoved?: () => void;
  /**
   * Fired with this composite's source id when it is hidden
   * (`setVisible(false)`, i.e. its `<map-layer>` was unchecked) or
   * removed. Renderers use it to retract a feature popup bound to that
   * composite so it can't linger over a layer that has left the map.
   */
  onCompositeHidden?: (sourceId: string) => void;
}

function clampOpacity(o: number): number {
  if (!Number.isFinite(o)) return 1;
  if (o < 0) return 0;
  if (o > 1) return 1;
  return o;
}

/**
 * `<map-layer>`'s aggregated GeoJSON composite. One geojson source
 * shared by three sub-layers (fill / line / circle), each with its
 * own geometry-role + zoom-range filter and its own hover / click
 * bindings.
 *
 * `topStackingId` is the circle sub-layer id — circle is drawn on
 * top of line, which is drawn on top of fill (painter order).
 */
export class MapLibreFeatureHandle implements FeatureRendererLayer {
  readonly id: string;
  readonly kind = 'feature-collection' as const;
  readonly topStackingId: string;
  #map: MapLibreMapLike;
  #env: FeatureHandleEnvironment;
  #sub: { fill: string; line: string; circle: string };
  #cachedStyle: PaintOverrides = EMPTY_OVERRIDES;
  /** The opacity the group cascade last set; see {@link setOpacity}. */
  #opacity = 1;
  /** Track binding tuples so `off()` can pass the exact-same handler reference. */
  #bindings: Array<{
    type: string;
    layerId: string;
    listener: (e: maplibregl.MapLayerMouseEvent) => void;
  }> = [];

  constructor(
    map: MapLibreMapLike,
    env: FeatureHandleEnvironment,
    options: FeatureCollectionLayerOptions
  ) {
    this.#map = map;
    this.#env = env;
    this.id = options.id;
    this.#sub = featureSubLayerIds(this.id);
    this.topStackingId = this.#sub.circle;

    const { data, visible = true, attribution } = options;
    const source: maplibregl.GeoJSONSourceSpecification = {
      type: 'geojson',
      data,
      ...(attribution !== undefined ? { attribution } : {})
    };
    map.addSource(this.id, source);

    const visLayout = {
      visibility: (visible ? 'visible' : 'none') as 'visible' | 'none'
    };
    // Painter-order: fills at the bottom, then strokes, then points on
    // top. Every filter accepts BOTH the singular geometry type and its
    // `Multi*` sibling (a GeoJSON source's `['geometry-type']` returns
    // the exact author-emitted type — no Multi* collapse).
    map.addLayer({
      id: this.#sub.fill,
      source: this.id,
      type: 'fill',
      filter: featureZoomFilter([
        'in',
        ['geometry-type'],
        ['literal', ['Polygon', 'MultiPolygon']]
      ]),
      paint: { 'fill-color': '#3388ff', 'fill-opacity': 0.2 },
      layout: visLayout
    });
    map.addLayer({
      id: this.#sub.line,
      source: this.id,
      type: 'line',
      filter: featureZoomFilter([
        'any',
        ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]],
        // Polygons stroke their own outline UNLESS the feature builder
        // split their boundary into `<map-span>`-annotated LineString
        // segments (tile-clip edges), in which case `boundaryEmitted`
        // is set and the whole-ring outline is suppressed so tile
        // borders don't show through.
        [
          'all',
          ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]],
          ['!', ['coalesce', ['get', 'boundaryEmitted'], false]]
        ]
      ]),
      paint: {
        // Linked features take MapML.js's link colours (DEFAULT_FEATURE_PAINT)
        'line-color': withInlineStyle(
          'line-color',
          DEFAULT_FEATURE_PAINT['line-color']
        ) as maplibregl.ExpressionSpecification,
        'line-width': withInlineStyle(
          'line-width',
          DEFAULT_FEATURE_PAINT['line-width']
        ) as maplibregl.ExpressionSpecification,
        'line-opacity': 1
      },
      layout: { ...visLayout, 'line-join': 'round', 'line-cap': 'round' }
    });
    map.addLayer({
      id: this.#sub.circle,
      source: this.id,
      type: 'circle',
      filter: featureZoomFilter([
        'in',
        ['geometry-type'],
        ['literal', ['Point', 'MultiPoint']]
      ]),
      paint: {
        'circle-color': '#3388ff',
        'circle-radius': 5,
        'circle-stroke-color': DEFAULT_FEATURE_PAINT[
          'circle-stroke-color'
        ] as maplibregl.ExpressionSpecification,
        'circle-stroke-width': DEFAULT_FEATURE_PAINT[
          'circle-stroke-width'
        ] as maplibregl.ExpressionSpecification
      },
      layout: visLayout
    });

    // Bind hover / click handlers to every sub-layer. MapLibre keys
    // listeners by (event, layerId, handler) so we track the exact
    // handler triple to allow precise `off()` on remove.
    for (const layerId of [this.#sub.fill, this.#sub.line, this.#sub.circle]) {
      this.#bind('mouseenter', layerId, env.onFeatureEnter);
      this.#bind('mousemove', layerId, env.onFeatureMove);
      this.#bind('mouseleave', layerId, env.onFeatureLeave);
      this.#bind('click', layerId, env.onFeatureClick);
    }
  }

  setData(data: GeoJSON.FeatureCollection): void {
    const source = this.#map.getSource(this.id);
    if (!source) return;
    const geojson = source as maplibregl.GeoJSONSource;
    geojson.setData(data);
    // Re-apply cached style so a mid-cycle setData doesn't leave the
    // sub-layers on their defaults. MapLibre preserves paint through
    // setData in practice, but a future refactor that tears down +
    // re-adds sub-layers on data change would silently revert; the
    // re-apply is cheap insurance.
    this.setStyle(this.#cachedStyle);
  }

  setStyle(overrides: PaintOverrides): void {
    this.#cachedStyle = overrides;
    const { fill, line, circle } = this.#sub;
    const map = this.#map;

    if (map.getLayer(fill)) {
      map.setPaintProperty(
        fill,
        'fill-color',
        overrides.fill['fill-color'] ?? DEFAULT_FEATURE_PAINT['fill-color']
      );
    }
    if (map.getLayer(line)) {
      map.setPaintProperty(
        line,
        'line-color',
        withInlineStyle(
          'line-color',
          overrides.line['line-color'] ?? DEFAULT_FEATURE_PAINT['line-color']
        )
      );
      map.setPaintProperty(
        line,
        'line-width',
        withInlineStyle(
          'line-width',
          overrides.line['line-width'] ?? DEFAULT_FEATURE_PAINT['line-width']
        )
      );
      // `line-dasharray` has no meaningful baseline (undefined → solid).
      // Only push when the override provides a value — otherwise let
      // MapLibre keep its own default.
      if (overrides.line['line-dasharray'] !== undefined) {
        map.setPaintProperty(
          line,
          'line-dasharray',
          overrides.line['line-dasharray']
        );
      }
    }
    if (map.getLayer(circle)) {
      map.setPaintProperty(
        circle,
        'circle-color',
        overrides.circle['circle-color'] ?? DEFAULT_FEATURE_PAINT['circle-color']
      );
      map.setPaintProperty(
        circle,
        'circle-radius',
        overrides.circle['circle-radius'] ?? DEFAULT_FEATURE_PAINT['circle-radius']
      );
      map.setPaintProperty(
        circle,
        'circle-stroke-color',
        overrides.circle['circle-stroke-color'] ??
          DEFAULT_FEATURE_PAINT['circle-stroke-color']
      );
      map.setPaintProperty(
        circle,
        'circle-stroke-width',
        overrides.circle['circle-stroke-width'] ??
          DEFAULT_FEATURE_PAINT['circle-stroke-width']
      );
    }
    this.#applyOpacity();
  }

  setFocusItems(items: readonly FocusItemDraft[]): void {
    this.#env.publishFocusItems?.(this.id, items);
  }

  setAttribution(_attribution: string | undefined): void {
    // MapLibre doesn't expose a stable live-update API for source
    // attribution; the initial value from `options.attribution` is
    // baked into the source spec at construction. Callers should pass
    // attribution in `FeatureCollectionLayerOptions` at construction
    // whenever possible.
    void _attribution;
  }

  setVisible(visible: boolean): void {
    const value = visible ? 'visible' : 'none';
    for (const sub of [this.#sub.fill, this.#sub.line, this.#sub.circle]) {
      if (this.#map.getLayer(sub)) {
        this.#map.setLayoutProperty(sub, 'visibility', value);
      }
    }
    // Hiding the composite (layer unchecked) retracts any feature
    // popup bound to it.
    if (!visible) this.#env.onCompositeHidden?.(this.id);
  }

  setOpacity(opacity: number): void {
    this.#opacity = clampOpacity(opacity);
    this.#applyOpacity();
  }

  /**
   * Push the `*-opacity` paint: the style's (or the default) scaled by
   * the opacity the group cascade set, so a later `setStyle` (on every
   * `setData` too) keeps the layer's and extent's opacity, and the
   * author's `fill-opacity` etc. compose with it as CSS opacity does.
   * Polygon fills thus keep their baseline 20% translucency: at
   * `opacity="0.5"` they draw at 10% (MapML.js's default FeatureLayer
   * style).
   */
  #applyOpacity(): void {
    const { fill, line, circle } = this.#sub;
    const map = this.#map;
    const style = this.#cachedStyle;
    const opacity = this.#opacity;
    const scaled = (value: unknown): unknown =>
      opacity === 1
        ? value
        : typeof value === 'number'
          ? value * opacity
          : ['*', opacity, value];
    if (map.getLayer(fill)) {
      map.setPaintProperty(
        fill,
        'fill-opacity',
        scaled(style.fill['fill-opacity'] ?? DEFAULT_FEATURE_PAINT['fill-opacity'])
      );
    }
    if (map.getLayer(line)) {
      map.setPaintProperty(
        line,
        'line-opacity',
        scaled(style.line['line-opacity'] ?? DEFAULT_FEATURE_PAINT['line-opacity'])
      );
    }
    if (map.getLayer(circle)) {
      map.setPaintProperty(circle, 'circle-opacity', opacity);
      map.setPaintProperty(
        circle,
        'circle-stroke-opacity',
        scaled(
          style.circle['circle-stroke-opacity'] ??
            DEFAULT_FEATURE_PAINT['circle-stroke-opacity']
        )
      );
    }
  }

  moveAbove(below?: RendererLayer): void {
    // Composite move: fill first (positioned above `below`), then
    // line above fill, then circle above line. Result: fill/line/
    // circle sit contiguously above `below`'s top-most sub-layer,
    // preserving painter order.
    const { fill, line, circle } = this.#sub;
    if (!this.#map.getLayer(fill)) return;
    const anchorId =
      below === undefined
        ? undefined
        : beforeIdForMoveAbove(this.#map, fill, below.topStackingId);
    this.#map.moveLayer(fill, anchorId);
    if (this.#map.getLayer(line)) {
      const nextAnchor = beforeIdForMoveAbove(this.#map, line, fill);
      this.#map.moveLayer(line, nextAnchor);
    }
    if (this.#map.getLayer(circle)) {
      const nextAnchor = beforeIdForMoveAbove(this.#map, circle, line);
      this.#map.moveLayer(circle, nextAnchor);
    }
  }

  remove(): void {
    // Unbind hover / click handlers before dropping the layers so
    // MapLibre doesn't fire a stale mouseleave against a removed
    // sub-layer.
    for (const b of this.#bindings) {
      this.#map.off(b.type, b.layerId, b.listener);
    }
    this.#bindings.length = 0;
    for (const sub of [this.#sub.fill, this.#sub.line, this.#sub.circle]) {
      if (this.#map.getLayer(sub)) this.#map.removeLayer(sub);
    }
    if (this.#map.getSource(this.id)) this.#map.removeSource(this.id);
    // Drop keyboard-focus proxies for this composite so Tab doesn't
    // land on a stale entry pointing at a removed feature.
    this.#env.publishFocusItems?.(this.id, []);
    // Retract any feature popup bound to this composite before the
    // "last composite" sweep below, so removing one of several layers
    // still closes its own popup.
    this.#env.onCompositeHidden?.(this.id);
    // If the map now carries no composite sub-layers at all, let the
    // renderer retract shared popups / etc.
    if (
      !this.#map.getLayersOrder().some((id) => /:(fill|line|circle)$/.test(id))
    ) {
      this.#env.onLastCompositeRemoved?.();
    }
  }

  // ── internals ───────────────────────────────────────────────────

  #bind(
    type: string,
    layerId: string,
    listener: (e: maplibregl.MapLayerMouseEvent) => void
  ): void {
    this.#map.on(type, layerId, listener);
    this.#bindings.push({ type, layerId, listener });
  }
}
