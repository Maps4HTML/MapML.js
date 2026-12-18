import type * as maplibregl from 'maplibre-gl';

import type { RendererLayer } from '../core/LayerGroup';
import {
  pcrsToGcrs,
  pcrsToTcrs,
  projectionPcrsBounds,
  projectionTileSize,
  tileMatrixRows,
  tilematrixToPcrs
} from '../core/crs';
import { isWebMercatorProjection } from '../core/projection';
import { clampZoom } from '../core/tileZoom';
import { isFlatView } from './mapLibreMap';
import type { CustomTileLayerOptions, MapRenderer } from './MapRenderer';

// As Leaflet's GridLayer `keepBuffer`: tiles this many rows/columns
// outside the view are kept, so a small pan doesn't create them again.
const KEEP_BUFFER = 2;
const MAX_TILES = 400;

interface CustomTile {
  element: HTMLDivElement;
  zoom: number;
  col: number;
  row: number;
}

/**
 * `<map-link rel="tile">` without a `tref`: tiles drawn by the author.
 * Ported from MapML.js `TemplatedTileLayer.createTile`, which gives
 * every tile a `<div>` the author fills from the link's `tileloadstart`
 * event. MapLibre draws tiles with WebGL, so the `<div>`s live in a
 * container over the map's canvas, beneath its controls, laid out on
 * every frame from the tile matrix the way the debug grid is
 * (`DebugOverlay`): each tile's corners projected through MapLibre.
 *
 * A DOM layer can't sit between WebGL layers, so the custom tiles are
 * drawn above the map's other content. An invisible `background`
 * layer holds the handle's place in MapLibre's layer stack, so other
 * handles can still be moved above it. A tile is an axis-aligned box
 * only in a flat view; in a globe or tilted view nothing is drawn.
 */
export class MapLibreCustomTileHandle implements RendererLayer {
  readonly id: string;
  readonly kind = 'custom-tile' as const;
  readonly topStackingId: string;
  #map: maplibregl.Map;
  #renderer: Pick<MapRenderer, 'getZoom' | 'getViewPcrsBounds'>;
  #options: CustomTileLayerOptions;
  #visible: boolean;
  #container: HTMLDivElement;
  #tiles = new Map<string, CustomTile>();
  #onRender = (): void => this.#update();

