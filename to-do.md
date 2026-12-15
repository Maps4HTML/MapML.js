- [x] mapml-test  test development finish it
- [ ] link text justification in attribution panel is different in OL, add a test
- [x] Add <gcds-ext-map> to mapml-test implementation.js
- Make a list of / review all the changes to MapML.js in cross-port-tests (merged as Maps4HTML/MapML.js#1070)
- [x] Fix outstanding issues recorded in mapml-test docs
- [x] Integrate Aliyan's Legend work:
- [ ] Integrate hreflang support
- [ ] Upgrade MapML.js, <gcds-ext-map>  to Leaflet 2.0
- [x] Finish remaking Experiments into use cases and experiments, 3 implementations in framed maps
- Set up Apple-specific tests on mapml-test
- Set up cross-browser tests on mapml-test
- Web platform tests research
- add custom projection support to MapMLifier
- begin WPT for MapML
- web-map-doc: a page on localization: the implementations are reference implementations that drive the spec, mapml-extension stands in for what a MapML browser would build in (user settings: language, etc.); en and fr are built in only so Canadians can use the software for real; any other language needs a `<map-options>` with a `locale` in the page's `<head>`
- [ ] Implementing Canada base map style.json in Leaflet pmtiles' module form
- [ ] Create a new vector tiles experiment that implements mvt for Canada Base Map in ML and OL, uses image tiles for MapML.js.  i.e. vector tiles with non-OSMTILE data -> https://www.arcgis.com/apps/mapviewer/index.html?layers=88ad9e2ef6e040a19472985e6606a2f9
- ~~Create monorepo-style project for "MapML.js", create "MapML-Leaflet" sub-project.  Release process chooses which sub-project is designated "mapml.js", but provides all implementations as "mapml-ol.js", "mapml-leaflet.js" and "mapml-ml.js", respectively.  Designate this release "1.0.0".~~ Superseded by [monorepo-plan.md](monorepo-plan.md) (each implementation's bundle is `mapml.js`, in its own `dist/` folder).
- [ ] Investigate  implementing "MapML CSS Parser" that converts "MapML CSS" (transliteration of Mapbox / MapLibre styles to "MapML CSS" vocabulary) in new branch mapml-css-parser
- [ ] Convert MapML.js to a vanilla npm project - remove Grunt.js tbd
- [ ] Add animation of <map-select> via "Map CSS" in new branch animated-map-select
- [ ] Add before-after slider control and controlslist token, API in new branch layer-compare-slider
- [ ] Make default marker on OpenLayers and MapLibre === MapML.js
- [ ] Make the `static` attribute and control automatically off when in fullscreen mode
- [ ] Enable a pseudo-fullscreen mode on Apple devices
- [ ] Make the greyed-out text in the context menus for MapLibre and OpenLayers darker, === that of MapML.js
- [ ] Make the focus ring management for the map and controls equal across ports, add tests
- [ ] Make the popup location relative to feature equal across ports.  Same for autopan behaviour, if possible. Add tests.
- [ ] Make the popup dismiss X the same size and font across ports
- [ ] Make the content format and style of popup table the same across ports
- [ ] Add popup category tag to experiments, assign to Restaurants experiment for sure, possibly others
- [ ] look at making the fullscreen control the 1st one; also consider how to make all requested controls appear when the map is resized despite being initially pruned by the height budget

Functional changes to mapml.js since 0.18.1
===========================================

- see [the monorepo PR](https://github.com/Maps4HTML/MapML.js/pull/1071)