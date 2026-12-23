/* global M */

/*
 * Ported from MapML.js `src/mapml/utils/Util.js`.
 *
 * This is a growing SUBSET of the upstream `Util` object: functions are ported
 * verbatim as the slices that need them land, so the bodies below can be diffed
 * 1:1 against the upstream file. The Leaflet `bounds`/`point`/`latLng`/
 * `latLngBounds` factories that upstream imports from `leaflet` are supplied
 * here by the vendored geometry/geo shims; `M[projection]` retains the same
 * Leaflet-flavoured CRS API (see mapml/geo/crs/Proj.js), so the transform math
 * ports unchanged.
 */

import { toBounds as bounds } from '../geometry/Bounds.js';
import { toPoint as point } from '../geometry/Point.js';
import { toLatLng as latLng } from '../geo/LatLng.js';
import { toLatLngBounds as latLngBounds } from '../geo/LatLngBounds.js';

export const Util = {
  /* Scheme-allowlist an author-supplied URL, resolved against the page's
   * base URI, returning '' for anything that is not http(s). Pasted or
   * remotely fetched MapML documents are treated as untrusted: a malicious
   * feed can otherwise smuggle a `javascript:` URL into an attribute and
   * turn a click into arbitrary script execution in the embedding page's
   * origin.
   */
  sanitizeUrl: function (raw) {
    if (typeof raw !== 'string' || raw === '') return '';
    try {
      var u = new URL(raw, document.baseURI);
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
    } catch (e) {
      // malformed URL — fall through to empty return
    }
    return '';
  },
  // _handleLink handles map-a links, when clicked on a map-a link. Ported from
  // MapML.js Util._handleLink; the Leaflet `leafletLayer` argument is replaced
  // by the OL `viewer` (the <mapml-viewer>/<map is=web-map> element) plus the
  // source `<map-layer>` element (`layerEl`) whose feature was clicked.
  _handleLink: function (link, viewer, layerEl) {
    // A <map-a href> is author-untrusted content (it can arrive via a
    // pasted/loaded <map-feature>, which is inserted verbatim). Every
    // branch below eventually navigates with link.url —
    // window.location.href, window.open, or a <map-layer src> — so a
    // href like "javascript:alert(1)" would execute on click. Resolve
    // the href against the document base (relative and #hash links
    // resolve to http(s) and pass) and reject anything that isn't
    // http/https before doing any navigation.
    let resolvedProtocol;
    try {
      resolvedProtocol = new URL(link.url, document.baseURI).protocol;
    } catch (e) {
      resolvedProtocol = null;
    }
    if (resolvedProtocol !== 'http:' && resolvedProtocol !== 'https:') {
      console.warn(
        'MapML: ignoring map-a link with unsupported/unsafe URL: ' + link.url
      );
      return;
    }
    let zoomTo,
      justPan = false,
      layer,
      opacity;
    if (link.type === 'text/html' && link.target !== '_blank') {
      // all other target values other than blank behave as _top
      link.target = '_top';
    } else if (link.type !== 'text/html' && link.url.includes('#')) {
      let hash = link.url.split('#'),
        loc = hash[1].split(',');
      zoomTo = { z: loc[0] || 0, lng: loc[1] || 0, lat: loc[2] || 0 };
      justPan = !hash[0]; // if the first half of the array is an empty string then the link is just for panning
      if (['/', '.', '#'].includes(link.url[0])) link.target = '_self';
    }
    if (!justPan) {
      layer = document.createElement('map-layer');
      layer.setAttribute('src', link.url);
      layer.setAttribute('checked', '');
      switch (link.target) {
        case '_blank':
          if (link.type === 'text/html') {
            window.open(link.url);
          } else {
            postTraversalSetup();
            viewer.appendChild(layer);
          }
          break;
        case '_parent':
          postTraversalSetup();
          for (let l of viewer.querySelectorAll('map-layer,layer-'))
            if (l !== layerEl) viewer.removeChild(l);
          viewer.appendChild(layer);
          viewer.removeChild(layerEl);
          break;
        case '_top':
          window.location.href = link.url;
          break;
        default:
          postTraversalSetup();
          opacity = layerEl.opacity;
          layerEl.insertAdjacentElement('beforebegin', layer);
          viewer.removeChild(layerEl);
      }
    } else if (zoomTo && !link.inPlace && justPan) {
      viewer.zoomTo(+zoomTo.lat, +zoomTo.lng, +zoomTo.z);
      if (opacity) layer.opacity = opacity;
      viewer.focus();
    }

    function postTraversalSetup() {
      // when the projection is changed as part of the link traversal process,
      // it's necessary to set the map viewer's lat, lon and zoom NOW, so that
      // the promises that are created when the viewer's projection is changed
      // can use the viewer's lat, lon and zoom properties that were in effect
      // before the projection change i.e. in the closure for that code
      if (!link.inPlace && zoomTo) updateMapZoomTo(zoomTo);

      // The map's projection changes when the new layer is left alone on it
      // in another projection (selectAlternateOrChangeProjection): after a
      // _parent link, or a _self link from the map's only layer. Listen from
      // now on, so the event can't be missed, and once the layer is ready wait
      // for it if the projection has changed, so that the zoom below comes
      // after the change has restored the view instead of being undone by it.
      // Ported from MapML.js.
      const projection = viewer.projection;
      let onProjectionChange;
      const projectionChanged = new Promise((resolve) => {
        const timeout = setTimeout(resolve, 5000);
        onProjectionChange = () => {
          clearTimeout(timeout);
          resolve();
        };
        viewer.addEventListener('map-projectionchange', onProjectionChange, {
          once: true
        });
      });

      layer
        .whenReady()
        .then(() => {
          if (viewer.projection !== projection) return projectionChanged;
          viewer.removeEventListener(
            'map-projectionchange',
            onProjectionChange
          );
          onProjectionChange();
        })
        .then(() => {
          if (!link.inPlace && zoomTo)
            layer.parentElement.zoomTo(+zoomTo.lat, +zoomTo.lng, +zoomTo.z);
          else if (!link.inPlace) layer.zoomTo();
          if (opacity) layer.opacity = opacity;
          viewer.focus();
        });
    }

    function updateMapZoomTo(zoomTo) {
      // can't use viewer.zoomTo(...) here, it's too slow!
      viewer.lat = +zoomTo.lat;
      viewer.lon = +zoomTo.lng;
      viewer.zoom = +zoomTo.z;
    }
  },
  // _convertAndFormatPCRS returns the converted CRS and formatted pcrsBounds in gcrs, pcrs, tcrs, and tilematrix. Used for setting extent for the map and layer (map.extent, layer.extent).
  // _convertAndFormatPCRS: Bounds, _map, projection -> {...}
  _convertAndFormatPCRS: function (pcrsBounds, crs, projection) {
    if (!pcrsBounds || !crs) return {};

    let tcrsTopLeft = [],
      tcrsBottomRight = [],
      tileMatrixTopLeft = [],
      tileMatrixBottomRight = [],
      tileSize = crs.options.crs.tile.bounds.max.y;

    for (let i = 0; i < crs.options.resolutions.length; i++) {
      let scale = crs.scale(i),
        minConverted = crs.transformation.transform(pcrsBounds.min, scale),
        maxConverted = crs.transformation.transform(pcrsBounds.max, scale);

      tcrsTopLeft.push({
        horizontal: minConverted.x,
        vertical: maxConverted.y
      });
      tcrsBottomRight.push({
        horizontal: maxConverted.x,
        vertical: minConverted.y
      });

      //converts the tcrs values from earlier to tilematrix
      tileMatrixTopLeft.push({
        horizontal: tcrsTopLeft[i].horizontal / tileSize,
        vertical: tcrsTopLeft[i].vertical / tileSize
      });
      tileMatrixBottomRight.push({
        horizontal: tcrsBottomRight[i].horizontal / tileSize,
        vertical: tcrsBottomRight[i].vertical / tileSize
      });
    }

    // gcrs: the longitude and latitude of the bottom-left and top-right
    // corners, which outside OSMTILE and WGS84 aren't a box's (the top-right
    // can be south of the bottom-left); a gcrs map-meta extent is read back
    // the same way (getBoundsFromMeta)
    let unprojectedMin = crs.unproject(pcrsBounds.min),
      unprojectedMax = crs.unproject(pcrsBounds.max);

    let gcrs = {
      topLeft: {
        horizontal: unprojectedMin.lng,
        vertical: unprojectedMax.lat
      },
      bottomRight: {
        horizontal: unprojectedMax.lng,
        vertical: unprojectedMin.lat
      }
    };
    // WGS84's pcrs goes on past the earth, where its gcrs ends: an extent's
    // gcrs is the part of its box on the earth, or NaN if none of it is.
    if (crs.code === 'EPSG:4326') {
      const onEarth =
          pcrsBounds.max.x > -180 &&
          pcrsBounds.min.x < 180 &&
          pcrsBounds.max.y > -90 &&
          pcrsBounds.min.y < 90,
        clamp = (v, limit) =>
          onEarth ? Math.max(-limit, Math.min(limit, v)) : NaN;
      for (const corner of [gcrs.topLeft, gcrs.bottomRight]) {
        corner.horizontal = clamp(corner.horizontal, 180);
        corner.vertical = clamp(corner.vertical, 90);
      }
    }

    //formats known pcrs bounds to correct format
    let pcrs = {
      topLeft: {
        horizontal: pcrsBounds.min.x,
        vertical: pcrsBounds.max.y
      },
      bottomRight: {
        horizontal: pcrsBounds.max.x,
        vertical: pcrsBounds.min.y
      }
    };

    //formats all extent data
    let extent = {
      topLeft: {
        tcrs: tcrsTopLeft,
        tilematrix: tileMatrixTopLeft,
        gcrs: gcrs.topLeft,
        pcrs: pcrs.topLeft
      },
      bottomRight: {
        tcrs: tcrsBottomRight,
        tilematrix: tileMatrixBottomRight,
        gcrs: gcrs.bottomRight,
        pcrs: pcrs.bottomRight
      }
    };
    if (projection) {
      extent.projection = projection;
    }
    return extent;
  },
  // The longitude/latitude box covering a pcrs box, for location inputs whose
  // axis is longitude or latitude. In OSMTILE and WGS84 it is the box's
  // corners, not limited to the earth; elsewhere the box round its edges,
  // which in a conic or azimuthal projection peak in latitude nearest a pole,
  // taken right round when it holds a pole or crosses the antimeridian.
  // pcrsBoundsToGcrsBounds: Bounds, crs -> Bounds (x longitude, y latitude)
  pcrsBoundsToGcrsBounds: function (pcrsBounds, crs) {
    const { min, max } = pcrsBounds;
    if (crs.code === 'EPSG:3857' || crs.code === 'EPSG:4326') {
      const sw = crs.unproject(min),
        ne = crs.unproject(max);
      return bounds(point(sw.lng, sw.lat), point(ne.lng, ne.lat));
    }
    let west = Infinity,
      south = Infinity,
      east = -Infinity,
      north = -Infinity;
    let roundTheWorld = false;
    const add = (x, y) => {
      const ll = crs.unproject(point(x, y));
      west = Math.min(west, ll.lng);
      east = Math.max(east, ll.lng);
      south = Math.min(south, ll.lat);
      north = Math.max(north, ll.lat);
      return ll.lng;
    };
    const poles = [90, -90]
      .map((lat) => crs.project(latLng(lat, 0)))
      .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    const edges = [
      [min.x, min.y, max.x, min.y],
      [max.x, min.y, max.x, max.y],
      [max.x, max.y, min.x, max.y],
      [min.x, max.y, min.x, min.y]
    ];
    const SAMPLES = 16;
    for (const [x0, y0, x1, y1] of edges) {
      let previous;
      for (let i = 0; i <= SAMPLES; i++) {
        const t = i / SAMPLES,
          lng = add(x0 + t * (x1 - x0), y0 + t * (y1 - y0));
        // a jump of more than half the world is the antimeridian
        if (previous !== undefined && Math.abs(lng - previous) > 180) {
          roundTheWorld = true;
        }
        previous = lng;
      }
      const dx = x1 - x0,
        dy = y1 - y0,
        length2 = dx * dx + dy * dy;
      for (const p of poles) {
        const t = length2
          ? Math.max(
              0,
              Math.min(1, ((p.x - x0) * dx + (p.y - y0) * dy) / length2)
            )
          : 0;
        add(x0 + t * dx, y0 + t * dy);
      }
    }
    for (const p of poles) {
      if (p.x >= min.x && p.x <= max.x && p.y >= min.y && p.y <= max.y) {
        const lat = crs.unproject(p).lat;
        if (lat > 0) north = 90;
        else south = -90;
        roundTheWorld = true;
      }
    }
    if (roundTheWorld) {
      west = -180;
      east = 180;
    }
    return bounds(point(west, south), point(east, north));
  },
  // extentToBounds: returns bounds in gcrs, pcrs. Used for setting bounds for the map (map.totalLayerBounds).
  // extentToBounds: {...}, crs -> Bounds / LatlngBounds
  extentToBounds(extent, crs) {
    switch (crs.toUpperCase()) {
      case 'PCRS':
        return bounds(
          point(extent.topLeft.pcrs.horizontal, extent.topLeft.pcrs.vertical),
          point(
            extent.bottomRight.pcrs.horizontal,
            extent.bottomRight.pcrs.vertical
          )
        );
      case 'GCRS':
        return latLngBounds(
          latLng(extent.topLeft.gcrs.vertical, extent.topLeft.gcrs.horizontal),
          latLng(
            extent.bottomRight.gcrs.vertical,
            extent.bottomRight.gcrs.horizontal
          )
        );
    }
  },

  // axisToCS returns the CRS when given the axis:
  // https://maps4html.org/web-map-doc/docs/elements/input/#axis
  // axisToCS: (Axis String) -> (CRS String)
  axisToCS: function (axis) {
    try {
      switch (axis.toLowerCase()) {
        case 'row':
        case 'column':
          return 'TILEMATRIX';
        case 'i':
        case 'j':
          return ['MAP', 'TILE'];
        case 'x':
        case 'y':
          return 'TCRS';
        case 'latitude':
        case 'longitude':
          return 'GCRS';
        case 'northing':
        case 'easting':
          return 'PCRS';
        default:
          return M.FALLBACK_CS;
      }
    } catch (e) {
      return undefined;
    }
  },

  // csToAxes takes a given cs and retuns the axes, first horizontal then vertical
  // https://maps4html.org/web-map-doc/docs/elements/input/#axis
  // csToAxes: (CRS String) -> [(horizontal axis String), (Vertical axis String)]
  csToAxes: function (cs) {
    try {
      switch (cs.toLowerCase()) {
        case 'tilematrix':
          return ['column', 'row'];
        case 'map':
        case 'tile':
          return ['i', 'j'];
        case 'tcrs':
          return ['x', 'y'];
        case 'gcrs':
          return ['longitude', 'latitude'];
        case 'pcrs':
          return ['easting', 'northing'];
      }
    } catch (e) {
      return undefined;
    }
  },

  // axisToXY takes horizontal axis and returns 'x', or takes vertical axis and returns 'y'
  // https://maps4html.org/web-map-doc/docs/elements/input/#axis
  // axisToXY: (Axis String) -> 'x' or 'y'
  axisToXY: function (axis) {
    try {
      switch (axis.toLowerCase()) {
        case 'i':
        case 'column':
        case 'longitude':
        case 'x':
        case 'easting':
          return 'x';
        case 'row':
        case 'j':
        case 'latitude':
        case 'y':
        case 'northing':
          return 'y';

        default:
          return undefined;
      }
    } catch (e) {
      return undefined;
    }
  },

  // convertPCRSBounds converts pcrsBounds to the given cs Bounds.
  // convertPCRSBounds: Bounds, Int, CRS, Str('PCRS'|'TCRS'|'TILEMATRIX'|'GCRS') -> Bounds
  convertPCRSBounds: function (pcrsBounds, zoom, projection, cs) {
    if (
      !pcrsBounds ||
      (!zoom && zoom !== 0) ||
      !Number.isFinite(+zoom) ||
      !projection ||
      !cs
    )
      return undefined;
    projection = typeof projection === 'string' ? M[projection] : projection;
    switch (cs.toUpperCase()) {
      case 'PCRS':
        return pcrsBounds;
      case 'TCRS':
      case 'TILEMATRIX': {
        let minPixel = projection.transformation.transform(
            pcrsBounds.min,
            projection.scale(+zoom)
          ),
          maxPixel = projection.transformation.transform(
            pcrsBounds.max,
            projection.scale(+zoom)
          );
        if (cs.toUpperCase() === 'TCRS') return bounds(minPixel, maxPixel);
        let tileSize = projection.options.crs.tile.bounds.max.x;
        return bounds(
          point(minPixel.x / tileSize, minPixel.y / tileSize),
          point(maxPixel.x / tileSize, maxPixel.y / tileSize)
        );
      }
      case 'GCRS': {
        let minGCRS = projection.unproject(pcrsBounds.min),
          maxGCRS = projection.unproject(pcrsBounds.max);
        return bounds(
          point(minGCRS.lng, minGCRS.lat),
          point(maxGCRS.lng, maxGCRS.lat)
        );
      }
      default:
        return undefined;
    }
  },

  // pointToPCRSPoint takes a point, with a projection and cs and converts it to a pcrs point/latLng
  //pointToPCRSPoint: Point, Int, CRS, Str('PCRS'|'TCRS'|'TILEMATRIX'|'GCRS') -> point|latLng
  pointToPCRSPoint: function (pt, zoom, projection, cs) {
    if (
      !pt ||
      (zoom !== undefined && !Number.isFinite(+zoom)) ||
      (zoom === undefined &&
        (cs === 'TILEMATRIX' || cs === 'TCRS' || cs === 'TILE')) ||
      !cs ||
      !projection
    )
      return undefined;
    projection = typeof projection === 'string' ? M[projection] : projection;
    let tileSize = projection.options.crs.tile.bounds.max.x;
    switch (cs.toUpperCase()) {
      case 'TILEMATRIX':
        return Util.pixelToPCRSPoint(
          point(pt.x * tileSize, pt.y * tileSize),
          zoom,
          projection
        );
      case 'PCRS':
        return pt;
      // Upstream MapML.js bug preserved verbatim: `'TCRS' || 'TILE'` evaluates
      // to 'TCRS', so a 'TILE' cs never matches here. Kept for behavioural
      // parity; TODO(upstream): should be `case 'TCRS': case 'TILE':`.
      // eslint-disable-next-line no-constant-binary-expression
      case 'TCRS' || 'TILE':
        return Util.pixelToPCRSPoint(pt, zoom, projection);
      case 'GCRS':
        return projection.project(latLng(pt.y, pt.x));
      default:
        return undefined;
    }
  },

  // pixelToPCRSPoint takes a pixel point, the zoom and projection and returns a point in pcrs
  // pixelToPCRSPoint: Point, Int, CRS|Str -> point
  pixelToPCRSPoint: function (point, zoom, projection) {
    if (
      !point ||
      (!zoom && zoom !== 0) ||
      !Number.isFinite(+zoom) ||
      !projection
    )
      return undefined;
    projection = typeof projection === 'string' ? M[projection] : projection;
    return projection.transformation.untransform(point, projection.scale(zoom));
  },

  // boundsToPCRSBounds converts bounds with projection and cs to PCRS bounds
  // boundsToPCRSBounds: bounds, Int, CRS|Str, Str('PCRS'|'TCRS'|'TILEMATRIX'|'GCRS') -> bounds
  boundsToPCRSBounds: function (bnds, zoom, projection, cs) {
    if (
      !bnds ||
      !bnds.max ||
      !bnds.min ||
      (zoom !== undefined && !Number.isFinite(+zoom)) ||
      (zoom === undefined &&
        (cs === 'TILEMATRIX' || cs === 'TCRS' || cs === 'TILE')) ||
      !projection ||
      !cs
    )
      return undefined;
    projection = typeof projection === 'string' ? M[projection] : projection;
    return bounds(
      Util.pointToPCRSPoint(bnds.min, zoom, projection, cs),
      Util.pointToPCRSPoint(bnds.max, zoom, projection, cs)
    );
  },

  //bounds have fixed point positions, where min is always topleft, max is always bottom right, and the values are always sorted by leaflet
  //important to consider when working with pcrs where the origin is not topleft but rather bottomleft, could lead to confusion
  pixelToPCRSBounds: function (bnds, zoom, projection) {
    if (
      !bnds ||
      !bnds.max ||
      !bnds.min ||
      (!zoom && zoom !== 0) ||
      !Number.isFinite(+zoom) ||
      !projection
    )
      return undefined;
    projection = typeof projection === 'string' ? M[projection] : projection;
    return bounds(
      Util.pixelToPCRSPoint(bnds.min, zoom, projection),
      Util.pixelToPCRSPoint(bnds.max, zoom, projection)
    );
  },

  //meta content is the content attribute of meta
  // input "max=5,min=4" => [[max,5][min,5]]
  _metaContentToObject: function (input) {
    if (!input || input instanceof Object) return {};
    let content = input.split(/\s+/).join('');
    let contentArray = {};
    let stringSplit = content.split(',');

    for (let i = 0; i < stringSplit.length; i++) {
      let prop = stringSplit[i].split('=');
      if (prop.length === 2) contentArray[prop[0]] = prop[1];
    }
    if (contentArray !== '' && stringSplit[0].split('=').length === 1)
      contentArray.content = stringSplit[0];
    return contentArray;
  },

  // fallbackProjection: the projection of the element whose map-meta this is
  // (a map-extent's units, a layer's projection), for when there's no
  // map-meta[name=projection] beside it
  getBoundsFromMeta: function (mapml, fallbackProjection) {
    if (!mapml) return null;
    let cs,
      pseudo = mapml instanceof ShadowRoot ? ':host' : ':scope',
      projection =
        (mapml.querySelector(pseudo + ' > map-meta[name=projection]') &&
          Util._metaContentToObject(
            mapml
              .querySelector(pseudo + ' > map-meta[name=projection]')
              .getAttribute('content')
          ).content.toUpperCase()) ||
        fallbackProjection ||
        M.FALLBACK_PROJECTION;
    try {
      let meta =
        mapml.querySelector(pseudo + ' > map-meta[name=extent]') &&
        Util._metaContentToObject(
          mapml
            .querySelector(pseudo + ' > map-meta[name=extent]')
            .getAttribute('content')
        );

      let zoom = meta.zoom;

      let metaKeys = Object.keys(meta);
      for (let i = 0; i < metaKeys.length; i++) {
        if (!metaKeys[i].includes('zoom')) {
          cs = Util.axisToCS(metaKeys[i].split('-')[2]);
          break;
        }
      }
      // this could happen if the content didn't match the grammar for map-meta[name=extent]
      if (cs === undefined) throw new Error('cs undefined when getting bounds');

      // when cs is tilematrix, tcrs or tile, zoom is required.
      // should throw / return null instead of trying to construct a bounds

      if (
        zoom === undefined &&
        (cs === 'TILEMATRIX' || cs === 'TCRS' || cs === 'TILE')
      )
        throw new Error(
          'map-meta[name=extent] zoom= parameter not provided for tcrs,tile or tilematrix bounds'
        );
      let axes = Util.csToAxes(cs);
      // its bottom-left and top-right corners as given, not sorted into a
      // box: in gcrs they needn't be one (see _convertAndFormatPCRS)
      return Util.boundsToPCRSBounds(
        {
          min: point(
            +meta[`top-left-${axes[0]}`],
            +meta[`bottom-right-${axes[1]}`]
          ),
          max: point(
            +meta[`bottom-right-${axes[0]}`],
            +meta[`top-left-${axes[1]}`]
          )
        },
        zoom,
        projection,
        cs
      );
    } catch (error) {
      //if error then by default set the layer to osm and bounds to the entire map view
      return Util.boundsToPCRSBounds(
        M[projection].options.crs.tilematrix.bounds(0),
        0,
        projection,
        cs
      );
    }
  },
  /**
   * TODO Review and improve design logic with Aliyan
   *
   * Parses object from <map-meta name="zoom" content="...">
   * @param {type} mapml
   * @returns {minZoom, maxZoom, minNativeZoom, maxNativeZoom}
   */
  getZoomBoundsFromMeta: function (mapml) {
    if (!mapml) return null;
    let pseudo = mapml instanceof ShadowRoot ? ':host' : ':scope';

    let meta = Util._metaContentToObject(
      mapml
        .querySelector(pseudo + '> map-meta[name=zoom]')
        .getAttribute('content')
    );
    if (meta.min && meta.max && meta.value)
      return {
        minZoom: +meta.min,
        maxZoom: +meta.max,
        minNativeZoom: +meta.value,
        maxNativeZoom: +meta.value
      };
    else if (meta.min && meta.max)
      return {
        minZoom: +meta.min,
        maxZoom: +meta.max
      };
    else if (meta.min)
      return {
        minZoom: +meta.min
      };
    else if (meta.max)
      return {
        maxZoom: +meta.max
      };
  },
  // _parseNumber parses a string as a floating point number, helper function for _splitCoordinate
  _parseNumber: function (element) {
    this.push(parseFloat(element));
  },

  // _updateExtent: [min x, min y, max x, max y], x, y -> [min x, min y, max x, max y]
  _updateExtent: function (bboxExtent, x, y) {
    // Upstream MapML.js no-op preserved verbatim: `bboxExtent === {}` compares
    // against a fresh object literal so it is always false (never short-circuits).
    // eslint-disable-next-line no-constant-binary-expression
    if (bboxExtent === {}) {
      return bboxExtent;
    }
    bboxExtent[0] = Math.min(x, bboxExtent[0]);
    bboxExtent[1] = Math.min(y, bboxExtent[1]);
    bboxExtent[2] = Math.max(x, bboxExtent[2]);
    bboxExtent[3] = Math.max(y, bboxExtent[3]);
    return bboxExtent;
  },

  // Takes GeoJSON Properties to return an HTML table, helper function
  //    for geojson2mapml
  // _properties2Table: geojsonPropertiesOBJ -> HTML Table
  _properties2Table: function (json) {
    let table = document.createElement('table');

    // Creating a Table Header
    let thead = table.createTHead();
    let row = thead.insertRow();
    let th1 = document.createElement('th');
    let th2 = document.createElement('th');
    th1.appendChild(document.createTextNode(M.options.locale.popupPropName));
    th2.appendChild(document.createTextNode(M.options.locale.popupPropValue));
    th1.setAttribute('role', 'columnheader');
    th2.setAttribute('role', 'columnheader');
    th1.setAttribute('scope', 'col');
    th2.setAttribute('scope', 'col');
    row.appendChild(th1);
    row.appendChild(th2);

    // Creating table body and populating it from the JSON
    let tbody = table.createTBody();
    for (let key in json) {
      if (Object.prototype.hasOwnProperty.call(json, key)) {
        let row = tbody.insertRow();
        let th = document.createElement('th');
        let td = document.createElement('td');
        th.appendChild(document.createTextNode(key));
        td.appendChild(document.createTextNode(json[key]));
        th.setAttribute('scope', 'row');
        td.setAttribute('itemprop', key);
        row.appendChild(th);
        row.appendChild(td);
      }
    }
    return table;
  },

  // Takes a GeoJSON geojson and an options Object which returns a <map-layer> Element
  // The options object can contain the following:
  //      label            - String, contains the layer name, if included overrides the default label mapping
  //      projection       - String, contains the projection of the layer (OSMTILE, WGS84, CBMTILE, APSTILE), defaults to OSMTILE
  //      caption          - Function | String, function accepts one argument being the feature object which produces the featurecaption string OR a string that is the name of the property that will be mapped to featurecaption
  //      properties       - Function | String | HTMLElement, a function which maps the geojson feature to an HTMLElement or a string that will be parsed as an HTMLElement or an HTMLElement
  //      geometryFunction - Function, A function you supply that can add classes, hyperlinks and spans to the created <map-geometry> element, default would be the plain map-geometry element
  // geojson2mapml: geojson Object <map-layer> [min x, min y, max x, max y] -> <map-layer>
  geojson2mapml: function (json, options = {}, layer = null, bboxExtent = {}) {
    let defaults = {
      label: null,
      projection: 'OSMTILE',
      caption: null,
      properties: null,
      geometryFunction: null
    };
    // assign default values for undefined options
    options = Object.assign({}, defaults, options);

    // If string json is received
    if (typeof json === 'string') {
      json = JSON.parse(json);
    }
    let geometryType = [
      'POINT',
      'LINESTRING',
      'POLYGON',
      'MULTIPOINT',
      'MULTILINESTRING',
      'MULTIPOLYGON',
      'GEOMETRYCOLLECTION'
    ];
    let jsonType = json.type.toUpperCase();
    let out = '';
    let setExtent = false;

    // HTML parser
    let parser = new DOMParser();

    // initializing layer
    if (layer === null) {
      if (!json.bbox) {
        setExtent = true;
      }
      // creating an empty mapml layer
      let xmlStringLayer =
        "<map-layer label='' checked><map-meta name='projection' content='" +
        options.projection +
        "'></map-meta><map-meta name='cs' content='gcrs'></map-meta></map-layer>";
      layer = parser.parseFromString(xmlStringLayer, 'text/html');
      if (options.label !== null) {
        layer.querySelector('map-layer').setAttribute('label', options.label);
      } else if (json.name) {
        layer.querySelector('map-layer').setAttribute('label', json.name);
      } else if (json.title) {
        layer.querySelector('map-layer').setAttribute('label', json.title);
      } else {
        layer
          .querySelector('map-layer')
          .setAttribute('label', M.options.locale.dfLayer);
      }
    }
    let ptElStr = '<map-point></map-point>',
      ptEl = parser.parseFromString(ptElStr, 'text/html');

    let multiPoint =
      '<map-multipoint><map-coordinates></map-coordinates></map-multipoint>';
    multiPoint = parser.parseFromString(multiPoint, 'text/html');

    let linestring =
      '<map-linestring><map-coordinates></map-coordinates></map-linestring>';
    linestring = parser.parseFromString(linestring, 'text/html');

    let multilinestring = '<map-multilinestring></map-multilinestring>';
    multilinestring = parser.parseFromString(multilinestring, 'text/html');

    let polygon = '<map-polygon></map-polygon>';
    polygon = parser.parseFromString(polygon, 'text/html');

    let multiPolygon = '<map-multipolygon></map-multipolygon>';
    multiPolygon = parser.parseFromString(multiPolygon, 'text/html');

    let geometrycollection =
      '<map-geometrycollection></map-geometrycollection>';
    geometrycollection = parser.parseFromString(
      geometrycollection,
      'text/html'
    );

    let feature =
      '<map-feature><map-featurecaption></map-featurecaption><map-geometry></map-geometry><map-properties></map-properties></map-feature>';
    feature = parser.parseFromString(feature, 'text/html');

    // Template to add coordinates to Geometries
    let coords = '<map-coordinates></map-coordinates>';
    coords = parser.parseFromString(coords, 'text/html');

    if (jsonType === 'FEATURECOLLECTION') {
      // Setting bbox if it exists
      if (json.bbox) {
        layer
          .querySelector('map-layer')
          .insertAdjacentHTML(
            'afterbegin',
            "<map-meta name='extent' content='top-left-longitude=" +
              json.bbox[0] +
              ', top-left-latitude=' +
              json.bbox[1] +
              ', bottom-right-longitude=' +
              json.bbox[2] +
              ',bottom-right-latitude=' +
              json.bbox[3] +
              "'></map-meta>"
          );
      } else {
        bboxExtent = [
          Infinity,
          Infinity,
          Number.NEGATIVE_INFINITY,
          Number.NEGATIVE_INFINITY
        ];
      }

      let features = json.features;
      for (let l = 0; l < features.length; l++) {
        Util.geojson2mapml(features[l], options, layer, bboxExtent);
      }
    } else if (jsonType === 'FEATURE') {
      let clone_feature = feature.cloneNode(true);
      let curr_feature = clone_feature.querySelector('map-feature');

      // Setting bbox if it exists
      if (json.bbox) {
        layer
          .querySelector('map-layer')
          .insertAdjacentHTML(
            'afterbegin',
            "<map-meta name='extent' content='top-left-longitude=" +
              json.bbox[0] +
              ', top-left-latitude=' +
              json.bbox[1] +
              ', bottom-right-longitude=' +
              json.bbox[2] +
              ',bottom-right-latitude=' +
              json.bbox[3] +
              "'></map-meta>"
          );
      } else if (
        typeof bboxExtent === 'object' &&
        bboxExtent.length === undefined
      ) {
        bboxExtent = [
          Infinity,
          Infinity,
          Number.NEGATIVE_INFINITY,
          Number.NEGATIVE_INFINITY
        ];
      }

      // Setting featurecaption
      let featureCaption = layer
        .querySelector('map-layer')
        .getAttribute('label');
      if (typeof options.caption === 'function') {
        featureCaption = options.caption(json);
      } else if (typeof options.caption === 'string') {
        featureCaption = json.properties[options.caption];
        // if property does not exist
        if (featureCaption === undefined) {
          featureCaption = options.caption;
        }
      } else if (json.id) {
        // when no caption option available try setting id as featurecaption
        featureCaption = json.id;
      }
      // textContent (not innerHTML) so that an author-untrusted
      // featurecaption — e.g. a pasted GeoJSON feature whose `id` or
      // caption property is `<img src=x onerror=…>` — cannot inject
      // markup into the feature/popup.
      curr_feature.querySelector('map-featurecaption').textContent =
        featureCaption;

      // Setting Properties
      let p;
      // if properties function is passed
      if (typeof options.properties === 'function') {
        p = options.properties(json);
        // if function output is not an element, ignore the properties.
        if (!(p instanceof Element)) {
          p = false;
          console.error(
            'options.properties function returns a string instead of an HTMLElement.'
          );
        }
      } else if (typeof options.properties === 'string') {
        // if properties string is passed
        curr_feature
          .querySelector('map-properties')
          .insertAdjacentHTML('beforeend', options.properties);
        p = false;
      } else if (options.properties instanceof HTMLElement) {
        // if an HTMLElement is passed - NOT TESTED
        p = options.properties;
      } else {
        // If no properties function, string or HTMLElement is passed
        p = Util._properties2Table(json.properties);
      }

      if (p) {
        curr_feature.querySelector('map-properties').appendChild(p);
      }

      // Setting map-geometry
      let g = Util.geojson2mapml(json.geometry, options, layer, bboxExtent);
      if (typeof options.geometryFunction === 'function') {
        curr_feature
          .querySelector('map-geometry')
          .appendChild(options.geometryFunction(g, json));
      } else {
        curr_feature.querySelector('map-geometry').appendChild(g);
      }

      // Appending feature to layer
      layer.querySelector('map-layer').appendChild(curr_feature);
    } else if (geometryType.includes(jsonType)) {
      switch (jsonType) {
        case 'POINT': {
          bboxExtent = Util._updateExtent(
            bboxExtent,
            json.coordinates[0],
            json.coordinates[1]
          );
          out = json.coordinates[0] + ' ' + json.coordinates[1];

          // Create Point element
          let clone_point = ptEl.cloneNode(true);
          clone_point = clone_point.querySelector('map-point');

          // Create map-coords to add to the polygon
          let clone_coords = coords.cloneNode(true);
          clone_coords = clone_coords.querySelector('map-coordinates');

          clone_coords.innerHTML = out;

          clone_point.appendChild(clone_coords);
          return clone_point;
        }

        case 'LINESTRING': {
          let clone_linestring = linestring.cloneNode(true);
          let linestring_coordindates =
            clone_linestring.querySelector('map-coordinates');

          out = '';

          for (let x = 0; x < json.coordinates.length; x++) {
            bboxExtent = Util._updateExtent(
              bboxExtent,
              json.coordinates[x][0],
              json.coordinates[x][1]
            );
            out =
              out + json.coordinates[x][0] + ' ' + json.coordinates[x][1] + ' ';
          }

          linestring_coordindates.innerHTML = out;
          return clone_linestring.querySelector('map-linestring');
        }

        case 'POLYGON': {
          let clone_polygon = polygon.cloneNode(true);
          clone_polygon = clone_polygon.querySelector('map-polygon');

          // Going over each coordinates
          for (let y = 0; y < json.coordinates.length; y++) {
            let out = '';
            let clone_coords = coords.cloneNode(true);
            clone_coords = clone_coords.querySelector('map-coordinates');

            // Going over coordinates for the polygon
            for (let x = 0; x < json.coordinates[y].length; x++) {
              bboxExtent = Util._updateExtent(
                bboxExtent,
                json.coordinates[y][x][0],
                json.coordinates[y][x][1]
              );
              out =
                out +
                json.coordinates[y][x][0] +
                ' ' +
                json.coordinates[y][x][1] +
                ' ';
            }

            // Create map-coordinates element and append it to clone_polygon
            clone_coords.innerHTML = out;

            clone_polygon.appendChild(clone_coords);
          }
          return clone_polygon;
        }

        case 'MULTIPOINT': {
          out = '';
          // Create multipoint element
          let clone_multipoint = multiPoint.cloneNode(true);
          clone_multipoint = clone_multipoint.querySelector('map-multipoint');

          for (let i = 0; i < json.coordinates.length; i++) {
            bboxExtent = Util._updateExtent(
              bboxExtent,
              json.coordinates[i][0],
              json.coordinates[i][1]
            );
            out =
              out + json.coordinates[i][0] + ' ' + json.coordinates[i][1] + ' ';
          }
          clone_multipoint.querySelector('map-coordinates').innerHTML = out;
          return clone_multipoint;
        }

        case 'MULTILINESTRING': {
          let clone_multilinestring = multilinestring.cloneNode(true);
          clone_multilinestring = clone_multilinestring.querySelector(
            'map-multilinestring'
          );

          for (let i = 0; i < json.coordinates.length; i++) {
            let out = '';
            let clone_coords = coords.cloneNode(true);
            clone_coords = clone_coords.querySelector('map-coordinates');
            for (let y = 0; y < json.coordinates[i].length; y++) {
              bboxExtent = Util._updateExtent(
                bboxExtent,
                json.coordinates[i][y][0],
                json.coordinates[i][y][1]
              );
              out =
                out +
                json.coordinates[i][y][0] +
                ' ' +
                json.coordinates[i][y][1] +
                ' ';
            }
            clone_coords.innerHTML = out;
            clone_multilinestring.appendChild(clone_coords);
          }
          return clone_multilinestring;
        }

        case 'MULTIPOLYGON': {
          let m = multiPolygon.cloneNode(true);
          m = m.querySelector('map-multiPolygon');

          // Going over each Polygon
          for (let i = 0; i < json.coordinates.length; i++) {
            let clone_polygon = polygon.cloneNode(true);
            clone_polygon = clone_polygon.querySelector('map-polygon');

            // Going over each coordinates
            for (let y = 0; y < json.coordinates[i].length; y++) {
              let out = '';
              let clone_coords = coords.cloneNode(true);
              clone_coords = clone_coords.querySelector('map-coordinates');

              // Going over coordinates for the polygon
              for (let x = 0; x < json.coordinates[i][y].length; x++) {
                bboxExtent = Util._updateExtent(
                  bboxExtent,
                  json.coordinates[i][y][x][0],
                  json.coordinates[i][y][x][1]
                );
                out =
                  out +
                  json.coordinates[i][y][x][0] +
                  ' ' +
                  json.coordinates[i][y][x][1] +
                  ' ';
              }

              // Create map-coordinates element and append it to clone_polygon
              clone_coords.innerHTML = out;

              clone_polygon.appendChild(clone_coords);
            }
            m.appendChild(clone_polygon);
          }
          return m;
        }
        case 'GEOMETRYCOLLECTION': {
          let g = geometrycollection.cloneNode(true);
          g = g.querySelector('map-geometrycollection');
          for (let i = 0; i < json.geometries.length; i++) {
            let fg = Util.geojson2mapml(
              json.geometries[i],
              options,
              layer,
              bboxExtent
            );
            g.appendChild(fg);
          }
          return g;
        }
      }
    }
    //Add default bbox
    if (setExtent) {
      layer
        .querySelector('map-layer')
        .insertAdjacentHTML(
          'afterbegin',
          "<map-meta name='extent' content='top-left-longitude=" +
            bboxExtent[0] +
            ', top-left-latitude=' +
            bboxExtent[1] +
            ', bottom-right-longitude=' +
            bboxExtent[2] +
            ',bottom-right-latitude=' +
            bboxExtent[3] +
            "'></map-meta>"
        );
    }
    return layer.querySelector('map-layer');
  },

  // Takes an array of length n to return an array of arrays with length 2, helper function
  //    for mapml2geojson
  // _breakArray: arr(float) -> arr(arr(float, float))
  _breakArray: function (arr) {
    let size = 2;
    let arrayOfArrays = [];
    // removing anything other than numbers, ., - (used to remove <map-span> tags)
    arr = arr.filter((x) => !/[^\d.-]/g.test(x)).filter((x) => x);
    for (let i = 0; i < arr.length; i += size) {
      arrayOfArrays.push(arr.slice(i, i + size).map(Number));
    }
    return arrayOfArrays;
  },

  // Takes an HTML Table to return geojson properties, helper function
  //    for mapml2geojson
  // _table2properties: HTML Table -> geojson
  _table2properties: function (table) {
    // removing thead, if it exists
    let head = table.querySelector('thead');
    if (head !== null) {
      table.querySelector('thead').remove();
    }
    let json = {};
    table.querySelectorAll('tr').forEach((tr) => {
      let tableData = tr.querySelectorAll('th, td');
      json[tableData[0].innerHTML] = tableData[1].innerHTML;
    });
    return json;
  },

  // Converts a geometry element (el) to geojson, helper function
  //    for mapml2geojson, NOTE - el can not be a map-geometrycollection
  //    toGcrs converts each coordinate pair, or is null to keep them as written
  // _geometry2geojson: (child of <map-geometry>), Function|null -> geojson
  _geometry2geojson: function (el, toGcrs) {
    // remove map-a, map-span elements if the geometry is wrapped in them
    while (
      el.nodeName.toUpperCase() === 'MAP-SPAN' ||
      el.nodeName.toUpperCase() === 'MAP-A'
    ) {
      el = el.firstElementChild;
    }
    let elem = el.nodeName;
    let j = {};
    let coord;

    switch (elem.toUpperCase()) {
      case 'MAP-POINT':
        j.type = 'Point';
        j.coordinates = Util._breakArray(
          el.querySelector('map-coordinates').innerHTML.split(/[<>\s]/g)
        )[0];
        if (toGcrs) {
          j.coordinates = toGcrs(j.coordinates);
        }
        break;
      case 'MAP-LINESTRING':
        j.type = 'LineString';
        coord = el.querySelector('map-coordinates').innerHTML.split(/[<>\s]/g);
        coord = Util._breakArray(coord);
        if (toGcrs) {
          coord = coord.map(toGcrs);
        }
        j.coordinates = coord;
        break;
      case 'MAP-POLYGON':
        {
          j.type = 'Polygon';
          j.coordinates = [];
          let x = 0;
          el.querySelectorAll('map-coordinates').forEach((coord) => {
            coord = coord.innerHTML.split(/[<>\s]/g);
            coord = Util._breakArray(coord);
            if (toGcrs) {
              coord = coord.map(toGcrs);
            }
            j.coordinates[x] = coord;
            x++;
          });
        }
        break;
      case 'MAP-MULTIPOINT':
        j.type = 'MultiPoint';
        coord = Util._breakArray(
          el.querySelector('map-coordinates').innerHTML.split(/[<>\s]/g)
        );
        if (toGcrs) {
          coord = coord.map(toGcrs);
        }
        j.coordinates = coord;
        break;
      case 'MAP-MULTILINESTRING':
        {
          j.type = 'MultiLineString';
          j.coordinates = [];
          let i = 0;
          el.querySelectorAll('map-coordinates').forEach((coord) => {
            coord = coord.innerHTML.split(/[<>\s]/g);
            coord = Util._breakArray(coord);
            if (toGcrs) {
              coord = coord.map(toGcrs);
            }
            j.coordinates[i] = coord;
            i++;
          });
        }
        break;
      case 'MAP-MULTIPOLYGON':
        {
          j.type = 'MultiPolygon';
          j.coordinates = [];
          let p = 0;
          el.querySelectorAll('map-polygon').forEach((poly) => {
            let y = 0;
            j.coordinates.push([]);
            poly.querySelectorAll('map-coordinates').forEach((coord) => {
              coord = coord.innerHTML.split(/[<>\s]/g);
              coord = Util._breakArray(coord);
              if (toGcrs) {
                coord = coord.map(toGcrs);
              }
              j.coordinates[p].push([]);
              j.coordinates[p][y] = coord;
              y++;
            });
            p++;
          });
        }
        break;
    }
    return j;
  },

  // A function converting a feature's coordinates from its cs (at its native
  //    zoom, for tcrs and tilematrix) to gcrs in `projection`, helper
  //    function for mapml2geojson; null for a gcrs feature, whose
  //    coordinates are gcrs
  // _toGcrsFunction: <map-feature>, Str -> Function|null
  _toGcrsFunction: function (feature, projection) {
    let cs = (
      feature.querySelector('map-geometry')?.getAttribute('cs') ||
      feature._getFallbackCS()
    ).toUpperCase();
    if (cs === 'GCRS') return null;
    let zoom = feature.zoom,
      crs = M[projection];
    return ([x, y]) => {
      let ll = crs.unproject(Util.pointToPCRSPoint(point(x, y), zoom, crs, cs));
      return [ll.lng, ll.lat];
    };
  },

  // Takes an <map-layer> element and returns a geojson feature collection object
  // The options object can contain the following:
  //      propertyFunction   - function(<map-properties>), A function that maps the features' <map-properties> element to   a GeoJSON "properties" member.
  //      transform          - Bool, Transform coordinates to gcrs values, defaults to True
  // mapml2geojson: <map-layer> Object -> GeoJSON
  mapml2geojson: function (element, options = {}) {
    let defaults = {
      propertyFunction: null,
      transform: true
    };
    // assign default values for undefined options
    options = Object.assign({}, defaults, options);

    let json = {};
    json.type = 'FeatureCollection';
    json.title = element.getAttribute('label');
    json.features = [];

    // The OpenLayers port transforms from the layer's projection, as its
    // extent does (MapML.js uses the map's CRS).
    let projection = element.getProjection();

    // Setting all meta settings, if any
    let metas = element.querySelectorAll('map-meta');
    metas.forEach((meta) => {
      let name = meta.getAttribute('name');
      if (name === 'extent') {
        let content = meta.getAttribute('content');
        let arr = content.split(',');
        let ex = {};
        for (let i = 0; i < arr.length; i++) {
          let s = arr[i].split('=');
          s[0] = s[0].trim(); // removing whitespace
          s[1] = parseFloat(s[1]);
          ex[s[0]] = s[1];
        }
        json.bbox = [
          ex['top-left-longitude'],
          ex['top-left-latitude'],
          ex['bottom-right-longitude'],
          ex['bottom-right-latitude']
        ];
      }
    });

    // Iterating over each feature
    let features = element.querySelectorAll('map-feature');
    let num = 0;

    // Going over each feature in the layer
    features.forEach((feature) => {
      json.features[num] = { type: 'Feature' };
      json.features[num].geometry = {};
      json.features[num].properties = {};

      // setting properties when function presented
      if (!feature.querySelector('map-properties')) {
        json.features[num].properties = null;
      } else if (typeof options.propertyFunction === 'function') {
        let properties = options.propertyFunction(
          feature.querySelector('map-properties')
        );
        json.features[num].properties = properties;
      } else if (
        feature.querySelector('map-properties').querySelector('table') !== null
      ) {
        // setting properties when table presented
        let table = feature
            .querySelector('map-properties')
            .querySelector('table')
            .cloneNode(true),
          properties = Util._table2properties(table);
        json.features[num].properties = properties;
      } else {
        // when no table present, strip any possible html tags to only get text
        json.features[num].properties = {
          prop0: feature
            .querySelector('map-properties')
            .innerHTML.replace(/(<([^>]+)>)/gi, '')
        };
      }

      let geom = feature.querySelector('map-geometry').firstElementChild;

      // remove map-a, map-span elements if the geometry is wrapped in them
      while (
        geom.nodeName.toUpperCase() === 'MAP-SPAN' ||
        geom.nodeName.toUpperCase() === 'MAP-A'
      ) {
        geom = geom.firstElementChild;
      }

      // Adding Geometry, its coordinates transformed from the feature's cs
      let toGcrs = options.transform
        ? Util._toGcrsFunction(feature, projection)
        : null;
      if (geom.nodeName.toUpperCase() !== 'MAP-GEOMETRYCOLLECTION') {
        json.features[num].geometry = Util._geometry2geojson(geom, toGcrs);
      } else {
        json.features[num].geometry.type = 'GeometryCollection';
        json.features[num].geometry.geometries = [];

        let geoms = geom.children;
        Array.from(geoms).forEach((g) => {
          // omit all map-span, map-a that may be present in geometry-collection
          let n = g.nodeName.toUpperCase();
          if (n === 'MAP-SPAN' || n === 'MAP-A') {
            g = g.cloneNode(true);
            [...g.querySelectorAll('map-a, map-span')].forEach((e) =>
              e.replaceWith(...e.children)
            );
            Array.from(g.children).forEach((i) => {
              i = Util._geometry2geojson(i, toGcrs);
              json.features[num].geometry.geometries.push(i);
            });
          } else {
            g = Util._geometry2geojson(g, toGcrs);
            json.features[num].geometry.geometries.push(g);
          }
        });
      }
      //going to next feature
      num++;
    });

    return json;
  },

  // Takes a PCRS bound, the viewer and min and max zoom limit, and returns the
  // maximum zoom level that can show the bound completely. Ported 1:1 from
  // MapML.js Util.getMaxZoom, with Leaflet's map (zoom, size, crs) read from
  // the viewer's OpenLayers view and M[projection].
  // getMaxZoom: Bounds, viewer, Number, Number -> Number
  getMaxZoom: function (bound, viewer, minZoom, maxZoom) {
    if (!bound) return;
    const crs = M[viewer.projection];
    const size = viewer._map.getSize();

    let newZoom = Math.round(viewer._map.getView().getZoom()),
      scale = crs.scale(newZoom),
      mapCenterTCRS = crs.transformation.transform(
        bound.getCenter(true),
        scale
      );

    let mapHalf = point(size[0], size[1]).divideBy(2),
      mapTlNew = mapCenterTCRS.subtract(mapHalf).round(),
      mapBrNew = mapCenterTCRS.add(mapHalf).round();

    let mapTlPCRSNew = Util.pixelToPCRSPoint(mapTlNew, newZoom, crs),
      mapBrPCRSNew = Util.pixelToPCRSPoint(mapBrNew, newZoom, crs);

    let mapPCRS = bounds(mapTlPCRSNew, mapBrPCRSNew),
      zOffset = mapPCRS.contains(bound) ? 1 : -1;

    while (
      (zOffset === -1 && !mapPCRS.contains(bound) && newZoom - 1 >= minZoom) ||
      (zOffset === 1 && mapPCRS.contains(bound) && newZoom + 1 <= maxZoom)
    ) {
      newZoom += zOffset;
      scale = crs.scale(newZoom);
      mapCenterTCRS = crs.transformation.transform(
        bound.getCenter(true),
        scale
      );

      mapTlNew = mapCenterTCRS.subtract(mapHalf).round();
      mapBrNew = mapCenterTCRS.add(mapHalf).round();
      mapTlPCRSNew = Util.pixelToPCRSPoint(mapTlNew, newZoom, crs);
      mapBrPCRSNew = Util.pixelToPCRSPoint(mapBrNew, newZoom, crs);

      mapPCRS = bounds(mapTlPCRSNew, mapBrPCRSNew);
    }

    if (
      zOffset === 1 &&
      newZoom - 1 >= 0 &&
      !(newZoom === maxZoom && mapPCRS.contains(bound))
    )
      newZoom--;
    return newZoom;
  },

  // Centre the viewer on a PCRS bound at the deepest zoom that shows all of
  // it (MapML.js's `map.setView(center, Util.getMaxZoom(...))` in the
  // elements' zoomTo).
  // zoomToBounds: Bounds, viewer, Number, Number -> undefined
  zoomToBounds: function (bound, viewer, minZoom, maxZoom) {
    const view = viewer?._map?.getView();
    if (!bound || !view) return;
    const center = bound.getCenter(true);
    const zoom = Util.getMaxZoom(bound, viewer, minZoom, maxZoom);
    view.setCenter([center.x, center.y]);
    view.setZoom(zoom);
    viewer._updateMapCenter();
  },
  // A <map is="web-map"> that never became one, as in a browser without
  // customized built-ins (WebKit): a plain <map>, whose <img usemap> image map
  // is the page's content. Or a <mapml-viewer> in a <map> that did become
  // one: that map's JavaScript fallback, for browsers where it doesn't. The
  // MapML elements in either leave it alone. Ported from MapML.js Util.js.
  isFallbackMap(mapEl) {
    if (mapEl instanceof HTMLMapElement) return !('whenReady' in mapEl);
    const map = mapEl?.parentElement?.closest('map');
    return !!map && 'whenReady' in map;
  },
  // Styles for MapML elements that are never drawn as page content, wherever
  // they are: the <map-caption> of a <map> that didn't become a viewer, for
  // one, while the <mapml-viewer> in it draws the map. Once per document or
  // shadow root, as document styles don't reach into shadow roots. Ported
  // from MapML.js Util.js.
  installMapmlDefaultStyle(el) {
    const id = 'mapml-default-style';
    const root = el.getRootNode();
    const inShadow = root instanceof ShadowRoot;
    if ((inShadow ? root : document).getElementById(id)) return;
    const style = document.createElement('style');
    style.id = id;
    style.textContent = 'map-caption { display: none; }';
    (inShadow ? root : document.head).prepend(style);
  },
  // The language a viewer chooses hreflang alternatives by: lang="fr" or
  // lang="en" on the viewer or an ancestor (the languages of its UI, as in
  // the viewer's _setLocale), else the language of the locale a <map-options>
  // provides (the browser's, injected by mapml-extension), else the
  // browser's preferred language, else English. Ported from
  // MapML.js Util.js.
  getOperatingLanguage(mapEl) {
    if (mapEl?.matches(':lang(fr)')) return 'fr';
    if (mapEl?.matches(':lang(en)')) return 'en';
    return M.options.locale?.lang || navigator.language || 'en';
  },
  // Which of a group's hreflang values (BCP 47 tags) suits the language
  // lang best, lowercased: lang itself or its shortest prefix (fr for
  // fr-CA), else a tag with the same primary subtag (fr-FR for fr-CA), else
  // x-default, else English, else - if fallbackToFirst - the first tag.
  // Ported from MapML.js Util.js.
  selectHreflang(tags, lang, fallbackToFirst = true) {
    const normalize = (tag) => (tag || '').trim().toLowerCase();
    const primary = (tag) => tag.split('-')[0];
    const values = tags.map(normalize).filter((tag) => tag);
    const subtags = normalize(lang).split('-');
    for (let i = subtags.length; i > 0; i--) {
      const prefix = subtags.slice(0, i).join('-');
      if (values.includes(prefix)) return prefix;
    }
    return (
      values.find((tag) => primary(tag) === subtags[0]) ??
      values.find((tag) => tag === 'x-default') ??
      values.find((tag) => tag === 'en') ??
      values.find((tag) => primary(tag) === 'en') ??
      (fallbackToFirst ? values[0] : undefined) ??
      null
    );
  },
  // The language a <map-layer> is an alternative in, lowercased: with src,
  // its srclang; without, its own lang (not one it inherits). '' if it has
  // none: the layer is then no alternative, and always used. Ported from
  // MapML.js Util.js.
  layerLanguage(layer) {
    const tag = layer.getAttribute('src')
      ? layer.getAttribute('srclang')
      : layer.getAttribute('lang');
    return (tag || '').trim().toLowerCase();
  },
  // Whether a <map-layer> is left out of its map for its language: of the
  // languages of the viewer's layers (layerLanguage), selectHreflang chooses
  // the one that suits the map's best, and the layer isn't in it. Ported
  // from MapML.js Util.js.
  isLayerLanguageExcluded(layer, mapEl) {
    const own = Util.layerLanguage(layer);
    if (!own || !mapEl) return false;
    const tags = Array.from(mapEl.children)
      .filter((el) => el.localName === 'map-layer')
      .map((el) => Util.layerLanguage(el));
    return Util.selectHreflang(tags, Util.getOperatingLanguage(mapEl)) !== own;
  },
  // An element's language, as HTML defines it: its lang attribute or its
  // nearest ancestor's, past shadow roots to their hosts, but not past a
  // remote layer's shadow root, which holds a MapML document's content: its
  // language is that document's (its <mapml-> element's lang, which the
  // layer keeps as _remoteLang). '' if unknown. Ported from MapML.js Util.js.
  languageOf(el) {
    let node = el;
    while (node) {
      if (node.nodeType === Node.ELEMENT_NODE && node.hasAttribute('lang')) {
        return node.getAttribute('lang');
      }
      if (node instanceof ShadowRoot) {
        if ('_remoteLang' in node.host) return node.host._remoteLang || '';
        node = node.host;
      } else {
        node = node.parentNode;
      }
    }
    return '';
  },
  // Of elements that are alternatives in different languages, the one whose
  // language (languageOf(element)) suits lang best, as selectHreflang
  // chooses: one without a language is the default, as x-default is, and of
  // several in the chosen language, the first. Ported from MapML.js Util.js.
  selectByLanguage(elements, languageOf, lang) {
    const tags = elements.map(
      (el) => (languageOf(el) || '').trim().toLowerCase() || 'x-default'
    );
    return elements[tags.indexOf(Util.selectHreflang(tags, lang))];
  },
  // The <map-caption> that names a viewer: of its own, the one in the
  // language that best suits the map's (as for a layer's <map-title>), or
  // null. Ported from MapML.js Util.js.
  mapCaption(mapEl) {
    return (
      Util.selectByLanguage(
        Array.from(mapEl.querySelectorAll(':scope > map-caption')),
        (el) => Util.languageOf(el),
        Util.getOperatingLanguage(mapEl)
      ) ?? null
    );
  },
  // The <map-featurecaption> that names a feature: of its own, the one in the
  // language that best suits the map's (as for a layer's <map-title>), or
  // null. Ported from MapML.js Util.js.
  featureCaption(feature, mapEl) {
    return (
      Util.selectByLanguage(
        Array.from(feature.querySelectorAll(':scope > map-featurecaption')),
        (el) => Util.languageOf(el),
        Util.getOperatingLanguage(mapEl)
      ) ?? null
    );
  },
  getClosest(node, selector) {
    if (!node) {
      return null;
    }
    if (node instanceof ShadowRoot) {
      return Util.getClosest(node.host, selector);
    }

    if (node instanceof HTMLElement) {
      if (node.matches(selector)) {
        return node;
      } else {
        return Util.getClosest(node.parentNode, selector);
      }
    }

    return Util.getClosest(node.parentNode, selector);
  },

  // Pastes text to a mapml-viewer/map element(mapEl), text can be a mapml link, GeoJSON link, GeoJSON,
  //    or a map-layer used for pasting layers through ctrl+v, drag/drop, and pasting through the contextmenu
  // _pasteLayer: HTMLElement Str -> None
  // Effects: append a map-layer element to mapEl, if it is valid
  _pasteLayer: async function (mapEl, text) {
    try {
      // try to process text as a link
      new URL(text);
      // get the content type of the link; its parameters (e.g. charset)
      // follow the media type
      const response = await fetch(text);
      const contentType = response.headers.get('Content-Type') || '';
      // get the file extension by removing any query strings that may exist
      let ext = response.url
        .split('?')[0]
        .split('#')[0]
        .split('.')
        .pop()
        .toLowerCase();
      if (
        contentType.startsWith('application/json') ||
        contentType.startsWith('application/geo+json') ||
        ext === 'geojson' ||
        ext === 'json'
      ) {
        // try to process as GeoJSON
        const textContent = await response.text();
        try {
          mapEl.geojson2mapml(JSON.parse(textContent));
        } catch {
          console.log('Error parsing GeoJSON from: ' + text);
        }
      } else {
        // try to process as a mapml file
        // create a new <map-layer> child of the <mapml-viewer> element.
        // The pasted `text` is author-untrusted: even though it parsed
        // as a URL above, string-concatenating it into an HTML `src="…"`
        // attribute lets a payload such as
        // `http://x/"><img src=y onerror=…>` break out of the attribute
        // and inject markup. Scheme-allowlist the URL and build the
        // element with DOM APIs (which escape attribute values) instead.
        const safeSrc = Util.sanitizeUrl(text);
        if (!safeSrc) {
          console.log('Ignoring paste of URL with disallowed scheme: ' + text);
          return;
        }
        const layerEl = document.createElement('map-layer');
        layerEl.setAttribute('src', safeSrc);
        layerEl.setAttribute('label', mapEl.locale.dfLayer);
        layerEl.setAttribute('checked', '');
        mapEl.appendChild(layerEl);
        layerEl.whenReady().catch(() => {
          if (mapEl && layerEl.parentNode === mapEl) {
            // should invoke lifecyle callbacks automatically by removing it from DOM
            mapEl.removeChild(layerEl);
          }
        });
      }
    } catch (err) {
      text = text
        .replace(/(<!--.*?-->)|(<!--[\S\s]+?-->)|(<!--[\S\s]*?$)/g, '')
        .trim();
      if (
        text.slice(0, 10) === '<map-layer' &&
        text.slice(-12) === '</map-layer>'
      ) {
        mapEl.insertAdjacentHTML('beforeend', text);
      } else if (
        text.slice(0, 12) === '<map-feature' &&
        text.slice(-14) === '</map-feature>'
      ) {
        let layer =
          `<map-layer label="${mapEl.locale.dfPastedLayer}" checked>
                       <map-meta name='projection' content='${mapEl.projection}'></map-meta>` +
          text +
          '</map-layer>';
        mapEl.insertAdjacentHTML('beforeend', layer);
      } else {
        try {
          mapEl.geojson2mapml(JSON.parse(text));
        } catch {
          console.log('Invalid Input!');
        }
      }
    }
  }
};
