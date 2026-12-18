import { describe, expect, it } from 'vitest';

import {
  hasProjectedCoordinates,
  parseQueryResponse,
  type QueryFeatureProperties
} from './queryResponse';
import { defaultLocale } from '../i18n/locale';

/**
 * Unit coverage for the `<map-link rel="query">` response parser.
 *
 * Vitest runs under the Node environment (no `DOMParser` / no
 * `document.createElement`), so the MapML-XML and GeoJSON paths
 * \u2014 both of which need real DOM APIs \u2014 are exercised via
 * Playwright tests in `tests/wms-query.spec.ts`. This file covers
 * the pure-function bits: content-type sniffing, empty responses,
 * iframe wrapping of HTML and text bodies.
 */

const PROJECTION = 'OSMTILE' as const;
const clickLng = -75;
const clickLat = 45;
const currentZoom = 4;
const locale = defaultLocale;

function parse(ct: string, body: string): QueryFeatureProperties[] {
  return parseQueryResponse(
    ct,
    body,
    clickLng,
    clickLat,
    PROJECTION,
    locale,
    currentZoom
  );
}

// Parse and return the first feature, asserting the response yielded
// at least one entry. Keeps the strict `noUncheckedIndexedAccess`
// checker happy at the many single-feature assertion sites below.
function parseFirst(ct: string, body: string): QueryFeatureProperties {
  const [f] = parse(ct, body);
  if (!f) throw new Error('parseQueryResponse returned no features');
  return f;
}

describe('parseQueryResponse — content-type sniff', () => {
  it('returns an empty array for an empty body regardless of Content-Type', () => {
    expect(parse('text/html', '')).toEqual([]);
    expect(parse('application/json', '')).toEqual([]);
    expect(parse('text/mapml', '   \n  ')).toEqual([]);
  });

  it('text/html body \u2192 single feature with a sandboxed iframe carrying the body verbatim', () => {
    const html = '<h1>Feature</h1><p>species: X</p>';
    const f = parseFirst('text/html', html);
    expect(f.caption).toBe('');
    expect(f.propertiesHtml).toContain('<iframe');
    expect(f.propertiesHtml).toContain('sandbox="allow-same-origin allow-forms"');
    expect(f.propertiesHtml).not.toContain('allow-scripts');
    // srcdoc carries the body with HTML-attribute escaping.
    expect(f.propertiesHtml).toContain('srcdoc="&lt;h1&gt;Feature&lt;/h1&gt;');
  });

  it('application/xhtml+xml body \u2192 same iframe path as text/html', () => {
    const f = parseFirst('application/xhtml+xml', '<p>xhtml</p>');
    expect(f.propertiesHtml).toContain('<iframe');
  });

  it('respects a Content-Type with parameters (charset=utf-8) by ignoring the suffix', () => {
    const f = parseFirst('text/html; charset=utf-8', '<p>body</p>');
    expect(f.propertiesHtml).toContain('<iframe');
  });

  it('text/plain body \u2192 same iframe path as text/html (MapML.js reads it as HTML)', () => {
    const f = parseFirst('text/plain', 'A < B & "foo"');
    expect(f.propertiesHtml).toContain('<iframe');
    expect(f.propertiesHtml).toContain('srcdoc="A &lt; B &amp; &quot;foo&quot;"');
  });

  it('unrecognised Content-Type falls through to the iframe', () => {
    const f = parseFirst('application/octet-stream', 'raw bytes');
    expect(f.propertiesHtml).toContain('<iframe');
    expect(f.propertiesHtml).toContain('raw bytes');
  });

  it('empty Content-Type defaults to the iframe', () => {
    const f = parseFirst('', 'some text');
    expect(f.propertiesHtml).toContain('<iframe');
  });
});

describe('parseQueryResponse — HTML iframe escaping', () => {
  it('escapes double-quotes inside the response body for safe srcdoc placement', () => {
    // A body with a `"` would prematurely close the srcdoc attribute
    // if not escaped. Verify the escaped form is present.
    const f = parseFirst('text/html', '<a href="x">click</a>');
    expect(f.propertiesHtml).toContain('href=&quot;x&quot;');
  });

  it('escapes & so the outer HTML remains well-formed', () => {
    const f = parseFirst('text/html', 'A & B');
    expect(f.propertiesHtml).toContain('A &amp; B');
  });

  it('escapes < and > so the outer parser does not read them as tags', () => {
    const f = parseFirst('text/html', '<em>hi</em>');
    expect(f.propertiesHtml).toContain('&lt;em&gt;');
    expect(f.propertiesHtml).not.toContain('<em>');
  });

  it('strips <script> elements so the sandboxed iframe logs no blocked-script warning', () => {
    // The sandbox already prevents execution, but leaving the tag in
    // makes the browser log "Blocked script execution in about:srcdoc".
    // GeoServer's HTML GetFeatureInfo templates ship a script, so strip
    // it: no script tag remains in the srcdoc, escaped or otherwise.
    const f = parseFirst(
      'text/html',
      '<table><tr><td>Tasmania</td></tr></table><script>doStuff()</script>'
    );
    expect(f.propertiesHtml).toContain('&lt;table&gt;');
    expect(f.propertiesHtml).not.toContain('&lt;script&gt;');
    expect(f.propertiesHtml).not.toContain('doStuff');
    // Still grants no script permission.
    expect(f.propertiesHtml).not.toContain('allow-scripts');
  });

  it('sandbox never grants allow-scripts', () => {
    // Belt-and-braces: even for a body that would be safe HTML,
    // the sandbox stays script-disabled.
    const f = parseFirst('text/html', '<p>plain</p>');
    expect(f.propertiesHtml).toMatch(/sandbox="allow-same-origin allow-forms"/);
  });
});

