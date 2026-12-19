// Renderer-agnostic render probes for the cross-port suite.
//
// The ports disagree about which tiles they ask for, at what scale, and how
// they get them on screen (DOM <img> vs canvas), so a spec must not name any of
// that. Between them these probes cover what the upstream
// `.leaflet-tile-loaded` assertions were really after:
//
//   trackRequests - the layer is ACTIVE: it fetched its content, and it loaded
//   mapPixels     - something RENDERED: the map surface changed
//
// and differingPixels / pixelsOfColour say WHERE two captures differ, or where
// a capture shows a colour, for specs about what a piece of markup draws
// (compare it with markup that should draw the same, or style it in a colour
// nothing else on the map has).
//
// The tiles are the real ones under e2e/data/tiles, so a failing run's
// screenshot still looks like a map.
import { expect } from '@playwright/test';
import { ANY_VIEWER } from './viewer.js';

/** Record every layer resource response. Install before any layer is added. */
export function trackRequests(page, match = /\.(png|jpe?g|webp|mapml)(\?|$)/) {
  const responses = [];
  page.on('response', (res) => {
    if (match.test(res.url())) responses.push([res.url(), res.status()]);
  });
  return {
    get urls() {
      return responses.map(([url]) => url);
    },
    get failed() {
      return responses
        .filter(([, status]) => status >= 400)
        .map(([url]) => url);
    },
    count: (re) => responses.filter(([url]) => re.test(url)).length,
    clear: () => responses.splice(0)
  };
}

/**
 * The failed requests (`trackRequests().failed`) no renderer may have: every
 * one but a tile outside the view. Which tiles beyond the view a renderer asks
 * for is its business (MapML-MapLibre's CBMTILE re-gridding fetches a ring of
 * them, to have them when the map pans), and the test data covers the view
 * only. `tileOf(url)` reads a tile URL's `{ zoom, col, row }`, or returns null
 * for anything else; the view's tiles come from the viewer's
 * `extent.topLeft/bottomRight.tilematrix` at its zoom.
 */
export async function failedInView(page, failed, tileOf, selector = ANY_VIEWER) {
  const view = await page.locator(selector).evaluate((v) => {
    const zoom = +v.zoom;
    const tl = v.extent.topLeft.tilematrix[zoom];
    const br = v.extent.bottomRight.tilematrix[zoom];
    return {
      zoom,
      cols: [Math.floor(tl.horizontal), Math.ceil(br.horizontal) - 1],
      rows: [Math.floor(tl.vertical), Math.ceil(br.vertical) - 1]
    };
  });
  const within = (n, [lo, hi]) => n >= lo && n <= hi;
  return failed.filter((url) => {
    const tile = tileOf(url);
    return (
      tile === null ||
      (tile.zoom === view.zoom &&
        within(tile.col, view.cols) &&
        within(tile.row, view.rows))
    );
  });
}

/**
 * Screenshot of the middle of the map, clear of every control corner, as a
 * buffer to compare against another call. Not a snapshot assertion: the ports
 * never agree pixel for pixel, only on whether anything was drawn at all.
 */
export async function mapPixels(page, selector = ANY_VIEWER, size = 200) {
  const box = await page.locator(selector).boundingBox();
  return page.screenshot({
    clip: {
      x: box.x + (box.width - size) / 2,
      y: box.y + (box.height - size) / 2,
      width: size,
      height: size
    }
  });
}

/**
 * Same, but waits for two identical captures, so a baseline is never
 * mid-paint. `timeout` (ms) is the poll's, for content slow to draw.
 */
export async function settledMapPixels(page, selector, size, { timeout } = {}) {
  let previous = null;
  await expect
    .poll(
      async () => {
        const current = await mapPixels(page, selector, size);
        const settled = previous !== null && current.equals(previous);
        previous = current;
        return settled;
      },
      { timeout }
    )
    .toBe(true);
  return previous;
}

/**
 * Where two same-sized captures (`mapPixels`, `settledMapPixels`) differ: the
 * [x, y] of every pixel where some channel differs by more than `tolerance`
 * (by default, at all), in CSS px from the captures' top left. Empty when
 * they are the same.
 */
export function differingPixels(page, a, b, tolerance = 0) {
  return pixelPositions(page, [a, b], { tolerance });
}

/**
 * Where a capture is drawn in `colour` ([r, g, b]): the [x, y] of every pixel
 * whose channels are each within `tolerance` of it, in CSS px from the
 * capture's top left.
 */
export function pixelsOfColour(page, capture, colour, tolerance = 0) {
  return pixelPositions(page, [capture], { colour, tolerance });
}

/**
 * How many pixels differingPixels / pixelsOfColour would return. Much faster
 * when that's most of a large capture: it's the positions that are slow to
 * hand back from the page (seconds for a 400x400 capture).
 */
export function countDifferingPixels(page, a, b, tolerance = 0) {
  return pixelPositions(page, [a, b], { tolerance, count: true });
}

export function countPixelsOfColour(page, capture, colour, tolerance = 0) {
  return pixelPositions(page, [capture], { colour, tolerance, count: true });
}

/**
 * The box of the pixels pixelsOfColour would return, [[left, right], [top,
 * bottom]] in CSS px, or null when there are none. Use it when the box is all
 * that's needed, as inside a poll: it is computed in the page, so it's quick
 * however much of a large capture is that colour.
 */
