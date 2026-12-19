import { describe, expect, it, vi } from 'vitest';
import { coalesced } from './coalesce';

describe('coalesced', () => {
  it('coalesces multiple synchronous calls into one microtask exec', async () => {
    const spy = vi.fn();
    const trigger = coalesced(spy);
    trigger();
    trigger();
    trigger();
    trigger();
    trigger();
    expect(spy).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('re-arms after execution: two ticks yield two execs', async () => {
    const spy = vi.fn();
    const trigger = coalesced(spy);
    trigger();
    await Promise.resolve();
    expect(spy).toHaveBeenCalledTimes(1);
    trigger();
    await Promise.resolve();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('a call made from within the callback re-arms for the next tick', async () => {
    let inner: (() => void) | undefined;
    const spy = vi.fn(() => {
      if (spy.mock.calls.length === 1) inner!();
    });
    const trigger = coalesced(spy);
    inner = trigger;
    trigger();
    await Promise.resolve();
    expect(spy).toHaveBeenCalledTimes(1);
    // The nested call scheduled a second exec for the next tick.
    await Promise.resolve();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('runs on a microtask, not a macrotask (queueMicrotask semantics)', async () => {
    const spy = vi.fn();
    const trigger = coalesced(spy);
    const macrotaskSpy = vi.fn();
    setTimeout(macrotaskSpy, 0);
    trigger();
    await Promise.resolve();
    expect(spy).toHaveBeenCalledTimes(1);
    // Microtask flushed before the macrotask fired.
    expect(macrotaskSpy).not.toHaveBeenCalled();
  });
});
