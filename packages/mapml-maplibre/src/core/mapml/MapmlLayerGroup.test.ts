import { describe, expect, it, vi } from 'vitest';
import { FakeRendererLayer } from '../testing/FakeRendererLayer';
import { MapmlLayerGroup } from './MapmlLayerGroup';

describe('MapmlLayerGroup — construction defaults', () => {
  it('defaults to checked, not-disabled, not-hidden, empty', () => {
    const g = new MapmlLayerGroup('g');
    expect(g.isChecked()).toBe(true);
    expect(g.isDisabled()).toBe(false);
    expect(g.isHidden()).toBe(false);
    expect(g.isEmpty()).toBe(true);
    expect(g.effectiveRendered()).toBe(true);
  });

  it('honours initial checked / disabled / hidden options', () => {
    const g = new MapmlLayerGroup('g', {
      checked: false,
      disabled: true,
      hidden: true
    });
    expect(g.isChecked()).toBe(false);
    expect(g.isDisabled()).toBe(true);
    expect(g.isHidden()).toBe(true);
  });
});

describe('MapmlLayerGroup — MapML rendered-state semantics', () => {
  it('effectiveRendered() = checked && !disabled && ancestor.effectiveRendered()', () => {
    const parent = new MapmlLayerGroup('p');
    const child = new MapmlLayerGroup('c');
    parent.addLayer(child);

    // Baseline: both checked, neither disabled → rendered.
    expect(child.effectiveRendered()).toBe(true);

    // Own unchecked → not rendered.
    child.setChecked(false);
    expect(child.effectiveRendered()).toBe(false);
    child.setChecked(true);

    // Own disabled → not rendered.
    child.setDisabled(true);
    expect(child.effectiveRendered()).toBe(false);
    child.setDisabled(false);

    // Ancestor unchecked → not rendered.
    parent.setChecked(false);
    expect(child.effectiveRendered()).toBe(false);
    parent.setChecked(true);

    // Ancestor disabled → not rendered.
    parent.setDisabled(true);
    expect(child.effectiveRendered()).toBe(false);
  });

  it('hidden does NOT affect effectiveRendered() (MapML spec)', () => {
    const g = new MapmlLayerGroup('g');
    g.setHidden(true);
    expect(g.effectiveRendered()).toBe(true);
    // Even nested — a hidden ancestor still renders its descendants.
    const child = new MapmlLayerGroup('c');
    g.addLayer(child);
    expect(child.effectiveRendered()).toBe(true);
  });

  it('setChecked(false) pushes setVisible(false) to every descendant leaf', () => {
    const g = new MapmlLayerGroup('g');
    const a = new FakeRendererLayer('a');
    const b = new FakeRendererLayer('b');
    g.addLayer(a).addLayer(b);
    a.visibleLog.length = 0;
    b.visibleLog.length = 0;
    g.setChecked(false);
    expect(a.visibleLog).toEqual([false]);
    expect(b.visibleLog).toEqual([false]);
  });

  it('setDisabled(true) behaves like setChecked(false) from the renderer\'s POV', () => {
    const g = new MapmlLayerGroup('g');
    const leaf = new FakeRendererLayer('leaf');
    g.addLayer(leaf);
    leaf.visibleLog.length = 0;
    g.setDisabled(true);
    expect(leaf.visibleLog).toEqual([false]);
  });

  it('setHidden(true) does NOT call setVisible on any leaf', () => {
    const g = new MapmlLayerGroup('g');
    const leaf = new FakeRendererLayer('leaf');
    g.addLayer(leaf);
    leaf.visibleLog.length = 0;
    g.setHidden(true);
    expect(leaf.visibleLog).toEqual([]);
  });

  it('onEffectiveRenderedChange fires on checked/disabled flip, NOT on hidden flip', () => {
    const g = new MapmlLayerGroup('g');
    const spy = vi.fn();
    g.onEffectiveRenderedChange(spy);

    g.setChecked(false);
    expect(spy).toHaveBeenLastCalledWith(false);
    g.setChecked(true);
    expect(spy).toHaveBeenLastCalledWith(true);
    expect(spy).toHaveBeenCalledTimes(2);

    g.setDisabled(true);
    expect(spy).toHaveBeenLastCalledWith(false);
    expect(spy).toHaveBeenCalledTimes(3);

    g.setHidden(true);
    g.setHidden(false);
    expect(spy).toHaveBeenCalledTimes(3); // no additional calls
  });

  it('re-setting same value is a no-op', () => {
    const g = new MapmlLayerGroup('g');
    const leaf = new FakeRendererLayer('leaf');
    g.addLayer(leaf);
    leaf.visibleLog.length = 0;
    g.setChecked(true); // already true
    expect(leaf.visibleLog).toEqual([]);
    g.setDisabled(false); // already false
    expect(leaf.visibleLog).toEqual([]);
  });

  it('setChecked(true) on a group whose ancestor is unchecked keeps leaves off', () => {
    const outer = new MapmlLayerGroup('outer');
    const inner = new MapmlLayerGroup('inner');
    const leaf = new FakeRendererLayer('leaf');
    outer.addLayer(inner);
    inner.addLayer(leaf);
    outer.setChecked(false);
    leaf.visibleLog.length = 0;
    inner.setChecked(false);
    inner.setChecked(true);
    // No effective flip → no leaf push.
    expect(leaf.visibleLog).toEqual([]);
  });
});

describe('MapmlLayerGroup — LayerControl visibility', () => {
  it('isRenderControlVisible() = !hidden && !isEmpty', () => {
    const g = new MapmlLayerGroup('g');
    expect(g.isRenderControlVisible()).toBe(false); // empty
    g.addLayer(new FakeRendererLayer('leaf'));
    expect(g.isRenderControlVisible()).toBe(true);
    g.setHidden(true);
    expect(g.isRenderControlVisible()).toBe(false);
    g.setHidden(false);
    expect(g.isRenderControlVisible()).toBe(true);
  });
});

describe('MapmlLayerGroup — retains LayerGroup primitive invariants', () => {
  it('opacity cascade still works', () => {
    const g = new MapmlLayerGroup('g', { opacity: 0.5 });
    const child = new MapmlLayerGroup('c', { opacity: 0.5 });
    g.addLayer(child);
    expect(child.effectiveOpacity()).toBeCloseTo(0.25);
  });

  it('reorder still cascades moveAbove to leaves', () => {
    const g = new MapmlLayerGroup('g');
    const a = new FakeRendererLayer('a');
    const b = new FakeRendererLayer('b');
    g.addLayer(a).addLayer(b);
    a.moveAboveLog.length = 0;
    b.moveAboveLog.length = 0;
    g.reorder([b, a]);
    expect(b.moveAboveLog).toEqual([undefined]);
    expect(a.moveAboveLog).toEqual([b]);
  });
});
