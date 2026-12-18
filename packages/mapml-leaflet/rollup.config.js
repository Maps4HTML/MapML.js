const nodeResolve = require('@rollup/plugin-node-resolve');
const alias = require('@rollup/plugin-alias');
const loadLocalePlugin = require('./load-locales.js');
const terser = require('@rollup/plugin-terser');
const { version } = require('../../package.json');

module.exports = {
  input: 'src/mapml/index.js',
  plugins: [
    nodeResolve(),
    loadLocalePlugin(),
    alias({
      entries: [
        {
          find: 'leaflet',
          replacement: 'leaflet/dist/leaflet-src.esm.js'
        }
      ]
    }),
    terser({
        compress: true,
        mangle: true,
        format: {
          comments: false,
          // Every implementation loads as mapml.js: say which this is.
          preamble: `/*! MapML.js (Leaflet), @maps4html/mapml ${version} */`
        },
        sourceMap: true // Maintain source maps even during minification
      })
  ],
  output: {
    file: 'dist/mapml.js',
    format: 'esm',
    sourcemap: true
  }
};
