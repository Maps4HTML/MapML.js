// mapml-extension inserts an empty <map-options pending> as a page starts to
// load, and fills it in, removing pending, once it has read its options,
// which it can only do asynchronously. locale.ts (applyMapOptionsOverride)
// reads <map-options> once, as this script runs, which can be before then
// (e.g. when the script is cached): wait for it, a while at most, before
// anything else in the script runs. Without a pending <map-options> (no extension, or one that has filled
// it in already), there is nothing to wait for.
const TIMEOUT = 2000;

function whenMapOptions(): Promise<void> | null {
  if (typeof document === "undefined") return null;
  const pending = Array.from(document.querySelectorAll("map-options[pending]"));
  if (!pending.length) return null;
  return new Promise<void>((resolve) => {
    const done = () => {
      observer.disconnect();
      clearTimeout(timer);
      resolve();
    };
    const observer = new MutationObserver(() => {
      if (pending.every((el) => !el.hasAttribute("pending"))) done();
    });
    for (const el of pending) {
      observer.observe(el, { attributes: true, attributeFilter: ["pending"] });
    }
    const timer = setTimeout(done, TIMEOUT);
  });
}

const waiting = whenMapOptions();
if (waiting) await waiting;

export {};
