// Ported verbatim from MapML.js's DefaultMapOptions.js. `locale`/`localeFr`
// come from the `generated-locale` virtual module (see load-locales.js), which
// flattens mapml-extension's en/fr messages.json at build time.
import { locale, localeFr } from 'generated-locale';

export var Options = {
  featureIndexOverlayOption: false,
  announceMovement: false,
  announceScale: { metric: true, imperial: false },
  defaultExtCoor: 'pcrs',
  defaultLocCoor: 'gcrs',
  locale,
  localeFr
};
