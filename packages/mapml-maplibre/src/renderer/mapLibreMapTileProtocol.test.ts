import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { inflateSync } from 'node:zlib';
import * as maplibregl from 'maplibre-gl';
import {
  MAPML_MAP_TILE_PROTOCOL,
  TRANSPARENT_TILE_PNG,
  ensureMapmlMapTileProtocol,
  mapTileKey,
  mapmlMapTileRegistry,
  prefetchMapTiles
} from './mapLibreMapTileProtocol';

// `addProtocol` is a sealed ESM namespace export in maplibre-gl v6, so it
// can't be spied on. Mock the module with a capturing `addProtocol`
// (spreading the real exports) to grab the handler that
// `ensureMapmlMapTileProtocol()` registers. Vitest isolates each test
// file's module graph, so the registration flag starts fresh here.
const captured = vi.hoisted(() => ({ handler: undefined as unknown }));
vi.mock('maplibre-gl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('maplibre-gl')>();
  return {
    ...actual,
    addProtocol: (_scheme: string, cb: unknown) => {
      captured.handler = cb;
    }
  };
});

type ProtocolHandler = Parameters<typeof maplibregl.addProtocol>[1];

let handler: ProtocolHandler;

function fakeParams(url: string): Parameters<ProtocolHandler>[0] {
  return { url } as Parameters<ProtocolHandler>[0];
}

// A minimal buffer carrying the 8-byte PNG signature followed by
// `tail`. The handler now sniffs magic bytes and blanks anything that
// isn't a real image (see `looksLikeImage`), so tile-body mocks must
// start with a valid signature to be treated as a renderable tile.
function pngBytes(...tail: number[]): ArrayBuffer {
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...tail])
    .buffer;
}

/** True when `data` is the 1×1 transparent PNG fallback. */
function isTransparentFallback(data: ArrayBuffer): boolean {
  const b = new Uint8Array(data);
  return (
    b.length > 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[b.length - 8] === 0x49 &&
    b[b.length - 7] === 0x45 &&
    b[b.length - 6] === 0x4e &&
    b[b.length - 5] === 0x44
  );
}

beforeAll(() => {
  ensureMapmlMapTileProtocol();
  handler = captured.handler as ProtocolHandler;
});

beforeEach(() => {
  mapmlMapTileRegistry.clear();
});

afterEach(() => {
  mapmlMapTileRegistry.clear();
  vi.restoreAllMocks();
});

describe('mapTileKey', () => {
  it('formats as z/x/y', () => {
    expect(mapTileKey(3, 4, 5)).toBe('3/4/5');
  });
});

describe('TRANSPARENT_TILE_PNG', () => {
  // Guards against a non-transparent blank-tile PNG: a previous base64
  // decoded to a semi-transparent cyan pixel (RGBA 0,255,255,127), which
  // the raster protocols stretched across every feature-only tile — a
  // solid cyan wash the browser showed but node unit tests (no
  // `createImageBitmap`) couldn't. We decode the raw IDAT here instead.
  it('decodes to a fully transparent 1x1 pixel', () => {
    const png = Buffer.from(TRANSPARENT_TILE_PNG);
    let idat: Buffer | null = null;
    let width = -1;
    let height = -1;
    let i = 8; // skip the 8-byte signature
    while (i < png.length) {
      const len = png.readUInt32BE(i);
      const type = png.toString('ascii', i + 4, i + 8);
      const data = png.subarray(i + 8, i + 8 + len);
      if (type === 'IHDR') {
        width = data.readUInt32BE(0);
        height = data.readUInt32BE(4);
      } else if (type === 'IDAT') {
        idat = data;
      }
      i += 12 + len;
    }
    expect(width).toBe(1);
    expect(height).toBe(1);
    expect(idat).not.toBeNull();
    const raw = inflateSync(idat!);
    // filter byte (0) + RGBA — every channel, including alpha, must be 0.
    expect([...raw]).toEqual([0, 0, 0, 0, 0]);
  });
});

