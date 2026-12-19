/**
 * Stylesheet for the {@link CompassControl} top-right button.
 *
 * Sizes the button + inner needle span to match the rest of our controls
 * (40×40 with a 24px glyph, per `viewControl.css` / `staticControl.css`).
 *
 * The needle icon is a compass needle whose black end points "up" (north) at
 * 0°; the control rotates the span by `-bearing` so the black end tracks true
 * north as the map rotates in globe / perspective views. Inlined as a
 * URL-encoded `data:` background-image so no asset ships separately and it
 * renders identically on every platform. Authors can override
 * `.mapml-compass-button-icon` with their own `background-image`.
 */

// Compass needle — black (north) end points up at 0°. viewBox 0 0 1280 1280.
const NEEDLE_PATH =
  'm 586.19677,460.99232 -66.96301,200.88904 67.10443,201.45472 c 36.91098,110.73292 67.5287,201.31332 67.95296,201.31332 0.49498,0.071 31.04199,-90.5804 67.88225,-201.24261 l 66.96302,-201.3133 -67.17515,-201.9497 C 684.97959,349.19874 654.36186,258.75978 654.00831,259.25476 c -0.49497,0.49497 -31.04199,91.28748 -67.81154,201.73756 z m 67.81154,242.46692 c 46.95189,0 85.70134,0.42426 86.12561,0.84852 1.13137,1.13137 -84.56997,258.51824 -86.0549,258.58895 -1.48492,-0.0707 -87.18626,-257.45758 -86.1256,-258.51824 0.49497,-0.49497 39.24442,-0.91923 86.05489,-0.91923 z';

const NEEDLE_SVG = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1280 1280' fill='#1f1f1f'><path d='${NEEDLE_PATH}'/></svg>`;

const COMPASS_SVG_URL = `url("data:image/svg+xml,${encodeURIComponent(NEEDLE_SVG)}")`;

export const compassControlCss = /* css */ `
.mapml-compass-button button.mapml-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  color: #333;
}

.mapml-compass-button .mapml-compass-button-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  /* Real icon comes from background-image; hide any residual text node. */
  font-size: 0;
  background-position: center;
  background-repeat: no-repeat;
  background-size: 36px 36px;
  background-image: ${COMPASS_SVG_URL};
  transform-origin: center;
}
`;
