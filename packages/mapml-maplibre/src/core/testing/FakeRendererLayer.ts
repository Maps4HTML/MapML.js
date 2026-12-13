import type { RendererLayer } from '../LayerGroup';

/**
 * Spy `RendererLayer` for unit tests. Records every method call so
 * assertions can inspect the exact sequence a `LayerGroup` cascade
 * produced. Not part of the production API.
 *
 * `kind` defaults to `'raster-tile'` because Stage 1/2 tests don't
 * care about the discriminator; Stage 4+ tests that need
 * `'feature-collection'` semantics use a dedicated fake with the
 * `setData` / `setStyle` / `setFocusItems` surface.
 */
export class FakeRendererLayer implements RendererLayer {
  readonly id: string;
  readonly kind: RendererLayer['kind'];
  readonly topStackingId: string;

  readonly visibleLog: boolean[] = [];
  readonly opacityLog: number[] = [];
  readonly moveAboveLog: Array<RendererLayer | undefined> = [];
  removeCount = 0;

  constructor(id: string, kind: RendererLayer['kind'] = 'raster-tile') {
    this.id = id;
    this.kind = kind;
    this.topStackingId = id;
  }

  setVisible(visible: boolean): void {
    this.visibleLog.push(visible);
  }

  setOpacity(opacity: number): void {
    this.opacityLog.push(opacity);
  }

  moveAbove(below?: RendererLayer): void {
    this.moveAboveLog.push(below);
  }

  remove(): void {
    this.removeCount++;
  }
}
