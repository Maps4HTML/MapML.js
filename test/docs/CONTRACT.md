# The test contract

What every MapML implementation must provide so that one suite can test them
all without knowing which one it is testing ([PLAN.md](PLAN.md), D2). It lives
here, in mapml-test, and nowhere else; the implementations implement it.

When a spec needs something that isn't here, add it here in the same change
that implements it in every implementation, committed as
`cross-port: contract — <what>`.

## Controls: `data-testid`

Each control's outermost element carries a `data-testid`. Specs judge a
control by whether it is **visible** (Playwright's visibility: a non-empty box,
not `visibility: hidden`), never by a particular attribute; see
`controlState` in [test/helpers/viewer.js](../test/helpers/viewer.js). How an
implementation hides a control is its own business.

| `data-testid`           | Control                                                              |
| ----------------------- | -------------------------------------------------------------------- |
| `zoom-control`          | zoom in/out                                                          |
| `zoom-in-button`        | the zoom-in button, inside `zoom-control`                            |
| `zoom-out-button`       | the zoom-out button, inside `zoom-control`                           |
| `reload-control`        | reload (back to the initial view)                                    |
| `fullscreen-control`    | fullscreen toggle                                                    |
| `search-control`        | search (opt-in: `controlslist="search"`)                             |
| `layer-control`         | layer control                                                        |
| `scale-control`         | scale bar                                                            |
| `locate-control`        | geolocation (opt-in: `controlslist="geolocation"`)                   |
| `static-control`        | static toggle (opt-in: `controlslist="static"`)                      |
| `attribution-control`   | attribution                                                          |
| `feature-index-control` | feature index overlay toggle (opt-in: `controlslist="featureindex"`) |
| `view-control`          | view toggle (opt-in: `controlslist="view"`; see "View modes")        |
| `compass-control`       | reset to north (opt-in: `controlslist="compass"`; see "View modes")  |

### Default object size

A `<mapml-viewer>` with no `width`/`height` attributes and no author CSS size
is 300×150 CSS px (`display: inline-block`, `contain: layout size`, with a
2px inset border that `frameborder="0"` removes), like `<canvas>` or
`<iframe>`. `<map is="web-map">` likewise. The control size budget below
depends on it. Fixtures that want a full-window map must therefore say so in
both dimensions (`width: 100%` as well as `height`).

| Implementation   | Conforms?                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference)                                                                                                             |
| MapML-OpenLayers | yes, since its `cross-port: web-map/mapHeightAndWidthAttributes` commit (a `<mapml-viewer>` had no border; its web-map had one) |
| MapML-MapLibre   | yes                                                                                                                             |

### Width and height

As in MapML.js (`_changeWidth`, `_changeHeight`), a `<mapml-viewer>`'s
`width` and `height` attributes size it the way an `<img>`'s do: author CSS on
the element overrides them. The `width` and `height` properties are the
element's computed size, so they can differ from the attributes. The whole
map is the element's size, not just its box: its `extent`, its controls and
its drawing. A `<map is="web-map">`'s attributes, by contrast, are its inline
style, so they override author CSS (as in MapML.js's `web-map.js`); without
them, its size is the author's CSS, followed as it changes (a map the page's
CSS sizes to the window follows the window).

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference), since its `cross-port: mapml-viewer/cssDomination` commit (the map inside the box kept the attributes' size: of a 600×600 map in a 300×300 box, only the top left quarter showed, the author's centre in its corner) and, for web-map, its `cross-port: web-map/mapHeightAndWidthAttributes` commit (a web-map without attributes wrote its first computed size into its inline style, so a full-window map stayed 720px tall when the window shrank to 300px) |
| MapML-OpenLayers | yes, since its `cross-port: mapml-viewer/cssDomination` commit (likewise, but the 600×600 map spilled out of the box onto the page)                                                                                                                                                                                                                                                                                                                                                 |
| MapML-MapLibre   | yes, since its `cross-port: mapml-viewer/cssDomination` commit (the attributes were the element's inline style, so they overrode author CSS, and the properties returned the attributes)                                                                                                                                                                                                                                                                                            |

### Control lifecycle

As in MapML.js (`_createControls`, `_toggleControls`):

- A map creates its controls once. Whether one exists depends only on the
  space available: at the default 300×150 size there is room for zoom and
  reload, but not fullscreen. `controls`, `controlslist` and layer changes
  never create or remove a control.
- `controls` and `controlslist` only show or hide controls. (MapML.js does
  it by setting `hidden` on the control element and on each of its children.
  Its layer control also sets `hidden` on the element alone while it has no
  layers, and clears it when a layer arrives even if controls are off; the
  control stays invisible because its children are still hidden. Hence
  "judge by visibility".)
- The layer control is hidden while it has no layers to list, even when
  `controls` is on.

| Implementation   | Conforms?                                                                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference)                                                                                                                                   |
| MapML-OpenLayers | yes                                                                                                                                                   |
| MapML-MapLibre   | yes, since its `cross-port: api/domApi-mapml-viewer` commit (it used to remove and re-create controls, and had no size budget or default object size) |

### Tab order

As in MapML.js, Tab from the map goes to the features (one stop; see
"Feature focus stops"), then, while the locate control shows the location's
marker (see "Locate control"), to that marker (leaflet.locatecontrol's
marker is a keyboard-focusable Leaflet marker, a `role="button"` described
by its tooltip; how the marker is exposed is the implementation's), then to
the controls, corner by corner: top left, top right, bottom left, bottom
right. A control button that can't act
(reload, with nothing to go back to) is `aria-disabled="true"`, not natively
`disabled`, so it stays a focus stop. With the controls off, the attribution
is the only control left: its toggle, named with the locale's
`btnAttribution` ("Map data attribution"), is the controls' first focus stop.

| Implementation   | Conforms?                                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference)                                                                                                        |
| MapML-OpenLayers | yes, since its `cross-port: core/popupTabNavigation` commit (a disabled reload was natively `disabled`, so Tab skipped it) |
| MapML-MapLibre   | yes, since its `cross-port: core/popupTabNavigation` commit (likewise)                                                     |

### Attribution

As in MapML.js (`AttributionButton`), the `attribution-control` is always
there, whatever `controls` and `controlslist` say. It starts collapsed: its
disclosure toggle, named with the locale's `btnAttribution`, is shown and
its contents are not. Opened, it shows, after its keyboard shortcuts button
(see "Keyboard shortcuts dialog"), the W3C Community and Business Groups
logo (`alt` the locale's `altCGLogo`, "W3C Community and Business Groups
logo") and a link to `https://www.w3.org/community/maps4html/` whose text
is the locale's `attrCG` ("Maps for HTML Community Group"), then the
implementation's own credit (MapML.js credits Leaflet), then the licenses
of the checked layers (see "Licenses and legends"), those of layers added
one after another in that order.

| Implementation   | Conforms?           |
| ---------------- | ------------------- |
| MapML-Leaflet    | yes (the reference) |
| MapML-OpenLayers | yes                 |
| MapML-MapLibre   | yes                 |
| gcds-ext-map     | no, by its maintainer's choice: it credits the GC Design System (with the Canada flag) and not the Community Group, so the tests that look for that credit fail on it |

### Fullscreen

As in MapML.js (`FullscreenButton.js`, `ContextMenu.js`), the
`fullscreen-control`'s button and the map menu's `fullscreen` item make the
viewer element itself (`<mapml-viewer>` or `<map is="web-map">`) the
fullscreen element, and take it out of fullscreen again. A viewer inside
another element's shadow root works the same way: it is the element that
matches `:fullscreen` (`document.fullscreenElement` is then the outermost
shadow host), and the button's title (the locale's `btnFullScreen`, or
`btnExitFullScreen` while fullscreen) and the item's label follow its state.

A `static` viewer isn't static while it is fullscreen, which is for using
the map. Entering fullscreen, however it is entered, removes the viewer's
`static` attribute, so the map can be moved and the `static` property, the
zoom buttons and the `static-control` say so. Leaving fullscreen (by the
button, the menu, `document.exitFullscreen()` or Escape, or by removing the
viewer from the document) puts back the state from before: `static` again if
it was, not if it wasn't, whatever was set while fullscreen. The viewer has
made the change by the time the button's title shows the new state
(`document.fullscreenElement` changes a frame earlier, before the
`fullscreenchange` event).

| Implementation   | Conforms?                                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference); not static while fullscreen since `cross-port: mapml-viewer/staticAttribute — fullscreen` |
| MapML-OpenLayers | yes; not static while fullscreen since the same commit                                                     |
| MapML-MapLibre   | yes; not static while fullscreen since the same commit                                                     |

### Zoom limits

As in MapML.js (`setMapMinAndMaxZoom`), the map's zoom range is its layers'
(the `minZoom` to `maxZoom` of the viewer's `extent.zoom`), and follows
layers as they are added and removed. The `zoom-in-button` is disabled
(natively, or `aria-disabled="true"`) while the map is at the top of that
range, and the `zoom-out-button` at the bottom, also when the range changed
without the map moving (Leaflet's zoom control updates on
`zoomlevelschange`). When a viewer's `whenLayersReady()` resolves, the map
already has its layers' zoom range, so a `zoomTo()` or `zoomToExtent()`
made then keeps to it.

| Implementation   | Conforms?                                                                                                                                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MapML-Leaflet    | yes (the reference), since its `cross-port: web-map/map` commit (each `whenReady()` polled on its own timer, so about half the time a page's `whenLayersReady()` ended before the map had the range, and `zoomToExtent()` went past the layers' zooms) |
| MapML-OpenLayers | yes                                                                                                                                                                                                                                                    |
| MapML-MapLibre   | yes, since its `cross-port: layers/featureLayer` commit (a button at a limit the layers had just set stayed enabled, though it did nothing, until the map moved)                                                                                       |

### Zoom buttons and the keyboard

As in MapML.js (Leaflet's `Control.Zoom`, `_refocusOnMap`), after a pointer
click on the `zoom-in-button` or `zoom-out-button` the arrow keys pan the map,
without the user first tabbing back to it. Specs rely on the keys working,
not on where focus is: MapML.js moves focus to the map, while MapML-OpenLayers
leaves it on the button, because its key handler is on the viewer. A button
activated from the keyboard keeps focus.

As Leaflet's map (`zoomSnap: 1`), the map ends every zoom on a whole level:
a zoom button or key (`=`, `+`, `-`) moves one level, to that level's scale,
and a wheel notch zooms in or out to a whole level in one move, so one
history entry (how many levels a notch is isn't specified: MapML.js goes up
two for a 100px notch).

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                          |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference)                                                                                                                                                                                                                                                                                |
| MapML-OpenLayers | yes, since its `cross-port: port tests — batch 7` commit (a wheel notch zoomed a third of a level)                                                                                                                                                                                                 |
| MapML-MapLibre   | yes, since its `cross-port: layers/templatedFeaturesCleanup` commit (focus stayed on the button, and the arrow keys did nothing until the map had focus again) and its `cross-port: port tests — batch 7` commit (a key zoom right after the map was focused announced the previous level's scale) |

### Layer control

As in MapML.js (`LayerControl.js`, `createLayerControlForLayer.js`):

- The `layer-control` lists each `<map-layer>` that isn't `hidden`, in a
  group named with its `label`, holding a checkbox of the same name, then
  the layer's remove button and its settings button (`aria-expanded`). The
  settings hold the layer's opacity, then its legend if it has one (see
  "Licenses and legends"), then its extents (see "Extent elements"). A
  layer that becomes `hidden` leaves the list, and returns when it is no
  longer hidden.
- A layer named by neither a `<map-title>` nor a `label` attribute has as
  its `label` its viewer's locale's `dfLayer` ("Layer"; "Couche" in a
  `lang="fr"` viewer), from the time it is ready (MapML.js `layer.js`
  `_setLocalizedDefaultLabel`).
- A layer with `<map-title>`s (inline, or in its remote document) is named
  by one of them, never by its `label`. Of several, the one whose language
  suits the viewer's best, as `Util.selectHreflang` picks an `hreflang`
  (see "Link elements"), a title in no language counting as `x-default`;
  of several in that language, the first (MapML.js `MapLayer.js`
  `setLayerTitle`, `Util.selectByLanguage`). A title's language is, as in
  HTML, its `lang` or its nearest ancestor's (`Util.languageOf`): inline,
  the layer's, the viewer's or the page's; in a remote document, its
  `<mapml->`'s, never the page's.
- Enter on the control's toggle opens it and moves focus to the first
  layer's checkbox (MapML.js does so a task later). Hovering the control
  opens it and leaves focus where it is, so the map, if it had focus,
  still pans with the arrow keys.
- The open control fits the map: a list taller than the map's height less
  the control's offset from the top and 50px is that tall, and scrolls
  (Leaflet's `Control.Layers` `expand()`). It is fitted as the control
  opens and again whenever the list's content or the map changes size while
  it is open, e.g. when a layer's settings or legend opens or closes
  (MapML.js `LayerControl` `_fitToMap`; Leaflet only fits it as it opens).
- Checking or unchecking a layer's or an extent's checkbox, with the
  keyboard too, sets the element's `checked`, and leaves focus on the
  checkbox and the layer's settings open.
- A layer's remove button (named with the locale's `lmRemoveLayer`)
  removes the `<map-layer>` from the document: its group leaves the list,
  and the map stops drawing it.
- A layer's opacity slider shows its `opacity` (1 without an `opacity`
  attribute). Moving the slider sets `opacity` (MapML.js leaves the
  attribute as it is); setting the attribute or the property moves the
  slider in place, leaving the layer's settings open (MapML.js `MapLayer.js`
  `changeOpacity`). The property ignores values outside 0 to 1. The layer
  is drawn blended at that opacity over what is under it, as CSS `opacity`
  blends.
- A layer whose content (its document's, for a `<map-layer src>`) has more
  than one `<map-link rel="style">`, `"self style"` or `"style self"` offers
  them in its settings, in a `<details>` whose summary is the locale's
  `lmStyle` ("Style"): one radio per link, in DOM order, named with the
  link's `title`, the `self style` one checked (MapML.js `layer.js`
  `getAlternateStyles`, `map-link.js` `_createSelfOrStyleLink`). A layer
  with one such link has no such choice. Choosing another sets the layer's
  `src` to that link's `href` (resolved against the document it is in), so
  the layer loads and draws that document, and its settings then offer that
  document's styles. The radios' `name`s are the implementation's (MapML.js
  gives each its own). An open control the pointer has left closes, also
  when choosing a style rebuilt it under the pointer.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference), since its `cross-port: layers/layerLegend — layer control fits the map` commit (the list was fitted to the map only as the control opened)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| MapML-OpenLayers | yes, since its `cross-port: layers/layerLabel` commit (an unnamed layer's `label` was `''`, and the layer control showed no name) and its `cross-port: layers/multipleExtents` commit (hovering the control moved focus to the first layer's checkbox) and its `cross-port: port tests — batch 11` commit (after a style was chosen with the mouse, the control stayed open over the map until the map moved: the rebuilt list had removed the radio under the pointer, so no `mouseleave` came) and its `cross-port: layers/layerLegend — layer control fits the map` commit (the list was never fitted to the map: a tall legend ran past it) |
| MapML-MapLibre   | yes, since its `cross-port: layers/layerOpacityAttribute` commit (setting `opacity` rebuilt the layer control to update the slider, which closed the layer's settings, and the slider with them, under the user) and its `cross-port: layers/multipleExtents` commit (hovering the control moved focus to the first layer's checkbox) and its `cross-port: layers/layerLegend — layer control fits the map` commit (likewise)                                                                                                                                                                                                                   |

### Locate control

As in MapML.js (`GeolocationButton.js`, leaflet.locatecontrol's defaults),
the `locate-control` is in the map's bottom-right corner, and its button
tracks the user's location (its titles and the location marker's labels:
see "Localization"):

- Pressed while not tracking, it starts: once a location arrives, the map
  fits the location's accuracy circle, at most at zoom 16 (within the map's
  zoom range), and follows the location, which has a marker.
- Pressed while the location is on the map, followed or not, it stops: the
  marker goes, and the map stays where it is.
- Pressed while the location is off the map (the map was moved away), it
  goes back to the location as when it starts, and follows it again.
- A drag or a zoom that isn't the control's own stops following; the
  marker stays, at the last known location.

Playwright's geolocation has an accuracy of 0, so specs see zoom 16.

