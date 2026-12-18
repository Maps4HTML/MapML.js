import { describe, expect, it } from 'vitest';
import { FakeFeatureRendererLayer } from '../testing/FakeFeatureRendererLayer';
import {
  FeatureAggregatorGroup,
  type MapFeatureLike,
  type StyleContributor
} from './FeatureAggregatorGroup';

function fakeFeature(
  id: number,
  overrides: Partial<GeoJSON.Feature> = {}
): MapFeatureLike {
  return {
    toGeoJsonFeatures(): GeoJSON.Feature[] {
      return [
        {
          type: 'Feature',
          id,
          properties: { name: `f${id}` },
          geometry: { type: 'Point', coordinates: [0, 0] },
          ...overrides
        }
      ];
    },
    toFocusItemDraft(): { featureId: number; caption: string } {
      return { featureId: id, caption: `f${id}` };
    }
  };
}

function fakeStyle(cssText: string, isActive = true): StyleContributor {
  return { cssText, isActive };
}

function makeAggregator() {
  let nextId = 1;
  const handles: FakeFeatureRendererLayer[] = [];
  const agg = new FeatureAggregatorGroup('agg', {
    handleFactory: () => {
      const h = new FakeFeatureRendererLayer(`feat-${nextId++}`);
      handles.push(h);
      return h;
    }
  });
  return { agg, handles };
}

async function flush(): Promise<void> {
  // Coalesced invalidate runs on microtask; two awaits cover
  // any secondary microtask (e.g. handle-factory side effects).
  await Promise.resolve();
  await Promise.resolve();
}

describe('FeatureAggregatorGroup — feature registration', () => {
  it('lazy handle: no feature registered → no handle created', async () => {
    const { handles } = makeAggregator();
    await flush();
    expect(handles).toHaveLength(0);
  });

  it('registers 3 features → one setData with a 3-feature FC on the handle', async () => {
    const { agg, handles } = makeAggregator();
    agg.registerFeature(fakeFeature(1));
    agg.registerFeature(fakeFeature(2));
    agg.registerFeature(fakeFeature(3));
    await flush();
    expect(handles).toHaveLength(1);
    expect(handles[0]!.dataLog).toHaveLength(1);
    expect(handles[0]!.dataLog[0]!.features).toHaveLength(3);
  });

  it('coalesces multiple synchronous register calls into one setData', async () => {
    const { agg, handles } = makeAggregator();
    for (let i = 0; i < 5; i++) agg.registerFeature(fakeFeature(i));
    await flush();
    expect(handles[0]!.dataLog).toHaveLength(1);
    expect(handles[0]!.dataLog[0]!.features).toHaveLength(5);
  });

  it('unregisters all features → handle.remove() called + drops handle', async () => {
    const { agg, handles } = makeAggregator();
    const f = fakeFeature(1);
    agg.registerFeature(f);
    await flush();
    expect(handles[0]!.removeCount).toBe(0);
    agg.unregisterFeature(f);
    await flush();
    expect(handles[0]!.removeCount).toBe(1);
    // A follow-up register should spin up a NEW handle (id "feat-2").
    agg.registerFeature(fakeFeature(2));
    await flush();
    expect(handles).toHaveLength(2);
    expect(handles[1]!.id).toBe('feat-2');
  });

  it('assigns monotonic ids to features (0..N-1) matching MapLibre pop-up nav expectations', async () => {
    const { agg, handles } = makeAggregator();
    agg.registerFeature(fakeFeature(100));
    agg.registerFeature(fakeFeature(200));
    await flush();
    const fc = handles[0]!.dataLog[0]!;
    expect(fc.features.map((f) => f.id)).toEqual([0, 1]);
  });
});

