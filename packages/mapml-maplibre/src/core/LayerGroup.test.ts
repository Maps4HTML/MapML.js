import { describe, expect, it, vi } from 'vitest';
import { LayerGroup, type RendererLayer } from './LayerGroup';

/**
 * Minimal spy `RendererLayer` — a fully-fledged FakeRendererLayer lands
 * in Stage 2. This shim covers just what Stage 1 tests need to observe
 * the cascade behaviour of `LayerGroup`.
 */
function fakeLeaf(id: string): RendererLayer & {
  visibleCalls: boolean[];
  opacityCalls: number[];
  moveAboveCalls: Array<RendererLayer | undefined>;
  removeCalls: number;
} {
  const leaf = {
    id,
    kind: 'raster-tile' as const,
    topStackingId: id,
    visibleCalls: [] as boolean[],
    opacityCalls: [] as number[],
    moveAboveCalls: [] as Array<RendererLayer | undefined>,
    removeCalls: 0,
    setVisible(v: boolean) {
      this.visibleCalls.push(v);
    },
    setOpacity(o: number) {
      this.opacityCalls.push(o);
    },
    moveAbove(below?: RendererLayer) {
      this.moveAboveCalls.push(below);
    },
    remove() {
      this.removeCalls++;
    }
  };
  return leaf;
}

describe('LayerGroup — construction', () => {
  it('exposes the caller-supplied id and .kind === "group"', () => {
    const g = new LayerGroup('root');
    expect(g.id).toBe('root');
    expect(g.kind).toBe('group');
  });

  it('starts empty, unparented, and rooted at self', () => {
    const g = new LayerGroup('root');
    expect(g.size).toBe(0);
    expect(g.isEmpty()).toBe(true);
    expect(g.parent()).toBeNull();
    expect(g.root()).toBe(g);
  });

  it('honours options.rendered / options.opacity at construction', () => {
    const g = new LayerGroup('g', { rendered: false, opacity: 0.5 });
    expect(g.isRendered()).toBe(false);
    expect(g.effectiveRendered()).toBe(false);
    expect(g.getOpacity()).toBe(0.5);
    expect(g.effectiveOpacity()).toBe(0.5);
  });
});

describe('LayerGroup — membership', () => {
  it('addLayer appends and updates size / parent / hasLayer', () => {
    const g = new LayerGroup('root');
    const a = fakeLeaf('a');
    const b = fakeLeaf('b');
    g.addLayer(a).addLayer(b);
    expect(g.size).toBe(2);
    expect(g.hasLayer(a)).toBe(true);
    expect(g.hasLayer(b)).toBe(true);
    expect([...g.children()]).toEqual([a, b]);
  });

  it('addLayer sets parent() on a nested group', () => {
    const outer = new LayerGroup('outer');
    const inner = new LayerGroup('inner');
    outer.addLayer(inner);
    expect(inner.parent()).toBe(outer);
    expect(inner.root()).toBe(outer);
  });

  it('addLayer throws when the id collides with an existing sibling', () => {
    const g = new LayerGroup('root');
    g.addLayer(fakeLeaf('a'));
    expect(() => g.addLayer(fakeLeaf('a'))).toThrow(/duplicate/i);
  });

  it('addLayer of an already-parented child detaches it from the previous parent', () => {
    const src = new LayerGroup('src');
    const dst = new LayerGroup('dst');
    const leaf = fakeLeaf('leaf');
    src.addLayer(leaf);
    dst.addLayer(leaf);
    expect(src.hasLayer(leaf)).toBe(false);
    expect(dst.hasLayer(leaf)).toBe(true);
    expect([...src.children()]).toEqual([]);
    expect([...dst.children()]).toEqual([leaf]);
  });

  it('insertLayerAt puts the child at the requested index', () => {
    const g = new LayerGroup('root');
    const a = fakeLeaf('a');
    const b = fakeLeaf('b');
    const c = fakeLeaf('c');
    g.addLayer(a).addLayer(c);
    g.insertLayerAt(1, b);
    expect([...g.children()]).toEqual([a, b, c]);
  });

  it('insertLayerAt clamps out-of-range indices', () => {
    const g = new LayerGroup('root');
    const a = fakeLeaf('a');
    const b = fakeLeaf('b');
    g.insertLayerAt(99, a);
    g.insertLayerAt(-5, b);
    expect([...g.children()]).toEqual([b, a]);
  });

  it('removeLayer detaches child and returns the group for chaining', () => {
    const g = new LayerGroup('root');
    const a = fakeLeaf('a');
    g.addLayer(a);
    expect(g.removeLayer(a)).toBe(g);
    expect(g.hasLayer(a)).toBe(false);
    expect(g.size).toBe(0);
  });

  it('removeLayer clears the child\'s parent()', () => {
    const outer = new LayerGroup('o');
    const inner = new LayerGroup('i');
    outer.addLayer(inner);
    outer.removeLayer(inner);
    expect(inner.parent()).toBeNull();
    expect(inner.root()).toBe(inner);
  });

  it('removeLayer is a no-op for a non-member', () => {
    const g = new LayerGroup('root');
    const stranger = fakeLeaf('stranger');
    expect(() => g.removeLayer(stranger)).not.toThrow();
    expect(g.size).toBe(0);
  });

  it('clearLayers removes every child in order and clears their parents', () => {
    const g = new LayerGroup('root');
    const a = new LayerGroup('a');
    const b = new LayerGroup('b');
    g.addLayer(a).addLayer(b);
    g.clearLayers();
    expect(g.size).toBe(0);
    expect(a.parent()).toBeNull();
    expect(b.parent()).toBeNull();
  });
});

