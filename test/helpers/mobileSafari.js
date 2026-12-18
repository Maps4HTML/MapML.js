// Specs about what only mobile Safari does (a long press firing no
// `contextmenu`, ...) run there, in WebKit as an iPhone, instead of in the
// suite's Chromium. Put this at the top level of the spec file (Playwright
// starts a new worker for another browser, so not in a describe):
//
//   import { mobileSafari } from '../../helpers/mobileSafari.js';
//   test.use(mobileSafari);
//
// The iPhone's user agent, touch screen and mobile viewport (isMobile), so
// an implementation knows it is in mobile Safari as on a real one, but the
// suite's 1280x720 viewport: the fixtures are laid out for a desktop, and an
// iPhone's 390px would leave controls out of reach. WebKit is told none of
// the suite's Chromium flags.
//
// Playwright gives WebKit no touch but a tap; a spec that needs more makes
// the touches itself (document.createTouch and TouchEvent; WebKit, as
// Safari, has no Touch constructor).
import { devices } from '@playwright/test';

export const mobileSafari = {
  ...devices['iPhone 13'],
  browserName: 'webkit',
  viewport: { width: 1280, height: 720 },
  launchOptions: {}
};
