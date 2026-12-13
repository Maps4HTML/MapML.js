import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineCustomTiledCrs, tiledCrs } from '../core/projections';
import { quadGrid, toMapLibreZoom } from '../core/zoomScale';
import {
  clearRegridTileCache,
  composeRegrid,
  createRegridContext,
  regridIsStale,
  regridQuadTile,
  loadTileImage,
  planRegrid,
  quadTileBox,
  quadZoomForLevel,
  regridLevel
} from './regrid';

const CBMTILE = 'CBMTILE';
const levels = tiledCrs(CBMTILE).resolutions.map((_, z) => z);

describe('quadZoomForLevel', () => {
  it("is MapLibre's rounded raster tile zoom at the level's own scale", () => {
    for (const z of levels) {
      expect(quadZoomForLevel(CBMTILE, z)).toBe(Math.round(toMapLibreZoom(CBMTILE, z) + 1));
    }
    // CBMTILE level 0 is exactly quad zoom 3 (k = 3); levels 2 and 3 share quad zoom 5.
    expect(quadZoomForLevel(CBMTILE, 0)).toBe(3);
    expect(quadZoomForLevel(CBMTILE, 2)).toBe(5);
    expect(quadZoomForLevel(CBMTILE, 3)).toBe(5);
  });
});

describe('regridLevel', () => {
  it('draws the level on screen at every whole level, as MapML.js does', () => {
    for (const z of levels) {
      expect(regridLevel(CBMTILE, quadZoomForLevel(CBMTILE, z), { level: z })).toBe(z);
    }
  });

  it('tells apart two levels that share a quad zoom only by the hint', () => {
    expect(regridLevel(CBMTILE, 5, { level: 2 })).toBe(2);
    expect(regridLevel(CBMTILE, 5, { level: 3 })).toBe(3);
  });

  it('ignores a hint whose display does not request this quad zoom', () => {
    // Mid-animation: level 7 on screen, MapLibre filling quad zoom 5.
    expect(regridLevel(CBMTILE, 5, { level: 7 })).toBe(regridLevel(CBMTILE, 5));
    expect(regridLevel(CBMTILE, 5, { level: 99 })).toBe(regridLevel(CBMTILE, 5));
  });

  it('without a hint, takes the level nearest the quad tile resolution', () => {
    const { resolutions } = tiledCrs(CBMTILE);
    for (let q = 3; q < 18; q++) {
      const quadRes = quadGrid(CBMTILE).extentAtZoom0 / 2 ** q / 256;
      const z = regridLevel(CBMTILE, q);
      for (const other of levels) {
        expect(Math.abs(Math.log(resolutions[z]! / quadRes))).toBeLessThanOrEqual(
          Math.abs(Math.log(resolutions[other]! / quadRes)) + 1e-12
        );
      }
    }
  });

  it('clamps past either end of the resolution table', () => {
    expect(regridLevel(CBMTILE, 0)).toBe(0);
    expect(regridLevel(CBMTILE, 40)).toBe(levels.length - 1);
  });
});

