import * as maplibregl from 'maplibre-gl';
import { pcrsBoundsToGcrsBox, tileMatrixRows, tilematrixToPcrs } from '../core/crs';
import { TRANSPARENT_TILE_PNG, decodeBlankTile } from './mapLibreMapTileProtocol';
import type { TileCorner } from '../core/template';
import { loadTileImage, regridQuadTile, type RegridContext } from './regrid';

/**
 * Shared WMS-per-tile plumbing extracted from `MapLibreRenderer.ts`
 * so both the transitional id-keyed `addWmsTileLayer` adapter and the
 * new `MapLibreWmsTileHandle` (in `MapLibreLayers.ts`) can share the
 * one module-level registry + protocol handler.
 *
 * The registry is module-scoped rather than instance-scoped because
 * `maplibregl.addProtocol` is a global registration — two
 * `<mapml-viewer>`s on the same page both talk to the same handler,
 * so their per-layer entries live in the same table. Keys stay
 * unique because layer ids come from a monotonic counter in
 * `<map-link>` land.
 */

/** Scheme name for the WMS-per-tile protocol handler. */
export const MAPML_WMS_TILE_PROTOCOL = 'mapmlwmstile';

export interface WmsTileRegistryEntry {
  templateUrl: string;
  cornerMap: Record<string, TileCorner>;
  scheme: 'xyz' | 'tms';
  tileSize: number;
  /** The MapML CRS the tiles are cut in. */
  projection: string;
  /** MapLibre quad tile zoom − MapML tile zoom (`zoomScale.ts` `tileZoomOffset`). */
  zoomOffset: number;
  /**
   * Present where quad tiles are composed out of MapML's (CBMTILE): the
   * WMS is asked for the boxes of MapML's tiles at the level on screen,
   * the requests MapML.js makes, rather than for the quad tile's box.
   */
  regrid?: RegridContext;
}

export const mapmlWmsTileRegistry = new Map<string, WmsTileRegistryEntry>();

/**
 * Whether {@link ensureMapmlWmsTileProtocol} has already registered
 * the shared handler with MapLibre. `addProtocol` throws on
 * double-register, so gate on this flag rather than trying to look
 * up the handler after the fact.
 */
let mapmlWmsTileProtocolRegistered = false;

/**
 * Register the shared `mapmlwmstile://` protocol handler on first
 * use. Idempotent — subsequent calls short-circuit. The handler
 * parses `mapmlwmstile://<encoded-layer-id>/<z>/<x>/<y>` URLs
 * (MapLibre substitutes `{z}`/`{x}`/`{y}` for us before invoking
 * the handler), looks up the registered template, computes the
 * tile's PCRS/GCRS bbox, substitutes the corner tokens, and fetches
 * the resulting URL. Returns the response body as an ArrayBuffer
 * so MapLibre's raster tile decoder can consume it directly.
 */
