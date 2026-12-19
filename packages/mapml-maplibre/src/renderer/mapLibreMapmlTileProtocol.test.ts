import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as maplibregl from 'maplibre-gl';
import {
  ensureMapmlMetaTileProtocol,
  harvestMetaTile,
  mapmlMetaTileRegistry,
  MAPML_META_TILE_PROTOCOL,
  type MetaTileParsedCallback
} from './mapLibreMapmlTileProtocol';

// `addProtocol` is a sealed ESM namespace export in maplibre-gl v6, so it
// can't be spied on. Mock the module with a capturing `addProtocol`
// (spreading the real exports) to grab the handler that
// `ensureMapmlMetaTileProtocol()` registers. Vitest isolates each test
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

function fakeResponse(body: string): Response {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    text: async () => body,
    arrayBuffer: async () => new ArrayBuffer(0)
  } as Response;
}

// Minimal doc surface: `parseMetaTile` calls `querySelector('parsererror')`
// and `querySelectorAll('map-tile[col=…][row=…][zoom=…]')`; the harvest
// replay path only re-hands the same doc reference back through the
// `onTileParsed` callback (no further parsing here). Vitest runs under
// the `node` environment, so a real `DOMParser` isn't available.
class FakeDoc {
  runSrc: string;
  constructor(runSrc: string) {
    this.runSrc = runSrc;
  }
  querySelector(sel: string): { getAttribute(name: string): string | null } | null {
    if (sel === 'parsererror') return null;
    return null;
  }
  querySelectorAll(sel: string): Array<{ getAttribute(name: string): string | null }> {
    if (sel.startsWith('map-tile[')) {
      return [
        {
          getAttribute: (name: string): string | null =>
            name === 'src' ? this.runSrc : null
        }
      ];
    }
    return [];
  }
}

function stubDomParser(runSrc = 'https://img.example.test/tile.png'): void {
  (globalThis as unknown as { DOMParser: unknown }).DOMParser = class {
    parseFromString(_text: string, _type: string): FakeDoc {
      return new FakeDoc(runSrc);
    }
  };
}

beforeAll(() => {
  ensureMapmlMetaTileProtocol();
  handler = captured.handler as ProtocolHandler;
});

beforeEach(() => {
  mapmlMetaTileRegistry.clear();
});

afterEach(() => {
  mapmlMetaTileRegistry.clear();
  vi.restoreAllMocks();
});

describe('harvestMetaTile', () => {
  it('is exported under the mapmlmetatile scheme', () => {
    expect(MAPML_META_TILE_PROTOCOL).toBe('mapmlmetatile');
  });

  it('is a no-op for a handle id not registered in the meta-tile registry', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await expect(harvestMetaTile('unknown', 3, 4, 5)).resolves.toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('parses fresh + fires onTileParsed once on first visit', async () => {
    stubDomParser();
    const onTileParsed = vi.fn<MetaTileParsedCallback>();
    mapmlMetaTileRegistry.set('t1', {
      template: 'https://tiles.example.test/{z}/{x}/{y}',
      onTileParsed
    });
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(fakeResponse('<mapml-/>'));

    await harvestMetaTile('t1', 3, 4, 5);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(onTileParsed).toHaveBeenCalledTimes(1);
    const [info] = onTileParsed.mock.calls[0]!;
    expect(info.key).toBe('3/4/5');
    expect(info.z).toBe(3);
    expect(info.x).toBe(4);
    expect(info.y).toBe(5);
    expect(info.runCount).toBe(1);
    expect(info.doc).not.toBeNull();
  });

  it('replays onTileParsed on cache hits without a second fetch', async () => {
    // The scenario: MapLibre's own raster tile cache serves a
    // previously-fetched tile from bytes, so the `mapmlmetatile://`
    // protocol handler is *not* invoked on revisit. `harvestMetaTile`
    // is what the `<map-link>` moveend listener runs to keep the
    // feature source populated — it must fire `onTileParsed` again
    // (replayed from the parse cache) without going back to the
    // network.
    stubDomParser();
    const onTileParsed = vi.fn<MetaTileParsedCallback>();
    mapmlMetaTileRegistry.set('t2', {
      template: 'https://tiles.example.test/{z}/{x}/{y}',
      onTileParsed
    });
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(fakeResponse('<mapml-/>'));

    await harvestMetaTile('t2', 3, 4, 5);
    await harvestMetaTile('t2', 3, 4, 5);
    await harvestMetaTile('t2', 3, 4, 5);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(onTileParsed).toHaveBeenCalledTimes(3);
    // Same key / z-x-y each replay so the map-link overwrites its
    // per-tile bucket instead of doubling features.
    for (const [info] of onTileParsed.mock.calls) {
      expect(info.key).toBe('3/4/5');
      expect(info.runCount).toBe(1);
    }
  });

  it('does not replay onTileParsed when the fresh parse failed', async () => {
    const onTileParsed = vi.fn<MetaTileParsedCallback>();
    mapmlMetaTileRegistry.set('t3', {
      template: 'https://tiles.example.test/{z}/{x}/{y}',
      onTileParsed
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 404,
      statusText: 'Not Found'
    } as Response);

    await harvestMetaTile('t3', 3, 4, 5);
    await harvestMetaTile('t3', 3, 4, 5);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // Failed parse leaves the cache entry with a `null` doc, so a
    // revisit has nothing to replay. `onTileParsed` never fired.
    expect(onTileParsed).not.toHaveBeenCalled();
  });

  it('shares its parse cache with the mapmlmetatile:// protocol handler', async () => {
    // Interleave a protocol invocation and a `harvestMetaTile` call
    // for the same cell: the second visit must hit cache (single fetch)
    // and the harvester's replay must still fire `onTileParsed`.
    stubDomParser();
    const onTileParsed = vi.fn<MetaTileParsedCallback>();
    mapmlMetaTileRegistry.set('t4', {
      template: 'https://tiles.example.test/{z}/{x}/{y}',
      onTileParsed
    });
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(fakeResponse('<mapml-/>'));

    await handler(fakeParams('mapmlmetatile://t4/0/3/4/5'), new AbortController());
    await harvestMetaTile('t4', 3, 4, 5);

    // The protocol handler fetched the tile doc once *and* the
    // `<map-tile src>` image once; the harvester's cache-hit replay
    // adds no further network calls.
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    // Once from the protocol handler's fresh parse, once from the
    // harvester's cache-hit replay.
    expect(onTileParsed).toHaveBeenCalledTimes(2);
  });
});