describe('LayerGroup — iteration', () => {
  it('children() yields direct children only, in insertion order', () => {
    const g = new LayerGroup('root');
    const inner = new LayerGroup('inner');
    const leaf = fakeLeaf('leaf');
    g.addLayer(inner).addLayer(leaf);
    inner.addLayer(fakeLeaf('nested'));
    expect([...g.children()]).toEqual([inner, leaf]);
  });

  it('leaves() yields every descendant RendererLayer in DOM order (recursive)', () => {
    const root = new LayerGroup('root');
    const g1 = new LayerGroup('g1');
    const g2 = new LayerGroup('g2');
    const a = fakeLeaf('a');
    const b = fakeLeaf('b');
    const c = fakeLeaf('c');
    root.addLayer(g1).addLayer(g2);
    g1.addLayer(a);
    g2.addLayer(b).addLayer(c);
    expect([...root.leaves()].map((l) => l.id)).toEqual(['a', 'b', 'c']);
  });

  it('eachLayer walks direct children only (non-recursive), preserves order', () => {
    const root = new LayerGroup('root');
    const inner = new LayerGroup('inner');
    const leaf = fakeLeaf('leaf');
    root.addLayer(inner).addLayer(leaf);
    inner.addLayer(fakeLeaf('nested'));
    const seen: string[] = [];
    root.eachLayer((c) => seen.push(c.id));
    expect(seen).toEqual(['inner', 'leaf']);
  });
});