export function boxOfColour(page, capture, colour, tolerance = 0) {
  return pixelPositions(page, [capture], { colour, tolerance, box: true });
}

/**
 * The box of the pixels differingPixels would return, [[left, right], [top,
 * bottom]] in CSS px, or null when there are none; computed in the page, as
 * boxOfColour.
 */
export function boxOfDifference(page, a, b, tolerance = 0) {
  return pixelPositions(page, [a, b], { tolerance, box: true });
}

/**
 * How many pixels of `blended` aren't `over` drawn at `alpha` on `under`
 * (alpha * over + (1 - alpha) * under), to within `tolerance` in every
 * channel: 0 when a layer drawn at opacity `alpha` blends as CSS opacity
 * does. All three are same-sized captures from the same run.
 */
export function countUnblendedPixels(
  page,
  blended,
  over,
  under,
  alpha,
  tolerance = 0
) {
  return page.evaluate(
    async ({ captures, alpha, tolerance }) => {
      const decode = async (b64) => {
        const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
        const image = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(image.width, image.height);
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height).data;
      };
      const [b, o, u] = await Promise.all(captures.map(decode));
      let n = 0;
      for (let i = 0; i < b.length; i += 4) {
        for (let channel = 0; channel < 3; channel++) {
          const expected =
            alpha * o[i + channel] + (1 - alpha) * u[i + channel];
          if (Math.abs(b[i + channel] - expected) > tolerance) {
            n++;
            break;
          }
        }
      }
      return n;
    },
    {
      captures: [blended, over, under].map((c) => c.toString('base64')),
      alpha,
      tolerance
    }
  );
}

// The positions of the pixels of captures[0] that differ from captures[1] by
// more than `tolerance` in some channel, or, given a colour, that are within
// `tolerance` of it in every channel; or, with `count`, how many there are;
// or, with `box`, their [[left, right], [top, bottom]] (null if none).
function pixelPositions(
  page,
  captures,
  { colour, tolerance, count = false, box = false }
) {
  return page.evaluate(
    async ({ captures, colour, tolerance, count, box }) => {
      const decode = async (b64) => {
        const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
        const image = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(image.width, image.height);
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height);
      };
      const [first, second] = await Promise.all(captures.map(decode));
      const selected = colour
        ? (i) =>
            colour.every(
              (c, channel) => Math.abs(first.data[i + channel] - c) <= tolerance
            )
        : (i) =>
            [0, 1, 2, 3].some(
              (channel) =>
                Math.abs(first.data[i + channel] - second.data[i + channel]) >
                tolerance
            );
      if (count) {
        let n = 0;
        for (let i = 0; i < first.data.length; i += 4) if (selected(i)) n++;
        return n;
      }
      if (box) {
        let [left, right, top, bottom] = [
          Infinity,
          -Infinity,
          Infinity,
          -Infinity
        ];
        for (let i = 0; i < first.data.length; i += 4) {
          if (selected(i)) {
            const p = i / 4;
            const x = p % first.width;
            const y = Math.floor(p / first.width);
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
        }
        if (left === Infinity) return null;
        return [
          [left / devicePixelRatio, right / devicePixelRatio],
          [top / devicePixelRatio, bottom / devicePixelRatio]
        ];
      }
      const out = [];
      for (let i = 0; i < first.data.length; i += 4) {
        if (selected(i)) {
          const p = i / 4;
          out.push([
            (p % first.width) / devicePixelRatio,
            Math.floor(p / first.width) / devicePixelRatio
          ]);
        }
      }
      return out;
    },
    {
      captures: captures.map((c) => c.toString('base64')),
      colour,
      tolerance,
      count,
      box
    }
  );
}

/**
 * The [r, g, b] of every pixel of a screenshot of `locator`, less `inset` CSS
 * px on each side (to keep clear of borders and rounded corners). For checking
 * the colours a control is drawn in, which the ports must match.
 */
export async function pixels(locator, inset = 0) {
  const png = await locator.screenshot();
  return locator.page().evaluate(
    async ({ b64, inset }) => {
      const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
      const image = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      const k = Math.round(inset * devicePixelRatio);
      const { data } = context.getImageData(
        k,
        k,
        image.width - 2 * k,
        image.height - 2 * k
      );
      const out = [];
      for (let i = 0; i < data.length; i += 4) {
        out.push([data[i], data[i + 1], data[i + 2]]);
      }
      return out;
    },
    { b64: png.toString('base64'), inset }
  );
}

/**
 * The shape of the icon on a button (`locator`): which of its pixels, inside
 * a 4px inset, are nearer its glyph colour than its background (its commonest
 * colour), whatever the colours. Compare two with `likeness`.
 */
export async function glyph(locator) {
  const px = await pixels(locator, 4);
  const counts = new Map();
  for (const rgb of px)
    counts.set(rgb.join(), (counts.get(rgb.join()) ?? 0) + 1);
  const background = [...counts].sort((a, b) => b[1] - a[1])[0][0].split(',');
  const distance = px.map((rgb) =>
    Math.max(...rgb.map((c, i) => Math.abs(c - background[i])))
  );
  const contrast = Math.max(...distance);
  return distance.map((d) => d > contrast / 2);
}

// How alike two icon shapes are: intersection over union, 1 when identical.
export function likeness(a, b) {
  let both = 0;
  let either = 0;
  a.forEach((on, i) => {
    if (on && b[i]) both++;
    if (on || b[i]) either++;
  });
  return both / either;
}