describe('planRegrid', () => {
  it('a quad tile that is one MapML tile draws it 1:1', () => {
    // Quad tile 3/0/0 is CBMTILE tile 0/0/0: same origin, same side.
    expect(planRegrid(CBMTILE, 3, 0, 0, { level: 0 })).toEqual({
      zoom: 0,
      size: 256,
      tiles: [{ col: 0, row: 0, dx: 0, dy: 0, size: 256 }]
    });
  });

  it('is null outside the tile matrix', () => {
    // CBMTILE level 0 is 5 columns by 8 rows; quad zoom 3 is 8 by 8.
    expect(planRegrid(CBMTILE, 3, 7, 0, { level: 0 })).toBeNull();
    expect(planRegrid(CBMTILE, 3, 4, 7, { level: 0 })).not.toBeNull();
  });

  it("is drawn at the level's resolution, so the screen shows native pixels 1:1", () => {
    for (const z of [1, 2, 3, 5, 11, 15]) {
      const q = quadZoomForLevel(CBMTILE, z);
      const plan = planRegrid(CBMTILE, q, 2 ** q / 4, 2 ** q / 4, { level: z })!;
      // MapLibre draws a 256 px quad tile at 2^(m - q + 1) of its size.
      const onScreen = 256 * 2 ** (toMapLibreZoom(CBMTILE, z) - q + 1);
      expect(Math.abs(plan.size - onScreen)).toBeLessThanOrEqual(0.5);
      for (const t of plan.tiles) expect(t.size / 256).toBeCloseTo(1, 2);
    }
  });

  it('places each MapML tile where its CRS box falls in the quad tile', () => {
    const z = 5;
    const q = quadZoomForLevel(CBMTILE, z);
    const [x, y] = [37, 41];
    const plan = planRegrid(CBMTILE, q, x, y, { level: z })!;
    const box = quadTileBox(CBMTILE, q, x, y);
    const crs = tiledCrs(CBMTILE);
    const span = 256 * crs.resolutions[z]!;
    const pixel = box.side / plan.size;
    for (const t of plan.tiles) {
      // The tile's top-left corner in PCRS, mapped through the canvas.
      expect(box.minx + t.dx * pixel).toBeCloseTo(crs.origin[0] + t.col * span, 3);
      expect(box.maxy - t.dy * pixel).toBeCloseTo(crs.origin[1] - t.row * span, 3);
    }
    // Together they cover the whole canvas, each overlapping it.
    const left = Math.min(...plan.tiles.map((t) => t.dx));
    const top = Math.min(...plan.tiles.map((t) => t.dy));
    const right = Math.max(...plan.tiles.map((t) => t.dx + t.size));
    const bottom = Math.max(...plan.tiles.map((t) => t.dy + t.size));
    expect(left).toBeLessThanOrEqual(0);
    expect(top).toBeLessThanOrEqual(0);
    expect(right).toBeGreaterThanOrEqual(plan.size);
    expect(bottom).toBeGreaterThanOrEqual(plan.size);
    for (const t of plan.tiles) {
      expect(t.dx).toBeLessThan(plan.size);
      expect(t.dy).toBeLessThan(plan.size);
      expect(t.dx + t.size).toBeGreaterThan(0);
      expect(t.dy + t.size).toBeGreaterThan(0);
    }
  });

  it('draws the negative columns and rows of a TCRS whose bounds reach past its origin', () => {
    // mapml-test mapml-viewer/customTCRS.html's "basic" and its tiles.
    const p = defineCustomTiledCrs(
      JSON.stringify({
        projection: 'REGRIDOFFSET',
        proj4string: '+proj=utm +zone=33 +ellps=GRS80 +units=m +no_defs',
        resolutions: [8192, 4096, 2048, 1024],
        origin: [0, 0],
        bounds: [[-34655800, -39000000], [10000000, 39310000]]
      })
    );
    const z = 2;
    const span = 256 * tiledCrs(p).resolutions[z]!;
    const q = quadZoomForLevel(p, z);
    const grid = quadGrid(p);
    const side = grid.extentAtZoom0 / 2 ** q;
    // The quad tile under the centre of tile (col -9, row -23).
    const x = Math.floor((-8.5 * span - grid.origin[0]) / side);
    const y = Math.floor((grid.origin[1] - 22.5 * span) / side);
    const plan = planRegrid(p, q, x, y, { level: z })!;
    const box = quadTileBox(p, q, x, y);
    const pixel = box.side / plan.size;
    const tile = plan.tiles.find((t) => t.col === -9 && t.row === -23)!;
    expect(tile).toBeDefined();
    expect(box.minx + tile.dx * pixel).toBeCloseTo(-9 * span, 3);
    expect(box.maxy - tile.dy * pixel).toBeCloseTo(23 * span, 3);
  });
});

/** A recording stand-in for the browser's OffscreenCanvas. */
class FakeOffscreenCanvas {
  static last: FakeOffscreenCanvas | undefined;
  draws: unknown[][] = [];
  constructor(
    readonly width: number,
    readonly height: number
  ) {
    FakeOffscreenCanvas.last = this;
  }
  getContext() {
    return { drawImage: (...args: unknown[]) => this.draws.push(args) };
  }
  transferToImageBitmap() {
    return { width: this.width, height: this.height };
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearRegridTileCache();
});

describe('composeRegrid', () => {
  const plan = {
    zoom: 4,
    size: 300,
    tiles: [
      { col: 1, row: 2, dx: -10, dy: -20, size: 256 },
      { col: 2, row: 2, dx: 246, dy: -20, size: 256 },
      { col: 1, row: 3, dx: -10, dy: 236, size: 256 }
    ]
  };

  it("draws each loaded tile at its place on a canvas of the plan's size", async () => {
    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
    const load = vi.fn(async (z: number, col: number, row: number) =>
      row === 3 ? null : (`${z}/${col}/${row}` as unknown as CanvasImageSource)
    );
    const result = await composeRegrid(plan, load);
    expect(result).toEqual({ width: 300, height: 300 });
    expect(load.mock.calls).toEqual([
      [4, 1, 2],
      [4, 2, 2],
      [4, 1, 3]
    ]);
    expect(FakeOffscreenCanvas.last!.draws).toEqual([
      ['4/1/2', -10, -20, 256, 256],
      ['4/2/2', 246, -20, 256, 256]
    ]);
  });

  it('is null when no tile loads, and a failing load is a blank tile', async () => {
    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
    const load = vi.fn(async () => {
      throw new Error('network');
    });
    await expect(composeRegrid(plan, load)).resolves.toBeNull();
  });

  it('rejects when its request is aborted', async () => {
    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
    const controller = new AbortController();
    const load = async () => {
      controller.abort();
      return 'tile' as unknown as CanvasImageSource;
    };
    await expect(composeRegrid(plan, load, controller.signal)).rejects.toThrow();
    expect(FakeOffscreenCanvas.last!.draws).toEqual([]);
  });
});