describe('mapmltile:// protocol handler', () => {
  it('uses the mapmltile scheme', () => {
    expect(MAPML_MAP_TILE_PROTOCOL).toBe('mapmltile');
  });

  it('returns a transparent tile for an unregistered coordinate', async () => {
    const result = await handler(
      fakeParams('mapmltile://t1/3/4/5'),
      new AbortController()
    );
    // A *decodable* 1×1 transparent PNG (not an empty buffer), so
    // MapLibre's raster decoder treats the missing cell as blank
    // rather than erroring. A malformed PNG rejects in
    // `createImageBitmap`, leaving `tile.texture` undefined, and
    // MapLibre's raster draw then crashes on `tile.texture.bind(...)`,
    // freezing the render loop until the next repaint — so guard both
    // the 8-byte PNG signature and the 8-byte IEND trailer to catch a
    // truncated or corrupt fallback. (`createImageBitmap` isn't
    // available under vitest's node env, so a full decode is verified
    // in the browser, not here.)
    const bytes = new Uint8Array((result as { data: ArrayBuffer }).data);
    expect(bytes.byteLength).toBeGreaterThan(0);
    // PNG signature: 89 50 4E 47 0D 0A 1A 0A.
    expect(Array.from(bytes.slice(0, 8))).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a
    ]);
    // IEND chunk trailer: 49 45 4E 44 AE 42 60 82.
    expect(Array.from(bytes.slice(-8))).toEqual([
      0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82
    ]);
  });

  it('fetches the registered src for a known coordinate', async () => {
    mapmlMapTileRegistry.set(
      't1',
      new Map([[mapTileKey(3, 4, 5), 'https://example.test/tile.png']])
    );
    const body = pngBytes(1, 2, 3);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      arrayBuffer: async () => body
    } as Response);

    const result = await handler(
      fakeParams('mapmltile://t1/3/4/5'),
      new AbortController()
    );

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://example.test/tile.png',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect((result as { data: ArrayBuffer }).data.byteLength).toBe(body.byteLength);
  });

  it('decodes a percent-encoded run id before registry lookup', async () => {
    mapmlMapTileRegistry.set(
      'run/with space',
      new Map([[mapTileKey(3, 4, 5), 'https://example.test/tile.png']])
    );
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      arrayBuffer: async () => pngBytes(1)
    } as Response);

    await handler(
      fakeParams(`mapmltile://${encodeURIComponent('run/with space')}/3/4/5`),
      new AbortController()
    );

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://example.test/tile.png',
      expect.anything()
    );
  });

  it('rejects a malformed URL', async () => {
    await expect(
      handler(fakeParams('mapmltile://t1/3/4'), new AbortController())
    ).rejects.toThrow(/Malformed/);
  });

  it('returns a transparent tile when the upstream fetch is not ok', async () => {
    mapmlMapTileRegistry.set(
      't1',
      new Map([[mapTileKey(3, 4, 5), 'https://example.test/tile.png']])
    );
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 404,
      statusText: 'Not Found',
      arrayBuffer: async () => new ArrayBuffer(0)
    } as Response);

    // GeoServer can answer a `<map-tile>` URL with an HTTP error + XML
    // exception report; the cell must render blank, not throw (a
    // rejected protocol request spams the tile pipeline).
    const result = await handler(
      fakeParams('mapmltile://t1/3/4/5'),
      new AbortController()
    );
    expect(isTransparentFallback((result as { data: ArrayBuffer }).data)).toBe(true);
  });

  it('returns a transparent tile when a 200 body is not an image', async () => {
    mapmlMapTileRegistry.set(
      't1',
      new Map([[mapTileKey(3, 4, 5), 'https://example.test/tile.png']])
    );
    // A misconfigured server can return an XML exception with status
    // 200. Passing those bytes to MapLibre would crash the raster draw;
    // the magic-byte guard blanks it instead.
    const xml = new TextEncoder().encode(
      '<?xml version="1.0"?><ServiceExceptionReport/>'
    ).buffer;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      arrayBuffer: async () => xml
    } as Response);

    const result = await handler(
      fakeParams('mapmltile://t1/3/4/5'),
      new AbortController()
    );
    expect(isTransparentFallback((result as { data: ArrayBuffer }).data)).toBe(true);
  });
});

describe('prefetchMapTiles warm-up', () => {
  it('serves prefetched bytes without a second network round-trip', async () => {
    // Unique URL per test: the module-level prefetch cache persists
    // across tests and consume-on-hit deletes the entry.
    const url = 'https://example.test/warm-hit.png';
    mapmlMapTileRegistry.set('warm', new Map([[mapTileKey(1, 2, 3), url]]));
    const body = pngBytes(9, 8, 7, 6);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      arrayBuffer: async () => body
    } as Response);

    // Warm, then let the in-flight fetch settle before the handler runs.
    prefetchMapTiles([url]);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const result = await handler(
      fakeParams('mapmltile://warm/1/2/3'),
      new AbortController()
    );

    // Only the prefetch fetched; the handler reused those bytes.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(Array.from(new Uint8Array((result as { data: ArrayBuffer }).data))).toEqual(
      Array.from(new Uint8Array(body))
    );
  });

  it('serves a blank tile when the warm-up fails, without re-fetching', async () => {
    const url = 'https://example.test/warm-miss.png';
    mapmlMapTileRegistry.set('cold', new Map([[mapTileKey(4, 5, 6), url]]));
    // The prefetch is authoritative: a failed warm-up resolves to a
    // blank cell and the handler must NOT open a second request (that
    // would double every GeoServer HTTP-400 tile).
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('network down'));

    prefetchMapTiles([url]);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const result = await handler(
      fakeParams('mapmltile://cold/4/5/6'),
      new AbortController()
    );

    // Exactly one request (the warm-up); the handler reused its result.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(isTransparentFallback((result as { data: ArrayBuffer }).data)).toBe(true);
  });
});
