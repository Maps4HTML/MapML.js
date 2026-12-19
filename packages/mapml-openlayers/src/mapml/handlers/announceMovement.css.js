// Visually-hidden ARIA live region used by the announceMovement feature
// (M.options.announceMovement) to spell out zoom / pan / bounds events for
// screen-reader users. Ported 1:1 from MapML.js mapml.css
// `.mapml-screen-reader-output`.
export const announceMovementCss = `
.mapml-screen-reader-output {
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  height: 1px;
  overflow: hidden;
  position: absolute;
  white-space: nowrap;
  width: 1px;
}
`;
