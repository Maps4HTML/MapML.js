import { describe, expect, it } from 'vitest';
import {
  compilePaintOverrides,
  DEFAULT_FEATURE_PAINT
} from './paintExpressions';
import type { CompiledRule } from './mapStyleCompiler';

const rule = (
  classNames: string[],
  ...decls: Array<[string, string]>
): CompiledRule => ({
  classNames,
  declarations: decls.map(([property, value]) => ({ property, value }))
});

describe('compilePaintOverrides', () => {
  it('returns empty overrides for an empty rule list', () => {
    expect(compilePaintOverrides([])).toEqual({
      fill: {},
      line: {},
      circle: {}
    });
  });

  it('maps `fill:` to a `fill-color` case expression on the fill sub-layer', () => {
    const out = compilePaintOverrides([rule(['a'], ['fill', '#800026'])]);
    expect(out.fill['fill-color']).toEqual([
      'case',
      ['in', 'a', ['coalesce', ['get', 'classNames'], ['literal', []]]],
      '#800026',
      DEFAULT_FEATURE_PAINT['fill-color']
    ]);
    expect(out.line).toEqual({});
    expect(out.circle).toEqual({});
  });

  it('maps `stroke:` to both `line-color` and `circle-stroke-color`', () => {
    const out = compilePaintOverrides([rule(['a'], ['stroke', 'white'])]);
    expect(out.line['line-color']).toBeDefined();
    expect(out.circle['circle-stroke-color']).toBeDefined();
    expect(out.fill).toEqual({});
  });

  it('maps `stroke-width:` to both line and circle stroke widths', () => {
    const out = compilePaintOverrides([rule(['a'], ['stroke-width', '3'])]);
    expect(out.line['line-width']).toBeDefined();
    expect(out.circle['circle-stroke-width']).toBeDefined();
  });

  it('ignores `r:` so points keep the default radius', () => {
    // `r:` is intentionally dropped (see paintExpressions.ts): MapML.js
    // never honours it, and GeoServer emits oversized values that would
    // otherwise render points as giant circles.
    const out = compilePaintOverrides([rule(['a'], ['r', '7'])]);
    expect(out.circle['circle-radius']).toBeUndefined();
    expect(out).toEqual({ fill: {}, line: {}, circle: {} });
  });

  it('drops unknown CSS properties silently', () => {
    const out = compilePaintOverrides([
      rule(['a'], ['font-family', 'sans-serif'])
    ]);
    expect(out).toEqual({ fill: {}, line: {}, circle: {} });
  });

  it('emits a multi-class `all-in` predicate for compound selectors', () => {
    const out = compilePaintOverrides([rule(['a', 'b'], ['fill', 'red'])]);
    const expr = out.fill['fill-color'] as unknown[];
    expect(expr[1]).toEqual([
      'all',
      ['in', 'a', ['coalesce', ['get', 'classNames'], ['literal', []]]],
      ['in', 'b', ['coalesce', ['get', 'classNames'], ['literal', []]]]
    ]);
  });

  it('maps `display:none` to zero opacity on line, fill and circle-stroke', () => {
    // GeoServer hides `<map-span class="bbox">` tile-clip boundaries
    // with `.bbox { display:none }`; MapLibre has no `display`, so it
    // collapses to zero opacity on the sub-layers the boundary
    // segments render through.
    const out = compilePaintOverrides([rule(['bbox'], ['display', 'none'])]);
    const predicate = [
      'in',
      'bbox',
      ['coalesce', ['get', 'classNames'], ['literal', []]]
    ];
    expect(out.line['line-opacity']).toEqual([
      'case',
      predicate,
      0,
      DEFAULT_FEATURE_PAINT['line-opacity']
    ]);
    expect(out.fill['fill-opacity']).toEqual([
      'case',
      predicate,
      0,
      DEFAULT_FEATURE_PAINT['fill-opacity']
    ]);
    expect(out.circle['circle-stroke-opacity']).toEqual([
      'case',
      predicate,
      0,
      DEFAULT_FEATURE_PAINT['circle-stroke-opacity']
    ]);
  });

  it('ignores non-`none` `display` values', () => {
    const out = compilePaintOverrides([rule(['a'], ['display', 'block'])]);
    expect(out).toEqual({ fill: {}, line: {}, circle: {} });
  });

  it('later rules override earlier rules for the same selector + property', () => {
    const out = compilePaintOverrides([
      rule(['a'], ['fill', 'red']),
      rule(['a'], ['fill', 'blue'])
    ]);
    const expr = out.fill['fill-color'] as unknown[];
    // Case-branch value for `.a` should be `blue` (later declaration wins).
    expect(expr).toEqual([
      'case',
      ['in', 'a', ['coalesce', ['get', 'classNames'], ['literal', []]]],
      'blue',
      DEFAULT_FEATURE_PAINT['fill-color']
    ]);
  });

  it('enumerates selectors of equal specificity latest first', () => {
    // A `case` takes its first match; CSS gives a feature with classes
    // `a` and `c` the later rule's fill.
    const out = compilePaintOverrides([
      rule(['a'], ['fill', '#a00']),
      rule(['b'], ['fill', '#0a0']),
      rule(['c'], ['fill', '#00a'])
    ]);
    const expr = out.fill['fill-color'] as unknown[];
    // ["case", pred_c, "#00a", pred_b, "#0a0", pred_a, "#a00", <default>]
    expect(expr[0]).toBe('case');
    expect(expr[2]).toBe('#00a');
    expect(expr[4]).toBe('#0a0');
    expect(expr[6]).toBe('#a00');
    expect(expr[7]).toBe(DEFAULT_FEATURE_PAINT['fill-color']);
  });

  it('enumerates more specific selectors first, wherever they are', () => {
    const out = compilePaintOverrides([
      rule(['a', 'a'], ['fill', '#0f0']),
      rule(['a'], ['fill', '#f0f'])
    ]);
    const expr = out.fill['fill-color'] as unknown[];
    expect(expr[2]).toBe('#0f0');
    expect(expr[4]).toBe('#f0f');
  });

  it('places a selector by its last declaration of the property', () => {
    const out = compilePaintOverrides([
      rule(['a'], ['fill', '#a00']),
      rule(['b'], ['fill', '#0a0']),
      rule(['a'], ['fill', '#f00'])
    ]);
    const expr = out.fill['fill-color'] as unknown[];
    expect(expr[2]).toBe('#f00');
    expect(expr[4]).toBe('#0a0');
    expect(expr).toHaveLength(6);
  });

  it('emits a visually-solid literal as the line-dasharray fallback', () => {
    // MapLibre rejects `null` inside a paint expression for
    // `array<number>`-typed properties (`line-dasharray`). The
    // compiler substitutes a single one-million-line-width dash so
    // un-classed features render effectively solid.
    const out = compilePaintOverrides([
      rule(['a'], ['stroke-dasharray', '3 4'])
    ]);
    const expr = out.line['line-dasharray'] as unknown[];
    expect(expr[expr.length - 1]).toEqual(['literal', [1_000_000]]);
  });

  it('parses unit-suffixed numeric values (`3px`, `.5em`)', () => {
    const out = compilePaintOverrides([
      rule(['a'], ['stroke-width', '3px']),
      rule(['b'], ['fill-opacity', '.5em'])
    ]);
    const strokeCase = out.line['line-width'] as unknown[];
    const fillOpCase = out.fill['fill-opacity'] as unknown[];
    expect(strokeCase[2]).toBe(3);
    expect(fillOpCase[2]).toBe(0.5);
  });

  it('parses dasharray as a number array wrapped in a `literal`', () => {
    const out = compilePaintOverrides([
      rule(['a'], ['stroke-dasharray', '3 4 5'])
    ]);
    const expr = out.line['line-dasharray'] as unknown[];
    expect(expr[2]).toEqual(['literal', [3, 4, 5]]);
  });

  it('accepts comma-separated dasharray values', () => {
    const out = compilePaintOverrides([
      rule(['a'], ['stroke-dasharray', '3,4,5'])
    ]);
    const expr = out.line['line-dasharray'] as unknown[];
    expect(expr[2]).toEqual(['literal', [3, 4, 5]]);
  });

  it('drops declarations with `inherit`/`initial`/`unset` colour values', () => {
    const out = compilePaintOverrides([
      rule(['a'], ['fill', 'inherit']),
      rule(['b'], ['stroke', 'initial'])
    ]);
    expect(out.fill).toEqual({});
    expect(out.line).toEqual({});
  });

  it('drops a colour MapLibre cannot parse, keeping the other rules', () => {
    const out = compilePaintOverrides([
      rule(['a'], ['stroke', 'burgundy']),
      rule(['b'], ['stroke', 'green'])
    ]);
    expect(out.line['line-color']).toEqual([
      'case',
      ['in', 'b', ['coalesce', ['get', 'classNames'], ['literal', []]]],
      'green',
      DEFAULT_FEATURE_PAINT['line-color']
    ]);
  });

  it('maps the `none` paint to a transparent colour', () => {
    const out = compilePaintOverrides([
      rule(['a'], ['fill', 'none'], ['stroke', 'NONE'])
    ]);
    const transparent = 'rgba(0, 0, 0, 0)';
    expect((out.fill['fill-color'] as unknown[])[2]).toBe(transparent);
    expect((out.line['line-color'] as unknown[])[2]).toBe(transparent);
    expect((out.circle['circle-stroke-color'] as unknown[])[2]).toBe(
      transparent
    );
  });

  it('treats `color:` as an alias for `circle-color`', () => {
    const out = compilePaintOverrides([rule(['a'], ['color', 'red'])]);
    expect(out.circle['circle-color']).toBeDefined();
    expect(out.fill['fill-color']).toBeUndefined();
  });

  it('does not conflate rules from different sub-layer domains', () => {
    // A rule that only writes `fill` shouldn't touch line/circle.
    const out = compilePaintOverrides([rule(['poly'], ['fill', 'red'])]);
    expect(out.line).toEqual({});
    expect(out.circle).toEqual({});
  });
});
