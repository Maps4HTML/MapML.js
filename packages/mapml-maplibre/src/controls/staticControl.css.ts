/**
 * Stylesheet for the {@link StaticControl} top-right toggle button.
 *
 * Sizes the button + inner icon span to match the rest of our controls
 * (40×40 with a 24px glyph, per `viewControl.css` / `iconOverrides.css`).
 *
 * Icons are Material Symbols `lock` (static on) / `lock_open` (static off),
 * Apache-2.0 licensed (https://fonts.google.com/icons), inlined as
 * URL-encoded `data:` background-images so no asset ships separately and the
 * glyph renders identically on every platform. Authors can still override
 * `.mapml-static-icon-*` with their own `background-image`.
 */

// Material Symbols `lock_open` (static OFF — map is interactive).
const LOCK_OPEN_SVG_URL =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 -960 960 960' fill='%231f1f1f'%3E%3Cpath d='M240-160h480v-400H240v400Zm296.5-143.5Q560-327 560-360t-23.5-56.5Q513-440 480-440t-56.5 23.5Q400-393 400-360t23.5 56.5Q447-280 480-280t56.5-23.5ZM240-160v-400 400Zm0 80q-33 0-56.5-23.5T160-160v-400q0-33 23.5-56.5T240-640h280v-80q0-83 58.5-141.5T720-920q83 0 141.5 58.5T920-720h-80q0-50-35-85t-85-35q-50 0-85 35t-35 85v80h120q33 0 56.5 23.5T800-560v400q0 33-23.5 56.5T720-80H240Z'/%3E%3C/svg%3E\")";

// Material Symbols `lock` (static ON — map is frozen).
const LOCK_SVG_URL =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 -960 960 960' fill='%231f1f1f'%3E%3Cpath d='M240-80q-33 0-56.5-23.5T160-160v-400q0-33 23.5-56.5T240-640h40v-80q0-83 58.5-141.5T480-920q83 0 141.5 58.5T680-720v80h40q33 0 56.5 23.5T800-560v400q0 33-23.5 56.5T720-80H240Zm0-80h480v-400H240v400Zm296.5-143.5Q560-327 560-360t-23.5-56.5Q513-440 480-440t-56.5 23.5Q400-393 400-360t23.5 56.5Q447-280 480-280t56.5-23.5ZM360-640h240v-80q0-50-35-85t-85-35q-50 0-85 35t-35 85v80ZM240-160v-400 400Z'/%3E%3C/svg%3E\")";

export const staticControlCss = /* css */ `
.mapml-static-button button.mapml-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  color: #333;
}

.mapml-static-button .mapml-static-button-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  /* Real icons come from background-image; hide any residual text node. */
  font-size: 0;
  background-position: center;
  background-repeat: no-repeat;
  background-size: 24px 24px;
}

.mapml-static-button .mapml-static-icon-off {
  background-image: ${LOCK_OPEN_SVG_URL};
}

.mapml-static-button .mapml-static-icon-on {
  background-image: ${LOCK_SVG_URL};
}
`;