describe('LayerGroup — rendered-state cascade', () => {
  it('setRendered(false) on root pushes setVisible(false) to every descendant leaf exactly once', () => {
    const root = new LayerGroup('root');
    const inner = new LayerGroup('inner');
    const a = fakeLeaf('a');
    const b = fakeLeaf('b');
    root.addLayer(inner);
    inner.addLayer(a);
    inner.addLayer(b);
    // Baseline: adding leaves under a rendered ancestor pushes the initial value.
    a.visibleCalls.length = 0;
    b.visibleCalls.length = 0;
    root.setRendered(false);
    expect(a.visibleCalls).toEqual([false]);
    expect(b.visibleCalls).toEqual([false]);
  });

  it('child.effectiveRendered() ANDs own state with every ancestor', () => {
    const root = new LayerGroup('root');
    const child = new LayerGroup('child');
    root.addLayer(child);
    root.setRendered(false);
    child.setRendered(true);
    expect(child.isRendered()).toBe(true);
    expect(child.effectiveRendered()).toBe(false);
  });

  it('flipping an un-rendered ancestor rendered=true causes descendants to see setVisible(true)', () => {
    const root = new LayerGroup('root', { rendered: false });
    const inner = new LayerGroup('inner');
    const leaf = fakeLeaf('leaf');
    root.addLayer(inner);
    inner.addLayer(leaf);
    // On attach under an un-rendered root, the leaf sees setVisible(false).
    expect(leaf.visibleCalls[leaf.visibleCalls.length - 1]).toBe(false);
    root.setRendered(true);
    expect(leaf.visibleCalls[leaf.visibleCalls.length - 1]).toBe(true);
  });

  it('onEffectiveRenderedChange fires only when the effective value flips', () => {
    const root = new LayerGroup('root');
    const child = new LayerGroup('child');
    root.addLayer(child);
    const spy = vi.fn();
    child.onEffectiveRenderedChange(spy);
    // Own state changes but effective stays true — no fire.
    child.setRendered(true);
    expect(spy).not.toHaveBeenCalled();
    // Ancestor flip changes effective — fires.
    root.setRendered(false);
    expect(spy).toHaveBeenCalledWith(false);
    expect(spy).toHaveBeenCalledTimes(1);
    // Redundant re-setting doesn't fire.
    root.setRendered(false);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('a newly-attached leaf receives the ancestor-effective rendered-state immediately', () => {
    const root = new LayerGroup('root', { rendered: false });
    const leaf = fakeLeaf('leaf');
    root.addLayer(leaf);
    expect(leaf.visibleCalls).toEqual([false]);
  });
});

describe('LayerGroup — opacity cascade', () => {
  it('multiplies opacity down the chain', () => {
    const root = new LayerGroup('root', { opacity: 0.5 });
    const child = new LayerGroup('child', { opacity: 0.5 });
    root.addLayer(child);
    expect(child.effectiveOpacity()).toBeCloseTo(0.25);
  });

  it('setOpacity on ancestor updates descendant leaves with new effective value', () => {
    const root = new LayerGroup('root');
    const leaf = fakeLeaf('leaf');
    root.addLayer(leaf);
    leaf.opacityCalls.length = 0;
    root.setOpacity(0.5);
    expect(leaf.opacityCalls[leaf.opacityCalls.length - 1]).toBe(0.5);
  });

  it('onEffectiveOpacityChange fires only on effective-value change', () => {
    const root = new LayerGroup('root');
    const child = new LayerGroup('child');
    root.addLayer(child);
    const spy = vi.fn();
    child.onEffectiveOpacityChange(spy);
    root.setOpacity(0.5);
    expect(spy).toHaveBeenCalledWith(0.5);
    expect(spy).toHaveBeenCalledTimes(1);
    root.setOpacity(0.5); // no change
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('a newly-attached leaf receives the ancestor-effective opacity immediately', () => {
    const root = new LayerGroup('root', { opacity: 0.5 });
    const leaf = fakeLeaf('leaf');
    root.addLayer(leaf);
    expect(leaf.opacityCalls).toEqual([0.5]);
  });

  it('clamps out-of-range opacity to [0, 1]', () => {
    const g = new LayerGroup('g');
    g.setOpacity(-1);
    expect(g.getOpacity()).toBe(0);
    g.setOpacity(2);
    expect(g.getOpacity()).toBe(1);
  });
});

describe('LayerGroup — reorder', () => {
  it('permutes children per newOrder', () => {
    const g = new LayerGroup('root');
    const a = fakeLeaf('a');
    const b = fakeLeaf('b');
    const c = fakeLeaf('c');
    g.addLayer(a).addLayer(b).addLayer(c);
    g.reorder([c, a, b]);
    expect([...g.children()]).toEqual([c, a, b]);
  });

  it('throws when newOrder length differs from current', () => {
    const g = new LayerGroup('root');
    const a = fakeLeaf('a');
    g.addLayer(a);
    expect(() => g.reorder([])).toThrow(/length/i);
    expect(() => g.reorder([a, fakeLeaf('b')])).toThrow(/length/i);
  });

  it('throws when newOrder contains a non-member', () => {
    const g = new LayerGroup('root');
    const a = fakeLeaf('a');
    const b = fakeLeaf('b');
    g.addLayer(a).addLayer(b);
    expect(() => g.reorder([fakeLeaf('a'), b])).toThrow(/member|unknown/i);
  });

  it('fires onReorder exactly once per reorder call', () => {
    const g = new LayerGroup('root');
    const a = fakeLeaf('a');
    const b = fakeLeaf('b');
    g.addLayer(a).addLayer(b);
    const spy = vi.fn();
    g.onReorder(spy);
    g.reorder([b, a]);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('reorder cascades moveAbove to leaves in the new DOM order (bottom→top)', () => {
    const g = new LayerGroup('root');
    const a = fakeLeaf('a');
    const b = fakeLeaf('b');
    const c = fakeLeaf('c');
    g.addLayer(a).addLayer(b).addLayer(c);
    // Reset move history captured during initial attach.
    a.moveAboveCalls.length = 0;
    b.moveAboveCalls.length = 0;
    c.moveAboveCalls.length = 0;
    g.reorder([c, a, b]);
    // Cascade sequence: c to top (no anchor), a above c, b above a.
    expect(c.moveAboveCalls).toEqual([undefined]);
    expect(a.moveAboveCalls).toEqual([c]);
    expect(b.moveAboveCalls).toEqual([a]);
  });

  it('restack() reasserts the current tree order across the whole subtree', () => {
    const root = new LayerGroup('root');
    const layerA = new LayerGroup('layerA');
    const layerB = new LayerGroup('layerB');
    root.addLayer(layerA).addLayer(layerB);
    const a = fakeLeaf('a');
    const b = fakeLeaf('b');
    layerA.addLayer(a);
    // A leaf attached to the top layer *after* initial layout — mirrors a
    // handle whose remote content lands late and would otherwise paint on
    // top of the map regardless of DOM order.
    layerB.addLayer(b);
    a.moveAboveCalls.length = 0;
    b.moveAboveCalls.length = 0;
    root.restack();
    // Bottom→top by tree order: `a` (layerA) to the bottom, `b` above it.
    expect(a.moveAboveCalls).toEqual([undefined]);
    expect(b.moveAboveCalls).toEqual([a]);
  });

  it('moveChild(child, i) is a convenience over reorder for the single-drag case', () => {
    const g = new LayerGroup('root');
    const a = fakeLeaf('a');
    const b = fakeLeaf('b');
    const c = fakeLeaf('c');
    g.addLayer(a).addLayer(b).addLayer(c);
    g.moveChild(a, 2);
    expect([...g.children()]).toEqual([b, c, a]);
  });

  it('moveChild clamps index to valid range', () => {
    const g = new LayerGroup('root');
    const a = fakeLeaf('a');
    const b = fakeLeaf('b');
    g.addLayer(a).addLayer(b);
    g.moveChild(a, 99);
    expect([...g.children()]).toEqual([b, a]);
    g.moveChild(a, -5);
    expect([...g.children()]).toEqual([a, b]);
  });
});

describe('LayerGroup — composite tree ops', () => {
  it('setRendered cascades from a group to its leaves', () => {
    const g = new LayerGroup('g');
    const leaf = fakeLeaf('leaf');
    g.addLayer(leaf);
    // These calls should not throw and should cascade through the group.
    leaf.visibleCalls.length = 0;
    g.setRendered(false);
    expect(leaf.visibleCalls).toEqual([false]);
  });

  it('moveAbove on a group cascades to leaves in DOM order', () => {
    const anchor = fakeLeaf('anchor');
    const g = new LayerGroup('g');
    const a = fakeLeaf('a');
    const b = fakeLeaf('b');
    g.addLayer(a).addLayer(b);
    a.moveAboveCalls.length = 0;
    b.moveAboveCalls.length = 0;
    g.moveAbove(anchor);
    // First leaf stacks above the external anchor; each subsequent leaf
    // stacks above its predecessor so the group's DOM order is preserved.
    expect(a.moveAboveCalls).toEqual([anchor]);
    expect(b.moveAboveCalls).toEqual([a]);
  });
});

describe('LayerGroup — remove', () => {
  it('remove() fires .remove() on every descendant leaf', () => {
    const g = new LayerGroup('g');
    const inner = new LayerGroup('inner');
    const a = fakeLeaf('a');
    const b = fakeLeaf('b');
    g.addLayer(inner);
    inner.addLayer(a).addLayer(b);
    g.remove();
    expect(a.removeCalls).toBe(1);
    expect(b.removeCalls).toBe(1);
  });

  it('remove() detaches from its parent', () => {
    const root = new LayerGroup('root');
    const child = new LayerGroup('child');
    root.addLayer(child);
    child.remove();
    expect(root.hasLayer(child)).toBe(false);
    expect(child.parent()).toBeNull();
  });

  it('remove() is idempotent', () => {
    const g = new LayerGroup('g');
    const leaf = fakeLeaf('leaf');
    g.addLayer(leaf);
    g.remove();
    g.remove();
    expect(leaf.removeCalls).toBe(1);
  });
});

describe('LayerGroup — events + unsubscribe', () => {
  it('onAdd fires per new child', () => {
    const g = new LayerGroup('g');
    const spy = vi.fn();
    g.onAdd(spy);
    const a = fakeLeaf('a');
    g.addLayer(a);
    expect(spy).toHaveBeenCalledWith(a);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('onRemove fires per removed child', () => {
    const g = new LayerGroup('g');
    const a = fakeLeaf('a');
    g.addLayer(a);
    const spy = vi.fn();
    g.onRemove(spy);
    g.removeLayer(a);
    expect(spy).toHaveBeenCalledWith(a);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('subscription returns an unsubscribe function', () => {
    const g = new LayerGroup('g');
    const spy = vi.fn();
    const off = g.onAdd(spy);
    off();
    g.addLayer(fakeLeaf('a'));
    expect(spy).not.toHaveBeenCalled();
  });

  it('re-parenting an existing child fires add on the new parent AND remove on the old', () => {
    const src = new LayerGroup('src');
    const dst = new LayerGroup('dst');
    const leaf = fakeLeaf('leaf');
    src.addLayer(leaf);
    const removeSpy = vi.fn();
    const addSpy = vi.fn();
    src.onRemove(removeSpy);
    dst.onAdd(addSpy);
    dst.addLayer(leaf);
    expect(removeSpy).toHaveBeenCalledWith(leaf);
    expect(addSpy).toHaveBeenCalledWith(leaf);
  });
});