describe('parseQueryResponse \u2014 recognised-but-empty responses suppress the popup', () => {
  it('empty GeoJSON FeatureCollection \u2192 [] (no popup) rather than the raw JSON', () => {
    // Real-world case: WMS GetFeatureInfo returning an empty FC on a
    // click that misses every feature. The whole body would otherwise
    // dump as text in the popup, which is unhelpful noise.
    const empty = JSON.stringify({
      type: 'FeatureCollection',
      name: 'CURRENT_CONDITIONS',
      crs: {
        type: 'name',
        properties: { name: 'urn:ogc:def:crs:EPSG::3857' }
      },
      features: []
    });
    expect(parse('application/geo+json', empty)).toEqual([]);
    expect(parse('application/json', empty)).toEqual([]);
    expect(parse('application/geojson', empty)).toEqual([]);
  });

  it('valid JSON that is not GeoJSON still falls through to the iframe', () => {
    // Non-GeoJSON JSON (arbitrary object) should still display as
    // text so the author sees what the server sent. The recognised-
    // empty short-circuit must not swallow it.
    const nonGeojson = JSON.stringify({ foo: 'bar', baz: 42 });
    const f = parseFirst('application/json', nonGeojson);
    expect(f.propertiesHtml).toContain('<iframe');
    expect(f.propertiesHtml).toContain('foo');
  });

  it('malformed JSON falls through to the iframe', () => {
    const f = parseFirst('application/json', '{ not valid json');
    expect(f.propertiesHtml).toContain('<iframe');
    expect(f.propertiesHtml).toContain('not valid json');
  });
});

describe('hasProjectedCoordinates \u2014 GeoJSON CRS detection', () => {
  it('returns true when the top-level `crs` member is present (RFC-deprecated but WMS-emitted)', () => {
    // Real-world case from `demo/wms-live.html`: Env Canada GeoMet
    // GetFeatureInfo returns this shape with EPSG:3857 coords.
    const json = {
      type: 'FeatureCollection',
      crs: {
        type: 'name',
        properties: { name: 'urn:ogc:def:crs:EPSG::3857' }
      },
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-8348961.8, 5621521.5] },
          properties: {}
        }
      ]
    };
    expect(hasProjectedCoordinates(json)).toBe(true);
  });

  it('returns true when the first coordinate exceeds WGS84 lng range even without a `crs` member', () => {
    const json = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-8348961.8, 5621521.5] },
          properties: {}
        }
      ]
    };
    expect(hasProjectedCoordinates(json)).toBe(true);
  });

  it('returns true when the first coordinate exceeds WGS84 lat range', () => {
    const json = {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [10, 91] },
      properties: {}
    };
    expect(hasProjectedCoordinates(json)).toBe(true);
  });

  it('returns false for canonical WGS84 GeoJSON with no `crs` member', () => {
    const json = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-75, 45] },
          properties: {}
        }
      ]
    };
    expect(hasProjectedCoordinates(json)).toBe(false);
  });

  it('handles bare geometries (drills through `coordinates` nesting)', () => {
    // LineString: coordinates is an array of pairs
    const line = {
      type: 'LineString',
      coordinates: [
        [-75, 45],
        [-74, 46]
      ]
    };
    expect(hasProjectedCoordinates(line)).toBe(false);
    // Polygon: coordinates is an array of rings; drill twice.
    const poly = {
      type: 'Polygon',
      coordinates: [
        [
          [200000, 100000],
          [200001, 100001],
          [200000, 100000]
        ]
      ]
    };
    expect(hasProjectedCoordinates(poly)).toBe(true);
  });

  it('handles GeometryCollection by walking the first geometry', () => {
    const gc = {
      type: 'GeometryCollection',
      geometries: [
        { type: 'Point', coordinates: [-8348961.8, 5621521.5] }
      ]
    };
    expect(hasProjectedCoordinates(gc)).toBe(true);
  });

  it('returns false for null, non-object, or coordinate-less input', () => {
    expect(hasProjectedCoordinates(null)).toBe(false);
    expect(hasProjectedCoordinates(undefined)).toBe(false);
    expect(hasProjectedCoordinates('string')).toBe(false);
    expect(hasProjectedCoordinates(42)).toBe(false);
    expect(hasProjectedCoordinates({})).toBe(false);
    expect(
      hasProjectedCoordinates({ type: 'FeatureCollection', features: [] })
    ).toBe(false);
  });
});

