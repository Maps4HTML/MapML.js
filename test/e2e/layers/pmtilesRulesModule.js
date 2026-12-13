// application/pmtiles+stylesheet rules for MapML.js: the stylesheet of
// templatedPMTilesMVTLayer.html, templatedPMTilesCBMTILETest.html and
// templatedPMTilesMVTLayerMissingRuleKey.html (templatedPMTilesMVTLayer.test.js).
// Its colours are its own (templatedPMTilesDark.json and
// templatedPMTilesLight.json declare the same ones for the ports), so which
// tile link was drawn, and with which rules, can be read from the map's pixels.
// Keyed by import.meta.url, so they match on any origin.
const tref = (t) => decodeURI(new URL(t, import.meta.url).href);
// The archive's earth and roads.
const dark = {
  rules: {
    PAINT_RULES: [
      {
        dataLayer: 'earth',
        symbolizer: new protomapsL.PolygonSymbolizer({
          fill: '#002060',
          opacity: 1
        })
      },
      {
        dataLayer: 'roads',
        symbolizer: new protomapsL.LineSymbolizer({
          color: '#00ffff',
          width: 4
        })
      }
    ],
    LABEL_RULES: []
  }
};
// The world tiles' earth and water.
const light = {
  rules: {
    PAINT_RULES: [
      {
        dataLayer: 'earth',
        symbolizer: new protomapsL.PolygonSymbolizer({
          fill: '#ffd700',
          opacity: 1
        })
      },
      {
        dataLayer: 'water',
        symbolizer: new protomapsL.PolygonSymbolizer({
          fill: '#ff00ff',
          opacity: 1
        })
      }
    ],
    LABEL_RULES: []
  }
};
const pmtilesRules = new Map();
pmtilesRules.set(tref('spearfish.pmtiles?theme=dark'), dark);
pmtilesRules.set(
  tref('tiles/osmtile/{beans}/{foo}/{bar}.mvt?theme=light'),
  light
);
pmtilesRules.set(tref('tiles/osmtile/{z}/{x}/{y}.mvt?theme=light'), light);
const pmtilesRulesReady = Promise.resolve(pmtilesRules);

export { pmtilesRules, pmtilesRulesReady };