describe('FeatureAggregatorGroup — style contributors', () => {
  it('style registered before any feature is a no-op until the first feature arrives', async () => {
    const { agg, handles } = makeAggregator();
    agg.registerStyle(fakeStyle('[|kind=park] { fill: green }'));
    await flush();
    expect(handles).toHaveLength(0);
    agg.registerFeature(fakeFeature(1));
    await flush();
    expect(handles).toHaveLength(1);
    // Style was applied on first non-empty rebuild.
    expect(handles[0]!.styleLog).toHaveLength(1);
    expect(handles[0]!.dataLog).toHaveLength(1);
  });

  it('coalesces registerFeature + registerStyle + unregisterFeature in one tick → exactly one setData + one setStyle', async () => {
    const { agg, handles } = makeAggregator();
    const f1 = fakeFeature(1);
    const f2 = fakeFeature(2);
    agg.registerFeature(f1);
    agg.registerFeature(f2);
    agg.registerStyle(fakeStyle('[|kind=x] { stroke: red }'));
    agg.unregisterFeature(f1);
    await flush();
    expect(handles[0]!.dataLog).toHaveLength(1);
    expect(handles[0]!.styleLog).toHaveLength(1);
    expect(handles[0]!.dataLog[0]!.features).toHaveLength(1);
  });

  it('inactive style contributors are skipped', async () => {
    const { agg, handles } = makeAggregator();
    agg.registerFeature(fakeFeature(1));
    agg.registerStyle(fakeStyle('[|kind=x] { stroke: red }', false));
    await flush();
    // Inactive style compiles to empty rule set; setStyle called
    // with default (empty) overrides (matches MapML.js behaviour
    // where the paint reverts to renderer defaults).
    const style = handles[0]!.styleLog[handles[0]!.styleLog.length - 1]!;
    expect(Object.keys(style.fill).length).toBe(0);
    expect(Object.keys(style.line).length).toBe(0);
    expect(Object.keys(style.circle).length).toBe(0);
  });
});

describe('FeatureAggregatorGroup — focus items gated on effective visibility', () => {
  it('published focus items are empty when the group is not effectively visible', async () => {
    const { agg, handles } = makeAggregator();
    agg.setChecked(false);
    agg.registerFeature(fakeFeature(1));
    await flush();
    const items = handles[0]!.focusItemsLog[handles[0]!.focusItemsLog.length - 1]!;
    expect(items).toEqual([]);
  });

  it('flipping to visible republishes the full focus item list', async () => {
    const { agg, handles } = makeAggregator();
    agg.setChecked(false);
    agg.registerFeature(fakeFeature(1));
    agg.registerFeature(fakeFeature(2));
    await flush();
    expect(handles[0]!.focusItemsLog.slice(-1)[0]).toEqual([]);
    agg.setChecked(true);
    await flush();
    const items = handles[0]!.focusItemsLog[handles[0]!.focusItemsLog.length - 1]!;
    expect(items).toHaveLength(2);
  });
});

describe('FeatureAggregatorGroup — attribution', () => {
  it('setAttribution pushes through on the next rebuild', async () => {
    const { agg, handles } = makeAggregator();
    agg.setAttribution('CC BY');
    agg.registerFeature(fakeFeature(1));
    await flush();
    expect(handles[0]!.attributionLog.slice(-1)[0]).toBe('CC BY');
  });
});

describe('FeatureAggregatorGroup — LayerGroup composition', () => {
  it('is itself a LayerGroup: appears in leaves() once handle exists', async () => {
    const { agg, handles } = makeAggregator();
    agg.registerFeature(fakeFeature(1));
    await flush();
    // The aggregator is a group; its lone leaf is the handle.
    expect([...agg.leaves()]).toEqual([handles[0]]);
  });

  it('empty aggregator: leaves() yields nothing', async () => {
    const { agg } = makeAggregator();
    await flush();
    expect([...agg.leaves()]).toEqual([]);
    expect(agg.isEmpty()).toBe(true);
  });

  it('inherits MapmlLayerGroup checked/disabled/hidden semantics', () => {
    const { agg } = makeAggregator();
    agg.setChecked(false);
    expect(agg.effectiveRendered()).toBe(false);
    agg.setChecked(true);
    agg.setDisabled(true);
    expect(agg.effectiveRendered()).toBe(false);
  });
});