  constructor(
    map: maplibregl.Map,
    renderer: Pick<MapRenderer, 'getZoom' | 'getViewPcrsBounds'>,
    options: CustomTileLayerOptions
  ) {
    this.#map = map;
    this.#renderer = renderer;
    this.#options = options;
    this.id = options.id;
    this.topStackingId = options.id;
    this.#visible = options.visible ?? true;
    map.addLayer({
      id: this.id,
      type: 'background',
      layout: { visibility: 'none' },
      paint: { 'background-opacity': 0 }
    });
    const container = document.createElement('div');
    container.className = 'mapml-custom-tile-container';
    container.style.cssText =
      'position:absolute;inset:0;overflow:hidden;pointer-events:none';
    const mapContainer = map.getContainer();
    mapContainer.insertBefore(
      container,
      mapContainer.querySelector('.maplibregl-control-container')
    );
    this.#container = container;
    map.on('render', this.#onRender);
    this.#update();
  }

  setVisible(visible: boolean): void {
    this.#visible = visible;
    this.#update();
  }

  setOpacity(opacity: number): void {
    this.#container.style.opacity = opacity === 1 ? '' : String(opacity);
  }

  moveAbove(): void {
    // Always above the canvas; only the anchor layer moves.
    if (this.#map.getLayer(this.id)) this.#map.moveLayer(this.id);
  }

  remove(): void {
    this.#map.off('render', this.#onRender);
    if (this.#map.getLayer(this.id)) this.#map.removeLayer(this.id);
    this.#removeTiles();
    this.#container.remove();
  }

  #removeTiles(): void {
    for (const { element } of this.#tiles.values()) element.remove();
    this.#tiles.clear();
  }

  #update(): void {
    const map = this.#map;
    const { projection, minNativeZoom, maxNativeZoom, step = 1 } = this.#options;
    // Leaflet drops the tiles of a layer it removes (hidden, or out of
    // its zoom range or extent), so they're created, and announced,
    // again when it's shown.
    if (!this.#visible || !isFlatView(map) || !this.#options.inView()) {
      this.#removeTiles();
      return;
    }
    const view = this.#renderer.getViewPcrsBounds({ round: false });
    if (view === null) return;
    // Leaflet's tile zoom: the map's, rounded, clamped to the native
    // range and stepped, so beyond it, or within a step, another zoom's
    // tiles are drawn scaled.
    const zoom = clampZoom(Math.round(this.#renderer.getZoom()), {
      minNativeZoom,
      maxNativeZoom,
      step
    });
    const size = projectionTileSize(projection);
    const nw = pcrsToTcrs(projection, view.min[0], view.max[1], zoom);
    const se = pcrsToTcrs(projection, view.max[0], view.min[1], zoom);
    const colMin = Math.floor(nw.horizontal / size);
    const colMax = Math.ceil(se.horizontal / size) - 1;
    const rowMin = Math.floor(nw.vertical / size);
    const rowMax = Math.ceil(se.vertical / size) - 1;
    const worldMax = pcrsToTcrs(projection, ...projectionPcrsBounds(projection).max, zoom);
    const cols = Math.ceil(worldMax.horizontal / size);
    const rows = tileMatrixRows(projection, zoom);
    // Only OSMTILE wraps (Leaflet's EPSG3857 `wrapLng`).
    const wrap = isWebMercatorProjection(projection);

    const inView = new Set<string>();
    for (let col = colMin; col <= colMax && inView.size < MAX_TILES; col++) {
      if (!wrap && (col < 0 || col >= cols)) continue;
      for (let row = Math.max(0, rowMin); row <= Math.min(rows - 1, rowMax); row++) {
        const key = `${zoom}/${col}/${row}`;
        inView.add(key);
        if (!this.#tiles.has(key)) this.#createTile(key, zoom, col, row, wrap ? cols : 0);
      }
    }
    for (const [key, tile] of this.#tiles) {
      const keep =
        tile.zoom === zoom &&
        tile.col >= colMin - KEEP_BUFFER &&
        tile.col <= colMax + KEEP_BUFFER &&
        tile.row >= rowMin - KEEP_BUFFER &&
        tile.row <= rowMax + KEEP_BUFFER;
      if (!keep) {
        tile.element.remove();
        this.#tiles.delete(key);
        continue;
      }
      // Laid out from the tile's own corners (its unwrapped column), so
      // tiles abut exactly and scale beyond their native zoom.
      const topLeft = this.#corner(tile.col, tile.row, zoom);
      const bottomRight = this.#corner(tile.col + 1, tile.row + 1, zoom);
      const s = tile.element.style;
      s.left = `${topLeft.x}px`;
      s.top = `${topLeft.y}px`;
      s.width = `${bottomRight.x - topLeft.x}px`;
      s.height = `${bottomRight.y - topLeft.y}px`;
      s.display = inView.has(key) ? '' : 'none';
    }
  }

  #createTile(key: string, zoom: number, col: number, row: number, wrapCols: number): void {
    const element = document.createElement('div');
    element.className = 'mapml-tile-group';
    element.style.position = 'absolute';
    element.style.overflow = 'hidden';
    this.#tiles.set(key, { element, zoom, col, row });
    this.#container.appendChild(element);
    const x = wrapCols > 0 ? ((col % wrapCols) + wrapCols) % wrapCols : col;
    this.#options.onTile({ x, y: row, zoom, element });
  }

  #corner(col: number, row: number, zoom: number): { x: number; y: number } {
    const { projection } = this.#options;
    const [px, py] = tilematrixToPcrs(projection, col, row, zoom);
    const [lng, lat] = pcrsToGcrs(projection, px, py);
    return this.#map.project([lng, lat]);
  }
}
