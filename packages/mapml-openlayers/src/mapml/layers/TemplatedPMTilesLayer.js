/*
 * `TemplatedPMTilesLayer` — OL analog of MapML.js
 * src/mapml/layers/TemplatedPMTilesLayer.js. Renders a
 * `<map-link rel="tile">` VECTOR tile source as an `ol/layer/VectorTile`,
 * styled by a sibling
 * `<map-link rel="stylesheet" type="application/vnd.maplibre-style+json">`.
 * Like MapML.js's file of the same name it drives BOTH vector-tile flavours:
 *   - `type="application/pmtiles"`            → an `ol-pmtiles`
 *     `PMTilesVectorSource` (tile grid read from the archive header, so the
 *     512px-tile data-zoom offset is handled for us);
 *   - `type="application/vnd.mapbox-vector-tile"` → a plain
 *     `ol/source/VectorTile` + `ol/format/MVT` on the extent's MapML tile grid
 *     (WMTS tilematrix zoom == map zoom, 1:1, like the raster tile path).
 *
 * Divergence from MapML.js (deliberate, user-preferred): MapML.js drives
 * protomaps-leaflet with an idiosyncratic ES-module rules sheet
 * (`application/pmtiles+stylesheet`). This port adopts the MapML-MapLibre
 * contract instead — a Mapbox/MapLibre style-spec JSON (`{ version, layers[] }`)
 * carried by an `application/vnd.maplibre-style+json` stylesheet link — because
 * those styles are Mapbox-based and far less idiosyncratic. `ol-mapbox-style`'s
 * low-level `stylefunction` compiles the style layers into an OL style function.
 *
 * `stylefunction` requires the style object to declare its `sources` and each
 * style layer to reference one by `source` id; the MapML style link carries
 * only `layers[]` (its data source is injected at render time), so a synthetic
 * vector `sources` entry is added and each layer stamped with it.
 */
import VectorTileLayer from 'ol/layer/VectorTile.js';
import VectorTileSource from 'ol/source/VectorTile.js';
import MVT from 'ol/format/MVT.js';
import { PMTilesVectorSource } from 'ol-pmtiles';
import { stylefunction } from 'ol-mapbox-style';

// The synthetic source id the style layers are bound to (see file header).
const SOURCE_ID = 'mapml-vector';

// MapLibre applies `icon-color` to SDF icons only; ol-mapbox-style tints every
// icon with it, and hides an icon whose `icon-color` is transparent. So drop
// it from a layer whose icons (every sprite icon its `icon-image` template
// can name) are not SDF.
function withoutNonSdfIconColor(styleLayer, spriteData) {
  const icon = styleLayer.layout?.['icon-image'];
  if (styleLayer.paint?.['icon-color'] === undefined) return styleLayer;
  if (typeof icon !== 'string') return styleLayer;
  const pattern = new RegExp(
    '^' +
      icon
        .split(/\{[^}]*\}/)
        .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('.*') +
      '$'
  );
  const sdf = Object.keys(spriteData).some(
    (name) => pattern.test(name) && spriteData[name].sdf
  );
  if (sdf) return styleLayer;
  const paint = { ...styleLayer.paint };
  delete paint['icon-color'];
  return { ...styleLayer, paint };
}

export class TemplatedPMTilesLayer {
  constructor(templateVars, options) {
    this._template = templateVars;
    this._linkEl = options.linkEl;
    this.zoomBounds = options.zoomBounds;
    this.extentBounds = options.extentBounds;

    const source =
      options.type === 'mvt'
        ? new VectorTileSource({
            projection: options.projection,
            tileGrid: options.tileGrid,
            format: new MVT(),
            url: options.url,
            attributions: options.attributions
          })
        : new PMTilesVectorSource({
            url: options.url,
            attributions: options.attributions
          });
    const layer = new VectorTileLayer({
      declutter: true,
      source,
      zIndex: options.zIndex
    });
    // Constrain display zoom from the extent's derived zoom bounds, mirroring
    // the raster tile path in map-link.js `_applyTile`. OL's layer minZoom is
    // exclusive, so subtract 1 to keep the inclusive MapML minZoom visible.
    // The layer is NOT clipped to `extentBounds`: as in MapML.js, the link's
    // bounds only decide whether it is in view (`isVisible`), and whole tiles
    // are drawn.
    if (this.zoomBounds) {
      layer.setMinZoom(this.zoomBounds.minZoom - 1);
      layer.setMaxZoom(this.zoomBounds.maxZoom);
    }
    this._layer = layer;
    this._applyGlStyle(
      layer,
      options.glStyle,
      options.resolutions,
      options.styleUrl
    );
  }

  // Compile the MapLibre style-spec `layers[]` into an OL style function. The
  // synthetic vector `sources` entry + per-layer `source` stamp satisfy
  // stylefunction's requirement without changing the author's paint/layout.
  // Every layer is stamped, whatever source it names: the tiles come from the
  // tile link (MapML-MapLibre overwrites the `source` too). `resolutions`
  // undefined keeps ol-mapbox-style's 512px zooms.
  _applyGlStyle(layer, glStyle, resolutions, styleUrl) {
    if (!glStyle) return;
    const glStyleForOL = {
      version: 8,
      sources: { [SOURCE_ID]: { type: 'vector' } },
      layers: (glStyle.layers || []).map((l) => ({ ...l, source: SOURCE_ID }))
    };
    stylefunction(layer, glStyleForOL, SOURCE_ID, resolutions);
    if (glStyle.sprite) {
      this._loadSprites(glStyle.sprite, styleUrl).then((sprites) => {
        if (sprites && this._layer === layer) {
          stylefunction(
            layer,
            {
              ...glStyleForOL,
              layers: glStyleForOL.layers.map((l) =>
                withoutNonSdfIconColor(l, sprites.data)
              )
            },
            SOURCE_ID,
            resolutions,
            sprites.data,
            sprites.imageUrls
          );
        }
      });
    }
  }

  // The style's `sprite` (a URL, or `[{id, url}]`), resolved against the
  // style's own URL, in the @2x version on high-density screens, as
  // ol-mapbox-style's applyStyle loads it. Icons from a sprite other than
  // the `default` one are named `id:icon`, per the style spec.
  async _loadSprites(sprite, styleUrl) {
    const sprites =
      typeof sprite === 'string' ? [{ id: 'default', url: sprite }] : sprite;
    const suffix = window.devicePixelRatio >= 1.5 ? '@2x' : '';
    const data = {};
    const imageUrls = {};
    try {
      await Promise.all(
        sprites.map(async ({ id, url }) => {
          const base = new URL(url, styleUrl ?? document.baseURI);
          const file = (ext) => {
            const u = new URL(base);
            u.pathname += suffix + ext;
            return u.href;
          };
          const res = await fetch(file('.json'));
          if (!res.ok) {
            throw new Error(`HTTP ${res.status} fetching ${res.url}`);
          }
          const icons = await res.json();
          for (const name in icons) {
            data[id === 'default' ? name : `${id}:${name}`] = icons[name];
          }
          imageUrls[id] = file('.png');
        })
      );
      return { data, imageUrls };
    } catch (reason) {
      console.warn('Error loading the style sprite: \n' + reason);
      return null;
    }
  }

  getLayer() {
    return this._layer;
  }

  destroy() {
    this._layer?.getSource()?.clear?.();
    this._layer = null;
  }
}

export function templatedPMTilesLayer(templateVars, options) {
  return new TemplatedPMTilesLayer(templateVars, options);
}
