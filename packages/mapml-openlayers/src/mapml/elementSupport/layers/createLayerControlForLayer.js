/**
 * Builds the per-layer `<fieldset>` for the layer control. Ported from
 * MapML.js's `createLayerControlForLayer.js` (`createLayerControlHTML`), kept as
 * its own module so the two implementations diff 1:1.
 *
 * Mirrors the DOM shape and event handling of the MapML.js original: checkbox
 * -> visibility, remove, settings toggle, opacity, alternate styles, nested
 * `<map-extent>` sublayers, drag-reorder, and the disabled/italicized state.
 */
import {
  nextControlId,
  settingsControlSvg,
  enableLayerControlReorder
} from './layerControlUtils.js';
import { contentRoot } from '../../utils/contentRoot.js';

export function createLayerControlForLayer(layerEl, locale) {
  // One root for every content lookup below, as in MapML.js.
  const mapml = contentRoot(layerEl);

  const fieldset = document.createElement('fieldset');
  fieldset.className = 'mapml-layer-item';
  fieldset.setAttribute('aria-grabbed', 'false');
  // Back-reference used by the layer-control context menu (Zoom/Copy Layer)
  // and by the drag-reorder commit (maps a control row back to its element).
  fieldset._layerControlElement = layerEl;

  const properties = document.createElement('div');
  properties.className = 'mapml-layer-item-properties';
  fieldset.appendChild(properties);

  const settings = document.createElement('div');
  settings.className = 'mapml-layer-item-settings';
  settings.hidden = !layerEl._settingsExpanded;
  fieldset.appendChild(settings);

  // Toggle: checkbox + name
  const toggleLabel = document.createElement('label');
  toggleLabel.className = 'mapml-layer-item-toggle';
  properties.appendChild(toggleLabel);

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'leaflet-control-layers-selector';
  checkbox.checked = layerEl.checked;
  checkbox.addEventListener('change', () => {
    // Reflecting `checked` toggles group visibility via
    // attributeChangedCallback; `map-change` is the user-interaction signal
    // (MapML.js's changeCheck contract), distinct from programmatic writes.
    layerEl.checked = checkbox.checked;
    layerEl.dispatchEvent(new CustomEvent('map-change'));
  });
  toggleLabel.appendChild(checkbox);
  // Stamped for toggleLayerControlDisabled (disable/italicize when the layer
  // is out of view/zoom or projection-mismatched).
  layerEl._layerControlCheckbox = checkbox;

  const nameSpan = document.createElement('span');
  nameSpan.className = 'mapml-layer-item-name';
  const nameId = `mapml-layer-item-name-${nextControlId()}`;
  nameSpan.id = nameId;
  // textContent (not innerHTML) so a malicious label can't inject markup.
  nameSpan.textContent = layerEl.label;
  fieldset.setAttribute('aria-labelledby', nameId);
  toggleLabel.appendChild(nameSpan);
  layerEl._layerControlLabel = nameSpan;

  // Controls: remove + settings buttons
  const controls = document.createElement('div');
  controls.className = 'mapml-layer-item-controls';
  properties.appendChild(controls);

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'mapml-layer-item-remove-control mapml-button';
  removeBtn.title = locale.lmRemoveLayer;
  removeBtn.innerHTML = "<span aria-hidden='true'>&#10005;</span>";
  removeBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    layerEl.remove();
  });
  controls.appendChild(removeBtn);

  const settingsBtn = document.createElement('button');
  settingsBtn.type = 'button';
  settingsBtn.className = 'mapml-layer-item-settings-control mapml-button';
  settingsBtn.title = locale.lmLayerSettings;
  settingsBtn.setAttribute('aria-expanded', String(layerEl._settingsExpanded));
  const iconHost = document.createElement('span');
  iconHost.className = 'mapml-button-icon';
  iconHost.setAttribute('aria-hidden', 'true');
  iconHost.appendChild(settingsControlSvg());
  settingsBtn.appendChild(iconHost);
  settingsBtn.addEventListener('click', () => {
    const willOpen = Boolean(settings.hidden);
    settings.hidden = !willOpen;
    layerEl._settingsExpanded = willOpen;
    settingsBtn.setAttribute('aria-expanded', String(willOpen));
  });
  controls.appendChild(settingsBtn);

  // Opacity control
  const opacityDetails = document.createElement('details');
  opacityDetails.className = 'mapml-layer-item-opacity mapml-control-layers';
  settings.appendChild(opacityDetails);
  layerEl._opacityControl = opacityDetails;

  const opacitySummary = document.createElement('summary');
  opacitySummary.textContent = locale.lcOpacity;
  const summaryId = `mapml-layer-item-opacity-${nextControlId()}`;
  opacitySummary.id = summaryId;
  opacityDetails.appendChild(opacitySummary);

  const opacitySlider = document.createElement('input');
  opacitySlider.type = 'range';
  opacitySlider.min = '0';
  opacitySlider.max = '1';
  opacitySlider.step = '0.1';
  opacitySlider.value = String(layerEl.getLayerGroup().getOpacity());
  opacitySlider.setAttribute('aria-labelledby', summaryId);
  opacitySlider.addEventListener('input', () => {
    layerEl.setOpacity(Number(opacitySlider.value));
  });
  opacityDetails.appendChild(opacitySlider);
  layerEl._opacitySlider = opacitySlider;

  // Legend, after the opacity, as in MapML.js
  if (layerEl._legendUrl) {
    // `_legendUrl` is scheme-allowlisted by map-layer's `_parseLegend`, so it
    // is safe to assign to `.href` and `.src`; `noopener noreferrer` closes the
    // reverse-tabnabbing and referrer-leak channels for the author-supplied
    // cross-origin destination.
    const legendControl = document.createElement('details');
    legendControl.className = 'mapml-layer-item-legend mapml-control-layers';
    const legendSummary = document.createElement('summary');
    legendSummary.textContent = locale.lmLegend;
    legendControl.appendChild(legendSummary);

    const legendLink = document.createElement('a');
    legendLink.href = layerEl._legendUrl;
    legendLink.target = '_blank';
    legendLink.rel = 'noopener noreferrer';
    legendLink.draggable = false;
    legendLink.className = 'mapml-layer-item-legend-link';

    const legendImage = document.createElement('img');
    legendImage.alt = `${layerEl.label} ${locale.lmLegend}`;
    // as the link's `noreferrer`: loading the image doesn't tell the
    // author-supplied host which page it is shown on
    legendImage.referrerPolicy = 'no-referrer';
    legendImage.loading = 'lazy';
    legendImage.decoding = 'async';
    legendImage.className = 'mapml-layer-item-legend-image';
    // last, once the policy and lazy loading are in place
    legendImage.src = layerEl._legendUrl;
    legendImage.addEventListener('error', () => {
      legendLink.textContent = locale.lmOpenInNewTab;
      legendImage.remove();
    });

    legendLink.appendChild(legendImage);
    legendControl.appendChild(legendLink);
    settings.appendChild(legendControl);
  }

  // Alternate-style radio group (rel=style / self style). Ported from MapML.js
  // layer.js `getAlternateStyles`: only emitted when a layer advertises two or
  // more style links.
  const styleLinks =
    mapml?.querySelectorAll(
      'map-link[rel=style],map-link[rel="self style"],map-link[rel="style self"]'
    ) ?? [];
  if (styleLinks.length > 1) {
    const stylesControl = document.createElement('details');
    stylesControl.className = 'mapml-layer-item-style mapml-control-layers';
    const stylesSummary = document.createElement('summary');
    stylesSummary.textContent = locale.lmStyle;
    stylesControl.appendChild(stylesSummary);
    for (const link of styleLinks) {
      const option = link.getLayerControlOption();
      if (option) stylesControl.appendChild(option);
    }
    settings.appendChild(stylesControl);
    layerEl._styles = stylesControl;
  }

  // Grouped extents (sublayers) fieldset
  const extentsFieldset = document.createElement('fieldset');
  extentsFieldset.className = 'mapml-layer-grouped-extents';
  extentsFieldset.setAttribute('aria-label', locale.lcSublayers);
  let visibleExtentCount = 0;
  for (const ext of mapml?.querySelectorAll('map-extent:not([hidden])') ?? []) {
    extentsFieldset.appendChild(ext.getLayerControlHTML(locale));
    visibleExtentCount += 1;
  }
  if (visibleExtentCount === 0) {
    extentsFieldset.setAttribute('hidden', '');
  }
  settings.appendChild(extentsFieldset);

  // Reflect the current disabled state onto the freshly built controls (the
  // control is rebuilt on every `mapml:layerschanged`, so re-apply here).
  layerEl.toggleLayerControlDisabled?.();

  // Drag-to-reorder this layer among its siblings. On drop the reordered
  // control rows drive the DOM order of the `<map-layer>` elements and the OL
  // layer-collection order (render stacking). Ported from MapML.js
  // createLayerControlForLayer.js.
  enableLayerControlReorder(fieldset, {
    mapEl: layerEl.getMapEl(),
    commit: (controls) => {
      const mapEl = layerEl.getMapEl();
      // Re-order the <map-layer> elements to match the new control order.
      // `data-moving` suppresses the disconnect/connect teardown+rebuild while
      // the element is relocated (MapML.js layer.js guard).
      for (const row of controls.children) {
        const el = row._layerControlElement;
        if (!el) continue;
        el.setAttribute('data-moving', '');
        mapEl.insertAdjacentElement('beforeend', el);
        el.removeAttribute('data-moving');
      }
      // Bring the OL layer collection into the new DOM order so rendering
      // stacking follows (OL breaks z-index ties by collection order).
      mapEl._reorderLayerGroups();
    }
  });

  return fieldset;
}