| Implementation   | Conforms?                                                                                                                                                                                                                                                |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference)                                                                                                                                                                                                                                      |
| MapML-OpenLayers | yes, since its `cross-port: mapml-viewer/locateButton` commit (the map stayed at its zoom: the accuracy circle was read before OpenLayers had set it; a zoom didn't stop following; pressed with the last known location on the map, it went back to it) |
| MapML-MapLibre   | yes, since its `cross-port: mapml-viewer/locateButton` commit (in CBMTILE the map went to zoom 17: MapLibre's zoom 15 limit wasn't converted; a zoom didn't stop following; pressed with the last known location on the map, it went back to it)         |

## Localization

As in MapML.js (`_setLocale`, `GlobalM.js`), a viewer's chrome is in its
locale, which follows its language as CSS `:lang()` sees it (its own `lang`,
or else its nearest ancestor's). Only English and French are built in, an
exception made so the implementations can be used in Canada as they are;
every other language is what a browser that implemented MapML would supply
from its own settings, and mapml-extension stands in for that with a
`<map-options>`. So:

- `:lang(fr)`: `M.options.localeFr`; `:lang(en)`: `M.options.localeEn`.
  These are the whole mapml-extension message catalogues (`_locales/fr`,
  `_locales/en`), flattened to `{ key: message }` (without `extName` and
  `extDescription`), taken from mapml-extension when the implementation is
  built (MapML.js `load-locales.js`), never from a copy of its own. A spec
  compares them with mapml-test's mapml-extension, so the implementations
  and mapml-test pin the same mapml-extension commit.
- Any other language (e.g. `lang="uk"`, `lang="ja"`, or
  `lang="browser-language"`): `M.options.locale`. It is a copy of
  `M.options.localeEn`, whatever the browser's language
  (`navigator.language` is not read), unless a `<map-options>` in `<head>`,
  present before the viewers connect, has JSON with a `locale` (e.g.
  mapml-extension's `_locales/uk`, flattened). That locale is laid over
  English: its messages replace English's, and a key it lacks keeps its
  English message (so a page's locale written before a key was added shows
  English there, not `undefined`). An implementation builds in no other
  language.

Where the strings appear (keys in parentheses):

- the `title` of the `zoom-in-button` (`btnZoomIn`), the `zoom-out-button`
  (`btnZoomOut`), the button in `reload-control` (`cmReload`) and the one in
  `fullscreen-control` (see "Fullscreen");
- the map menu's items (see "Context menus"): `back` (`cmBack`), `forward`
  (`cmForward`), `reload` (`cmReload`), `fullscreen`, `copy`
  (`cmCopyCoords`), `paste` (`cmPasteLayer`), `toggle-controls`
  (`cmToggleControls`), `toggle-debug` (`cmToggleDebug`), `view-source`
  (`cmViewSource`); the copy submenu's `copy-map` (`cmCopyMapML`),
  `copy-extent` (`cmCopyExtent`), `copy-location` (`cmCopyLocation`); the
  layer menu's `zoom-to-layer` (`lmZoomToLayer`), `copy-layer`
  (`lmCopyLayer`); the extent menu's `zoom-to-extent` (`lmZoomToExtent`),
  `copy-extent` (`lmCopyExtent`);
- the `layer-control`'s toggle, named and titled `btnLayers` ("Layers");
- in the `layer-control`, the `title`s of a layer's remove and settings
  buttons (`lmRemoveLayer`, `lmLayerSettings`) and of an extent's
  (`lmRemoveExtent`, `lmExtentSettings`), the opacity sliders' names
  (`lcOpacity`), the default names of layers and extents (`dfLayer`,
  `dfExtent`), the name of the group of a layer's extents (`lcSublayers`),
  and, for a layer with alternate styles (`<map-link
rel="style">`), the text over their choices (`lmStyle`);
- the search control (see "Search control");
- the `locate-control`'s button `title`: `btnLocTrackOff` while not
  tracking, `btnLocTrackOn` while following the user's location (the map
  centred on it), `btnLocTrackLastKnown` once the map has been moved away.
  While following, the location marker has a visible tooltip whose text is
  `btnMyLocTrackOn`; once moved away, hovering the marker shows
  `btnMyLastKnownLocTrackOn`, as a tooltip or as the marker's `title`;
- the attribution toggle's name and `title` (`btnAttribution`), the
  Community Group logo's `alt` (`altCGLogo`) and link (`attrCG`, see
  "Attribution") and the
  keyboard shortcuts dialog (see "Keyboard shortcuts dialog");
- a feature popup's navigation bar, "Zoom to here" and close button (see
  "Feature popups");
- the scale bar's description (see "Scale bar");
- MapML.js only: the name of the map's container (`dfMap`, "Interactive
  map").

No string of a viewer's chrome (in its shadow root: text, `title`,
`aria-label`, `placeholder`, `alt`) is a message of `M.options.localeEn`
that the viewer's locale translates differently: a French or Ukrainian map
says nothing in English that its locale has a word for. Shortcut key names
(`Alt+Left Arrow`, `shift`) are not messages, and stay in English, as in
MapML.js. The messages added for this (`btnLayers`, `lcSublayers`,
`btnClosePopup`, `btnClose`, `altCGLogo`, `attrCG`, `dfMap` and the `scale*`
words) and the corrected French `kbdFocusMap` ("Centrer la carte") are in
[Maps4HTML/mapml-extension](https://github.com/Maps4HTML/mapml-extension)
since Maps4HTML/mapml-extension#87: the implementations and mapml-test depend
on a commit of it (by its hash: MapML.js's and mapml-test's `allow-git=root`
refuses a branch name).

What GeoJSON is made into is content, not chrome, and is in
`M.options.locale` whatever the viewer's locale, as in MapML.js
(`Util.geojson2mapml`): the headings (`popupPropName`, `popupPropValue`) of
the property table of a GeoJSON query response (see "Queries") or of a
feature from `geojson2mapml()`, the viewer's or `M`'s.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference), since its `cross-port: mapml-viewer/localization — no English` commit (the reload button was named "Reload" in every locale) and its `cross-port: mapml-viewer/localization — chrome messages` commit (the layer control's toggle, the group of a layer's extents, the popup's and the shortcuts dialog's close buttons, the logo's `alt`, the scale bar's description and the map container's name were English in every locale) and its `cross-port: mapml-viewer/localization — English fallback` commit (the Community Group link's text was English in every locale; a `<map-options>` locale without a key showed `undefined` for it)                                                                                                                                                                                                                                                                                                                                                                                         |
| MapML-OpenLayers | yes, since its `cross-port: mapml-viewer/localization` commit (see "Keyboard shortcuts dialog") and its `cross-port: mapml-viewer/localization — chrome messages` commit (likewise, bar the map's name: its container has none) and its `cross-port: mapml-viewer/localization — English fallback` commit (the Community Group link's text was English in every locale; a `<map-options>` locale without a key showed `undefined` for it)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| MapML-MapLibre   | yes, since its `cross-port: mapml-viewer/localization` commit (the location marker's tooltip never showed: MapLibre 6's `geolocate` event has no `coords`) and its `cross-port: mapml-viewer/localization — no English` commit (the map was named "Map", MapLibre's default; `localeEn`/`localeFr` held only the keys it reads; it built in `ja`, `sv` and `uk` too, matched by `:lang()`, and took `M.options.locale` from `navigator.language`) and its `cross-port: mapml-viewer/localization — chrome messages` commit (likewise; the popup's close button was MapLibre's default, "Close popup") and its `cross-port: mapml-viewer/localization — English fallback` commit (the Community Group link's text was English in every locale; a `<map-options>` locale without a key showed `undefined` for it) and its `cross-port: mapml-viewer/localization — GeoJSON tables` commit (the headings of a GeoJSON query response's property table, and of one from the viewer's `geojson2mapml()`, were in the viewer's locale, not `M.options.locale`) |

## Captions: `<map-caption>`

As in MapML.js (`map-caption.js`, the viewer's `mapCaptionObserver`), a
viewer's `<map-caption>` names the map: its text is the viewer's
`aria-label`, unless the author gave one, which is never replaced nor
removed. The caption is one of the viewer's own (child) `<map-caption>`s:
the first or, of several in different languages, the one whose language
suits the map's best, chosen as a layer's `<map-title>` is (see "Layer
control"; MapML.js `Util.mapCaption`). Editing its text renames the map;
editing another caption doesn't. Removing it removes the `aria-label`, even
if other captions are left; removing another doesn't. A caption added later
doesn't rename the map, even one whose language would have been chosen.

## Context menus: `data-id`

Each menu item is a `<button>` with a `data-id`. The menus keep MapML.js's
class names: `.mapml-contextmenu` (map), `.mapml-layer-menu` (layer),
`.mapml-extent-menu` (extent), and `#mapml-copy-submenu`.

- **Map menu:** `back`, `forward`, `reload`, `fullscreen`, `copy` (opens the
  submenu), `paste`, `toggle-controls`, `toggle-debug`, `view-source`.
- **Copy submenu:** `copy-map`, `copy-extent`, `copy-location`.
- **Layer menu:** `zoom-to-layer`, `copy-layer`.
- **Extent menu:** `zoom-to-extent`, `copy-extent`.

An item's text is MapML.js's: the locale's label, then its shortcut in
parentheses, as `Label (<kbd>K</kbd>)` (so its text reads `Back (Alt+Left
Arrow)`); Copy adds an empty `<span>` after it, which carries the disclosure
arrow, and the copy submenu's items are the bare label. The fullscreen item
reads the locale's `btnExitFullScreen` while its viewer is fullscreen, and
`btnFullScreen` otherwise. The menus look as MapML.js's do (its
`.mapml-contextmenu` rules in `mapml.css`), and a menu opened near an edge
of the map is moved to fit inside it.

What the map menu's items do is MapML.js's (`ContextMenu.js`,
`Util._pasteLayer`):

- **Toggle Controls** switches `controls` both ways (as does `T` while the
  menu is open). As in MapML.js (`_toggleControls`), the item is disabled on
  a map that had no `controls` when it was created, or when its
  `controlslist` last changed; switching `controls` leaves it as it is.
- **Copy Map** copies the viewer's markup, as `outerHTML` gives it but without
  anything the implementation put in the viewer's light DOM for itself
  (MapML.js strips web-map's `<div class="mapml-web-map">` and its `<style>`s).
  The viewer element carries `role="application"`, as in MapML.js, and its
  `lat` and `lon` are only rewritten when the map moves.
- **Copy Extent** copies a `<map-meta name="extent">` in the coordinate
  system named by `M.options.defaultExtCoor` (`pcrs` by default: corners
  rounded to the metre; `gcrs`: the extent's longitudes and latitudes as
  `viewer.extent` gives them).
- **Copy Location** copies MapML.js's `<map-feature>` snippet for the point
  where the menu was opened (the map centre when it was opened from the
  keyboard), in the coordinate system named by `M.options.defaultLocCoor`
  (`gcrs` by default, to six decimals; `tilematrix` puts the tile's column
  and row in the properties and keeps the point in `gcrs`). Both options are
  read each time the map menu opens, so a page can change them at any time.
- **Paste** appends what is on the clipboard: a `<map-layer>` as it is, a
  `<map-feature>` in a "Pasted Layer" in the map's projection, GeoJSON
  through `geojson2mapml`, and a URL as GeoJSON (by its content type,
  `application/json` or `application/geo+json` with or without parameters
  such as `charset`, or its extension) or else as a `<map-layer src>`.
  Anything else is ignored, and so is a URL that isn't http(s) (e.g.
  `javascript:`). What is pasted is never run: a URL becomes the layer's
  `src` as it is, and GeoJSON's text (e.g. a Feature's `id`, which becomes
  its `<map-featurecaption>`) stays text. Ctrl+V while the map has focus
  pastes the same way (MapML.js: the viewer's `keydown` listener). A URL
  taken for a MapML document is added as a layer even if it isn't one; that
  layer fails to load and is removed again.
- **View Map Source** opens, in a new window, the viewer's markup as it was
  when it connected, as text.

The map menu's keys are MapML.js's: Shift+F10 and the ContextMenu key open
it on its first enabled item, and close it again; Tab and ArrowDown
(Shift+Tab and ArrowUp) move to the next (previous) enabled item, wrapping,
without scrolling the page. While the map has focus, with the menu closed,
Alt+Left Arrow, Alt+Right Arrow and Ctrl+R are Back, Forward and Reload
(the map's, not the page's).

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference), since its `cross-port: mapml-viewer/mapml-viewer — JSON content type with a charset` commit (a GeoJSON URL served as `application/json; charset=utf-8`, without a `.json` extension, was taken for MapML and nothing was pasted)                                                                                                                                                                                                                                                                                                                                                                      |
| MapML-OpenLayers | yes, since its `cross-port: core/fullscreenControl` commit (it wrote `<span>Label</span><kbd>K</kbd>`, as a key-cap chip); the map menu's actions since its `cross-port: core/mapContextMenu` commit (Toggle Controls was disabled while controls were off, Copy Map kept web-map's internals, its own `tabindex` and a round-tripped `lat`, and the copy coordinate systems were read only once); Ctrl+V since its `cross-port: mapml-viewer/mapml-viewer` commit (it did nothing); a GeoJSON URL with a `charset` since its `cross-port: mapml-viewer/mapml-viewer — JSON content type with a charset` commit (likewise) |
| MapML-MapLibre   | yes, since its `cross-port: core/fullscreenControl` commit (likewise); the map menu's actions since its `cross-port: core/mapContextMenu` commit (Copy Map kept web-map's shadow host div and lacked `role="application"`, Copy Location fell back to `gcrs` outside OSMTILE, and the menu overhung a web-map's bottom edge); Ctrl+V since its `cross-port: mapml-viewer/mapml-viewer` commit (it did nothing)                                                                                                                                                                                                             |

## Touch

As in MapML.js, on a touch screen:

- A tap on the closed layer control opens it, and does nothing else: the
  tap's emulated click doesn't land on what took the toggle's place (the
  layer settings button). A touch on the map outside it closes it.
- A long press is a right-click: on the map it opens the map menu, on a
  layer in the open layer control the layer menu. A long press anywhere
  else in the layer control opens no menu, so on the closed control it only
  opens the control. A touch that moves (a pan) opens nothing.
- A tap on the map menu's Copy opens the copy submenu (MapML.js only ever
  shows it there, so the tap's emulated mouseover, which opens it first,
  can't make the click close it again).

Headless Chromium recognizes no long press, so specs make one as Chrome on
a touch screen does: a real touchstart, the hold, a `contextmenu` (a
PointerEvent with `pointerType: 'touch'`) on the element under the finger,
and a touchend whose tap is swallowed. Chrome starts no long press when
touchstart is cancelled, so an implementation mustn't cancel it on the map
or the layer control (or must detect long presses itself, as MapML-MapLibre
does on its canvas).

Mobile Safari fires no `contextmenu` on a long press, so there an
implementation must recognize one itself (MapML.js has Leaflet's TapHold),
on the map and on the layer control, and lifting the finger must not also
click the map. core/touchDeviceMobileSafari.test.js runs in WebKit as an
iPhone (`test/helpers/mobileSafari.js`), making the touches in the page,
since Playwright has none to hold in WebKit.

| Implementation   | Conforms?                                                                                                                                                                                                                                           |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference), and in mobile Safari on the layer control since TapHold has its touchstart too (the control stopped it, so a long press on a layer opened nothing) |
| MapML-OpenLayers | yes, since its `cross-port: core/touchDevice` commit (a long press on the closed layer control opened the map menu, which listened on the whole viewport, controls included; a tap on Copy opened the submenu on mouseenter and closed it on click), and in mobile Safari since it ported TapHold (a long press opened nothing) |
| MapML-MapLibre   | yes, and in mobile Safari on the layer control since it ported TapHold there (a long press on a layer opened nothing)                                                                                                                              |

## Movement announcements: `.mapml-screen-reader-output`

With `M.options.announceMovement` on (`<map-options>{"announceMovement":true}</map-options>`
in the `<head>` before the implementation loads), each viewer has a live region,
`<output class="mapml-screen-reader-output" role="status" aria-live="polite"
aria-atomic="true">`, in its shadow root, whose text is MapML.js's
`AnnounceMovement` wording (`zoom level N`, the min/max zoom prefixes, and the
`am*Bound`/`amZoomedOut` messages). Specs find it by that class, excluding the
feature-index overlay's `<output>`, which shares it
(`output.mapml-screen-reader-output:not(.mapml-feature-index)`). As in MapML.js,
when a move leaves the layers' bounds the map goes back, and the live region
gives the bound message first and then, once the map is back, `zoom level N`.

## Scale bar: `.mapml-screen-reader-output-scale`

The `scale-control` is MapML.js's `ScaleBar`, Leaflet's `Control.Scale`
with a `maxWidth` of 100 px, and every implementation measures and rounds
it the same way, so it reads the same everywhere:

- The distance is the great circle between the map's points at its left
  edge and 100 CSS px in from it, both at half the map's height, on a
  sphere of radius 6371000 m (Leaflet's `CRS.Earth.distance`, which MapML.js
  uses in every projection). Where it is measured matters in a conic
  projection such as CBMTILE, where the scale varies across the view: at
  zoom 0 on `mapml-viewer/mapml-viewer.html`, the left edge gives 2000 km
  where the centre gives 3000 km.
- The bar's distance is that distance rounded down to 1, 2, 3 or 5 times a
  power of ten, and the bar is that fraction of 100 px, to a whole pixel.
  Metric: metres below 1000 m (`500 m`), else kilometres (`2000 km`).
  Imperial: feet up to a mile (`500 ft`), else miles (`300 mi`).
- `M.options.announceScale` picks the units: `"metric"`, `"imperial"`, or
  `{ metric, imperial }` (the default, `{ metric: true, imperial: false }`);
  metric unless `metric` is `false`.

The control is a tab stop (`tabindex="0"`), and its `aria-label` spells the
bar out: its length on screen, at 96 px to the inch times
`devicePixelRatio`, to a tenth, then the locale's `scaleCentimetersTo` or
`scaleInchesTo`, then the distance with its unit in the locale's words
(`scaleMeters`, `scaleKilometers`, `scaleFeet`, `scaleMiles`), one space
between each: `1.8 centimeters to 2000 kilometers`, `0.6 inches to 300
miles`; `1.8 centimètres pour 2000 kilomètres` in French. The viewer's
shadow root has a live region, `<output
class="mapml-screen-reader-output-scale" role="status" aria-live="polite"
aria-atomic="true">`, with the same text. Both are updated when a move
ends. When the map gains focus, the live region is emptied and then (about
100 ms later) given the text again, so a screen reader reads it out even
though it hasn't changed.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                    |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference)                                                                                                                                                                                                                                                                          |
| MapML-OpenLayers | yes, since its `cross-port: mapml-viewer/mapml-viewerScale` commit (`ol/control/ScaleLine` measured at the view centre and rounded to 1, 2 or 5 times a power of ten, at least 64 px long: there it read `3.5 centimeters to 5000 kilometers`, and in imperial, feet and miles differed too) |
| MapML-MapLibre   | yes, since its `cross-port: mapml-viewer/mapml-viewerScale` commit (MapLibre's `ScaleControl` measured 100 px centred on the map: there it read `2.1 centimeters to 3000 kilometers`; and `announceScale` was ignored, always metric)                                                        |

## Feature index overlay: `.mapml-feature-index-box`, `output.mapml-feature-index`

With `M.options.featureIndexOverlayOption` on
(`<map-options>{"featureIndexOverlayOption":true}</map-options>` in the
`<head>` before the implementation loads), each viewer has, in its shadow
root, a reticle `<div class="mapml-feature-index-box">` and a live region
`<output class="mapml-feature-index">` listing the features under it. As in
MapML.js, both show only while the map itself has focus (not a control,
feature or popup inside it): the reticle is visible, and the output loses
the class `mapml-screen-reader-output`, which visually hides it the rest of
the time. Specs judge the reticle by visibility and the output by that class.
A `static` map is no different: `static` stops the map moving, not what
happens when it is focused.
Like MapML.js, implementations return focus to the map after fullscreen,
reload, starting or stopping geolocation, following a link to a place, and
closing the context menu.

The output's `<span class="mapml-feature-index-content">` holds the results
as MapML.js builds them: one `<span>` per row, reading `<kbd>N</kbd> label`,
for the features whose PCRS box overlaps the reticle, nearest the map centre
first. Keys `1` to `7` number a page of features; a `9 More results` row
follows when there are more, and later pages end with `8 Previous results`
(and `9 More results` if another page follows). With no features under the
reticle it holds a single `<span>` with the locale's `fIndexNoFeatures`
("No features found"). The rows follow every move of the map, one made by
script (`zoomTo()`) too. While the map or a feature popup in it has focus,
`1` to `7` activate that row's feature (open its popup, else focus it,
closing any popup that is open), and `8` and `9` page back and forward.
Like MapML.js, Tab leaves focus on the map itself, and the keys work from
there; so does a mouse press on the map, so they work after a drag.

