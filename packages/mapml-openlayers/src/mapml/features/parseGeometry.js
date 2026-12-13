/**
 * Parse a `<map-geometry>` element into an OpenLayers geometry.
 *
 * Re-architected from MapML.js's Leaflet SVG feature renderer
 * (`src/mapml/features/path.js` `_convertMarkup`/`_coordinateToArrays`): the
 * same coordinate-text parsing and `Util.pointToPCRSPoint` transform, but the
 * output is an `ol/geom` object in PCRS coordinates instead of Leaflet pixel
 * rings. PCRS === the map view's projected coordinates (e.g. OSMTILE PCRS is
 * EPSG:3857 metres), so the geometry drops straight onto an `ol/source/Vector`.
 *
 * `<map-a>` wrappers supply a feature link; `<map-span>`/`<map-a>` runs inside
 * `<map-coordinates>` are sub-rings: tile-clip boundaries that a
 * `.bbox { display:none }` rule can hide, and/or their own hyperlinks. For
 * closed shapes the boundary is split into stitched non-run parts (the feature
 * outline) plus per-run segments (see `computeSpanOutline`, the OL analog of
 * MapML.js path.js `_generateOutlinePoints`/`_coordinateToArrays`).
 */
import GeometryCollection from 'ol/geom/GeometryCollection.js';
import Point from 'ol/geom/Point.js';
import MultiPoint from 'ol/geom/MultiPoint.js';
import LineString from 'ol/geom/LineString.js';
import MultiLineString from 'ol/geom/MultiLineString.js';
import Polygon from 'ol/geom/Polygon.js';
import MultiPolygon from 'ol/geom/MultiPolygon.js';
import { Util } from '../utils/Util.js';
import { toPoint as point } from '../geometry/Point.js';
import { toBounds as bounds } from '../geometry/Bounds.js';

// Extract a link descriptor from a `<map-a href>` wrapper (== MapML.js
// path.js `_convertWrappers` link branch): { url, target?, type?, inPlace? }.
function extractLink(aEl) {
  const url = aEl.getAttribute('href');
  if (!url) return null;
  const link = { url };
  if (aEl.hasAttribute('target')) link.target = aEl.getAttribute('target');
  if (aEl.hasAttribute('type')) link.type = aEl.getAttribute('type');
  if (aEl.hasAttribute('inplace')) link.inPlace = true;
  return link;
}

// Resolve the element that directly contains the geometry shape(s): either the
// `<map-geometry>` itself or a `<map-a>`/`<map-span>` wrapper nested under it
// (MapML.js finds shapes by descendant query and walks up via
// `_getGeometryParents`; here we descend through the wrappers instead). The
// first `<map-a href>` encountered supplies the feature's link.
function resolveGeometryRoot(geomEl) {
  let root = geomEl;
  let link = null;
  let node = geomEl.firstElementChild;
  while (node && (node.nodeName === 'MAP-A' || node.nodeName === 'MAP-SPAN')) {
    if (!link && node.nodeName === 'MAP-A') {
      link = extractLink(node);
    }
    root = node;
    node = node.firstElementChild;
  }
  return { root, link };
}

// Describe a `<map-coordinates>` child wrapper (a `<map-span>` and/or
// `<map-a>`, possibly nested) — the OL analog of MapML.js path.js
// `_convertWrappers(parents)` plus the sub-part attribute map: the run's class,
// its own hyperlink, its accessible name, and the rest of its attributes
// (`style`, `tabindex`, …), which MapML.js copies onto the run's SVG path.
function describeSubRing(el) {
  let link = null;
  let className = null;
  const attrs = {};
  for (let node = el; node; node = node.firstElementChild) {
    if (!link && node.nodeName === 'MAP-A') link = extractLink(node);
    if (!className) className = node.getAttribute('class');
    for (const { name, value } of node.attributes) {
      // `class` is tracked separately; `id` must stay unique to the feature.
      if (name === 'class' || name === 'id' || name in attrs) continue;
      attrs[name] = value;
    }
  }
  // A linked sub-part is a focus stop even without an authored tabindex
  // (MapML.js path.js `if (wrapperAttr.link) attrMap.tabindex = '0'`).
  if (link && !attrs.tabindex) attrs.tabindex = '0';
  return { link, className, label: attrs['aria-label'] ?? null, attrs };
}


// A whitespace-separated coordinate string -> array of PCRS [x, y] pairs.
// Mirrors MapML.js path.js `_coordinateToArrays` (`pairs` regex + per-pair
// `Util.pointToPCRSPoint`). When `allPoints` is supplied each PCRS point is
// pushed onto it for feature-bounds computation.
function parseCoordString(str, ctx, allPoints) {
  const pairs = str.trim().match(/(\S+\s+\S+)/gim) || [];
  const ring = [];
  for (const p of pairs) {
    const numPair = [];
    p.split(/\s+/gim).forEach(Util._parseNumber, numPair);
    const pt = Util.pointToPCRSPoint(
      point(numPair),
      ctx.zoom,
      ctx.projection,
      ctx.cs
    );
    if (!pt) continue;
    ring.push([pt.x, pt.y]);
    if (allPoints) allPoints.push(pt);
  }
  return ring;
}

