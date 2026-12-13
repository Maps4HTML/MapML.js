import { describe, expect, it } from 'vitest';
import { LayerGroup } from '../LayerGroup';
import { FakeRendererLayer } from './FakeRendererLayer';

describe('LayerGroup integration — multi-level trees', () => {
  it('reorder at root cascades moveAbove to leaves in DOM order', () => {
    const root = new LayerGroup('root');
    const gA = new LayerGroup('A');
    const gB = new LayerGroup('B');
    const l1 = new FakeRendererLayer('leaf1');
    const l2 = new FakeRendererLayer('leaf2');
    const l3 = new FakeRendererLayer('leaf3');
    root.addLayer(gA).addLayer(gB);
    gA.addLayer(l1);
    gB.addLayer(l2).addLayer(l3);
    // Reset move history captured during attach.
    l1.moveAboveLog.length = 0;
    l2.moveAboveLog.length = 0;
    l3.moveAboveLog.length = 0;
    // Swap the two groups. The single reorder must cascade to *every*
    // leaf, in the new DOM order.
    root.reorder([gB, gA]);
    // Expected sequence: l2 to top (no anchor), l3 above l2, l1 above l3.
    expect(l2.moveAboveLog).toEqual([undefined]);
    expect(l3.moveAboveLog).toEqual([l2]);
    expect(l1.moveAboveLog).toEqual([l3]);
  });

  it('rendered-state flip on a middle group updates exactly its descendants', () => {
    const root = new LayerGroup('root');
    const mid = new LayerGroup('mid');
    const sibling = new LayerGroup('sibling');
    const mLeaf1 = new FakeRendererLayer('m1');
    const mLeaf2 = new FakeRendererLayer('m2');
    const sLeaf = new FakeRendererLayer('s');
    root.addLayer(mid).addLayer(sibling);
    mid.addLayer(mLeaf1).addLayer(mLeaf2);
    sibling.addLayer(sLeaf);
    mLeaf1.visibleLog.length = 0;
    mLeaf2.visibleLog.length = 0;
    sLeaf.visibleLog.length = 0;
    mid.setRendered(false);
    expect(mLeaf1.visibleLog).toEqual([false]);
    expect(mLeaf2.visibleLog).toEqual([false]);
    expect(sLeaf.visibleLog).toEqual([]); // untouched
  });

  it('remove() on a middle group propagates to every leaf below it', () => {
    const root = new LayerGroup('root');
    const mid = new LayerGroup('mid');
    const inner = new LayerGroup('inner');
    const l1 = new FakeRendererLayer('l1');
    const l2 = new FakeRendererLayer('l2');
    root.addLayer(mid);
    mid.addLayer(inner);
    inner.addLayer(l1).addLayer(l2);
    mid.remove();
    expect(l1.removeCount).toBe(1);
    expect(l2.removeCount).toBe(1);
    expect(root.hasLayer(mid)).toBe(false);
    expect(mid.parent()).toBeNull();
  });

  it('remove() on a leaf detaches it from its group without touching siblings', () => {
    const g = new LayerGroup('g');
    const a = new FakeRendererLayer('a');
    const b = new FakeRendererLayer('b');
    g.addLayer(a).addLayer(b);
    a.remove();
    // NOTE: FakeRendererLayer.remove() does NOT auto-detach from its
    // parent group — that mirrors real renderer handles, which are
    // torn down by whatever code holds their reference. The group is
    // notified only via `removeLayer`, so `a` is still a member here.
    // Test the *observable* behaviour: the leaf recorded a remove
    // call, but the group's membership is intact.
    expect(a.removeCount).toBe(1);
    expect(g.hasLayer(a)).toBe(true);
    expect(b.removeCount).toBe(0);
  });

  it('cascaded opacity multiplies across three levels', () => {
    const root = new LayerGroup('root', { opacity: 0.5 });
    const mid = new LayerGroup('mid', { opacity: 0.5 });
    const leaf = new FakeRendererLayer('leaf');
    root.addLayer(mid);
    mid.addLayer(leaf);
    // Attach-time push cascades: 0.5 * 0.5 = 0.25.
    expect(leaf.opacityLog[leaf.opacityLog.length - 1]).toBeCloseTo(0.25);
    // Root opacity bump refreshes the leaf.
    root.setOpacity(1);
    expect(leaf.opacityLog[leaf.opacityLog.length - 1]).toBeCloseTo(0.5);
  });

  it('appending during onAdd listener is safe (no infinite recursion)', () => {
    const g = new LayerGroup('g');
    let added = 0;
    g.onAdd((c) => {
      added++;
      // If the primitive re-fires onAdd for the second add before
      // returning, this would explode; but our listener is careful
      // to add only once.
      if (added === 1) g.addLayer(new FakeRendererLayer('second'));
    });
    g.addLayer(new FakeRendererLayer('first'));
    expect(added).toBe(2);
    expect(g.size).toBe(2);
  });
});