| Implementation   | Conforms?                                                                                                                                                             |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference), since its `cross-port: port tests — batch 1` commit (the key of a feature without a popup focused it and left the open popup open, until Escape) |
| MapML-OpenLayers | yes                                                                                                                                                                   |
| MapML-MapLibre   | yes                                                                                                                                                                   |

### The feature index control

A way to switch the overlay on from the map, which MapML-MapLibre added and
MapML-OpenLayers and MapML.js took from it. It works the same on
`<mapml-viewer>` and `<map is="web-map">`.

- `controlslist="featureindex"` shows the `feature-index-control` in the top
  right, below the `static-control`. It holds a `<button>` named and
  `aria-label`led with the locale's `btnFeatureIndex` ("Feature index"),
  whose `aria-pressed` says whether the overlay is on. Its icon says so
  too, as the static control's lock does: a megaphone while the overlay is
  on, crossed out while it is off. Clicking it toggles the overlay and
  returns focus to the map.
- The viewer's boolean `featureindex` attribute turns the overlay on, at
  load or later, and its `featureIndex` property reads and sets it. Setting
  the property to false removes the attribute; the button never adds it.
- When `M.options.featureIndexOverlayOption` is on, that wins: the overlay
  is on, `featureIndex` stays true, and the button is pressed and
  `aria-disabled="true"`, but not natively `disabled`: it stays focusable,
  and a click on it does nothing, and doesn't focus the map (a natively
  disabled button gets no mouse events, so the click would focus the map
  around it). Its icon is the one for the forced state (the megaphone), drawn
  as the implementation draws its other disabled buttons, the reload button
  at load: MapML.js (mapml.css) in `#bbb` on a `#f4f4f4` background, with a
  `not-allowed` cursor; gcds-ext-map in its design system's disabled colours
  (`--gcds-disabled-text` on `--gcds-bg-light`). MapML-OpenLayers and
  MapML-MapLibre drew their disabled reload button on white until they took
  MapML.js's `#f4f4f4` (with gcds-ext-map's feature index control).

## Queries: `<map-link rel="query">`