// A single <map-coordinates> element's text -> array of PCRS [x, y] pairs.
// Nested <map-span>/<map-a> markup is stripped (textContent + tag strip), as in
// MapML.js path.js `_coordinateToArrays` (`noSpan`/`pairs` regexes).
function coordinatesToPCRS(coordsEl, ctx, allPoints) {
  const noSpan = coordsEl.textContent.replace(/(<([^>]+)>)/gi, '');
  return parseCoordString(noSpan, ctx, allPoints);
}

// Split a shape's boundary at the `<map-span>`/`<map-a>` runs inside its
// `<map-coordinates>`, ported from MapML.js path.js `_generateOutlinePoints` +
// `_coordinateToArrays`. Returns `null` for point shapes (MapML.js generates
// neither an outline nor sub-paths for them) or when the shape carries no such
// runs. Otherwise:
//   - `segments`: one entry per run, `{ geometry, className, link, label }`, so
//     a `.bbox { display:none }` rule can hide just the tile-clip edges and a
//     `<map-a>` run becomes its own hyperlink;
//   - `outlineGeom` (closed shapes only): a MultiLineString of the non-run
//     (text) parts, each stitched to the first/last coordinate of the
//     neighbouring run so the retained boundary joins its endpoints with no
//     gap. Open shapes keep their whole-geometry stroke instead, as upstream.
function computeSpanOutline(shapeEl, ctx) {
  const type = shapeEl.tagName.toUpperCase();
  if (type === 'MAP-POINT' || type === 'MAP-MULTIPOINT') return null;
  const closed = type === 'MAP-POLYGON' || type === 'MAP-MULTIPOLYGON';
  const outlineRings = [];
  const segments = [];
  for (const coords of shapeEl.querySelectorAll('map-coordinates')) {
    // Drop whitespace-only text nodes so runs alternate text <-> element.
    const nodes = Array.from(coords.childNodes).filter(
      (n) => n.nodeType !== 3 || n.textContent.trim().length > 0
    );
    const len = nodes.length;
    for (let cur = 0; cur < len; cur++) {
      const n = nodes[cur];
      if (n.nodeType === 1) {
        // A <map-span>/<map-a> run: its own hideable, linkable segment. A
        // single wrapped coordinate is a point sub-ring.
        const ring = parseCoordString(n.textContent, ctx, null);
        const geometry =
          ring.length === 1
            ? new Point(ring[0])
            : ring.length > 1
            ? new LineString(ring)
            : null;
        if (geometry) segments.push({ geometry, ...describeSubRing(n) });
      } else if (closed) {
        // A text run: stitch on the neighbouring runs' boundary pairs.
        let c = '';
        const prev = nodes[(((cur - 1) % len) + len) % len];
        if (prev.nodeType === 1) {
          const p = prev.textContent.trim().split(/\s+/);
          c += `${p[p.length - 2]} ${p[p.length - 1]} `;
        }
        c += n.textContent;
        const next = nodes[(((cur + 1) % len) + len) % len];
        if (next.nodeType === 1) {
          const nx = next.textContent.trim().split(/\s+/);
          c += ` ${nx[0]} ${nx[1]} `;
        }
        const ring = parseCoordString(c, ctx, null);
        if (ring.length >= 2) outlineRings.push(ring);
      }
    }
  }
  if (!segments.length) return null;
  return {
    closed,
    outlineGeom: outlineRings.length ? new MultiLineString(outlineRings) : null,
    segments
  };
}

function shapeToGeom(shapeEl, ctx, allPoints) {
  const coordsEls = shapeEl.querySelectorAll('map-coordinates');
  switch (shapeEl.tagName.toUpperCase()) {
    case 'MAP-POINT': {
      const ring = coordinatesToPCRS(coordsEls[0], ctx, allPoints);
      return ring.length ? new Point(ring[0]) : null;
    }
    case 'MAP-MULTIPOINT': {
      const ring = coordinatesToPCRS(coordsEls[0], ctx, allPoints);
      return ring.length ? new MultiPoint(ring) : null;
    }
    case 'MAP-LINESTRING': {
      const ring = coordinatesToPCRS(coordsEls[0], ctx, allPoints);
      return ring.length ? new LineString(ring) : null;
    }
    case 'MAP-MULTILINESTRING': {
      const lines = [];
      for (const c of coordsEls) {
        const ring = coordinatesToPCRS(c, ctx, allPoints);
        if (ring.length) lines.push(ring);
      }
      return lines.length ? new MultiLineString(lines) : null;
    }
    case 'MAP-POLYGON': {
      // Each <map-coordinates> is a ring: first the outer boundary, then holes.
      const rings = [];
      for (const c of coordsEls) {
        const ring = coordinatesToPCRS(c, ctx, allPoints);
        if (ring.length) rings.push(ring);
      }
      return rings.length ? new Polygon(rings) : null;
    }
    case 'MAP-MULTIPOLYGON': {
      const polys = [];
      for (const poly of shapeEl.querySelectorAll(':scope > map-polygon')) {
        const rings = [];
        for (const c of poly.querySelectorAll('map-coordinates')) {
          const ring = coordinatesToPCRS(c, ctx, allPoints);
          if (ring.length) rings.push(ring);
        }
        if (rings.length) polys.push(rings);
      }
      return polys.length ? new MultiPolygon(polys) : null;
    }
    default:
      return null;
  }
}