export function ensureMapmlWmsTileProtocol(): void {
  if (mapmlWmsTileProtocolRegistered) return;
  mapmlWmsTileProtocolRegistered = true;
  maplibregl.addProtocol(MAPML_WMS_TILE_PROTOCOL, async (params, abortController) => {
    const parsed = parseWmsTileUrl(params.url);
    if (parsed === null) {
      throw new Error(`Malformed ${MAPML_WMS_TILE_PROTOCOL}:// URL: ${params.url}`);
    }
    const entry = mapmlWmsTileRegistry.get(parsed.id);
    if (!entry) {
      // Layer was removed (e.g. layer disabled / extent turned off)
      // between the time MapLibre queued the request and now. Return
      // an empty response so the raster source drops the tile
      // silently rather than reporting a network error.
      return { data: new ArrayBuffer(0) };
    }
    if (entry.regrid) {
      const init: RequestInit = {};
      if (params.credentials !== undefined) {
        init.credentials = params.credentials as RequestCredentials;
      }
      const image = await regridQuadTile(
        entry.regrid,
        parsed.z,
        parsed.x,
        parsed.y,
        (z, col, row) =>
          loadTileImage(
            substituteWmsTileCorners(
              entry.templateUrl,
              entry.cornerMap,
              'xyz',
              z,
              col,
              row,
              entry.projection
            ),
            init
          ),
        abortController.signal
      );
      return { data: image ?? (await decodeBlankTile()) };
    }
    // MapLibre's quad tile → MapML's tile; above MapML's zoom 0 there is none.
    const z = parsed.z - entry.zoomOffset;
    if (z < 0) return { data: TRANSPARENT_TILE_PNG.slice().buffer };
    const targetUrl = substituteWmsTileCorners(
      entry.templateUrl,
      entry.cornerMap,
      entry.scheme,
      z,
      parsed.x,
      parsed.y,
      entry.projection
    );
    const init: RequestInit = { signal: abortController.signal };
    if (params.credentials !== undefined) {
      init.credentials = params.credentials as RequestCredentials;
    }
    const response = await fetch(targetUrl, init);
    if (!response.ok) {
      throw new Error(
        `mapmlwmstile fetch ${response.status} ${response.statusText}: ${targetUrl}`
      );
    }
    const data = await response.arrayBuffer();
    return { data };
  });
}

function parseWmsTileUrl(
  url: string
): { id: string; z: number; x: number; y: number } | null {
  const prefix = `${MAPML_WMS_TILE_PROTOCOL}://`;
  if (!url.startsWith(prefix)) return null;
  const rest = url.slice(prefix.length);
  const parts = rest.split('/');
  if (parts.length !== 4) return null;
  const [encId, zStr, xStr, yStr] = parts as [string, string, string, string];
  const z = Number(zStr);
  const x = Number(xStr);
  const y = Number(yStr);
  if (!Number.isFinite(z) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { id: decodeURIComponent(encId), z, x, y };
}

/**
 * Compute MapML tile `(z,x,y)`'s bbox corners in `projection` and
 * substitute them into a template carrying `{token}` corner
 * placeholders: a `gcrs-…` corner (an input whose `axis` is `longitude`
 * or `latitude`) with the longitude/latitude box covering the tile's
 * pcrs box, the others with its pcrs box. Shared by the
 * `mapmlwmstile://` raster handler and the `mapmlmetatile://`
 * text/mapml handler (a WMS-bbox `rel="tile" type="text/mapml"` link
 * builds its per-tile document URL the same way a raster tile builds
 * its image URL).
 */
export function substituteWmsTileCorners(
  templateUrl: string,
  cornerMap: Record<string, TileCorner>,
  scheme: 'xyz' | 'tms',
  z: number,
  x: number,
  y: number,
  projection = 'OSMTILE'
): string {
  let row = y;
  if (scheme === 'tms') {
    row = tileMatrixRows(projection, z) - 1 - y;
  }
  const [westPcrs, northPcrs] = tilematrixToPcrs(projection, x, row, z);
  const [eastPcrs, southPcrs] = tilematrixToPcrs(projection, x + 1, row + 1, z);

  const pcrs = { west: westPcrs, south: southPcrs, east: eastPcrs, north: northPcrs };
  const [gWest, gSouth, gEast, gNorth] = pcrsBoundsToGcrsBox(projection, {
    min: [westPcrs, southPcrs],
    max: [eastPcrs, northPcrs]
  });
  const gcrs = { west: gWest, south: gSouth, east: gEast, north: gNorth };

  let url = templateUrl;
  for (const [token, corner] of Object.entries(cornerMap)) {
    const value = corner.startsWith('gcrs-')
      ? gcrs[corner.slice('gcrs-'.length) as keyof typeof gcrs]
      : pcrs[corner as keyof typeof pcrs];
    url = url.split(`{${token}}`).join(String(value));
  }
  // The link's zoom, column and row inputs, which evaluateTileTemplate
  // left as MapLibre's tokens: this URL is never template-expanded again.
  return url
    .split('{z}')
    .join(String(z))
    .split('{x}')
    .join(String(x))
    .split('{y}')
    .join(String(row));
}
