// application/pmtiles+stylesheet rules for MapML.js: the light stylesheet of
// map-link-pmtiles-styles.test.js. Its colours are its own (light.json and
// dark.json declare the same ones for the ports), so which stylesheet styled a
// tile link can be read from the map's pixels.
const pmtilesRules = new Map();
pmtilesRules.set(
  new URL('../spearfish.pmtiles?theme=light', import.meta.url).href,
  {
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
          dataLayer: 'roads',
          symbolizer: new protomapsL.LineSymbolizer({
            color: '#ff00ff',
            width: 4
          })
        }
      ],
      LABEL_RULES: []
    }
  }
);
const pmtilesRulesReady = Promise.resolve(pmtilesRules);

export { pmtilesRules, pmtilesRulesReady };