const SHAPE_SELECTOR =
  ':scope > map-point, :scope > map-multipoint, :scope > map-linestring,' +
  ' :scope > map-multilinestring, :scope > map-polygon, :scope > map-multipolygon';

/**
 * @param {HTMLElement} geomEl - a `<map-geometry>` element
 * @param {Object} opts - { projection: String, zoom: Number, fallbackCS: String }
 * @returns {{ geometry: import('ol/geom/Geometry.js').default|null, bounds: Object,
 *   link: Object|null, spanOutline: Object|null, linkedParts: Object[] }}
 *   `geometry` is in PCRS/view-projection coordinates; `bounds` is a PCRS
 *   Bounds; `link` is a `<map-a>` link descriptor when the geometry is wrapped
 *   in one, else null; `spanOutline` is `{ closed, outlineGeom, segments }`
 *   when the shape carries `<map-span>`/`<map-a>` sub-ring runs, else null;
 *   `linkedParts` lists the `<map-geometrycollection>` members with a `<map-a>`
 *   of their own, shaped like a sub-ring segment `{ geometry, link, className,
 *   label, attrs }`.
 */
export function parseGeometry(geomEl, { projection, zoom, fallbackCS }) {
  const cs = geomEl.getAttribute('cs') || fallbackCS;
  const ctx = { projection, zoom, cs };
  const allPoints = [];
  let geometry = null;
  let spanOutline = null;

  // A <map-a>/<map-span> may wrap the geometry; resolve the real container and
  // capture any hyperlink before selecting shapes relative to it.
  const { root, link } = resolveGeometryRoot(geomEl);

  const collection = root.querySelector(':scope > map-geometrycollection');
  const linkedParts = [];
  if (collection) {
    const geoms = [];
    for (const child of collection.children) {
      // A member may sit in <map-a>/<map-span> wrappers of its own. As in
      // MapML.js (`_getGeometryParents` + `_convertWrappers`), the innermost
      // <map-a href> is the member's link, and a member whose parent is a
      // <map-a> is its own focus stop (path.js `_convertMarkup` tabindex).
      let shapeEl = child;
      let parent = collection;
      let link = null;
      while (
        shapeEl &&
        (shapeEl.nodeName === 'MAP-A' || shapeEl.nodeName === 'MAP-SPAN')
      ) {
        if (shapeEl.nodeName === 'MAP-A') link = extractLink(shapeEl) ?? link;
        parent = shapeEl;
        shapeEl = shapeEl.firstElementChild;
      }
      const g = shapeEl ? shapeToGeom(shapeEl, ctx, allPoints) : null;
      if (!g) continue;
      geoms.push(g);
      if (link && parent.nodeName === 'MAP-A') {
        linkedParts.push({
          geometry: g,
          link,
          className: null,
          label: shapeEl.getAttribute('aria-label'),
          attrs: { tabindex: '0' }
        });
      }
    }
    geometry = geoms.length ? new GeometryCollection(geoms) : null;
  } else {
    const shapeEl = root.querySelector(SHAPE_SELECTOR);
    geometry = shapeEl ? shapeToGeom(shapeEl, ctx, allPoints) : null;
    if (shapeEl) spanOutline = computeSpanOutline(shapeEl, ctx);
  }

  let bnds;
  for (const pt of allPoints) {
    bnds = bnds ? bnds.extend(pt) : bounds(pt, pt);
  }
  return { geometry, bounds: bnds, link, spanOutline, linkedParts };
}

/**
 * A rendered feature's sub-parts that can be links and focus stops of their
 * own: its `<map-span>`/`<map-a>` sub-ring runs and its `<map-a>`-wrapped
 * `<map-geometrycollection>` members (MapML.js draws each as its own path).
 * @param {import('ol/Feature.js').default} olFeature
 * @returns {Object[]}
 */
export function subParts(olFeature) {
  return [
    ...(olFeature._spanOutline?.segments ?? []),
    ...(olFeature._linkedParts ?? [])
  ];
}
