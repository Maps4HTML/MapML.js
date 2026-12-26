import type * as maplibregl from 'maplibre-gl';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { MapmlViewer } from '../elements/mapml-viewer';
import {
  gcrsToPcrs,
  OSMTILE_TILE_SIZE,
  osmtileGcrsToPcrs,
  osmtilePcrsToTcrs,
  pcrsToGcrs,
  pcrsToTcrs,
  projectionPcrsBounds,
  projectionTileSize,
  tileMatrixRows,
  tilematrixToPcrs,
  unionPcrsBounds,
  type PcrsBounds
} from '../core/crs';
import { isWebMercatorProjection } from '../core/projection';

/** GeoJSON source id backing the layer / total / projection-centre boxes. */
const VECTORS_SOURCE = 'mapml-debug-vectors';
const FILL_LAYER = 'mapml-debug-vectors-fill';
const LINE_LAYER = 'mapml-debug-vectors-line';
const CENTER_LAYER = 'mapml-debug-vectors-center';

/**
 * Box colours, cycled in order. Matches the palette MapML.js's
 * `DebugVectors._addBounds` uses so screenshots line up across
 * implementations.
 */
const BOX_COLORS = ['#FF5733', '#8DFF33', '#3397FF', '#E433FF', '#F3FF33'];

/**
 * Debug overlay for `<mapml-viewer>`, ported from MapML.js's
 * `src/mapml/layers/DebugOverlay.js`.
 *
 * Three surfaces, toggled together:
 *
 *   1. **Bounding boxes** (the point of the overlay): for each on-screen
 *      (checked, non-disabled) `<map-layer>`, one GeoJSON rectangle per
 *      thing it draws ({@link MapLayer.drawnPcrsBounds}: each run of its
 *      own features or tiles, each templated link of its enabled
 *      extents), plus a grey union-of-all-of-them "total bounds" box and
 *      a projection-centre marker at `0,0`.
 *      Rebuilt on `mapml:layerschanged` and whenever a layer's
 *      `checked` / `disabled` flips; the boxes are static in
 *      geographic space so MapLibre reprojects them on pan/zoom for
 *      free (no `moveend` rebuild needed).
 *
 *   2. **Tile grid**: a self-drawn OSMTILE (256 px) grid — one
 *      positioned `<div>` per visible tile, labelled `col,row,zoom` —
 *      computed at the OSMTILE zoom MapLibre is actually rendering
 *      (the rounded MapML zoom; see {@link DebugOverlay.osmtileZoom}).
 *      MapLibre's built-in `showTileBoundaries` is deliberately
 *      avoided: it walks MapLibre's 512 px base-tile pyramid and
 *      labels tiles in that scheme, so it never agrees with the MapML
 *      OSMTILE tilematrix. Drawing our own grid from the same CRS
 *      helpers and the same zoom as the panel keeps the two
 *      consistent, like MapML.js's `DebugGrid`.
 *
 *   3. **Coordinate panel**: a `<table>` mounted inside the map
 *      container (below the controls) that echoes the pointer position
 *      in every MapML CRS, one row each, in MapML.js's order — tile
 *      `i,j`, tilematrix `col,row`, map `i,j`, tcrs `x,y`, pcrs
 *      `easting,northing`, gcrs `lon,lat` — updated on `mousemove`,
 *      matching MapML.js's `DebugPanel`.
 *
 * Reachable today only through the map context menu's "Toggle Debug
 * Mode" item (and its `D` shortcut).
 */
export class DebugOverlay {
  readonly #viewer: MapmlViewer;
  #panel: HTMLTableElement | null = null;
  #rows: Record<string, HTMLTableRowElement> = {};
  #grid: HTMLDivElement | null = null;
  #enabled = false;
  #rendererReady = false;
  #awaitingIdle = false;

  #onMouseMove: (e: maplibregl.MapMouseEvent) => void;
  #onMove: () => void;
  #onLayersChanged: () => void;
  #onViewChanged: () => void;
  /**
   * `mapml:layerschanged` deliberately skips `checked` toggles (see
   * `MapLayer.attributeChangedCallback`), so watch `checked` / `disabled`
   * directly: an unchecked or disabled layer's box must go, as MapML.js
   * rebuilds its boxes on `overlayadd` / `overlayremove`.
   */
  #layerStateObserver: MutationObserver | null = null;

  constructor(viewer: MapmlViewer) {
    this.#viewer = viewer;
    this.#onMouseMove = (e) => this.#updateCoords(e);
    this.#onMove = () => this.#updateGrid();
    this.#onLayersChanged = () => this.#refreshBounds();
    this.#onViewChanged = () => this.#updateGrid();
  }