As in MapML.js (`QueryHandler`, `MapLayer.getQueryTemplates`), a click on
the map (or Space or Enter, see "Query crosshair") queries the top queryable
layer: the last `<map-layer>` in DOM order that is `queryable()` (checked,
not `hidden`, with a checked `<map-extent>` holding a `<map-link
rel="query">` that isn't disabled), whether or not the click is where its
links are. The layers below it are not queried.

- Each query link in a checked `<map-extent>` of that layer whose `extent`
  contains the clicked location, at a zoom within its `zoom`, is fetched;
  the links of an unchecked or removed extent are not. Where the links are
  in view doesn't matter: a click outside every link's `extent` fetches
  nothing and opens no popup. A click where the projection maps no place
  (e.g. above CBMTILE's pole, in the wedge its cone leaves unmapped) has no
  location; where each implementation takes it to be differs, so specs
  don't click there. A `tref` that names no variables is fetched as
  written.
- As in MapML.js (`QueryHandler`), a query link's `<map-input>`s are filled
  with where the map was clicked: `type="width"` and `type="height"` with
  the map's size; the `units="map"` `axis="i"` and `axis="j"` inputs and
  the positioned (`position`, no `rel`) easting and northing inputs with a
  box the map's size and resolution, in pcrs, in which (i, j) is the click
  (MapML.js centres the box on the click; the view and the click's pixel
  will do as well); unpositioned location inputs with the click's location
  (`axis="longitude"`/`"latitude"` in degrees, `easting`/`northing` in
  pcrs); `type="zoom"` with the map's zoom; and the tile holding the click,
  at that zoom: `axis="column"`/`"row"` its tile matrix column and row,
  `units="tile"` `axis="i"`/`"j"` the click's pixel in it, from its top
  left, and positioned inputs with `rel="tile"` its corners, in pcrs. As
  for every location input, positioned `axis="longitude"`/`"latitude"`
  inputs get the edges of the gcrs box covering the map's or the tile's
  box (see "Location inputs").
- A link whose request fails (an HTTP error, or no response) adds no
  result; the others' still show (MapML.js `Promise.allSettled`). When no
  link adds a result, no popup opens.
- The results are shown in one popup (see "Feature popups"), in the links'
  DOM order, whatever order the responses arrive in: a `text/mapml`
  response gives one result per `<map-feature>`; a GeoJSON response
  (`application/geo+json`, `application/json`, or the non-standard
  `application/geojson`) one result per feature, as `geojson2mapml()`
  converts it (its properties a table), an empty FeatureCollection none;
  any other response (`text/html`, `text/plain`, JSON that isn't GeoJSON,
  ...) one result, the document, read as HTML. The popup shows one result
  at a time, its
  `.mapml-feature-count` reading `{n}/{total}`, and Previous and Next
  Feature page through them, stopping at the first and last (MapML.js
  `MapExtentLayer._previousFeature`/`_nextFeature`), and keep focus, so
  Enter pages on; at the first and last they stay enabled and do nothing.
  The popup focuses its `.mapml-popup-content` when it opens, whether a
  click or a key made the query.
- A response may come from anyone: its content is shown only in the popup's
  sandboxed `<iframe>`, and never runs script, there or in the page (not
  its `<script>`s, nor an `<img onerror>`). MapML.js and MapML-OpenLayers,
  which graft the result shown into its `<map-link>`'s shadow root, keep its
  `<map-properties>` content in a `<template>` there.
- While the popup is open, the map draws the result it shows, and no other
  (MapML.js `MapFeatureLayer.showPaginationFeature`), until the popup
  closes; a result without geometry as a marker at its point. How they are
  styled is the implementation's.
- As in MapML.js (`<map-feature>._getFallbackCS`), a result's geometry is
  read in the `cs` of its `<map-geometry>`, else of its response's
  `<map-meta>`, else of its link's `<map-extent>` or `<map-layer>`'s
  `<map-meta>`, else in `gcrs`; `tcrs` and `tilematrix` at its `zoom`
  attribute, else its response's zoom `<map-meta>`'s `value`, else its
  `max` (MapML.js `<map-feature>` `get zoom()`). A GeoJSON result is in
  `gcrs`, unless its response has a `crs` member or coordinates past
  CRS:84's range, when it is in the map's `pcrs` (whatever CRS the `crs` member names). A result
  without geometry (a GeoJSON null geometry, a `<map-feature>` without
  `<map-geometry>`, any other response) is a point where the map was
  clicked, so its extent is a tile centred there (see "`<map-feature>`").
  Its "Zoom to here" goes where its
  `<map-feature>`'s `zoomTo()` would (see "`<map-feature>`"), taking its
  `min` and `max` from its attributes, else from its response's zoom
  `<map-meta>`, else from its link's zoom range.
- Whether, and how far, opening the popup pans the map to show it is the
  implementation's (MapML.js often doesn't, MapML-OpenLayers and
  MapML-MapLibre pan differently), so a spec that queries a place again
  after a popup has opened goes back there first. So is where the popup
  sits about its point (MapML-MapLibre puts it below the point when there
  is no room above), so a spec that clicks the map with a popup open moves
  the map until the popup is off it.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference), since its `cross-port: port tests — batch 4` commit (one link's failed request discarded every link's results, and an `<img onerror>` in a response ran in the page)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| MapML-OpenLayers | yes, since its `cross-port: layers/queryLink` commit (Previous Feature on the first result went to the last, and Next Feature on the last to the first; and the pointer over the popup showed the caption tooltip of a result beneath it, which stayed on the map once the popup had closed) and its `cross-port: port tests — batch 4` commit (paging moved focus from Previous or Next Feature to the popup's content, and an `<img onerror>` in a response ran in the page)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| MapML-MapLibre   | yes, since its `cross-port: layers/multipleHeterogeneousQueryExtents` commit (it queried the query links of every checked layer) and its `cross-port: layers/multipleQueryExtents` commit (it fetched the links in view rather than those whose `extent` contains the click) and its `cross-port: layers/queryFeatureCSFallback` commit (a `tref` naming no variables wasn't fetched, a result whose response has no `cs` was read in `gcrs` rather than its layer's, and a result's "Zoom to here" kept the map's zoom) and its `cross-port: layers/queryGeoJSON` commit (a lone point result, or one without geometry, had the point's empty extent rather than a tile, so its "Zoom to here" kept the map's zoom, and a response neither MapML, GeoJSON nor HTML showed as escaped text outside the sandboxed `<iframe>`) and its `cross-port: layers/queryLink` commit (a result in `tcrs` or `tilematrix` was read in its response's `cs`, so it was drawn, and "Zoom to here" went, somewhere else, and a result without geometry wasn't drawn) |

## Query crosshair: `.mapml-crosshair`

As in MapML.js (`Crosshair.js`), each viewer has, in its shadow root, a
`<div class="mapml-crosshair">` at the centre of the map, marking where Space
or Enter queries. Specs judge it by visibility. It is visible while both of
these hold:

- the map itself has keyboard focus: it gained focus other than by a mouse
  press on it (by Tab, or by a script, e.g. a feature's `blur()`), or a key
  was last pressed or released with focus on it, other than Shift+Tab
  leaving it; and no mouse button has been pressed on the map and no popup
  has opened since. Focus leaving the viewer hides it;
- one of its layers is `queryable()`: checked, not `hidden`, with a checked
  `<map-extent>` holding a `<map-link rel="query">` that isn't disabled.

As in MapML.js (`QueryHandler._queryTopLayerAtMapCenter`), Space or Enter
while the map itself has focus queries the map where the crosshair is, at
its centre, as a click there would (see "Feature popups"). Space while the
map itself has focus never scrolls the page, whether or not there is a
queryable layer (MapML.js: the viewer's `keydown` listener). The Enter that
closes a popup doesn't query too. Once a
query's popup has closed, its result is no longer a focus stop (see "Feature
focus stops"): Tab from the map goes where it went before the query.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference), since its `cross-port: contract — crosshair shows when the map gains focus` commit (it waited for a key, so focus returned to the map by a script didn't show it)                                                                                                                                                                                                                                                                                                                                                                    |
| MapML-OpenLayers | yes, since its `cross-port: core/reticle` commit (it had none) and its `cross-port: contract — crosshair shows when the map gains focus` commit (likewise); Space and Enter query since its `cross-port: core/reticle — keyboard query` commit (they were only heard on the OL viewport, while Tab leaves focus on the viewer, and Space scrolled the page), and a closed query popup's result leaves no focus stop since its `cross-port: core/reticle — query result focus stop` commit (Tab from the map went to the result's stop, or out of the map) |
| MapML-MapLibre   | yes, Space without a queryable layer since its `cross-port: mapml-viewer/mapml-viewer` commit (it scrolled the page)                                                                                                                                                                                                                                                                                                                                                                                                                                      |

## Map focus ring

As in MapML.js, the map draws a focus ring at its edge while the map itself
has focus (not a feature, control or popup in it, nor anything outside the
viewer), except after a mouse press on the map: then not until a key is next
pressed. So Tab into the map rings it, and so does focus a script returns to
it (e.g. a feature's `blur()`); a mouse press on the map takes the ring
away, or doesn't show it, until a key is pressed, even Shift. MapML.js draws
two rings that between them make that rule: the browser's `:focus-visible`
outline on Leaflet's container, which Leaflet hides after a mouse press on
the map until a key is pressed (`DomUtil.preventOutline`), and its
`.mapml-outline` (`Crosshair.js`), after a key event on the map. The ring's
colour and width are each implementation's own: specs judge it by the pixels
along the map's edges.

| Implementation   | Conforms?                                                                                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MapML-Leaflet    | yes (the reference)                                                                                                                                                                                    |
| MapML-OpenLayers | yes, since its `cross-port: port tests — batch 3` commit (the ring stayed while a feature or control in the map had focus, showed after a mouse press on the map, and a `<map is="web-map">` had none) |
| MapML-MapLibre   | yes, since its `cross-port: port tests — batch 3` commit (the ring showed after a mouse press on the map)                                                                                              |

## Feature popups: `.mapml-popup-content`

A feature's popup (its `<map-properties>`, opened by clicking the feature, by
Enter or Space on it, or by its feature index number key) has, in the viewer's shadow
root, a visible `.mapml-popup-content` element holding that content, and
only that: the feature's caption is its stop's name and its tooltip, not a
heading in the popup. A map shows at most one: opening another closes the
first. A closed popup's content may stay in the DOM, so specs count only
visible ones (`locator('.mapml-popup-content').filter({ visible: true })`). A
`<map-link rel="query">` response opens the same popup, with the features'
properties in a sandboxed `<iframe>` inside `.mapml-popup-content` (read
them with `locator('iframe').contentFrame()`). As in
MapML.js, focus moving from the map into a popup hides the feature index
reticle but leaves the results list shown. A click in a popup, or on a
control, is not a click on the map: a click on the map right after it is a
click of its own, not the second click of a double-click.

The popup is a `role="dialog"` element holding, after the content (not
inside `.mapml-popup-content`), a "Zoom to here" link (the locale's
`popupZoom`), centred on a line of its own (MapML.js `mapml.css`), and
MapML.js's navigation bar, one row of
buttons titled with the locale's `kbdFocusMap`, `kbdPrevFeature` and (after
the count, a `.mapml-feature-count` reading `1/1` in a feature's popup)
`kbdNextFeature` and `kbdFocusControls`; then a close button named with the
locale's `btnClosePopup` ("Close popup"). Opened from the keyboard, it closes the feature's tooltip, which
stays closed while the popup is open, and it focuses
`.mapml-popup-content`, and Tab goes through the
content's links, "Zoom to here", the four buttons and the close button, in
that order. As in MapML.js (`MapLayer._attachSkipButtons`):

- Escape, Enter on the close button, Tab from the close button, and
  Shift+Tab from the content or its first link close the popup and return
  focus to its feature's stop, which shows its tooltip, whether the popup
  was opened from the keyboard or by the pointer. For a query popup, or
  while the feature index overlay is on, focus goes to the map instead, and
  Tab from the close button only closes the popup.
- "Zoom to here" closes it, calls its feature's `zoomTo()` and focuses the
  map (the viewer, not a stop). The popup stays open while the map moves,
  also when the feature is in a `<map-link rel="features">` response, which
  is fetched again, replacing the feature, each time the map moves (as when
  opening the popup pans the map to show it). "Zoom to here" then goes where
  the feature's `zoomTo()` went when the popup opened (where MapML.js's
  link's `href` says).
- Focus Map closes it and focuses the map (the viewer, not a stop).
- Previous and Next Feature close it and focus the previous or next feature
  stop, stopping at the first and last (no wrap). In a query popup they page
  through its features instead.
- Focus Controls closes it and focuses the controls' first focus stop (see
  "Tab order" under "Controls"): zoom in, or with the controls off, the
  attribution's toggle, whether it is expanded or not.

Unchecking or removing a feature's `<map-layer>` closes the feature's popup
(Leaflet closes the popup of a layer it removes from the map), and so does
unchecking or removing the `<map-layer>` a query popup's results are from.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MapML-Leaflet    | yes (the reference), since its `cross-port: core/popupTabNavigation` commit (Focus Controls focused the first visible `<a>` among the controls: with the controls off, a link in the expanded attribution, or, collapsed, nothing, losing focus to the page) and its `cross-port: port tests — batch 4` commit (removing the `<map-layer>` a query popup's results were from left the popup open) and its `cross-port: port tests — quarantined bugs` commit (it closed a popup whose `<map-link rel="features">` was fetched again, as Leaflet closes the popup of a layer it removes, and "Zoom to here" then called the replaced feature's `zoomTo()`)                                                                                                                                                                                                                                        |
| MapML-OpenLayers | yes, since its `cross-port: core/popupTabNavigation` commit (its close button came first in the popup, only Escape left it, and Focus Controls, with the controls off, skipped the attribution's toggle) and its `cross-port: features/mapFeature` commit (a click on the map within 250 ms of a click in a popup or on a control was a double-click, which zoomed in) and its `cross-port: contract — Zoom to here` commit ("Zoom to here" left focus on the page, and did nothing once a move had fetched its feature again); it closes a feature's popup with its layer since its `cross-port: port tests — batch 1` commit (the popup stayed open once its layer was unchecked or removed)                                                                                                                                                                                                   |
| MapML-MapLibre   | yes, since its `cross-port: core/popupTabNavigation` commit (Previous and Next Feature did nothing in a feature's popup, and Focus Controls, with the controls off, left focus on the map) and its `cross-port: features/mapFeature` commit (the popup began with an `<h3>` of the feature's caption, and "Zoom to here" went to the feature's native zoom instead of calling its `zoomTo()`) and its `cross-port: contract — Zoom to here` commit (`.mapml-popup-content` also held the link and navigation bar, the link was left-aligned, and it did nothing once a move had fetched its feature again) and its `cross-port: layers/multipleHeterogeneousQueryExtents` commit (paging a query popup left its close button named "×"); it returns focus to the feature's stop on Escape in a popup the pointer opened since its `cross-port: port tests — batch 1` commit (it focused the map) |

## Keyboard shortcuts dialog: `dialog.shortcuts-dialog`

As in MapML.js (`AttributionButton`), the expanded `attribution-control`
begins with a `<button>` named with the locale's `kbdShortcuts` ("Keyboard
shortcuts"), the next focus stop after the control's disclosure toggle. It
opens, as a modal (`showModal()`), a `<dialog class="shortcuts-dialog">` in
the viewer's shadow root listing the map's keyboard shortcuts, with focus on
its `<button>` named with the locale's `btnClose` ("Close"), which closes it
(by click or Enter).

The list is MapML.js's: three `<b>` headings, beginning with the locale's
`kbdShortcuts`, `kbdMovement` and `kbdFeature`, and eleven `<li>`s, each
its key(s) then, at its end, the locale's `kbdPanUp`, `kbdPanDown`,
`kbdPanLeft`, `kbdPanRight`, `btnZoomIn`, `btnZoomOut`, `kbdPanIncrement`
(Shift, 3x), `kbdPanIncrement` (Ctrl, 0.2x), `kbdZoom` (Shift with + or -),
`kbdPrevFeature` and `kbdNextFeature`. The keys do what it says: as in
MapML.js (`handlers/keyboard.js`), Shift with + or - zooms three levels
(within the map's zoom range).

| Implementation   | Conforms?                                                                                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MapML-Leaflet    | yes (the reference)                                                                                                                                                                              |
| MapML-OpenLayers | yes, since its `cross-port: mapml-viewer/localization` commit (the list lacked the feature navigation keys and Shift with + or -, which zoomed one level, and said Ctrl pans 0.25x for its 0.2x) |
| MapML-MapLibre   | yes                                                                                                                                                                                              |

## Search control: `.mapml-search-*`

As in MapML.js (`SearchButton.js`), with the class names it uses:

- **The button**, `<button class="mapml-search-button">` inside
  `search-control`, named and titled `Search` (the locale's `btnSearch`;
  the strings below are the locale's too, see "Localization"). It sits in the top-left
  column between `zoom-control` and `reload-control` (at the top when zoom
  is hidden). It is `aria-disabled="true"` unless a checked `<map-layer>`
  has a `<map-link rel="search">`, inline or in its `src` document, and
  `"false"` otherwise, following links, layers, `checked` and `src` as they
  change. A disabled button doesn't open the panel, and an open panel closes
  when the button becomes disabled.
- **The panel**, `.mapml-search-panel` in the viewer's shadow root: `hidden`
  while closed, with the class `mapml-search-panel-open` while open. The
  button opens it empty, with focus on its `<input class="mapml-search-input">`
  (named `Search`, placeholder `Search…`). Its
  `<button class="mapml-search-close">` (named and titled `Close search`)
  closes it, as does Escape in an empty input (Escape in a non-empty one
  clears it and the results); closing puts focus back on the button and
  drops any pending suggestions or search.
- **The results**, `<button class="mapml-search-result">`s in the panel's
  `.mapml-search-results`, which a page's own handler may also fill.
  ArrowDown in the input focuses the first; ArrowDown/ArrowRight and
  ArrowUp/ArrowLeft move between them without wrapping, ArrowUp from the
  first and Escape go back to the input.

**Requests.** Typing a query of two or more characters fetches, 300 ms after
the last keystroke (and not during an IME composition, but once it ends),
every checked layer's `<map-link rel="suggestions">`; a shorter query clears
the results. Enter (cancelling pending suggestions) fetches every checked
layer's `<map-link rel="search">`. `{searchTerms}` in the link's `tref` is
replaced by the query, URI-encoded, and the URL resolved against the
link's base.

**Events.** With the responses in, the viewer dispatches a cancelable,
bubbling `mapsuggestions` or `mapsearch` `CustomEvent` whose `detail` is
`{ query, responses, setResults }`: `responses` is one
`{ data, link, layer }` per layer that answered (the parsed JSON, the
`<map-link>` and its `<map-layer>`), in layer order. If no listener cancels
it, the default handler lists each GeoJSON feature in `responses` by its
`properties.display_name`, or else its `name` followed by its `city`,
`county`, `state` and `country` (comma-separated, without repeating the
name). Clicking a listed result puts that text in the input and searches for
it. A search also takes the map to the first feature: fitted to its `bbox`
(or `properties.extent`), `[west, south, east, north]`, or else centred on
its point at its `properties.zoom`, or zoom 14. `setResults(items)` lists
`{ text, value?, lat?, lng?, bbox? }` items instead: clicking one with a
`value` searches for it, and clicking one without a `value` fits the map to
its `bbox` or centres it on `lat`/`lng` at zoom 14. Zooms are MapML zoom
levels, as the viewer's `zoom` reports them.

| Implementation   | Conforms?                                                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference)                                                                                                                                                 |
| MapML-OpenLayers | yes; its close button stays inside a map narrower than the panel (its design experiment DE-3), where MapML.js's hangs past the map's edge                           |
| MapML-MapLibre   | yes, since its `cross-port: core/search*` commit (a point result, or an item with `lat`/`lng`, went to MapLibre's zoom 14: MapML zoom 15 in OSMTILE, 16 in CBMTILE) |

## Feature focus stops

As in MapML.js (`FeatureIndex`, `geometry.js` `updateInteraction`), the
features in view are keyboard focus stops inside the viewer's shadow root:
Tab from the map moves to the one nearest the map centre, and ArrowDown /
ArrowRight (ArrowUp / ArrowLeft) move to the next (previous), wrapping.
The stops are, in order of distance from the map centre:

- each feature, located at the centre of its geometry's bounds, except that
  a `<map-geometrycollection>` is located at the centre of the bounds of its
  members' centres (MapML.js indexes every feature, whether or not it has a
  popup or a link: `geometry.js` `updateInteraction`, where `onEachFeature`
  is always set);
- each linked sub-part, located at the centre of its own bounds: a
  `<map-a>` run inside `<map-coordinates>`, and a `<map-geometrycollection>`
  member whose parent is a `<map-a>`. A sub-part's link is its innermost
  `<map-a>`;
- each `<map-span>` run inside `<map-coordinates>` with a `tabindex`,
  located at the centre of its own bounds;
- each `<area is="map-area">` with an `href` (see "Area elements").

A stop is in view when its location is inside the map's extent. A feature's
stop has an `aria-label` that is its `<map-featurecaption>`, or the locale's
`dfFeatureCaption` ("Feature") when it has none. Of a feature's own
`<map-featurecaption>`s in different languages, it is the one whose language
suits the map's best, chosen as a layer's `<map-title>` is (see "Layer
control"; MapML.js `Util.featureCaption`): a caption's language is its
`lang` or its nearest ancestor's, which for a feature in a remote layer's
document, or in a query response, is that document's `<mapml->`'s. The
stop is a link
(`role="link"`) when the feature is linked, else a button (`role="button"`,
or a `<button>`) when it has a popup (`<map-properties>`), else neither (MapML.js
gives its `<g>` an `aria-label` and no role). A sub-part's stop has the
`aria-label` of the `<map-a>` or `<map-span>` wrapping its run, or of its
collection member's shape element (`<map-point>`, ...), as MapML.js copies
those attributes onto the sub-part's path (`featureRenderer.js`
`_createPath`); a linked sub-part's stop is a link. Enter on a stop follows
its link (a sub-part's own link, not its feature's), or opens the feature's
popup. A link whose `href` doesn't resolve, against the page, to an http(s)
URL (e.g. `javascript:`) is not followed (MapML.js `Util._handleLink`).

As in MapML.js, an arrow key takes the stop it leaves out of the tab order,
so once the arrows have moved off the nearest stop, Shift+Tab goes back to
the map (focus on the viewer element, not a stop), and the next Tab lands on
the stop nearest the map centre again. Escape on a stop also focuses the
map (MapML.js `geometry.js` `_handleFocus`). The stops are those of the
features drawn: unchecking a layer takes its features' stops away. A stop
with focus keeps it while the map moves, as long as it stays in view
(MapML.js re-sorts the index without moving the features' `<g>`s).

The feature (or sub-part) whose stop has focus is drawn with a focus
indicator, which goes once focus leaves it. How it looks is the
implementation's (MapML.js strokes it in `LinkText` inside the UA focus
outline, `mapml.css`), so specs check that the map changes, and changes
back, and where: on and around what the feature draws, within a ring's
width or so of it (MapML.js's outline is around the drawn `<g>`), not around
its `extent`, which for a lone point is a tile (see "Feature elements").

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference); a linked sub-part's stop is a link since its `cross-port: port tests — batch 2` commit (its path had no role)                                                                                                                                                                                                                                                                                           |
| MapML-OpenLayers | yes; its stop for a feature with neither `<map-properties>` nor a link is neither a button nor a link since its `cross-port: port tests — batch 2` commit (it was a button, and its `cross-port: port tests — batch 1` commit, misreading MapML.js, had taken the stop away); a stop keeps focus while the map moves since its `cross-port: feature stops keep focus` commit (re-sorting the stops detached the focused one) |
| MapML-MapLibre   | yes; likewise since its `cross-port: port tests — batch 2` commit; its focus indicator frames the feature since its `cross-port: core/featureNavigation — focus indicator` commit (it framed the feature's `extent`, a 256px tile around a point at its zoom, since a lone point's extent became a tile); a stop keeps focus while the map moves since its `cross-port: feature stops keep focus` commit (likewise)          |

While a feature's stop has focus, the viewer's shadow root shows one visible
`role="tooltip"` element whose text is the stop's name (MapML.js: the
feature's Leaflet tooltip). A linked sub-part's stop shows none, and none
shows once focus has left the stops. MapML.js fades a closing tooltip out
over 200ms, so specs wait for the count of visible ones to settle.

## Feature elements: `<map-feature>` methods and events

As in MapML.js (`map-feature.js`, and `Util.mapml2geojson` for one feature):

- `focus()` moves focus to the feature's focus stop (see "Feature focus
  stops"), and `blur()`, while that stop has focus, moves focus back to the
  map (inside the viewer, not on a stop). As MapML.js draws, and so can
  focus, every feature of a shown layer in its zoom range, `focus()` also
  works on a feature out of view, whose stop is then out of the tab order.
- When a feature's stop gains or loses focus, by keyboard, pointer,
  `focus()` or `blur()`, a `focus` or `blur` event (a `FocusEvent`) is
  dispatched on its `<map-feature>`, so the element's `onfocus`/`onblur`
  handlers (property or content attribute) and its listeners run.
- A click on a feature, by the pointer or by its `click()`, dispatches a
  cancelable `click` event on its `<map-feature>` whose `originalEvent` is
  the event behind it (for `click()`, a synthetic `MouseEvent`). A linked
  feature then follows its link. Unless a handler has called
  `originalEvent.stopPropagation()`, a feature with `<map-properties>` opens
  its popup, or closes it if it is open; a feature without opens none.
  (MapML.js's `click()` follows the link of every linked part of the
  feature, so a linked feature whose collection holds a linked point follows
  both; specs only rely on the feature's own link.)
- Only a feature with `<map-properties>` or a link is interactive to the
  pointer, and a linked sub-part on its own (MapML.js `geometry.js`,
  `path.js`: `leaflet-interactive`). The pointer goes through any other
  feature to what is beneath it, another feature or the map: hovering it
  shows no tooltip of its own, and clicking it dispatches no `click` on its
  `<map-feature>` and opens the popup of an interactive feature beneath.
  Hovering an interactive feature shows, as when its stop has focus, one
  visible `role="tooltip"` holding its stop's name (see "Feature focus
  stops"), which goes when the pointer leaves the feature. Clicking it
  leaves the tooltip shown with the popup the click opens (MapML.js:
  Leaflet's sticky tooltip reopens on click).
- A feature is drawn, and is a focus stop, only at map zooms within its
  `min` and `max` (MapML.js `MapFeatureLayer._validateRendering`); its
  layer's MapML content (`<map-layer>` and every `map-*` element in it)
  takes no room on the page once the viewer is defined (MapML.js:
  `mapml-viewer > * {display: none}`).
- A change to the feature's content (`<map-coordinates>`,
  `<map-properties>`, ...) or to its `zoom`, `min` or `max` re-renders it,
  and its `extent` follows once the change has been observed (MapML.js
  observes with a `MutationObserver`, so not synchronously).
- `extent` is MapML.js's object: `topLeft` and `bottomRight`, each with
  `tcrs` and `tilematrix` (one `{horizontal, vertical}` per zoom of the
  projection), `gcrs` and `pcrs`; `projection`; and `zoom`, `{minZoom,
maxZoom, minNativeZoom, maxNativeZoom}`: the feature's `min` and `max`
  (each, when the attribute is absent, its layer's `<map-meta name="zoom">`'s,
  else the projection's `0` or maximum zoom), and its native zoom twice. The
  native zoom is the `zoom` attribute; else, for a feature a `<map-link>`
  fetched, its response's `<map-meta name="zoom">`'s `value`, else its
  `max`; else the map's zoom when the feature connected. A lone `<map-point>`'s extent is a tile centred on it at
  that zoom. In OSMTILE (Leaflet's spherical Mercator) a longitude past ±180
  is projected as it is, not wrapped, so a feature drawn across the
  antimeridian keeps its extent on its side of it.
- `zoomTo()` centres the map on the centre of the feature's `extent`, at
  MapML.js's `getZoomToZoom()`: the `zoom` attribute if there is one, else
  the greatest zoom at which the extent fits in the map, kept within the
  feature's `min` and `max`; either way kept within its layer's zoom range.
- `mapml2geojson(options)` returns MapML.js's GeoJSON `Feature`: coordinates
  paired as written in `<map-coordinates>`, whatever whitespace (spaces or
  line breaks) separates them, and transformed from the feature's `cs` (at its
  native zoom, for `tcrs` and `tilematrix`) to `gcrs` unless `transform` is
  false; `<map-a>` and `<map-span>` wrappers dropped, so a wrapped
  `<map-geometrycollection>` is a `GeometryCollection`; `properties` from
  `propertyFunction`, else from a `<table>` in `<map-properties>`, else
  `{prop0: <its text>}`, or `null` without `<map-properties>`.
- `getMapEl()` returns its viewer (`<mapml-viewer>` or `<map is="web-map">`),
  and `getLayerEl()` its `<map-layer>`, for an inline feature and for one in
  a `<map-layer src>`'s shadow root, also when the viewer is itself in
  another element's shadow root.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MapML-Leaflet    | yes (the reference); `mapml2geojson()` transforms from the feature's `cs` since its `cross-port: port tests — quarantined bugs` commit (it unprojected every coordinate from the map's CRS as if it were `pcrs`, whatever the `cs`, and on an OSMTILE or WGS84 map transformed nothing); it pairs `<map-coordinates>` that wrap across lines as written since its `cross-port: geojson/mapml2geojson` commit (it dropped the number before each line break)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| MapML-OpenLayers | yes, since its `cross-port: core/mapFeature` commit (no `focus`/`blur` events, `stopPropagation()` on `originalEvent` was ignored, `focus()` did nothing out of view, an edited feature kept its old extent, and `zoomTo()` fitted the raw geometry) and its `cross-port: layers/templatedFeatures` commit (a fetched feature's native zoom ignored its response's `<map-meta name="zoom">`, so its `extent` and `zoomTo()` used the map's zoom), and its `cross-port: port tests — quarantined bugs` commit (`mapml2geojson()` ignored the `cs`, as MapML.js did); it pairs `<map-coordinates>` that wrap across lines as written since its `cross-port: geojson/mapml2geojson` commit (likewise); it lets the pointer through a feature without `<map-properties>` or a link since its `cross-port: layers/featureLayer` commit (such a feature took it: its caption showed as a tooltip, it got the `click`, and a feature beneath it opened no popup); it projects an OSMTILE longitude past ±180 unwrapped since its `cross-port: contract — Zoom to here` commit (proj4 wrapped it, so Alaska's extent reached past +170 and `zoomTo()` went 180° off) |
| MapML-MapLibre   | yes, since its `cross-port: core/mapFeature` commit (no `focus()`, `blur()` or `click()` beyond the native ones, no `focus`/`blur` events, no `click` on a pointer click, `zoomTo()` ignored `zoom`, `extent.zoom` lacked the native zooms, and `mapml2geojson()` ignored `cs` and wrapped collections); it lets the pointer through a feature without `<map-properties>` or a link since its `cross-port: layers/featureLayer` commit (such a feature got the `click`); it shows the hover tooltip as MapML.js does since its `cross-port: port tests — batch 1` commit (an uncaptioned feature showed none, a captioned one without `<map-properties>` or a link did, and it hid while a popup the pointer opened was open)                                                                                                                                                                                                                                                                                                                                                                                                                                |

## Link preview: `.mapml-link-preview`

As in MapML.js (`Path.attachLinkHandler`), while the pointer is over a
linked feature or linked sub-part (see "Feature focus stops"), the viewer's
shadow root shows one visible `.mapml-link-preview` element at the map's
bottom left, holding a `<p>` whose text is the link's `href` resolved
against the page (as an `<a href>` in the page would resolve it). It goes
when the pointer moves off the link, onto an unlinked feature or the map. A
key released on a linked stop (so once Tab or an arrow key has moved focus
onto it) shows it too, and the next key pressed there hides it. A hidden
preview may stay in the DOM, so specs count only visible ones
(`locator('.mapml-link-preview').filter({ visible: true })`).

| Implementation   | Conforms?                                                                                                                          |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference)                                                                                                                |
| MapML-OpenLayers | yes, since its `cross-port: elements/map-a/map-a-inline-or-remote-templated` commit (only the pointer showed it, not the keyboard) |
| MapML-MapLibre   | yes, since its `cross-port: elements/map-a/map-a-inline-or-remote-templated` commit (it had none)                                  |

## Link colours

As in MapML.js (`featureRenderer.js` `_updatePathStyle`, `path.js`
`attachLinkHandler`), a feature linked as a whole (its geometry, or a shape
of it, wrapped in a `<map-a>`) is outlined in `#0000EE`, 1px wide, solid and
opaque, and once its link has been followed, by the pointer or the keyboard,
in `#6c00a2`; its fill is unchanged. These are presentation attributes, so
the author's CSS wins over them. While its stop has focus, or the pointer is
over it, it is drawn as the implementation's focus indicator, so specs look
at it with focus and the pointer elsewhere. How a linked sub-part's run is
drawn isn't specified (MapML.js draws a polygon's with no stroke of its own
until followed).

| Implementation   | Conforms?                                                                                                                                                                                    |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference), since its `cross-port: port tests — batch 2` commit (following a feature's link by the keyboard left it in `#0000EE`: only the `<g>` was marked visited, not its paths) |
| MapML-OpenLayers | yes, since its `cross-port: port tests — batch 2` commit (a link was drawn as any feature, and once followed in a 3px `#6c00a2` stroke with no fill)                                         |
| MapML-MapLibre   | yes, since its `cross-port: port tests — batch 2` commit (a link was drawn as any feature, followed or not)                                                                                  |
| gcds-ext-map     | no, by its maintainer's choice: it draws links in the GC Design System's link colours (`var(--gcds-link-default, #1f497a)`, and once followed `var(--gcds-link-visited, #4b248f)`), so the tests that look for `#0000EE` and `#6c00a2` fail on it |

## Anchor elements: `<map-a>`

As in MapML.js (`map-a.js`), `<map-a>` is a defined element whose `href`,
`target` and `type` properties return those attributes (`""` when absent)
and set them, and whose `inplace` property is whether the `inplace`
attribute is present, setting it (as `""`) when set true and removing it
when set false. A change to a `<map-a>`'s attributes changes its feature's
link, as any change to a feature's content re-renders it (see "Feature
elements").

| Implementation   | Conforms?                                                                                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MapML-Leaflet    | yes, since its `cross-port: port tests — batch 2` commit (`map-a.js` was never registered, so `<map-a>` had no properties; its `href` setter recursed, its `inplace` setter wrote `inpalce` and its getter returned the attribute's value) |
| MapML-OpenLayers | yes                                                                                                                                                                                                                                        |
| MapML-MapLibre   | yes                                                                                                                                                                                                                                        |

## Meta elements: `<map-meta>`

As in MapML.js (`map-meta.js`), `<map-meta>` is a defined element whose
`name` and `content` properties return those attributes (`null` when
absent). Setting `name` sets the attribute only to `projection`, `extent`,
`cs` or `zoom`, and setting `content` on a `cs` meta only to `tcrs`,
`tilematrix`, `pcrs`, `gcrs`, `map` or `tile`; any other value is ignored.
A `<map-meta>` is read where web-map-doc permits it, in a `<map-layer>` (or
a MapML document's `<map-head>`); as in MapML.js, one that is a child of the
viewer sets neither its view nor its zoom range.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                              |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes, since its `cross-port: port tests — batch 9` commit (`map-meta.js` was never registered, and its `define()` named an undefined class)                                                                                                                                             |
| MapML-OpenLayers | yes                                                                                                                                                                                                                                                                                    |
| MapML-MapLibre   | yes, since its `cross-port: port tests — batch 9` commit (`name` returned `null` for any other name, and the setters took any value) and its `cross-port: port tests — decisions` commit (a viewer's `<map-meta name="extent">` set its initial view, and its `"zoom"` its zoom range) |

## Area elements: `<area is="map-area">`

As in MapML.js (`map-area.js`, `web-map.js`), a client-side image map can
be made a web map: a `<map is="web-map" name>` whose `<area is="map-area">`
children are drawn on it.

- An area is an `HTMLAreaElement`. Its `shape`, `coords` and `alt` return
  its attributes; `shape` is `default` without one.
- Each area is drawn over the map's layers, covering the pixels its
  `coords` name at the map's initial view: a `rect` its two corners' box, a
  `circle` the circle of that radius in pixels, a `poly` its points, and a
  `default` (no `shape`) the whole map. It stays on that place on the earth
  as the map moves. Where the `<img usemap="#name">` poster's size differs
  from the map's, the coords are shifted by half the difference on each
  axis, as MapML.js does.
- It is filled and stroked as its computed CSS says (`fill`,
  `fill-opacity`, `stroke`, `stroke-width`, ...), read when it is drawn.
- Clicking an area with an `href` opens it in a new browsing context (as
  MapML.js's `window.open`); an area without one is inert.
- An area with an `href` is one of the map's feature focus stops (see
  "Feature focus stops"), located at the centre of its shape's bounds: a
  link (`role="link"`) whose `aria-label` is its `alt`. Enter on it opens
  its `href`, as a click does; the arrow keys and Escape work as on a
  feature's stop, and it shows no tooltip. In the feature index overlay it
  is listed by its `alt`, and its key focuses it. An area without an `href`
  is not a stop, as an `<area>` without one is not focusable in an HTML
  image map. MapML-MapLibre made areas focus stops, and the contract took
  it up: an image map's links are keyboard links, and MapML.js's areas
  weren't.
- Removing an area erases its shape, and leaves the others drawn.
- The web map's `areas` lists its `<area>` children; its poster is hidden
  once the map is up.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference), since its `cross-port: port tests — batch 11` commit (in a projection like CBMTILE, a `rect` or `default` area was its corners' latitude and longitude box, skewed off the pixels its `coords` name, and a `circle` a circle of that radius in metres on the ground, a few pixels smaller); its areas are focus stops since its `cross-port: port tests — decisions` commit                 |
| MapML-OpenLayers | yes; its areas are focus stops since its `cross-port: port tests — decisions` commit                                                                                                                                                                                                                                                                                                                             |
| MapML-MapLibre   | yes, since its `cross-port: port tests — batch 11` commit (`shape` was `''` without the attribute; a `default` area was the map's latitude and longitude box, skewed in a projection like CBMTILE) and its `cross-port: port tests — decisions` commit (an area without an `href` was a stop, its stop showed a tooltip, and the feature index overlay tested its latitude and longitude box, skewed in CBMTILE) |

### A web-map that never upgrades

A browser without customized built-ins (WebKit) never makes a
`<map is="web-map">` a web map: it stays a plain `<map>`, and its
`<img usemap="#name">` image map, with any plain `<area>`s, is what the page
shows. The MapML elements in it are autonomous custom elements and still
connect, but they leave the page as it is: no errors, no requests (not even
a `<map-layer src>`), nothing drawn, and the poster stays visible.

| Implementation   | Conforms?                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MapML-Leaflet    | yes (the reference), since its `cross-port: web-map/mapNotUpgraded` commit (`<map-layer>` and `<map-extent>` called the `<map>`'s missing methods and threw) |
| MapML-OpenLayers | yes, since its `cross-port: web-map/mapNotUpgraded` commit (likewise, as did `<map-feature>`, `<map-link>`, `<map-style>`)                                   |
| MapML-MapLibre   | yes, since its `cross-port: web-map/mapNotUpgraded` commit (its elements threw calling the `<map>`'s missing methods, about a dozen errors per page)         |

### A mapml-viewer fallback in a web-map

A `<mapml-viewer>` in a `<map is="web-map">` is that map's JavaScript
fallback, for browsers where the `<map>` doesn't become a web map:

- Where the `<map>` is a web map, the fallback stays inert: it draws
  nothing, it and the MapML elements in it make no requests and throw no
  errors, and none of its layers is the `<map>`'s. The `<map>`'s `layers`
  and its layer control hold only its own `<map-layer>` children, and its
  `whenLayersReady()` waits for those alone.
- Inert is quiet too, here and in a web-map that never upgrades: the MapML
  elements don't wait for a viewer that won't come, so nothing is logged,
  even once MapML.js's 10 second `whenReady()` timeouts have passed.
- Where the `<map>` never upgrades (see above), the fallback is the map, as
  any `<mapml-viewer>` is. The `<map>`'s own MapML isn't page content: its
  `<map-caption>` takes no room. A running viewer adds a stylesheet to its
  document (or shadow root) that hides every `<map-caption>`, which no viewer
  draws anyway.
- `<map is="web-map">` is defined before `<mapml-viewer>`, so the fallback
  knows which case it is in as it connects.

| Implementation   | Conforms?                                                                                                                                                                                                                                            |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference), since its `cross-port: web-map/mapFallback` commit (the fallback drew a second, hidden map, and its layers were in the `<map>`'s `layers`; the `<map>`'s caption was page text; in an inert or never-upgraded map, `<map-input>`, `<map-link>` and `<map-feature>` logged timeouts after 10 seconds, and `<map-tile>` fetched its image) |
| MapML-OpenLayers | yes, since its `cross-port: web-map/mapFallback` commit (likewise, and the `<map>`'s layer control listed the fallback's layers)                                                                                                                     |
| MapML-MapLibre   | yes, since its `cross-port: web-map/mapFallback` commit (the fallback drew a second, hidden map, which fetched tiles and had its own layer control; the `<map>`'s caption was page text)                                                             |

## Layer extents: `<map-layer>.extent`, `<map-extent>.extent`

As for `<map-feature>`, `extent` is MapML.js's object, and its `zoom` is
`{minZoom, maxZoom, minNativeZoom, maxNativeZoom}`, MapML.js's `zoomBounds`:

- A `<map-extent>`'s `minZoom`/`maxZoom` come from a
  `<map-meta name="zoom">` (its own, else its layer's), else from its
  `<map-input type="zoom">`; its native zooms come only from that input's
  `min`/`max` (MapML.js `map-link._getZoomBounds`).
- A `<map-extent>`'s bounds start from its own `<map-meta name="extent">`
  and widen to take in each of its links' (`rel` `tile`, `image`,
  `features` or `query`, not disabled): the box its location
  `<map-input>`s' `min`/`max` give, else the fallback (its, else its
  layer's, `<map-meta name="extent">`, else the projection's bounds)
  (MapML.js `map-extent._calculateBounds`, `map-link.getBounds`).
- A `<map-layer>`'s bounds and zoom start from its own
  `<map-meta name="extent">` and `<map-meta name="zoom">` (whose `value` is
  a native zoom), and widen to take in each of its `<map-extent>`s, its own
  `<map-feature>`s (their `min`, `max` and native zoom) and its
  `<map-tile>`s (their zoom). The features a `<map-link>` has fetched are
  that extent's content, which its `<map-input>`s already bound; they don't
  widen the layer.
- What nothing sets: the projection's bounds, zoom `0` to its maximum
  zoom, and native zooms equal to `minZoom`/`maxZoom`. A `<map-layer>`
  whose content gives no native zoom (only `<map-meta>`s, the zoom one
  without a `value`, or nothing at all) has none: MapML.js leaves
  `minNativeZoom` and `maxNativeZoom` out, so specs don't read them there.

A `<map-tile>` without a `zoom` attribute is at the map's zoom when it
connected (MapML.js `map-tile.js`).

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MapML-Leaflet    | yes (the reference), since its `cross-port: port tests — batch 9` commit (a layer with two `<map-extent>`s and no zoom `<map-meta>` reported zoom 0 to the projection's maximum, and reading it changed its first extent's `extent.zoom`)                                                                                                                                                                          |
| MapML-OpenLayers | yes, since its `cross-port: port tests — batch 9` commit (likewise for two `<map-extent>`s)                                                                                                                                                                                                                                                                                                                        |
| MapML-MapLibre   | yes, since its `cross-port: core/missingMetaParameters` commit (no native zooms; a layer's zoom ignored its features; a templated layer's bounds grew with each response's features; a `<map-tile>` without `zoom` was put at zoom 0, so it wasn't drawn) and its `cross-port: elements/map-extent/map-extent` commit (an extent's own `<map-meta name="extent">` was ignored when its location inputs gave a box) |

## WGS84 extents

WGS84's pcrs, whose axes are `easting` and `northing`, is a plane: where it
is on the earth its values are the longitude and latitude in degrees (the
projection is the identity), and it goes on past the earth, where gcrs
(`longitude`, `latitude`) ends at ±180 and ±90. So in a WGS84 viewer, for
`viewer.extent` and the `extent` of a `<map-layer>`, `<map-extent>`,
`<map-link>`, `<map-feature>` or `<map-tile>`:

- `pcrs` is the box as it is, on the earth or not: a 600x400 map at zoom 0
  (0.703125 degrees per pixel) centred on 0, 0 is ±210.9375 by ±140.625.
- `gcrs` is the part of that box on the earth: its longitudes limited to
  ±180 and its latitudes to ±90. Where no part of the box is on the earth
  (it is beyond it, or only touches it), every `gcrs` value is `NaN`.
- What nothing bounds (a layer with no content, a location input without
  `min` and `max`) has the projection's bounds: its tile matrix at zoom 0,
  `-180,-90` to `180,90`, which is the earth.

The other projections are as before: in OSMTILE, whose earth repeats,
longitudes go on past ±180. A viewer's `lat` and `lon` when its centre is
off the earth are not covered (MapML.js lets a WGS84 map's centre run past
±180, MapML-MapLibre can't centre it there).

| Implementation   | Conforms?                                                                                                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes, since its `cross-port: contract — WGS84 extents` commit (an extent's gcrs was its pcrs, e.g. latitude ±140.625 for a map at zoom 0; the pcrs axes were named `longitude` and `latitude`) |
| MapML-OpenLayers | yes, since its `cross-port: contract — WGS84 extents` commit (likewise)                                                                                                                       |
| MapML-MapLibre   | yes, since its `cross-port: contract — WGS84 extents` commit (likewise)                                                                                                                       |

## Extent gcrs

In every projection, an `extent`'s gcrs (`viewer.extent`, and the `extent`
of a `<map-layer>`, `<map-extent>`, `<map-link>`, `<map-feature>` or
`<map-tile>`) is the longitude and latitude of its pcrs box's bottom-left
and top-right corners, written as a box (MapML.js
`Util._convertAndFormatPCRS`): `topLeft.gcrs` is the bottom-left corner's
longitude and the top-right corner's latitude, `bottomRight.gcrs` the
top-right corner's longitude and the bottom-left corner's latitude.

- In OSMTILE, and in WGS84 on the earth (see "WGS84 extents"), that is the
  box's longitude/latitude rectangle.
- Elsewhere it isn't a box. In CBMTILE (Lambert conformal conic) a box's
  top-right corner can be south of its bottom-left one: a box from easting
  -1,000,000 to 3,500,000 and northing 0 to 300,000 has a `topLeft.gcrs`
  latitude of 40.76 and a `bottomRight.gcrs` latitude of 48.05. Nor is it
  the box covering the pcrs box, as a location input's gcrs edges are (see
  "Location inputs"), which in CBMTILE often runs right round the world.

A `<map-meta name="extent">` in gcrs (`top-left-longitude`, ...) is read
the same way, its values as given, not sorted: `top-left-longitude` and
`bottom-right-latitude` are the bottom-left corner, `bottom-right-longitude`
and `top-left-latitude` the top-right one, and its pcrs box is the box
with those two points, projected, at its corners. So an extent's gcrs
written into a `<map-meta>` (as Copy Extent writes it in gcrs) gives back
the same pcrs box, for a `<map-layer>`, a `<map-extent>`, and a
`<map-link>` without location inputs that takes its extent from its
`<map-extent>`'s.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes, since its `cross-port: contract — Extent gcrs` commit (a gcrs `<map-meta name="extent">` was sorted into a box first, so one whose `top-left-latitude` was south of its `bottom-right-latitude` was read with its latitudes swapped: in CBMTILE the box above, copied in gcrs, came back as -1,173,535 to 2,982,443 by -807,661 to 943,867) |
| MapML-OpenLayers | yes, since its `cross-port: contract — Extent gcrs` commit (likewise)                                                                                                                                                                                                                                                                           |
| MapML-MapLibre   | yes, since its `cross-port: contract — Extent gcrs` commit (likewise)                                                                                                                                                                                                                                                                           |

## Layer media: `<map-layer media>`

The layer control lists each layer as a group named with the layer's
`label`. As in MapML.js (`layer.js` `_registerMediaQuery`), a
`<map-layer>`'s `media` is a query for its viewer's `matchMedia`:

- While it doesn't match, the layer is `disabled`, draws nothing and is not
  in the layer control. It is evaluated when the layer connects, whenever
  `media` changes, and whenever the query's result changes (e.g. the map's
  zoom, for `map-zoom`).
- When it matches again, or `media` is removed, the layer is back in the
  layer control and draws all its content (inline or remote: features,
  tiles, extents) in its own place among the layers, also when it didn't
  match when the layer connected.
- An empty or whitespace-only `media` is the same as none; one that doesn't
  parse never matches.
- `media` reflects the attribute, and setting it sets the attribute at once,
  so removing the attribute right after removes the query.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes, since its `cross-port: elements/map-layer/map-layer-media` commit (an inline layer's `<map-feature>`s and `<map-tile>`s weren't drawn again when its query matched again, nor at all when it didn't match for the first 5s after they connected; and with a layer of only `<map-tile>`s on the map, `viewer.extent`, and so every `matchMedia`, threw, leaving such a layer drawn whatever its query) |
| MapML-OpenLayers | yes                                                                                                                                                                                                                                                                                                                                                                                                        |
| MapML-MapLibre   | yes, since its `cross-port: elements/map-layer/map-layer-media` commit (an inline `<map-extent>`'s tiles kept painting while the query didn't match)                                                                                                                                                                                                                                                       |

## Layer languages: `<map-layer srclang>`, `<map-layer lang>`

As in MapML.js (`layer.js` `connectedCallback`, `Util.layerLanguage`,
`Util.isLayerLanguageExcluded`), a viewer's `<map-layer>`s with `src` and
`srclang`, and those without `src` with a `lang` of their own, are
alternatives in different languages:

- Of their languages, the one `Util.selectHreflang` picks for the viewer's
  language is chosen (see "Link elements", `hreflang`: the language's tag
  or its prefix, else the same primary language, else `x-default`, else
  `en`, else the first), and only the layers in it are used. The others
  aren't fetched, draw nothing (their inline content, tiles included,
  fetches nothing either), aren't in the layer control, and their
  `whenReady()` rejects at once. They aren't `disabled`. Their `checked`,
  `media` and `src` changing does nothing; `media` only applies to a layer
  that is used.
- A layer is chosen or not when it connects, against the viewer's child
  `<map-layer>`s then (for a page's markup, all of them), and for good: a
  change of the map's language, or of another layer, doesn't choose again.
  A layer that connects again (e.g. appended again) is chosen again.
- A layer without `srclang` (with `src`) or a `lang` of its own (without),
  or whose value is empty, is an alternative to nothing, and always used.
- `srclang` reflects the attribute (`''` without it).
- A document that doesn't link to itself among its `<map-link
  rel="alternate" hreflang>`s is in its layer's `srclang`, for the choice
  of an alternate in the viewer's language (see "Link elements").

## Extent elements: `<map-extent>`

As in MapML.js (`map-extent.js`), for an inline `<map-extent>` and for one
in a `<map-layer src>`'s shadow root alike:

- The layer control lists a layer's extents in the layer's settings, each
  as a group named with the extent's `label`, holding a checkbox of the same
  name and a remove button (the locale's `lmRemoveExtent`, "Remove
  Sub-layer") that removes the `<map-extent>` from its layer. It lists those
  that aren't `hidden`, in their DOM order, whatever the order they were
  unhidden in.
- `label` returns the `label` attribute, else the locale's `dfExtent`
  ("Sub-layer"). The layer control follows changes to it.
- `hidden` only takes the extent out of the layer control: a hidden extent
  draws, or not, as it would if shown.
- `checked` says whether the extent draws (while its layer is checked). Its
  checkbox reflects it, including a change made while the extent was hidden,
  and checking the checkbox sets it. An extent removed from its layer stops
  drawing, and one added draws.
- `opacity` returns the `opacity` attribute (1 without one), and the extent
  draws what its links draw at that opacity, composed with its layer's,
  blended over what is under it as CSS `opacity` blends. Its opacity slider
  in the layer control (in its settings) shows it. Moving the slider sets
  `opacity` (MapML.js leaves the attribute as it is); setting the attribute
  or the property moves the slider in place, leaving the extent's settings
  open (MapML.js `MapExtentLayer.changeOpacity`). The property ignores
  values outside 0 to 1. Unchecking
  and checking the extent or its layer again draws it as before, at the
  same opacity.
- Dragging an extent by its name in the layer control moves the
  `<map-extent>` among its layer's extents (in the DOM), and it draws in its
  new place (see "Drawing order").
- An extent whose `units` name no defined projection waits for one to be
  defined (`defineCustomProjection`; MapML.js waits 5 seconds), then
  reports the uncaught error `Undefined projection:<units>` (a page error),
  and draws nothing. Other errors may follow it (MapML.js's layer goes on to
  read the bounds of projection `<units>`).

- `zoomTo()` centres the map on the centre of the extent's `extent`, at
  MapML.js's `Util.getMaxZoom(bounds, map, minZoom, maxZoom)` for the
  extent's `zoom`: searching from the map's zoom, the deepest whole zoom at
  which the map (its corners rounded to whole pixels) contains the extent,
  stopping at `maxZoom` when zooming in and at `minZoom` when zooming out. So
  an extent that already fits is shown whole even when that is below its
  `minZoom`.
- `getMapEl()` returns its viewer (`<mapml-viewer>` or `<map is="web-map">`),
  and `getLayerEl()` its `<map-layer>`, across the layer's shadow root, and
  also when the viewer is itself in another element's shadow root.
- `getMeta(name)` returns the first `<map-meta name="{name}">` among the
  extent's children, else among its layer's (for a `<map-layer src>`, the
  children of its shadow root, where its `<map-head>`'s content is), else
  `null`. `name` is case-insensitive and only `extent`, `zoom` and `cs` are
  looked up; for any other name it returns nothing (MapML.js: `undefined`).

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference); a `<map is="web-map">` in a shadow root since its `cross-port: elements/map-extent/map-extent-in-shadow-root` commit (it sized the document's first web-map instead of itself, so a web-map found only in a shadow root threw before drawing anything)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| MapML-OpenLayers | yes, since its `cross-port: elements/map-extent/map-extent-api` commit (`getMeta()` returned `undefined` when nothing matched) and its `cross-port: elements/map-extent/map-extent` commit (an extent without `label` was named by its `units`, a change of `label` didn't reach the layer control, and `units` naming no projection threw a `TypeError` instead) and its `cross-port: layers/multipleExtentsOpacity` commit (setting an extent's `opacity` didn't move its slider)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| MapML-MapLibre   | yes, since its `cross-port: elements/map-extent/map-extent-api` commit (`zoomTo()` kept the zoom within the extent's zoom range, cutting off an extent that fits only below it) and its `cross-port: elements/map-extent/map-extent` commit (`units` naming no projection was reported by nothing) and its `cross-port: layers/CustomProjectionLayers` commit (it reported it at once) and its `cross-port: layers/multipleExtents` commit (an extent's opacity didn't reach its templated features, which also lost their layer's opacity when it was checked again, and an extent dragged in the layer control kept drawing in its old place) and its `cross-port: layers/multipleExtentsOpacity` commit (setting an extent's `opacity` rebuilt the layer control to update the slider, which closed the slider under the user); but it fades a feature's fill and outline separately (MapLibre has no group opacity), so where an outline overlaps its fill the fill shows through ([prushforth/MapML-MapLibre#1](https://github.com/prushforth/MapML-MapLibre/issues/1); `test.fixme` in layers/multipleExtents) |

## Input elements: `<map-input>`

As in MapML.js (`map-input.js`), for an inline `<map-input>` and for one in a
`<map-layer src>`'s shadow root alike:

- `getMapEl()` returns its viewer (`<mapml-viewer>` or `<map is="web-map">`),
  and `getLayerEl()` its `<map-layer>`, also when the viewer is itself in
  another element's shadow root.
- A `type="zoom"` input's `min` and `max` return its `min` and `max`
  attributes, else those of the first `<map-meta name="zoom">` inside its
  `<map-extent>`, else its layer's `extent.zoom` `minZoom` and `maxZoom`, as
  strings.

| Implementation   | Conforms?                                                                     |
| ---------------- | ----------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference)                                                           |
| MapML-OpenLayers | yes                                                                           |
| MapML-MapLibre   | yes, since its `cross-port: port tests — batch 9` commit (no `min` and `max`) |

## Location inputs: `<map-input type="location">`

As web-map-doc's `<map-input>` page says, a location input's `axis` names
the coordinate system it is filled in, whatever its `units`: `easting` and
`northing` pcrs, `longitude` and `latitude` gcrs (degrees). Its `units`
and `position` name the place it is of:

- In an image or features link, an input with `units` `pcrs` or `gcrs` and
  a `position` is an edge of the view's box (the stepped zoom's, see
  "Feature and image zooms"): `…-left` and `…-right` its west and east
  edges on a horizontal axis, `top-…` and `bottom-…` its north and south
  edges on a vertical one.
- In a tile link, an input with `units="tilematrix"` and a `position` is
  that edge of each tile's box.
- In a query link, see "Queries".
- Its `min` and `max` are in its coordinate system too: a tile link whose
  longitude and latitude inputs have them fetches only the tiles reaching
  into that box of degrees.

A gcrs edge is the edge of the longitude/latitude box covering that place's
pcrs box:

- In OSMTILE and WGS84, its corners, not limited to the earth: in WGS84
  the same numbers as pcrs (a 600x400 map at zoom 0 gets ±210.9375 by
  ±140.625), in OSMTILE longitudes past ±180 where the view reaches past
  them. A request is for what the map draws over that box, so unlike an
  extent's gcrs (see "WGS84 extents") it isn't limited to the earth.
- In the other projections, the box round the pcrs box's edges, with every
  longitude (-180 to 180) when it crosses the antimeridian (which in
  CBMTILE runs from the pole across the map's upper left) or holds a pole,
  and that pole's latitude when it holds one. (An extent's gcrs there is
  its corners instead, see "Extent gcrs".)

An image link draws its image over the view whatever it asked for, so an
image fetched in gcrs lines up with the map only in WGS84, where
`easting` and `northing` give the same numbers and are the usual markup.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                            |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes, since its `cross-port: layers/gcrsLocationInputs` commit (longitude and latitude edges were filled with pcrs, so a `CRS=EPSG:4326` GetMap got metres; a link naming the same edges in pcrs and gcrs left one set without a value and made no request; a tile link's longitude and latitude `min` and `max` were read as metres, so it fetched the tile at 0, 0) |
| MapML-OpenLayers | yes, since its `cross-port: layers/gcrsLocationInputs` commit (longitude and latitude edges were filled with pcrs; a tile link with only longitude and latitude edges was fetched with its variables unfilled)                                                                                                                                                       |
| MapML-MapLibre   | yes, since its `cross-port: layers/gcrsLocationInputs` commit (`units` decided the coordinate system, so a tile link's and a query's tile box's `units="tilematrix"` longitude and latitude edges got pcrs; outside OSMTILE a gcrs box was the unprojected bottom-left and top-right corners)                                                                        |

## Select elements: `<map-select>`

As in MapML.js (`map-select.js`, `createLayerControlForExtent.js`), for a
`<map-select>` in a `<map-extent>`, inline or in a `<map-layer src>`'s
shadow root:

- The layer control shows it in the extent's settings, after its opacity, as
  a `<details>` whose `<summary>` is a `<label>` with the `<map-select>`'s
  `name`, labelling a `<select>`: the select's accessible name is the
  `name`. The `<select>` has the `<map-select>`'s attributes and an
  `<option>` for each `<map-option>`, with its attributes and its text, so an
  option's `label` and `value` are the `<map-option>`'s, or its text where it
  has none, and the `selected` one is selected. (The `<label>`'s `for` is
  the `<map-select>`'s `id`: without one, it is `null` in all three
  implementations, and the select has no name. Open.)
- The extent's links (`tile`, `image`, `features`) put the select's value
  in place of the `name` in their `tref`, from their first fetch.
- Choosing an option, with the pointer or the keyboard, draws the extent's
  links again with the new value (a `features` link fetches its `tref`
  again, and draws only that response). The select stays open, with focus,
  and its arrow keys choose an option without moving the map.

| Implementation   | Conforms?           |
| ---------------- | ------------------- |
| MapML-Leaflet    | yes (the reference) |
| MapML-OpenLayers | yes                 |
| MapML-MapLibre   | yes                 |

## Link elements: `<map-link>`

As in MapML.js (`map-link.js`):

- `extent` is `null` for a link that isn't a template (a `rel` other than
  `tile`, `image`, `features` or `query`, e.g. `license`, or one whose `tref`
  names a variable no `<map-input>` or `<map-select>` of its `<map-extent>`
  gives: MapML.js `_initTemplateVars` makes no template of it, so it draws
  and fetches nothing and is never in view). For a template
  link it is MapML.js's extent object (as for `<map-feature>`) in its
  `<map-extent>`'s `units`: the box its location `<map-input>`s' `min`/`max`
  give, else the fallback, as in "Layer extents". Its `zoom` comes as an
  extent's does, from the zoom input its `tref` names, else from its
  extent's first `<map-input type="zoom">` (MapML.js `_initTemplateVars`
  links that one to every template). A link draws only within that zoom
  range.
- `type` returns the `type` attribute, else `image/*`.
- `zoomTo()` centres the map on the centre of the link's `extent`, at the
  same zoom as `<map-extent>.zoomTo()` (`Util.getMaxZoom` for the link's
  `zoom`), so a link that fits only below its `minZoom` is shown whole. A
  link without an extent leaves the map where it is.
- `disabled` reflects the attribute. A disabled `tile`, `image` or
  `features` link draws nothing, a disabled `stylesheet` styles nothing and
  a disabled `query` link isn't queried, whether the author set it before
  the link connected or later; without it they draw, style and are queried
  again. A link disabled since it connected has a `null` `extent` until it
  is enabled, and so has a disabled `query` link (MapML.js keeps the
  `extent` of a `tile`, `image` or `features` link disabled after it
  connected).
- `media` is a query for its viewer's `matchMedia` (MapML.js
  `_registerMediaQuery`): the link is `disabled` while it doesn't match, and
  isn't when it does. It is evaluated when the link connects, whenever
  `media` changes, and whenever the query's result changes (e.g. the map's
  zoom, for `map-zoom`). Removing `media`, or setting it to `''`, leaves the
  link enabled; one that doesn't parse never matches. Each evaluation just
  sets `disabled`, so an author's own write to `disabled` in between wins
  until the next one: removing `disabled` enables a link whose `media`
  doesn't match. As for any disabled links, a `<map-layer>` whose links are
  all disabled is `disabled` too.
- `hreflang` (MapML.js `_applyEnabledState`): links with the same `rel`
  (its link types, in any case and order) that have `hreflang`, in one
  parent, are alternatives in different languages. Only those whose
  `hreflang` is the one `Util.selectHreflang` picks for the viewer's
  language are enabled; the others are `disabled`, from when they connect,
  so they draw, style and fetch nothing. The pick is, case-insensitively:
  the language's tag or its shortest prefix (`fr` for `fr-CA`), else a tag
  with its primary subtag (`fr-FR` for `fr-CA`), else `x-default`, else
  `en`, else the first. It is made again when a link with `hreflang` joins
  or leaves the parent, or its `hreflang` changes. A link without
  `hreflang` isn't one of them. With `media`, a link is enabled only while
  both allow it. A disabled `license` link isn't the layer's licence.
  The viewer's language (MapML.js `Util.getOperatingLanguage`) is `fr` or
  `en` for a viewer matching `:lang(fr)` or `:lang(en)` (as for its
  locale, `_setLocale`), else the `lang` of `M.options.locale` (a
  `<map-options>` locale's own, which mapml-extension gives in the
  browser's language), else `navigator.language`, else `en`.
  `M.options.localeEn.lang` is `en` and `M.options.localeFr.lang` `fr`;
  without a `<map-options>`, `M.options.locale` has no `lang`, and a
  `<map-options>` locale without one doesn't take English's.
- A layer whose content links `<map-link rel="alternate" hreflang href>`s
  (with no `projection`, or the map's) loads the document of the one in
  the viewer's language, as it loads one in the map's projection, unless
  its content is in that language: the language of the alternate whose URL
  is the layer's `src`, else the layer's `srclang`, or, for inline content,
  the layer's `lang`. Content in a known language is left for `x-default` or
  `en` as well; content in an unknown one only for a match. A document
  already loaded in the negotiation isn't loaded again.
- A `tile`, `image`, `features` or `query` link is in view while it isn't
  `disabled`, the map's extent overlaps its `extent` and the map's zoom is
  within its `zoom`, `minZoom` to `maxZoom` (MapML.js `isVisible`). Each
  time the map moves, and when a `<map-layer>` is checked, a `<map-extent>`
  none of whose links is in view is made `disabled`, and one with a link in
  view isn't; a `<map-layer>` all
  of whose content (`<map-extent>`s, `<map-feature>`s, `<map-tile>`s) is
  disabled or out of view is `disabled` too (MapML.js `_validateDisabled`).
  The layer control shows it: a disabled layer's or extent's checkbox is
  disabled and its name is in italics, as are its opacity slider (disabled)
  and its `Opacity` heading (in italics); its buttons (remove, settings)
  stay enabled (MapML.js `toggleLayerControlDisabled`).
- A `features` link with a `tref` fetches it once when it is added, and
  again after every move while it is in view (with a `step`, see "Feature and image
  zooms"), and its shadow root then holds that response's content in place
  of the previous one's. While it is out of view it fetches nothing
  (MapML.js `TemplatedFeaturesOrTilesLayer._onMoveEnd`, which also empties
  its shadow root then; specs don't rely on that). It draws only that
  response: nothing the previous ones drew stays on the map. It draws the
  response's features at every zoom where it is in view, whatever their
  `min` and `max` and the response's `<map-meta name="zoom">` say (MapML.js
  checks a feature's zoom range only for a `<map-layer>`'s own features:
  `MapFeatureLayer._validateRendering` is bound only in a static layer).
  A response that fails (e.g. HTTP 500) draws nothing and leaves the link
  as it was: the next move fetches again.
- A `features` link without a `tref` draws nothing, its `<map-feature>`
  children included; it has an `extent` (that of its `<map-extent>`'s
  inputs) and is in view as one with a `tref` (MapML.js's `tref` getter
  gives it a blank template, which fetches nothing).
- An `image` link with a `tref` fetches, when it is added and after every
  move while it is in view (with a `step`, see "Feature and image zooms"),
  the image of the view: its width and height inputs are the map's size in
  CSS pixels and its location inputs the view's box, also where the view
  reaches beyond the link's `extent` (MapML.js `TemplatedImageLayer`
  `getImageUrl`), and beyond the earth (in WGS84, past the poles and the
  antimeridian). It draws that image over the view, and only it: once the
  new image is drawn, none of the previous ones stays on the map, also
  where the image is transparent (MapML.js `_addImage`).
- A `features` response's `<map-feature>`s and `<map-tile>`s, and the
  `<map-link>`s, `<map-meta>`s and `<map-style>`s of its `<map-head>` and
  `<map-body>`, go into the link's shadow root, but never its
  `<map-extent>`s (MapML.js `TemplatedFeaturesOrTilesLayer._onMoveEnd`).
  So a `<map-layer src>` document whose `features` link fetches that same
  document is fetched twice, once for the layer and once for the link, and
  no more. A `<map-layer src>` fetches its document once when it connects,
  and again only when `src` changes.
- `getMapEl()` returns its viewer (`<mapml-viewer>` or `<map is="web-map">`),
  and `getLayerEl()` its `<map-layer>`, for an inline link and for one in a
  `<map-layer src>`'s shadow root, in a `<map-extent>` or not, also when the
  viewer is itself in another element's shadow root.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| MapML-OpenLayers | yes, since its `cross-port: elements/map-link/map-link-api` commit (no `zoomTo()`) and its `cross-port: layers/templatedFeaturesFilter` commit (a `features` link fetched its `tref` twice when it was added: OpenLayers' first `moveend` comes with nothing moved) and its `cross-port: layers/templatedImageLayer` commit (an `image` link's request was clipped to its `extent`, so where the view reached beyond it the map was drawn without the image) and its `cross-port: layers/templatedPMTilesMVTLayer` commit (a layer checked after it was added wasn't validated until the map moved, so it wasn't `disabled` when it should have been; a vector tile link whose `tref` named variables no input gave was drawn) and its `cross-port: port tests — batch 5` commit (a `features` link without a `tref` had no `extent`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| MapML-MapLibre   | yes, since its `cross-port: elements/map-link/map-link-api` commit (a zoom input its `tref` didn't name was ignored, so an image was drawn below its `min`; `extent.zoom` lacked the native zooms; `zoomTo()` fitted with MapLibre, kept within the link's zoom range, and could zoom in past where the link fits whole) and its `cross-port: elements/map-link/map-link-disabled` commit (a disabled link had an `extent`; a stylesheet colour MapLibre can't parse, e.g. `burgundy`, cost every rule of the stylesheet its colours) and its `cross-port: geojson/geojson2mapml` commit (a `<map-layer>` whose content was inline `<map-feature>`s or `<map-tile>`s, all out of view, wasn't `disabled`: only `<map-extent>`s counted) and its `cross-port: layers/templatedFeaturesCleanup` commit (a `features` link's response was drawn only within its `<map-meta name="zoom">`'s range, and nothing at all at the other zooms) and its `cross-port: layers/templatedFeaturesOrTilesLayer` commit (a `<map-layer src>` in the page's markup fetched its document twice) and its `cross-port: layers/templatedPMTilesMVTLayer` commit (a link whose `tref` named variables no input gave had an `extent`, and was in view) and its `cross-port: port tests — batch 5` commit (a `features` link without a `tref` drew its `<map-feature>` children) and its `cross-port: layers/templatedImageLayer — WGS84` commit (an image link drew nothing while a WGS84 view reached past a pole: MapLibre can't place an image past ±90° latitude, and now draws the image's rows on the earth) |

## Custom tiles: `tileloadstart`

As in MapML.js (`TemplatedTileLayer.createTile`; web-map-doc's map-link
"Custom Rendering API"), a `<map-link rel="tile">` without a `tref`
attribute is drawn by the author:

- Its template references every input of its `<map-extent>` (MapML.js's
  placeholder template), so its `extent`, zoom range and being in view are
  those inputs' (see "Link elements"). It fetches nothing.
- While it's in view, the link dispatches a `tileloadstart` `CustomEvent`
  for each tile of the tile matrix covering the map, including tiles beyond
  the link's `extent`: when the tile comes onto the map, not again while it
  stays. `detail` has the tile's `x` (column), `y` (row), `zoom`, and
  `appendTile(element)`, which puts `element` on the map in a box covering
  that tile (the box is the containing block for a `height: 100%`).
- The tiles are at the link's tile zoom for the map's zoom (see "Tile
  zooms"): beyond its native zooms, or within a `step`, another zoom's
  tiles are drawn, scaled.
- When the link is no longer drawn (its layer or extent unchecked, out of
  view), its tiles leave the map; when it's drawn again they're announced
  again. Only OSMTILE's columns wrap.

The custom tiles are drawn above the map's other content in
MapML-MapLibre, which can't put a DOM element between its WebGL layers,
and not at all in its `globe` and `perspective` views.

| Implementation   | Conforms?                                                                                                |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference)                                                                                      |
| MapML-OpenLayers | yes, since its `cross-port: layers/clientTemplatedTileLayer` commit (a link without `tref` drew nothing) |
| MapML-MapLibre   | yes, since its `cross-port: layers/clientTemplatedTileLayer` commit (likewise)                           |

## Tile zooms: `<map-input type="zoom" step>`

As in MapML.js (`TemplatedTileLayer._clampZoom`; web-map-doc's map-input
`step`), a `<map-link rel="tile">` with a `tref` to images or to MapML
documents (`type="text/mapml"`) (and one without a `tref`, see "Custom
tiles") draws, at each map zoom, the tiles of one tile zoom:

- The map's zoom, rounded, clamped to the link's native zooms (its zoom
  input's `min`/`max`): beyond them, the nearest. A link with no zoom input
  needs none (MapML.js issue 669): its native zooms are its zooms, its
  `<map-meta name="zoom">`'s, else the projection's (MapML.js
  `_getZoomBounds`).
- Within them, when the zoom input (its `<map-extent>`'s first) has a
  `step`, the multiple of `step` at or below the map's zoom. A `step`
  larger than the native `max` counts as `max`; a missing, zero or
  non-numeric one is no step.
- Tiles of a tile zoom other than the map's are drawn scaled. They are
  fetched once: zooming between two map zooms with the same tile zoom
  fetches nothing.
- A `text/mapml` link fetches the documents of only the tiles of the view
  that its `extent` spans at the tile zoom (MapML.js
  `TemplatedTileLayer.getTileUrl`), and draws their content over those
  tiles and nowhere else.
- Each tile's URL fills the location inputs in `tilematrix` units: an
  `axis` of `column` or `row` with the tile's, and an `axis` of `easting`
  or `northing` with a `position` with that corner of the tile, in pcrs
  (e.g. a WMS GetMap `BBOX` per tile; MapML.js
  `TemplatedTileLayer.getTileUrl`), and the zoom input with the tile zoom,
  whichever location inputs the link has.
- An image tile that its `extent` spans at the tile zoom is drawn whole,
  even where it reaches beyond the `extent`: the `extent` decides which
  tiles are drawn, it doesn't clip them (MapML.js
  `TemplatedTileLayer.getTileUrl`).

So with `min="0" max="4" step="3"`, zooms 0 to 2 draw the zoom 0 tiles,
zooms 3 and 4 the zoom 3 tiles, and every zoom past 4 the zoom 4 tiles.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| MapML-OpenLayers | yes, since its `cross-port: layers/step/tileStep` commit (`step` was ignored, and image tiles were fetched at the map's zoom beyond the native zooms) and its `cross-port: layers/templatedMapMLTileLayer` commit (likewise `text/mapml` documents, so beyond the native zooms nothing was drawn) and its `cross-port: web-map/mapCssNoDomination` commit (image tiles were clipped to the link's `extent`, cutting off the tiles along its edges); a zoom input without `max` has the link's maximum zoom as its native max                               |
| MapML-MapLibre   | yes, since its `cross-port: layers/step/tileStep` commit (`step` was ignored, and image tiles were fetched at the map's zoom beyond the native zooms) and its `cross-port: layers/templatedMapMLTileLayer` commit (likewise `text/mapml` documents, also outside the link's extent, so beyond the native zooms nothing was drawn) and its `cross-port: port tests — batch 7` commit (a link with a box per tile and a zoom input asked for each tile with `{z}` left in its URL); a zoom input without `max` has the link's maximum zoom as its native max |

## Feature and image zooms: `<map-input type="zoom" step>`

As in MapML.js (`TemplatedFeaturesOrTilesLayer._onMoveEnd`,
`TemplatedImageLayer`), when its `<map-extent>`'s (first) zoom input has a
`step`, a `<map-link rel="features">` or `rel="image"` with a `tref`
fetches for the stepped zoom: the multiple of `step` at or below the map's
zoom (a missing, zero or non-numeric `step` is no step; unlike tiles, the
zoom input's `min`/`max` play no part):

- Its zoom input is the stepped zoom; its width and height inputs are the
  map's size in CSS pixels; its location inputs are the box of that size
  around the map's centre at the stepped zoom's scale, which at a zoom
  between two multiples takes in more than the view. (MapML.js rounds
  the box's corner to a whole pixel at that scale, so it is the same to
  within a pixel.)
- A features link fetches when it is added, after every move that keeps
  the zoom (a pan), and after every move to another stepped zoom. A move
  that changes the zoom within one step, to a zoom that isn't a multiple
  of it, fetches nothing, and the features already fetched stay, drawn at
  the map's zoom. (Whether a move to the multiple itself from within its
  step fetches again is the implementation's: MapML.js does.)
- An image link's image is drawn scaled, over its box. A move that
  changes the zoom within one step needs no other image: it fetches none
  it hadn't fetched (it may fetch the same one again), and draws the one
  it has at the new scale. A move to another stepped zoom, or that leaves
  part of the view outside the image, fetches the image for the new view;
  while it loads, the map never draws the old image unscaled.

So with `step="3"`, zooms 0 to 2 fetch with zoom 0 and its scale, zooms 3
to 5 with zoom 3 and its scale.

| Implementation   | Conforms?                                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference)                                                                                                        |
| MapML-OpenLayers | yes, since its `cross-port: layers/step/featureStep, imageStep` commit (`step` was ignored: it fetched for the map's zoom) |
| MapML-MapLibre   | yes, since its `cross-port: layers/step/featureStep, imageStep` commit (`step` was ignored: it fetched for the map's zoom) |

## Feature styles: the cascade

As in MapML.js, which styles its features' SVG with the CSS of every
`<map-style>` and `<map-link rel="stylesheet">` that applies (a layer's, an
extent's, and those of the documents its links fetched), a feature matched
by more than one rule takes, for each property, the declaration of the most
specific rule (a selector of class selectors counts its classes, so
`.a.a` outranks `.a`), and of the latest in shadow-including document order
among rules as specific. So a `<map-style>` added to a `<map-layer>` comes
after, and wins over, a rule as specific in a response its `<map-link
rel="features">` fetched, which is in that link's shadow root. A
`<map-span>` run inside `<map-coordinates>` takes the feature's class (or its
own `class`), and its own `style` attribute wins over every rule, as
MapML.js copies the span's attributes onto the run's path.

A `<map-style>` or `<map-link rel="stylesheet">` added after the layer has
drawn restyles its features, in its place in that order; removed, its rules
stop applying, and those it had won over apply again. A stylesheet whose
`href` fails to load styles nothing, and the features draw as they did.

| Implementation   | Conforms?                                                                                                                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MapML-Leaflet    | yes (the reference)                                                                                                                                                                                                            |
| MapML-OpenLayers | yes                                                                                                                                                                                                                            |
| MapML-MapLibre   | yes, since its `cross-port: layers/templatedFeatures` commit (the earliest matching rule won, whatever its or a later's specificity), and its `cross-port: port tests — batch 2` commit (a `<map-span>`'s `style` was ignored) |

## Style elements: `<map-style media>`

As in MapML.js (`map-style.js` `_registerMediaQuery`), a `<map-style>`'s
`media` is a query for its viewer's `matchMedia`:

- While it doesn't match, the style's CSS styles nothing. It is evaluated
  when the style connects, whenever `media` changes, and whenever the
  query's result changes (e.g. the map's zoom, for `map-zoom`).
- When it matches again, or `media` is removed, the style applies again, in
  its place in document order among the styles that apply (a later one wins
  at equal specificity), whenever it was enabled.
- An empty `media` is the same as none; one that doesn't parse never
  matches. `media` reflects the attribute.

This holds for a `<map-style>` in a `<map-layer>` (styling its inline
features) and in a `<map-extent>` (styling its templated features).

| Implementation   | Conforms?           |
| ---------------- | ------------------- |
| MapML-Leaflet    | yes (the reference) |
| MapML-OpenLayers | yes                 |
| MapML-MapLibre   | yes                 |

## Drawing order

As in MapML.js (`calculatePosition.js`), a `<map-layer>`'s content draws in
its DOM order, later on top, inline or in a `<map-layer src>`'s shadow root:

- Each `<map-extent>` draws in its place (with what its links draw), and so
  does each run of adjacent `<map-tile>`s, and each run of adjacent
  `<map-feature>`s. Other elements between them (`<map-meta>`,
  `<map-style>`, ...) don't end a run.
- Content added, moved or removed after the layer has drawn draws in its
  new place, and the rest in theirs: a `<map-extent>` moved into a run
  splits it, and a `<map-tile>` or `<map-feature>` moved next to others of
  its kind joins their run.
- `<map-layer>`s draw in their DOM order, also one added or moved after
  the others have drawn.
- A `<map-extent>`'s `tile`, `image` and `features` links draw in their
  DOM order, later on top, and a link added after them draws over them
  (MapML.js `map-link.js`: a link's place is its index among them when it
  connects). Where a link moved, or added before others, draws is the
  implementation's: MapML.js doesn't place the others again.
- A `<map-link rel="features">` response draws in its DOM order too, in
  the link's place: each run of adjacent `<map-tile>`s, and each run of
  adjacent `<map-feature>`s, later on top (MapML.js
  `TemplatedFeaturesOrTilesLayer`, a run's position its zIndex). So a
  `<map-tile>` listed after a feature covers it.
- So does each `text/mapml` tile document, over its tile: its `<map-tile>`
  for that tile and its `<map-feature>`s, in DOM order (MapML.js
  `TemplatedTileLayer._createFeatures`, which draws each document into its
  tile's own SVG). How one tile's content stacks against its neighbours'
  where they meet (a stroke or marker reaching over the edge) is the
  implementation's.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MapML-Leaflet    | yes (the reference), since its `cross-port: layers/mixedLayer-zindex-rendering` commit (content added or moved among what was drawn left the rest at its old place, so a `<map-extent>` moved below a `<map-tile>` run still drew over it) and its `cross-port: port tests — batch 5` commit (a `features` response's features drew over its tiles whatever their order: Leaflet's CSS gave each run's SVG a z-index above every tile run) |
| MapML-OpenLayers | yes, since its `cross-port: layers/mixedLayer-zindex-rendering` commit (every inline `<map-feature>` drew in one layer, placed by the first, so a feature after a `<map-extent>` drew under it) and its `cross-port: port tests — batch 5` commit (a `features` response's tiles, and a `text/mapml` tile's, drew under its features whatever their order)                                                                                 |
| MapML-MapLibre   | yes, since its `cross-port: layers/mixedLayer-zindex-rendering` commit (every `<map-extent>` drew under the layer's inline `<map-tile>`s and `<map-feature>`s, and its tiles under its features, whatever their order) and its `cross-port: port tests — batch 5` commit (likewise a response's tiles drew under its features, and every link of an extent drew its features over the rest of what the extent drew)                        |

## Tile elements: `<map-tile>`

As in MapML.js (`map-tile.js`), a `<map-tile>`'s `row`, `col` and `zoom`
say which tile it is, and are fixed once it has connected:

- Writing them afterwards, as attributes (`setAttribute`) or properties,
  does nothing: `getAttribute` and the properties keep returning the values
  it connected with, and the tile stays drawn where it was.
- `src` can still change; the tile is then drawn from the new image.

A relative `src` is resolved against the document the `<map-tile>` is in
(MapML.js `map-tile.js` `getBase()`), as a `<map-link>`'s `href` and `tref`
are: the page for a tile in the page, the `<map-layer src>` document for a
tile in that document, and the response it came in for a tile a
`<map-link>` fetched (a `features` response, or a `text/mapml` tile's
document), after any redirects. A `<map-base>` isn't taken into account:
that is open (MapML.js honours it for `<map-link>` only, the others not at
all; web-map-doc's and the MapML-Specification's cross-port to-do lists
have it).

A `<map-tile>` is drawn only while the map's zoom, rounded, equals its
`zoom`; at any other zoom it draws nothing, not even scaled (MapML.js
`MapTileLayer`, a Leaflet `GridLayer` that looks tiles up at its tile zoom).

Its `extent` is MapML.js's extent object (as for `<map-feature>`) of its
cell of the viewer's tile matrix, at its `zoom`, and its `zoom` range is
that zoom alone: `minZoom`, `maxZoom`, `minNativeZoom` and `maxNativeZoom`
all equal it (MapML.js `map-tile.js` `_calculateExtent`).

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference); a relative `src` since its `cross-port: layers/templatedFeaturesOrTilesLayer` commit (it was resolved against the page wherever the tile was, so a fetched document's tile was looked for beside the page)                                                                                                                                                                     |
| MapML-OpenLayers | yes, since its `cross-port: elements/map-tile/map-tile-row-col-zoom-immutable` commit (a changed `src` wasn't drawn) and its `cross-port: layers/staticTileLayer` commit (a run of `<map-tile>`s was drawn at every zoom, the nearest zoom's tiles scaled) and its `cross-port: layers/templatedFeaturesOrTilesLayer` commit (a relative `src` was resolved against the page wherever the tile was) |
| MapML-MapLibre   | yes, since its `cross-port: layers/templatedFeaturesOrTilesLayer` commit (a relative `src` in a `features` response was resolved against the link's document, not the response) and its `cross-port: port tests — batch 6` commit (no `extent`)                                                                                                                                                     |

## Vector tile stylesheets

A `<map-link rel="tile">` of `type="application/pmtiles"` or
`type="application/vnd.mapbox-vector-tile"` is drawn (in OSMTILE, and for
the latter in other projections where the implementation can: "Vector tile
projections") with
a `<map-link rel="stylesheet">` whose `type` is the implementation's vector
tile stylesheet format. That format is a capability ([PLAN.md](PLAN.md),
D3), and a spec using one runs once per format:

- `pmtiles-stylesheet`: `type="application/pmtiles+stylesheet"`, a
  JavaScript module exporting `pmtilesRules` (a `Map` from a tile link's
  resolved `tref` to protomaps-leaflet `rules` or a `theme`) and
  `pmtilesRulesReady`, a promise of it.
- `maplibre-style-json`: `type="application/vnd.maplibre-style+json"`, a
  MapLibre style document of which `layers` is used (each layer's
  `source-layer` names a layer of the tiles; its `source` is supplied,
  replacing any the layer names, as published styles' layers do).

The stylesheet used is the first enabled one of that type, in document
order, in the tile link's `<map-extent>`, else in its `<map-layer>`: the
layer's children, or for a `<map-layer src>` the fetched document's (its
`<map-head>`'s) (MapML.js `_createTemplatedLink`).

A vector tile link is drawn only once it has its stylesheet: without one in
scope, or while the one in scope hasn't loaded (e.g. its `href` fails), it
draws and fetches nothing and isn't in view (MapML.js `isVisible` asks the
`_templatedLayer` it creates only then), so its `<map-extent>`, and a
`<map-layer>` with nothing else in view, are `disabled` ("Link elements").
While in view it draws every tile the view needs: its `extent` only decides
whether it is in view, and doesn't clip what it draws (MapML.js gives
protomaps-leaflet no bounds). A `pmtiles-stylesheet` module with no rules or
theme for the link's `tref` is still a stylesheet: the link is in view and
draws nothing.

| Implementation   | Format                | Conforms?                                                                                                                                                                                                                                                                      |
| ---------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MapML-Leaflet    | `pmtiles-stylesheet`  | yes (the reference)                                                                                                                                                                                                                                                            |
| MapML-OpenLayers | `maplibre-style-json` | yes, since its `cross-port: layers/templatedPMTilesMVTLayer` commit (a link without a stylesheet was in view, so its layer wasn't `disabled`; what it drew was clipped to its `extent`, so a pmtiles archive with a `<map-meta name="extent">` drew nothing at zoom 0), and its `vector tile styles` commit (a style whose layers named their own `source` drew nothing) |
| MapML-MapLibre   | `maplibre-style-json` | yes, since its `cross-port: layers/templatedPMTilesMVTLayer` commit (a link without a stylesheet was in view, so its layer wasn't `disabled`; it fetched only the tiles within its `extent`, so the map was blank along the edges of the archive's `<map-meta name="extent">`) |

## Vector tile zooms

A `<map-link rel="tile" type="application/vnd.mapbox-vector-tile">`'s
`tref` names tiles of the map's tile matrix, as any tile link's does (the
MapML specification's `tilematrix`; in OSMTILE, 256px tiles), not the
vector tile convention's 512px tiles a zoom lower:

- At each map zoom, rounded, it asks for the tiles of that zoom: its zoom
  input is filled with it, and its `column` and `row` location inputs with
  the tile matrix's columns and rows. At map zoom 12, 44.44°N, 103.75°W
  is in the zoom 12 tile of row 1482, column 867.
- Past its zoom input's `max` (shown there by a `<map-meta name="zoom">`
  whose `max` is greater), it draws the `max`'s tiles scaled.
- Its location inputs' `min` and `max` are the columns and rows of the
  tile matrix at its zoom input's `value`: with the zoom input, they bound
  its `extent` ("Link elements").

A `type="application/pmtiles"` archive is read as it says (its tiles are
512px): its `tref` names no tiles.

Its stylesheet is evaluated at the zoom of the tiles it draws: a style
layer's `minzoom` and `maxzoom`, and its zoom functions, are tile zooms.
Published styles enable each layer at the tile levels its `source-layer` is
in, so a stylesheet evaluated a zoom off its tiles leaves layers undrawn.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MapML-Leaflet    | yes, since its `cross-port: contract — Vector tile zooms` commit (it asked for protomaps-leaflet's default 512px tiles a zoom lower; a `{z}/{x}/{y}` `tref` now gets `levelDiff` 0)                                                                                                              |
| MapML-OpenLayers | yes, since its `cross-port: contract — Vector tile zooms` commit (past its zoom input's `max` it asked for tiles of the map's zoom, which a server with tiles to `max` doesn't have, and drew nothing)                                                                                           |
| MapML-MapLibre   | no: MapLibre draws only 512px vector tiles (a vector source's `tileSize` must be 512, and symbol layout assumes it), so it asks for the tiles a zoom lower ([prushforth/MapML-MapLibre#3](https://github.com/prushforth/MapML-MapLibre/issues/3)). The test is a `test.fixme` on MapML-MapLibre. |

## Vector tile projections

A `type="application/vnd.mapbox-vector-tile"` link's tiles are its
`<map-extent>`'s tile matrix's ("Vector tile zooms"), so they can be in any
TCRS, built in or defined with `defineCustomProjection`. An implementation
with the `vector-tile-projections` capability draws them in whatever
projection the map is in, and evaluates their stylesheet at that tile
matrix's zooms. One without it draws vector tiles in OSMTILE only: in another
projection the link draws and fetches nothing and isn't in view (MapML.js
`TemplatedPMTilesLayer.isVisible`), so its `<map-extent>`, and a
`<map-layer>` with nothing else in view, are `disabled` ("Link elements").

A `type="application/pmtiles"` archive is in Web Mercator (the PMTiles
format's only projection), so it is drawn in OSMTILE only, everywhere.

| Implementation   | `vector-tile-projections`? |
| ---------------- | -------------------------- |
| MapML-Leaflet    | no: protomaps-leaflet's layer is never in view outside OSMTILE (`TemplatedPMTilesLayer.isVisible`) |
| MapML-OpenLayers | yes, since its `cross-port: layers/templatedPMTilesMVTLayer — vector tile projections` commit (it drew vector tiles in OSMTILE only, as MapML.js does) |
| MapML-MapLibre   | yes, as it draws a custom TCRS (on MapLibre's own quad grid, from the TCRS's origin): checked in one whose levels halve. It asks for its tiles a zoom lower, as in OSMTILE ("Vector tile zooms") |

## Licenses and legends: `<map-link rel="license">`, `rel="legend"`

As in MapML.js (`MapLayer.parseLicenseAndLegend`,
`createLayerControlForLayer`), a layer's license and legend links, inline or
in its `<map-layer src>` document, are author content that may come from
anyone, so their `href` and `title` never run as script or become markup:

- A `rel="license"` link is shown in the `attribution-control` while its
  layer is checked, whatever the layer draws, even nothing (a layer whose
  only content is a query link) and wherever it is (MapML.js
  `MapLayer.getAttribution`). When its `href` resolves, against the
  page, to an http(s) URL it is an `<a>` to that URL with the link's `title`
  as its text and `title`, `target="_blank"` and `rel="noopener
noreferrer"`; otherwise its `title` is shown as text.
- A `rel="legend"` link whose `href` resolves to an http(s) URL gives the
  layer, in its layer-control settings right after its opacity, a
  disclosure (`<details>`) whose summary is the locale's `lmLegend`
  ("Legend"), holding an `<a>` to the legend with `target="_blank"` and
  `rel="noopener noreferrer"` (Maps4HTML/MapML.js#1055). The link shows the
  legend as an `<img>` whose `alt` is the layer's label followed by
  `lmLegend`, requested without a `Referer` once the disclosure is opened;
  when the image can't be shown (the legend isn't an image), the link's
  text is the locale's `lmOpenInNewTab` ("Open Legend") instead. A layer
  without one, or whose legend `href` isn't http(s), has no legend. The
  layer's name is plain text either way.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference), since its `cross-port: layers/layerLegend` commit (Maps4HTML/MapML.js#1055's legend; the layer's name was the legend link)                                                                                                                                                                                                                                                                      |
| MapML-OpenLayers | yes, since its `cross-port: elements/map-link/map-link-security` commit (a `javascript:` license `href` became a `javascript:` link; the link had no `title` and `rel="noopener"`), its `cross-port: port tests — batch 4` commit (it showed a license only for a layer drawing a `tile`, `image` or `features` link in view) and its `cross-port: layers/layerLegend` commit (the layer's name was the legend link) |
| MapML-MapLibre   | yes, since its `cross-port: elements/map-link/map-link-security` commit (the license link had no `title`), its `cross-port: port tests — batch 4` commit (it showed a license only for a layer drawing a source, or with a query link, and still once that layer was unchecked) and its `cross-port: layers/layerLegend` commit (the layer's name was the legend link)                                               |

## Debug mode: `.mapml-debug`

`viewer.toggleDebug()` (or the map menu's `toggle-debug` item) turns debug
mode on and off. While it is on, a viewer bigger than 400×300 CSS px shows a
coordinate panel in its shadow root: `<table class="mapml-debug">` with a
`<caption class="mapml-debug-banner">` reading `Debug mode` (styled
uppercase, so its `innerText` is `DEBUG MODE`) and a
`<tbody class="mapml-debug-panel">` of six `<tr class="mapml-debug-coordinates">`,
in MapML.js's order: tile (`i`, `j`), tilematrix (`column`, `row`), map
(`i`, `j`), tcrs (`x`, `y`), pcrs (`easting`, `northing`, two decimals) and
gcrs (`lon`, `lat`, six decimals), each `<th>` plus `<td>`s, filled in for
the pointer's position as it moves over the map. The panel is removed when
debug mode is turned off. What else debug mode draws (a tile grid, bounds
rectangles, the projection centre) belongs to the renderer, so specs judge
it by pixels.

The bounds rectangles are those of what each checked `<map-layer>` draws,
as MapML.js (`DebugOverlay.js`) draws one for each map layer with bounds:

- one for each `tile`, `image` and `features` link that isn't `disabled`
  in each of the layer's `<map-extent>`s that is `checked` and not
  `disabled` (MapML.js `map-extent._handleChange`), hidden ones included,
  on the link's `extent` (MapML.js also draws one for each run of features
  a link has fetched, on the same bounds);
- one for each run of the layer's own `<map-feature>`s or `<map-tile>`s
  (as in "Drawing order"), on the run's bounds.

They are drawn when debug mode is turned on and when a layer is checked or
unchecked. MapML.js doesn't redraw them when an extent is checked or
unchecked, so specs turn debug mode off and on again to see the change.
(MapML.js also draws the union of the layers' bounds while movement
announcements are on; MapML-OpenLayers and MapML-MapLibre always do.)

| Implementation   | Conforms?                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MapML-Leaflet    | yes (the reference)                                                                                                                                          |
| MapML-OpenLayers | yes, since its `cross-port: layers/multipleExtents` commit (it drew one rectangle on each checked layer's `extent`, so unchecking an extent changed nothing) |
| MapML-MapLibre   | yes, since its `cross-port: layers/multipleExtents` commit (it drew one rectangle on each checked layer's `extent`, so unchecking an extent changed nothing) |

## Custom projections: `defineCustomProjection`

As in MapML.js (`mapml-viewer.js`), a viewer's
`defineCustomProjection(template)`, connected or not, defines a projection
(a TCRS) for every viewer on the page and returns its name. `template` is
JSON with `projection` (the name), `proj4string`, `origin`, `resolutions`,
`bounds` and, optionally, `tilesize` (256, 512, 1024, 2048 or 4096, else
256). Without one of the first five it throws `Incomplete TCRS Definition`,
and a name with a colon throws `":" is not permitted in projection name`. A
name already defined, in any case, returns that name in upper case and
leaves the projection as it was.

The name is then a projection like a built-in one, for a viewer's
`projection`, a layer's `<map-meta name="projection">` and a
`<map-extent>`'s `units`: tiles are requested in its tile matrix, features
are placed by its `proj4string`, and `extent`s are given in it. The
`origin` needn't be a corner of the `bounds`: where the bounds reach left
of or above it, the tiles there have negative columns and rows, and are
drawn like any other.

A viewer whose `projection` names no defined projection waits for one to be
defined (MapML.js: 5 seconds) before it draws, and its `whenReady()` and
`whenLayersReady()` wait with it, so a page can define the projection in a
script that runs after the viewer has been parsed. (If none is, MapML.js and
MapML-OpenLayers draw nothing and report `Undefined projection: <name>`;
MapML-MapLibre warns and draws OSMTILE.)

Setting the `projection` property likewise waits for the projection to be
defined, and only then sets the attribute (see "Projection change"). If none
is, it reports the uncaught error `Undefined projection: <name>` (a page
error) and leaves the viewer as it was: its `projection` and what it draws.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference)                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| MapML-OpenLayers | yes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| MapML-MapLibre   | yes, since its `cross-port: layers/CustomProjectionLayers` commit (it had no custom projections, and drew an undefined projection at once) and its `cross-port: elements/mapml-viewer/mapml-viewer-unknown-projection` commit (the property set the attribute at once, and the name was only warned about) and its `cross-port: mapml-viewer/customTCRS` commit (where the bounds reached left of or above the origin, the map couldn't show that part: it was outside MapLibre's world) |

## Projection change

As in MapML.js (the `projection` case of the viewers'
`attributeChangedCallback`), setting a viewer's `projection` redraws the map
in that CRS: every `<map-layer>` is rebuilt in it (so each `<map-extent>`'s
`disabled` says whether it matches), the history starts over, debug mode is
redrawn, and `map-projectionchange` is dispatched once that has settled.

The map keeps its centre (`lat`, `lon`) and its scale: it lands on the new
CRS's zoom level whose resolution, in metres per pixel, is nearest by ratio
the one in use (the coarser of two equally near; a degree counts as
2π·6378137/360 m), within the layers' zoom range. The zoom number alone would
move the map: OSMTILE zoom 3 is 19568 m/px and CBMTILE zoom 3 is 7938 m/px,
so the map lands on CBMTILE zoom 1 (22490 m/px).

A `<map-layer>`, inline or remote, whose content is in another projection
than its map's, and that has a `<map-link rel="alternate">` with the map's
`projection`, follows it (MapML.js `selectAlternateOrChangeProjection`):
its `src` becomes the link's `href`, resolved against the document the link
is in, and it loads that document as when `src` is set, whether it is the
map's only layer or not, also when `src` is set later. The document is
fetched once; its own alternates (e.g. one back to the document the layer
came from) aren't followed. Its relative `tref`s resolve against it, its
`<map-title>` is the layer's `label`, and the layer isn't `disabled`. A map's
only layer with an extent in the map's projection doesn't switch the map,
whatever its other extents are in.

A layer whose content is in another projection than its map's, and that has
no `<map-link rel="alternate">` in the map's projection, switches the map to
its own projection when it is the map's only layer (MapML.js
`selectAlternateOrChangeProjection`); its `whenReady()` settles once it has
been rebuilt in that projection. Following a `<map-a>` link to such a layer
(`_parent`, or `_self` from the map's only layer) therefore switches the map,
and then zooms to the new layer, or to the link's location.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference), since its `cross-port: contract — projection change keeps the scale` commit (it kept the zoom number) and its `cross-port: core/projectionChange` commit (after a `_self` link to a layer in another projection, the switch sometimes restored the old view after the zoom to the new layer)                                                                                                                                                                                                                                        |
| MapML-OpenLayers | yes, since its `cross-port: contract — projection change keeps the scale` commit (it compared WGS84's degrees per pixel with metres, so OSMTILE zoom 3 went to WGS84 zoom 0, and back to OSMTILE zoom 18) and its `cross-port: core/projectionChange` commit (after a `_self` link to a layer in another projection, the switch always restored the old view after the zoom to the new layer) and its `cross-port: mapml-viewer/customTCRS` commit (a `<map-layer src>` the switch rebuilt while its document was still loading got that document twice) |
| MapML-MapLibre   | yes, since its `cross-port: contract — projection change keeps the scale` commit (it kept the zoom number) and its `cross-port: core/projectionChange` commit (a map's only layer in another projection was disabled instead of switching the map); but it can't zoom out further than the level at which the world fills the map's height (in a 500 px high OSMTILE map, zoom 1), so a layer that would be zoomed to below it isn't                                                                                                                     |

## View modes: `view`, `pitch`, `bearing`

Capability `view` ([PLAN.md](PLAN.md), D3): only implementations that
declare it provide what follows. The others ignore the attributes and the
`view` and `compass` tokens of `controlslist`, and draw the same markup as a
flat map.

A viewer's `view` attribute selects its camera: `map` (the default; flat and
north-up), `globe` (the Web Mercator map wrapped on a sphere) or
`perspective` (the flat map seen from a tilted camera). The `view` property
returns the camera in use. The attribute is live: setting it, or assigning
the property, switches the camera. An unknown value warns and gives `map`.
`globe` is OSMTILE only: in another projection it warns
(`view="globe" needs projection="OSMTILE"`) and the map stays flat, with
`view` returning `map`.

`pitch` (tilt) and `bearing` (rotation), in degrees, set the initial camera
of `globe` and `perspective` views, and their properties return the camera's
current values. Switching into `perspective` without a pitch tilts the
camera 60°. In `map` view the camera is flat and north-up: `pitch` and
`bearing` are 0, and the attributes are removed.

`setView({ view, lat, lon, zoom, pitch, bearing })` moves the camera in one
move (one `map-moveend`); every option is optional and defaults to the
current value. Each switch of camera is a history entry, and `back()`,
`forward()` and `reload()` restore an entry's camera along with its centre
and zoom.

In every view, as in MapML.js's flat map, the zoom gestures (wheel,
buttons, keys, double-click, pinch) end on a whole zoom level, in one move,
and a wheel-out at the minimum zoom never zooms in (a map taller than the
world at its minimum stays where it is). On a globe, zoom `z` is the
globe's size: the zoom-`z` world wrapped on a sphere, its equator at level
`z`'s resolution. So the globe is the same size at the same zoom whatever
the latitude of its centre, a pan keeps the zoom, and the scale at the
centre is `1 / cos(lat)` finer than the flat map's at that zoom. Where the
implementation draws a globe as a flat map when zoomed in (MapML-MapLibre:
from MapML zoom 13 in OSMTILE), the zoom there is the flat map's, and the
two meet across a fade below it, where a pan can leave the zoom between
levels until it settles on the nearest one. Switching view keeps the zoom.

On a globe the `scale-control` (see "Scale bar") is measured across the
100 px centred on the map, at half its height, not from its left edge:
there the globe's surface is foreshortened towards its limb, or isn't the
globe at all, but the sky beside it (at zoom 5 over Canada a wide map's
left edge read `1 m`). Rounding, units and `aria-label` are unchanged.

The `view-control` (opt-in) is one button that switches to the next camera in
the cycle `map` → `globe` → `perspective` → `map`, skipping `globe` outside
OSMTILE. It is named with the locale's `btnView`, the current camera and the
next one: `View: Perspective (Map)` in English. The `compass-control`
(opt-in) is one button, named with the locale's `btnCompass` ("Reset bearing
to north"), which turns the map north-up (`bearing` 0) and keeps its tilt.

Under a `globe` or `perspective` camera, a `rel="image"` or `rel="query"`
request still describes a flat Web Mercator image of the view: its GCRS
latitudes stay within the Web Mercator limit (±85.0511°), and its
`units="map"` `i`/`j` are the clicked point's position in the request's
bounds at its width and height, not the pixel clicked on the screen.

| Implementation   | Conforms?                                                                                                                                                                                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MapML-Leaflet    | no capability (ignores `view`, `pitch`, `bearing` and the tokens)                                                                                                                                                                                                             |
| MapML-OpenLayers | no capability (likewise)                                                                                                                                                                                                                                                      |
| MapML-MapLibre   | yes, since its `cross-port: mapml-viewer/viewAttribute` commits (the first added the `view-control` and `compass-control` testids; the second made a globe's zoom its size, which a pan used to change, and kept wheel zooms on whole levels in one move, at the minimum too) and its `cross-port: contract — a globe's scale bar is measured at its centre` commit (measured from the map's left edge, beside a wide map's globe, it read 1 m, millions of px long) |

## Fitting the map to a box: `zoomToExtent`

As in MapML.js (`zoomToExtent`, which is Leaflet's `fitBounds`), a viewer's
`zoomToExtent(west, south, east, north)` moves the map to the deepest whole
zoom level, within the map's zoom range, at which the longitude/latitude
box fits in the map: the box's size is that of its north-west to south-east
corners in the map's projection, and the map is centred on the middle of
its south-west and north-east corners in that projection.

| Implementation   | Conforms?                                                                   |
| ---------------- | --------------------------------------------------------------------------- |
| MapML-Leaflet    | yes (the reference)                                                         |
| MapML-OpenLayers | yes, since its `cross-port: mapml-viewer/mapml-viewer` commit (it had none) |
| MapML-MapLibre   | yes, since its `cross-port: mapml-viewer/mapml-viewer` commit (it had none) |

## Public API that specs may use

The elements' documented API: attributes and properties (`lat`, `lon`,
`zoom`, `projection`, `controls`, `controlsList`, `width`, `height`,
`extent`, `layers`, `label`, `checked`, `hidden`, `opacity`, ...), methods
(`zoomTo`, `zoomToExtent`, `back`, `forward`, `reload`, `toggleDebug`,
`defineCustomProjection`, `matchMedia`, `whenReady`, `mapml2geojson`, ...)
and events (`map-moveend`, `zoomend`, `map-change`, `loadedmetadata`, ...).
`zoomend` is dispatched on the viewer after the map's zoom has changed, with
`zoom` (and so `matchMedia('(map-zoom: …)')`) already reflecting the new
zoom. `loadedmetadata` is dispatched on a `<map-layer>` at the end of its
initialisation, when it is ready (a `<map-layer src>` once its document is
in its shadow root), with `detail.target` the layer (MapML.js `layer.js`;
MapML-MapLibre since its `cross-port: port tests — batch 9` commit, which
didn't dispatch it). `error` is dispatched on a `<map-layer src>` whose
response isn't OK or isn't a MapML document, with `detail.target` the
layer; nothing is put in its shadow root, its `whenReady()` rejects, and the
other layers draw on (MapML.js `layer.js`; MapML-OpenLayers since its
`cross-port: port tests — batch 9` commit, which didn't dispatch it, and
MapML-MapLibre since the same commit, whose `detail` had no `target`).

A viewer's API can be relied on once its element is defined
(`customElements.whenDefined()`) and its `whenReady()` has resolved. An
implementation may define its elements, and add their API, asynchronously:
gcds-ext-map, a lazily loaded Stencil component, has its viewer's
`matchMedia`, `extent`, `zoomTo`, ... some 70ms after `DOMContentLoaded`.
MapML.js happens to have them by `DOMContentLoaded`. A fixture that scripts
the viewer waits for both first.

The same holds for every element with a `whenReady()` (`<map-layer>`,
`<map-extent>`, `<map-link>`, `<map-feature>`, ...): a spec or fixture that
adds one waits for its `whenReady()`, where it has one, before using its
API, its `extent` included, or a layer's or viewer's API that depends on it.
MapML.js upgrades an element synchronously as it is inserted, so it often
has the API at once (MapML-OpenLayers and MapML-MapLibre have it at once,
and not every element of theirs has a `whenReady()`); gcds-ext-map's lazily
loaded components have it a moment later (decided 2026-12-12).

The markup of an implementation's elements may also carry what its
component framework adds when it upgrades them: gcds-ext-map, built with
Stencil, marks each element `class="hydrated"` and leaves empty comments
(`<!---->`). A spec comparing markup leaves both out
(`test/helpers/markup.js`; decided 2026-12-12).

As in MapML.js, a viewer's `lat`, `lon` and `zoom` are numbers read from
its attributes. The map writes the attributes only when it moves, so an
author's stay as written until then. Setting the properties, or the
attributes, writes the attributes and doesn't move the map (`zoomTo()` does
that); the `zoom` setter keeps the whole part of a value from 0 to 25 and
ignores anything else.

As in MapML.js, a `<map-layer src>`'s content (from its `<map-head>` and
`<map-body>`) is in the layer's open shadow root once it has loaded, and the
`<map-feature>`s of a `<map-link rel="features">` response are in the link's
open shadow root.

Only the document of a layer's latest load is put there, once: a layer
removed and added again while its document loads (a projection change does
that to every layer), or given another `src`, drops that document when it
arrives. MapML.js (before its "Drop a remote layer's content when the
layer was removed while it loaded" commit), gcds-ext-map (before its
backport of that commit) and MapML-OpenLayers (before its `cross-port:
mapml-viewer/customTCRS` commit) grafted both documents.

Anything else a spec relies on must be added to this document first.
