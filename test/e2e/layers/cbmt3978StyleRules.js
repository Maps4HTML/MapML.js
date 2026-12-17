// application/pmtiles+stylesheet rules for MapML.js: the stylesheet of
// templatedPMTilesCustomTCRS.html (templatedPMTilesMVTLayer.test.js).
// cbmt3978Styles.json paints the same layer in the same colour for the
// ports.
const pmtilesRules = new Map([
  [
    // Keyed by import.meta.url, so they match on any origin.
    decodeURI(new URL('tiles/cbmt3978/{z}/{y}/{x}.pbf', import.meta.url).href),
    {
      rules: {
        PAINT_RULES: [
          {
            dataLayer: 'Geopolitical Region/(0-3)',
            symbolizer: new protomapsL.PolygonSymbolizer({ fill: '#ffd700' })
          }
        ],
        LABEL_RULES: []
      }
    }
  ]
]);
const pmtilesRulesReady = Promise.resolve(pmtilesRules);

export { pmtilesRules, pmtilesRulesReady };