describe('loadTileImage', () => {
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

  function stubImages(responses: Array<{ ok: boolean; body?: number[] }>) {
    const fetch = vi.fn(async () => {
      const r = responses.shift() ?? { ok: true };
      return {
        ok: r.ok,
        status: r.ok ? 200 : 404,
        statusText: '',
        arrayBuffer: async () => new Uint8Array(r.body ?? PNG).buffer
      };
    });
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('createImageBitmap', async () => ({ bitmap: true }));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    return fetch;
  }

  it('requests a tile once for every quad tile that draws it', async () => {
    const fetch = stubImages([]);
    const [a, b] = await Promise.all([loadTileImage('t/1'), loadTileImage('t/1')]);
    expect(a).toEqual({ bitmap: true });
    expect(b).toBe(a);
    expect(await loadTileImage('t/1')).toBe(a);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('a failed request is null, and is retried by the next quad tile', async () => {
    const fetch = stubImages([{ ok: false }, { ok: true }]);
    expect(await loadTileImage('t/2')).toBeNull();
    expect(await loadTileImage('t/2')).toEqual({ bitmap: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('a body that is not an image is null', async () => {
    stubImages([{ ok: true, body: [0x3c, 0x3f, 0x78, 0x6d, 0x6c] }]); // "<?xml"
    expect(await loadTileImage('t/3')).toBeNull();
  });

  it('takes its bytes from the given fetcher', async () => {
    const fetch = stubImages([]);
    const bytes = vi.fn(async () => new Uint8Array(PNG).buffer);
    expect(await loadTileImage('t/4', {}, bytes)).toEqual({ bitmap: true });
    expect(bytes).toHaveBeenCalledWith('t/4', {});
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('re-grid context', () => {
  /** A map showing MapML level `z`. */
  const mapAt = (z: number) => ({ zoom: toMapLibreZoom(CBMTILE, z), getZoom() { return this.zoom; } });

  it('only CRSs whose tiles are not MapLibre quad tiles are re-gridded', () => {
    expect(createRegridContext(mapAt(0), 'OSMTILE')).toBeNull();
    expect(createRegridContext(mapAt(0), 'WGS84')).toBeNull();
    expect(createRegridContext(mapAt(0), CBMTILE)).not.toBeNull();
  });

  it('reads the level on screen from the map as each tile is requested', async () => {
    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
    const map = mapAt(2);
    const ctx = createRegridContext(map, CBMTILE)!;
    const levels: number[] = [];
    const load = async (z: number) => {
      levels.push(z);
      return 'tile' as unknown as CanvasImageSource;
    };
    // Levels 2 and 3 are both drawn at quad zoom 5.
    await regridQuadTile(ctx, 5, 13, 14, load);
    map.zoom = toMapLibreZoom(CBMTILE, 3);
    await regridQuadTile(ctx, 5, 13, 14, load);
    expect(new Set(levels)).toEqual(new Set([2, 3]));
  });

  it('is stale once the view settles on a level other than its tiles came from', async () => {
    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
    const map = mapAt(2);
    const ctx = createRegridContext(map, CBMTILE)!;
    const load = async () => 'tile' as unknown as CanvasImageSource;
    await regridQuadTile(ctx, 5, 13, 14, load);
    expect(regridIsStale(ctx)).toBe(false);
    // Zoom 2 -> 3: same quad zoom, so MapLibre keeps level 2's tiles.
    map.zoom = toMapLibreZoom(CBMTILE, 3);
    expect(regridIsStale(ctx)).toBe(true);
    // Reported once; the source re-requests and draws level 3.
    expect(regridIsStale(ctx)).toBe(false);
    await regridQuadTile(ctx, 5, 13, 14, load);
    expect(regridIsStale(ctx)).toBe(false);
  });

  it('is not stale after zooming to a level with its own quad zoom', async () => {
    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
    const map = mapAt(4);
    const ctx = createRegridContext(map, CBMTILE)!;
    const load = async () => 'tile' as unknown as CanvasImageSource;
    await regridQuadTile(ctx, quadZoomForLevel(CBMTILE, 4), 40, 40, load);
    map.zoom = toMapLibreZoom(CBMTILE, 5);
    await regridQuadTile(ctx, quadZoomForLevel(CBMTILE, 5), 80, 80, load);
    expect(regridIsStale(ctx)).toBe(false);
  });
});
