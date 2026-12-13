/**
 * `CustomTileLayer` — tiles drawn by the author: a `<map-link rel="tile">`
 * without a `tref` (web-map-doc's "Custom Rendering API"). Ported from
 * MapML.js `TemplatedTileLayer.createTile`, which gives every tile a `<div>`,
 * dispatches `tileloadstart` on the link with the tile's `x`, `y`, `zoom` and
 * an `appendTile(element)` that puts the element in that `<div>`, and (for a
 * link with no `tref`) fetches nothing.
 *
 * Leaflet's GridLayer positions those `<div>`s itself. OL draws tiles to a
 * canvas, so this is an `ol/layer/Layer` whose `render` returns its own DOM
 * element (OL's way of adding a DOM layer): the map's composite renderer puts
 * it in the layer stack, in the extent group, and stops rendering it when the
 * layer is hidden, out of its zoom range or out of view, all as for any other
 * layer. Each frame lays the tile `<div>`s out from the tile grid.
 */
import Layer from 'ol/layer/Layer.js';
import { apply as applyTransform } from 'ol/transform.js';
import { getTileGrid } from '../geo/crs/olcrs.js';
import { clampZoom } from './TemplatedTileLayer.js';

// As Leaflet's GridLayer `keepBuffer`: tiles this many rows/columns outside
// the view are kept, so a small pan doesn't create them again.
const KEEP_BUFFER = 2;

export class CustomTileLayer extends Layer {
  constructor(linkEl, { projection, zoomBounds, extentBounds, step = 1 }) {
    super({
      // OL's layer minZoom is exclusive, MapML's inclusive (see map-link
      // _applyTile).
      minZoom: zoomBounds.minZoom - 1,
      maxZoom: zoomBounds.maxZoom,
      extent: [
        extentBounds.min.x,
        extentBounds.min.y,
        extentBounds.max.x,
        extentBounds.max.y
      ]
    });
    this._linkEl = linkEl;
    this._zoomBounds = zoomBounds;
    this._step = step;
    this._tileGrid = getTileGrid(window.M[projection]);
    // Only OSMTILE wraps (Leaflet's EPSG3857 `wrapLng`; MapML.js's other CRSs
    // are proj4leaflet CRSs that don't).
    this._wrapX = window.M[projection].code === 'EPSG:3857';
    this._tiles = new Map();
    this._renderedFrame = -1;
    this._container = document.createElement('div');
    this._container.className = 'mapml-custom-tile-container';
    this._container.style.cssText =
      'position:absolute;inset:0;overflow:hidden;pointer-events:none';
  }

  setMapInternal(map) {
    const previous = this.getMapInternal();
    if (previous && this._postrenderKey) {
      previous.un('postrender', this._onPostrender);
      this._postrenderKey = null;
    }
    super.setMapInternal(map);
    if (map) {
      this._onPostrender = (e) => {
        // A frame that didn't render this layer has dropped its element (OL's
        // composite renderer keeps only the layers it rendered), as Leaflet
        // drops the tiles of a removed layer: when it is shown again its tiles
        // are created again, and announced again.
        if (this._renderedFrame !== e.frameState?.index) this._removeTiles();
      };
      this._postrenderKey = map.on('postrender', this._onPostrender);
    } else {
      this._removeTiles();
    }
  }

  render(frameState) {
    this._renderedFrame = frameState.index;
    const map = this.getMapInternal();
    const { resolution } = frameState.viewState;
    // Leaflet's tile zoom: the map's, rounded, clamped to the native range
    // and stepped, so beyond it, or within a step, tiles of another zoom are
    // drawn scaled.
    const z = clampZoom(
      Math.round(map.getView().getZoomForResolution(resolution)),
      this._zoomBounds,
      this._step
    );
    const grid = this._tileGrid;
    const full = grid.getFullTileRange(z);
    const range = grid.getTileRangeForExtentAndZ(frameState.extent, z);
    const inView = new Set();
    for (let x = range.minX; x <= range.maxX; x++) {
      if (!this._wrapX && (x < full.minX || x > full.maxX)) continue;
      for (
        let y = Math.max(range.minY, full.minY);
        y <= Math.min(range.maxY, full.maxY);
        y++
      ) {
        const key = `${z}/${x}/${y}`;
        inView.add(key);
        if (!this._tiles.has(key)) this._createTile(key, z, x, y, full);
      }
    }
    for (const [key, tile] of this._tiles) {
      const keep =
        tile.z === z &&
        tile.x >= range.minX - KEEP_BUFFER &&
        tile.x <= range.maxX + KEEP_BUFFER &&
        tile.y >= range.minY - KEEP_BUFFER &&
        tile.y <= range.maxY + KEEP_BUFFER;
      if (!keep) {
        tile.div.remove();
        this._tiles.delete(key);
        continue;
      }
      // Position from the tile's corners (its unwrapped column), so tiles
      // abut exactly and scale when drawn beyond their native zoom.
      const [minX, minY, maxX, maxY] = grid.getTileCoordExtent([
        z,
        tile.x,
        tile.y
      ]);
      const t = frameState.coordinateToPixelTransform;
      const [left, top] = applyTransform(t, [minX, maxY]);
      const [right, bottom] = applyTransform(t, [maxX, minY]);
      const s = tile.div.style;
      s.left = `${left}px`;
      s.top = `${top}px`;
      s.width = `${right - left}px`;
      s.height = `${bottom - top}px`;
      s.display = inView.has(key) ? '' : 'none';
    }
    const layerState = frameState.layerStatesArray[frameState.layerIndex];
    this._container.style.opacity =
      layerState.opacity === 1 ? '' : String(layerState.opacity);
    return this._container;
  }

  _createTile(key, z, x, y, full) {
    const div = document.createElement('div');
    div.className = 'mapml-tile-group';
    div.style.position = 'absolute';
    div.style.overflow = 'hidden';
    this._tiles.set(key, { div, z, x, y });
    this._container.appendChild(div);
    const width = full.maxX - full.minX + 1;
    const wrappedX = this._wrapX
      ? ((((x - full.minX) % width) + width) % width) + full.minX
      : x;
    this._linkEl.dispatchEvent(
      new CustomEvent('tileloadstart', {
        detail: {
          x: wrappedX,
          y,
          zoom: z,
          appendTile: (elem) => {
            div.appendChild(elem);
          }
        }
      })
    );
  }

  _removeTiles() {
    for (const { div } of this._tiles.values()) div.remove();
    this._tiles.clear();
  }

  disposeInternal() {
    this._removeTiles();
    super.disposeInternal();
  }
}
