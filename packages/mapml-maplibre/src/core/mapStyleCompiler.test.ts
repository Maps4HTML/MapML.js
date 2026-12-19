import { describe, expect, it } from 'vitest';
import { compileMapStyle } from './mapStyleCompiler';

describe('compileMapStyle', () => {
  it('returns an empty ruleset for empty input', () => {
    const out = compileMapStyle('');
    expect(out.rules).toEqual([]);
    expect(out.warnings).toEqual([]);
  });

  it('parses a single class selector with one declaration', () => {
    const out = compileMapStyle('.a { fill: red; }');
    expect(out.warnings).toEqual([]);
    expect(out.rules).toEqual([
      {
        classNames: ['a'],
        declarations: [{ property: 'fill', value: 'red' }]
      }
    ]);
  });

  it('splits a comma-separated selector list into one rule per selector', () => {
    const out = compileMapStyle('.a, .b { stroke: white; }');
    expect(out.warnings).toEqual([]);
    expect(out.rules).toHaveLength(2);
    expect(out.rules[0]!.classNames).toEqual(['a']);
    expect(out.rules[1]!.classNames).toEqual(['b']);
  });

  it('accepts compound class selectors like .a.b', () => {
    const out = compileMapStyle('.a.b { fill: blue; }');
    expect(out.warnings).toEqual([]);
    expect(out.rules[0]!.classNames).toEqual(['a', 'b']);
  });

  it('preserves declaration order', () => {
    const out = compileMapStyle(
      '.a { fill: red; stroke: white; stroke-width: 2; }'
    );
    expect(out.rules[0]!.declarations.map((d) => d.property)).toEqual([
      'fill',
      'stroke',
      'stroke-width'
    ]);
  });

  it('lowercases property names', () => {
    const out = compileMapStyle('.a { STROKE: white; Fill-Opacity: 0.5; }');
    expect(out.rules[0]!.declarations.map((d) => d.property)).toEqual([
      'stroke',
      'fill-opacity'
    ]);
  });

  it('rejects type selectors with a warning', () => {
    const out = compileMapStyle('circle { fill: red; }');
    expect(out.rules).toEqual([]);
    expect(out.warnings[0]).toMatch(/class selectors are supported/);
  });

  it('rejects descendant-combinator selectors', () => {
    const out = compileMapStyle('.a .b { fill: red; }');
    expect(out.rules).toEqual([]);
    expect(out.warnings[0]).toMatch(/class selectors are supported/);
  });

  it('rejects attribute selectors', () => {
    const out = compileMapStyle('.a[data-x] { fill: red; }');
    expect(out.rules).toEqual([]);
    expect(out.warnings[0]).toMatch(/class selectors are supported/);
  });

  it('rejects pseudo-class selectors', () => {
    const out = compileMapStyle('.a:hover { fill: red; }');
    expect(out.rules).toEqual([]);
    expect(out.warnings[0]).toMatch(/class selectors are supported/);
  });

  it('warns on @media at-rules and skips their content', () => {
    const out = compileMapStyle(
      '@media (map-zoom: 14) { .a { fill: red; } }'
    );
    expect(out.rules).toEqual([]);
    expect(out.warnings.some((w) => /@media/.test(w))).toBe(true);
  });

  it('drops rules with empty declaration blocks', () => {
    const out = compileMapStyle('.a { }');
    expect(out.rules).toEqual([]);
  });

  it('preserves declaration value structure through css-tree round-trip', () => {
    // css-tree's `generate()` compacts optional whitespace but keeps
    // every token — MapLibre's colour parser accepts either form,
    // so the compaction is a non-issue at runtime.
    const out = compileMapStyle('.a { fill: rgb(255 0 0 / .5); }');
    expect(out.rules[0]!.declarations[0]!.value).toBe('rgb(255 0 0/.5)');
  });

  it('handles multiple rules in one stylesheet', () => {
    const out = compileMapStyle(
      '.a { fill: red; } .b { fill: blue; } .c { fill: green; }'
    );
    expect(out.rules).toHaveLength(3);
    expect(out.rules.map((r) => r.classNames[0])).toEqual(['a', 'b', 'c']);
  });

  it('handles comments and whitespace', () => {
    const out = compileMapStyle(
      '/* header */\n.a {\n  fill: red; /* inline */\n}\n'
    );
    expect(out.rules).toHaveLength(1);
    expect(out.rules[0]!.declarations[0]!.value).toBe('red');
  });

  it('drops rules that mix a class with a rejected type', () => {
    const out = compileMapStyle('.a circle { fill: red; }');
    expect(out.rules).toEqual([]);
    expect(out.warnings[0]).toMatch(/class selectors are supported/);
  });

  it('recovers from malformed input rather than throwing', () => {
    const out = compileMapStyle('.a { fill: ; not-css }} garbage');
    // css-tree recovers per-rule; we assert only that no exception
    // escapes and the result has the expected shape.
    expect(out).toHaveProperty('rules');
    expect(out).toHaveProperty('warnings');
  });
});
