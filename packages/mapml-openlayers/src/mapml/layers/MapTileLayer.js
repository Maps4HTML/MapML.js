/**
 * `MapTileLayer` — the OpenLayers analog of MapML.js's
 * `src/mapml/layers/MapTileLayer.js` (a Leaflet `GridLayer`). One instance
 * renders a CONTIGUOUS run of `<map-tile row col zoom src>` elements: each tile
 * is a pre-addressed image at a fixed tilematrix cell, so the run is a static
 * tile mosaic rather than a templated `{z}/{x}/{y}` source.
 *
 * Rendering is re-architected onto `ol/layer/Tile` + `ol/source/TileImage`
 * rather than Leaflet's `GridLayer`. The source's `tileUrlFunction` consults a
 * `col:row:zoom -> <map-tile>` map, returning that tile's `src` (or `undefined`
 * for cells the run doesn't cover, which OL simply leaves blank). The projection
 * + tile grid come from the same `M[projection]` tables as every other tile
 * layer (`olcrs.getProjection`/`getTileGrid`), so map zoom == tilematrix zoom
 * for OSMTILE.
 *
 * Sibling of `MapFeatureLayer`: both are position-keyed sub-layers of a
 * `<map-link rel="features">`'s `TemplatedFeaturesOrTilesLayer` group, so an
 * interleaved response (tile-run, feature-run, tile-run…) keeps DOM z-order.
 */
import TileLayer from 'ol/layer/Tile.js';
import TileImage from 'ol/source/TileImage.js';
import { getProjection, getTileGrid } from '../geo/crs/olcrs.js';
import { toBounds as bounds } from '../geometry/Bounds.js';
import { toPoint as point } from '../geometry/Point.js';

// An ol/source zDirection choosing, between two tile grid levels, the one
// `Math.round(view.getZoom())` names: OL's view zoom is log-interpolated
// between resolutions, so the halfway zoom is at their geometric mean. That
// is Leaflet's tile zoom (`Math.round(zoom)`), and the zoom a templated
// request carries, so a response's tiles are found at the level drawn.
// (OL's default picks the nearer resolution, which differs between about
// x.41 and x.5.)
// OL passes the resolution and the two levels' resolutions, the lower zoom's
// first; a positive result picks the lower zoom.
export function roundedZoom(resolution, lowerZoomRes, higherZoomRes) {
  return resolution > Math.sqrt(lowerZoomRes * higherZoomRes) ? 1 : -1;
}

export class MapTileLayer extends TileLayer {
  constructor(options = {}) {
    super({});
    this._projection = options.projection;
    this._tileGrid = getTileGrid(window.M[options.projection]);
    // <map-tile> elements added to this run, and a col:row:zoom -> element map.
    this._mapTiles = options.mapTiles || [];
    this._tileMap = {};
    this._buildTileMap();
    // The projection's tile grid, so a cell at grid level z is the
    // <map-tile> at zoom z: as in MapML.js, a tile is drawn only at the map
    // zoom equal to its own, and at any other the cells are left blank.
    const source = new TileImage({
      projection: getProjection(window.M[options.projection]),
      tileGrid: this._tileGrid,
      zDirection: roundedZoom
    });
    source.setTileUrlFunction((tileCoord) => {
      if (!tileCoord) return undefined;
      const [z, x, y] = tileCoord;
      return this._tileMap[`${x}:${y}:${z}`]?._resolvedSrc();
    });
    this.setSource(source);
    this._updateBounds();
  }

  // Drop the cached tiles so OL re-requests the run's cells.
  _updateSource() {
    this.getSource().refresh();
  }

  addMapTile(mapTile) {
    if (!this._mapTiles.includes(mapTile)) {
      this._mapTiles.push(mapTile);
      this._addToTileMap(mapTile);
      this._updateBounds();
      this._updateSource();
    }
  }

  removeMapTile(mapTile) {
    const index = this._mapTiles.indexOf(mapTile);
    if (index !== -1) {
      this._mapTiles.splice(index, 1);
      this._removeFromTileMap(mapTile);
      this._updateBounds();
      this._updateSource();
    }
  }

  // Whether the run is within zoom range and overlaps the current view. Ported
  // from MapTileLayer.isVisible; OL's view extent is already PCRS. NB: named
  // `_isVisible` (not `isVisible`) because ol/layer/Layer already defines an
  // `isVisible(view)` used by getAttributions — overriding it with a
  // (map)-signature method breaks the attribution control (it passes a view).
  _isVisible(map) {
    if (!this.layerBounds || !this.zoomBounds) return false;
    const view = map.getView();
    const zoom = Math.round(view.getZoom());
    if (zoom < this.zoomBounds.minZoom || zoom > this.zoomBounds.maxZoom) {
      return false;
    }
    const [minX, minY, maxX, maxY] = view.calculateExtent(map.getSize());
    return this.layerBounds.overlaps(bounds(point(minX, minY), point(maxX, maxY)));
  }

  _buildTileMap() {
    this._tileMap = {};
    for (const mapTile of this._mapTiles) {
      this._addToTileMap(mapTile);
    }
  }

  _addToTileMap(mapTile) {
    this._tileMap[`${mapTile.col}:${mapTile.row}:${mapTile.zoom}`] = mapTile;
  }

  _removeFromTileMap(mapTile) {
    delete this._tileMap[`${mapTile.col}:${mapTile.row}:${mapTile.zoom}`];
  }

  // Union of the run's tile extents (PCRS, via the tile grid) + its zoom span.
  // Read by the registry/debug and HTMLLayerElement bounds aggregation.
  _updateBounds() {
    let bnds, zoomBounds;
    for (const mapTile of this._mapTiles) {
      const [minX, minY, maxX, maxY] = this._tileGrid.getTileCoordExtent([
        mapTile.zoom,
        mapTile.col,
        mapTile.row
      ]);
      if (!bnds) {
        bnds = bounds(point(minX, minY), point(maxX, maxY));
      } else {
        bnds.extend(point(minX, minY));
        bnds.extend(point(maxX, maxY));
      }
      if (!zoomBounds) {
        zoomBounds = {
          minZoom: mapTile.zoom,
          maxZoom: mapTile.zoom,
          minNativeZoom: mapTile.zoom,
          maxNativeZoom: mapTile.zoom
        };
      } else {
        zoomBounds.minZoom = Math.min(zoomBounds.minZoom, mapTile.zoom);
        zoomBounds.maxZoom = Math.max(zoomBounds.maxZoom, mapTile.zoom);
        zoomBounds.minNativeZoom = Math.min(
          zoomBounds.minNativeZoom,
          mapTile.zoom
        );
        zoomBounds.maxNativeZoom = Math.max(
          zoomBounds.maxNativeZoom,
          mapTile.zoom
        );
      }
    }
    this.layerBounds = bnds;
    this.zoomBounds = zoomBounds;
    // Clip rendering to the run. The source's grid spans the projection, so
    // without this OL enqueues every native-zoom cell in view, all blank:
    // hundreds of thousands for z10 tiles seen at z0, which froze the page.
    this.setExtent(
      bnds ? [bnds.min.x, bnds.min.y, bnds.max.x, bnds.max.y] : undefined
    );
  }
}