  get enabled(): boolean {
    return this.#enabled;
  }

  enable(): void {
    if (this.#enabled) return;
    const map = this.#viewer.renderer.map;
    if (!map) return;
    this.#enabled = true;

    this.#buildGrid(map);
    this.#buildPanel(map);
    this.#updateGrid();
    this.#refreshBounds();

    map.on('mousemove', this.#onMouseMove);
    map.on('move', this.#onMove);
    this.#viewer.addEventListener('mapml:layerschanged', this.#onLayersChanged);
    this.#layerStateObserver = new MutationObserver(this.#onLayersChanged);
    this.#layerStateObserver.observe(this.#viewer, {
      attributes: true,
      attributeFilter: ['checked', 'disabled'],
      subtree: true
    });
    // Switching view can change the projection (globe) without emitting a
    // `move`, so re-evaluate grid suppression on the viewer's own signal.
    this.#viewer.addEventListener('mapml:viewchanged', this.#onViewChanged);
  }

  disable(): void {
    if (!this.#enabled) return;
    this.#enabled = false;
    const map = this.#viewer.renderer.map;

    if (map) {
      map.off('mousemove', this.#onMouseMove);
      map.off('move', this.#onMove);
      this.#teardownBounds(map);
    }
    this.#viewer.removeEventListener('mapml:layerschanged', this.#onLayersChanged);
    this.#layerStateObserver?.disconnect();
    this.#layerStateObserver = null;
    this.#viewer.removeEventListener('mapml:viewchanged', this.#onViewChanged);

    this.#grid?.remove();
    this.#grid = null;
    this.#panel?.remove();
    this.#panel = null;
    this.#rows = {};
  }

  toggle(): void {
    if (this.#enabled) this.disable();
    else this.enable();
  }

  /**
   * (Re)build the GeoJSON source + fill / line / circle layers that
   * draw the layers' boxes, the total-bounds box, and the
   * projection-centre marker.
   */
  #refreshBounds(): void {
    const map = this.#viewer.renderer.map;
    if (!map || !this.#enabled) return;
    // Under a registered CRS a GeoJSON source added before the workers'
    // projection handler has loaded is tiled with no projection and
    // stays misplaced, so wait for the renderer (debug mode is often
    // toggled straight after load).
    if (!this.#rendererReady) {
      void this.#viewer.whenReady().then(() => {
        this.#rendererReady = true;
        this.#refreshBounds();
      });
      return;
    }
    const existing = map.getSource(VECTORS_SOURCE) as
      | maplibregl.GeoJSONSource
      | undefined;
    // Once added, the boxes follow the layers at once: `isStyleLoaded()`
    // is also false while any source loads its tiles, as after a move,
    // and waiting for `idle` then left a layer's box out for as long.
    if (!existing && !map.isStyleLoaded()) {
      if (!this.#awaitingIdle) {
        this.#awaitingIdle = true;
        map.once('idle', () => {
          this.#awaitingIdle = false;
          this.#refreshBounds();
        });
      }
      return;
    }

    const data = this.#buildBoundsFeatures();
    if (existing) {
      existing.setData(data);
      // Layers added since the overlay was enabled (a newly checked
      // `<map-layer>`) stack above ours, so re-raise the debug layers
      // to keep the boxes visible on top.
      for (const id of [FILL_LAYER, LINE_LAYER, CENTER_LAYER]) {
        if (map.getLayer(id)) map.moveLayer(id);
      }
      return;
    }

    map.addSource(VECTORS_SOURCE, { type: 'geojson', data });
    map.addLayer({
      id: FILL_LAYER,
      type: 'fill',
      source: VECTORS_SOURCE,
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: {
        'fill-color': ['get', 'color'],
        'fill-opacity': 0.05
      }
    });
    map.addLayer({
      id: LINE_LAYER,
      type: 'line',
      source: VECTORS_SOURCE,
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['case', ['==', ['get', 'kind'], 'total'], 5, 2],
        'line-opacity': ['case', ['==', ['get', 'kind'], 'total'], 0.5, 1]
      }
    });
    map.addLayer({
      id: CENTER_LAYER,
      type: 'circle',
      source: VECTORS_SOURCE,
      filter: ['==', ['get', 'kind'], 'center'],
      paint: {
        'circle-radius': 6,
        'circle-color': '#3388ff',
        'circle-opacity': 0.4,
        'circle-stroke-color': '#3388ff',
        'circle-stroke-width': 2
      }
    });
  }

  #teardownBounds(map: MapLibreMap): void {
    for (const id of [FILL_LAYER, LINE_LAYER, CENTER_LAYER]) {
      if (map.getLayer(id)) map.removeLayer(id);
    }
    if (map.getSource(VECTORS_SOURCE)) map.removeSource(VECTORS_SOURCE);
  }

  #buildBoundsFeatures(): GeoJSON.FeatureCollection {
    const features: GeoJSON.Feature[] = [];
    const projection = this.#viewer.projection;
    let total: PcrsBounds | null = null;
    let colorIndex = 0;

    for (const layer of this.#viewer.layers) {
      if (!layer.checked || layer.disabled) continue;
      for (const bounds of layer.drawnPcrsBounds()) {
        features.push(
          this.#rectangle(projection, bounds, {
            kind: 'layer',
            color: BOX_COLORS[colorIndex % BOX_COLORS.length]!,
            label: layer.label
          })
        );
        colorIndex += 1;
        total = total === null ? bounds : unionPcrsBounds(total, bounds);
      }
    }

    // Grey union-of-all-checked-layers box, matching MapML.js's
    // `map.totalLayerBounds` outline.
    if (total !== null) {
      features.push(
        this.#rectangle(projection, total, {
          kind: 'total',
          color: '#808080'
        })
      );
    }

    // Projection centre at PCRS 0,0.
    features.push({
      type: 'Feature',
      properties: { kind: 'center', color: '#3388ff' },
      geometry: { type: 'Point', coordinates: pcrsToGcrs(projection, 0, 0) }
    });

    return { type: 'FeatureCollection', features };
  }

  /**
   * A PCRS box as a lon/lat polygon. MapML.js's `ProjectedExtent` draws
   * the box in PCRS, so it stays a rectangle in a conic or polar CRS,
   * where its corners don't share meridians and parallels: each point
   * is converted on its own. Outside Web Mercator the edges are
   * densified and points that don't survive the lon/lat round trip
   * (beyond where the CRS is defined, e.g. CBMTILE's origin corner) are
   * left out, as no lon/lat can draw them.
   */
  #rectangle(
    projection: string,
    { min: [xmin, ymin], max: [xmax, ymax] }: PcrsBounds,
    properties: Record<string, unknown>
  ): GeoJSON.Feature {
    const corners: [number, number][] = [
      [xmin, ymax],
      [xmax, ymax],
      [xmax, ymin],
      [xmin, ymin]
    ];
    const ring: [number, number][] = [];
    if (isWebMercatorProjection(projection)) {
      for (const [x, y] of corners) ring.push(pcrsToGcrs(projection, x, y));
    } else {
      const steps = 32;
      corners.forEach(([x0, y0], i) => {
        const [x1, y1] = corners[(i + 1) % corners.length]!;
        for (let k = 0; k < steps; k++) {
          const x = x0 + ((x1 - x0) * k) / steps;
          const y = y0 + ((y1 - y0) * k) / steps;
          const ll = pcrsToGcrs(projection, x, y);
          const [bx, by] = gcrsToPcrs(projection, ll[0], ll[1]);
          if (Math.hypot(bx - x, by - y) <= 1e-6 * (Math.abs(x) + Math.abs(y) + 1)) {
            ring.push(ll);
          }
        }
      });
    }
    if (ring.length > 0) ring.push(ring[0]!);
    return {
      type: 'Feature',
      properties,
      geometry: { type: 'Polygon', coordinates: [ring] }
    };
  }

  /**
   * Mount the coordinate panel inside the map container, *before* the
   * MapLibre control container so it stacks below the controls.
   */
  #buildPanel(map: MapLibreMap): void {
    const table = document.createElement('table');
    table.className = 'mapml-debug';

    const caption = document.createElement('caption');
    caption.className = 'mapml-debug-banner';
    caption.textContent = 'Debug mode';
    table.appendChild(caption);

    const tbody = document.createElement('tbody');
    tbody.className = 'mapml-debug-panel';
    for (const key of ['tile', 'tilematrix', 'map', 'tcrs', 'pcrs', 'gcrs']) {
      const tr = document.createElement('tr');
      tr.className = 'mapml-debug-coordinates';
      tbody.appendChild(tr);
      this.#rows[key] = tr;
    }
    table.appendChild(tbody);

    const container = map.getContainer();
    const ctrlContainer = container.querySelector(
      '.maplibregl-control-container'
    );
    if (ctrlContainer) container.insertBefore(table, ctrlContainer);
    else container.appendChild(table);
    this.#panel = table;
  }

  /**
   * Mount the (empty) tile-grid container inside the map container,
   * *before* the MapLibre control container so it stacks below the
   * controls. Tiles are populated by {@link #updateGrid} on `move`.
   */
  #buildGrid(map: MapLibreMap): void {
    const grid = document.createElement('div');
    grid.className = 'mapml-debug-grid';
    const container = map.getContainer();
    const ctrlContainer = container.querySelector(
      '.maplibregl-control-container'
    );
    if (ctrlContainer) container.insertBefore(grid, ctrlContainer);
    else container.appendChild(grid);
    this.#grid = grid;
  }

  /**
   * Integer OSMTILE (256 px) zoom level on screen: the viewer's MapML
   * zoom, rounded, which is also the tile level MapLibre requests (it
   * covers its zoom `m` with 256 px tiles of zoom `m + 1`, and the
   * renderer's MapML zoom is `m + 1`; see `core/zoomScale.ts`). Both the
   * grid and the coordinate panel use this so their `col,row,zoom`
   * always agree with each other and with the tiles on screen.
   */
  #osmtileZoom(map: MapLibreMap): number {
    return Math.max(
      0,
      Math.round(this.#viewer.renderer.toMapmlZoom(map.getZoom()))
    );
  }

  /**
   * The self-drawn tile grid only makes sense for a flat, top-down
   * mercator camera: each tile is drawn as an axis-aligned rectangle
   * from its NW / SE corners, which only holds with no globe
   * projection, pitch, or bearing. In `globe` / `perspective` views
   * (or any manually tilted / rotated camera) the tiles warp into
   * quads the rectangles can't track, so the grid is suppressed rather
   * than drawn wrong. The GeoJSON bounding boxes and coordinate panel
   * stay live in every view.
   */
  #gridSupported(map: MapLibreMap): boolean {
    const isGlobe = map.getProjection?.()?.type === 'globe';
    return !isGlobe && map.getPitch() === 0 && map.getBearing() === 0;
  }

  /**
   * Redraw the OSMTILE grid for the current view. One `<div>` per
   * visible tile at zoom {@link #osmtileZoom}, positioned by projecting
   * each tile's NW / SE corners through MapLibre. On-screen tiles stay
   * in the ~180–360 px range, so the visible-tile count is small; a
   * hard cap guards pathological cases. Suppressed in tilted / globe
   * views (see {@link #gridSupported}).
   */
  #updateGrid(): void {
    const grid = this.#grid;
    const map = this.#viewer.renderer.map;
    if (!grid || !map) return;

    if (!this.#gridSupported(map)) {
      grid.innerHTML = '';
      return;
    }

    const zoom = this.#osmtileZoom(map);
    const projection = this.#viewer.projection;
    let colMin: number;
    let rowMin: number;
    let colMax: number;
    let rowMax: number;
    let cols: number;
    let rows: number;
    if (isWebMercatorProjection(projection)) {
      const cornerTile = (lng: number, lat: number): [number, number] => {
        const [x, y] = osmtileGcrsToPcrs(lng, lat);
        const t = osmtilePcrsToTcrs(x, y, zoom);
        return [
          Math.floor(t.horizontal / OSMTILE_TILE_SIZE),
          Math.floor(t.vertical / OSMTILE_TILE_SIZE)
        ];
      };
      const b = map.getBounds();
      const clampLat = (v: number): number => Math.max(-85.05, Math.min(85.05, v));
      [colMin, rowMin] = cornerTile(b.getWest(), clampLat(b.getNorth()));
      [colMax, rowMax] = cornerTile(b.getEast(), clampLat(b.getSouth()));
      cols = rows = 2 ** zoom;
    } else {
      // The viewport in the CRS's own tile matrix.
      const pcrs = this.#viewer.renderer.getViewPcrsBounds();
      if (pcrs === null) return;
      const size = projectionTileSize(projection);
      const nw = pcrsToTcrs(projection, pcrs.min[0], pcrs.max[1], zoom);
      const se = pcrsToTcrs(projection, pcrs.max[0], pcrs.min[1], zoom);
      [colMin, rowMin] = [Math.floor(nw.horizontal / size), Math.floor(nw.vertical / size)];
      [colMax, rowMax] = [Math.floor(se.horizontal / size), Math.floor(se.vertical / size)];
      const max = pcrsToTcrs(projection, ...projectionPcrsBounds(projection).max, zoom);
      cols = Math.ceil(max.horizontal / size);
      rows = tileMatrixRows(projection, zoom);
    }

    const c0 = Math.max(0, Math.min(cols - 1, Math.min(colMin, colMax)));
    const c1 = Math.max(0, Math.min(cols - 1, Math.max(colMin, colMax)));
    const r0 = Math.max(0, Math.min(rows - 1, Math.min(rowMin, rowMax)));
    const r1 = Math.max(0, Math.min(rows - 1, Math.max(rowMin, rowMax)));

    let html = '';
    let drawn = 0;
    const MAX_TILES = 400;
    for (let col = c0; col <= c1 && drawn < MAX_TILES; col++) {
      for (let row = r0; row <= r1 && drawn < MAX_TILES; row++) {
        const nw = this.#tileCornerPoint(map, col, row, zoom);
        const se = this.#tileCornerPoint(map, col + 1, row + 1, zoom);
        const left = Math.round(nw.x);
        const top = Math.round(nw.y);
        const width = Math.round(se.x - nw.x);
        const height = Math.round(se.y - nw.y);
        html +=
          `<div class="mapml-debug-tile" style="left:${left}px;top:${top}px;` +
          `width:${width}px;height:${height}px">` +
          `col: ${col}, row: ${row}, zoom: ${zoom}</div>`;
        drawn++;
      }
    }
    grid.innerHTML = html;
  }

  #tileCornerPoint(
    map: MapLibreMap,
    col: number,
    row: number,
    zoom: number
  ): { x: number; y: number } {
    const projection = this.#viewer.projection;
    const [px, py] = tilematrixToPcrs(projection, col, row, zoom);
    const [lng, lat] = pcrsToGcrs(projection, px, py);
    return map.project([lng, lat]);
  }

  #updateCoords(e: maplibregl.MapMouseEvent): void {
    if (!this.#panel) return;
    if (this.#viewer.contextMenuOpen) return;

    let { lng, lat } = e.lngLat;
    const projection = this.#viewer.projection;
    const tileSize = projectionTileSize(projection);
    const zoom = this.#osmtileZoom(e.target as MapLibreMap);
    let [x, y] = gcrsToPcrs(projection, lng, lat);
    // Outside Web Mercator `viewer.extent` is MapML.js's pixel bounds,
    // whose origin Leaflet rounds to a whole pixel: locate the pointer
    // through them, as MapML.js's panel does, so the panel agrees with
    // the extent (MapLibre draws up to half a pixel from it).
    const view = isWebMercatorProjection(projection)
      ? null
      : this.#viewer.renderer.getViewPcrsBounds();
    if (view !== null) {
      const { clientWidth: w, clientHeight: h } = (e.target as MapLibreMap).getContainer();
      x = view.min[0] + (e.point.x / w) * (view.max[0] - view.min[0]);
      y = view.max[1] - (e.point.y / h) * (view.max[1] - view.min[1]);
      [lng, lat] = pcrsToGcrs(projection, x, y);
    }
    const tcrs = pcrsToTcrs(projection, x, y, zoom);

    let tileI = tcrs.horizontal % tileSize;
    let tileJ = tcrs.vertical % tileSize;
    if (tileI < 0) tileI += tileSize;
    if (tileJ < 0) tileJ += tileSize;

    this.#rows.tile!.innerHTML = `
      <th scope="row">tile: </th>
      <td>i: ${Math.trunc(tileI)}, </td>
      <td>j: ${Math.trunc(tileJ)}</td>`;
    this.#rows.map!.innerHTML = `
      <th scope="row">map: </th>
      <td>i: ${Math.trunc(e.point.x)}, </td>
      <td>j: ${Math.trunc(e.point.y)}</td>`;
    this.#rows.tcrs!.innerHTML = `
      <th scope="row">tcrs: </th>
      <td>x: ${Math.trunc(tcrs.horizontal)}, </td>
      <td>y: ${Math.trunc(tcrs.vertical)}</td>`;
    this.#rows.tilematrix!.innerHTML = `
      <th scope="row">tilematrix: </th>
      <td>column: ${Math.trunc(tcrs.horizontal / tileSize)}, </td>
      <td>row: ${Math.trunc(tcrs.vertical / tileSize)}</td>`;
    this.#rows.pcrs!.innerHTML = `
      <th scope="row">pcrs: </th>
      <td>easting: ${x.toFixed(2)}, </td>
      <td>northing: ${y.toFixed(2)}</td>`;
    this.#rows.gcrs!.innerHTML = `
      <th scope="row">gcrs: </th>
      <td>lon: ${lng.toFixed(6)}, </td>
      <td>lat: ${lat.toFixed(6)}</td>`;
  }
}
