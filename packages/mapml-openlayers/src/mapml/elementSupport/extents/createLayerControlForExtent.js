/**
 * Builds the per-extent sub-`<fieldset>` for the layer control. Ported from
 * MapML.js's `createLayerControlForExtent.js` (`createLayerControlExtentHTML`),
 * kept as its own module so the two implementations diff 1:1.
 *
 * Mirrors the DOM shape and event handling of the MapML.js original: checkbox
 * -> visibility, remove, settings toggle, opacity.
 */
import {
  nextControlId,
  settingsControlSvg,
  enableLayerControlReorder
} from '../layers/layerControlUtils.js';
import { Util } from '../../utils/Util.js';
import { contentRoot } from '../../utils/contentRoot.js';

export function createLayerControlForExtent(extentEl, locale) {
  const fieldset = document.createElement('fieldset');
  fieldset.className = 'mapml-layer-extent';
  fieldset.setAttribute('aria-grabbed', 'false');
  // Back-reference used by the layer-control context menu (Zoom/Copy Extent)
  // and by the drag-reorder commit (maps a control row back to its element).
  fieldset._layerControlElement = extentEl;

  const properties = document.createElement('div');
  properties.className = 'mapml-layer-item-properties';
  fieldset.appendChild(properties);

  const settings = document.createElement('div');
  settings.className = 'mapml-layer-item-settings';
  settings.hidden = !extentEl._settingsExpanded;
  fieldset.appendChild(settings);

  // Toggle: checkbox + name
  const toggleLabel = document.createElement('label');
  toggleLabel.className = 'mapml-layer-item-toggle';
  properties.appendChild(toggleLabel);

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'leaflet-control-layers-selector';
  checkbox.checked = extentEl.checked;
  checkbox.addEventListener('change', () => {
    extentEl.checked = checkbox.checked;
    extentEl.dispatchEvent(new CustomEvent('map-change'));
  });
  toggleLabel.appendChild(checkbox);
  extentEl._layerControlCheckbox = checkbox;

  const nameSpan = document.createElement('span');
  nameSpan.className = 'mapml-extent-item-name';
  const nameId = `mapml-extent-item-name-${nextControlId()}`;
  nameSpan.id = nameId;
  nameSpan.textContent = extentEl.label;
  fieldset.setAttribute('aria-labelledby', nameId);
  toggleLabel.appendChild(nameSpan);
  extentEl._layerControlLabel = nameSpan;

  // Controls: remove + settings buttons
  const controls = document.createElement('div');
  controls.className = 'mapml-layer-item-controls';
  properties.appendChild(controls);

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'mapml-layer-item-remove-control mapml-button';
  removeBtn.title = locale.lmRemoveExtent;
  removeBtn.innerHTML = "<span aria-hidden='true'>&#10005;</span>";
  removeBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    extentEl.remove();
  });
  controls.appendChild(removeBtn);

  const settingsBtn = document.createElement('button');
  settingsBtn.type = 'button';
  settingsBtn.className = 'mapml-layer-item-settings-control mapml-button';
  settingsBtn.title = locale.lmExtentSettings;
  settingsBtn.setAttribute('aria-expanded', String(extentEl._settingsExpanded));
  const iconHost = document.createElement('span');
  iconHost.className = 'mapml-button-icon';
  iconHost.setAttribute('aria-hidden', 'true');
  iconHost.appendChild(settingsControlSvg());
  settingsBtn.appendChild(iconHost);
  settingsBtn.addEventListener('click', () => {
    const willOpen = Boolean(settings.hidden);
    settings.hidden = !willOpen;
    extentEl._settingsExpanded = willOpen;
    settingsBtn.setAttribute('aria-expanded', String(willOpen));
  });
  controls.appendChild(settingsBtn);

  // Opacity control
  const opacityDetails = document.createElement('details');
  opacityDetails.className = 'mapml-layer-item-details mapml-control-layers';
  settings.appendChild(opacityDetails);
  extentEl._opacityControl = opacityDetails;

  const opacitySummary = document.createElement('summary');
  opacitySummary.textContent = locale.lcOpacity;
  const summaryId = `mapml-extent-item-opacity-${nextControlId()}`;
  opacitySummary.id = summaryId;
  opacityDetails.appendChild(opacitySummary);

  const opacitySlider = document.createElement('input');
  opacitySlider.type = 'range';
  opacitySlider.min = '0';
  opacitySlider.max = '1';
  opacitySlider.step = '0.1';
  opacitySlider.value = String(extentEl.getLayerGroup().getOpacity());
  opacitySlider.setAttribute('aria-labelledby', summaryId);
  opacitySlider.addEventListener('input', () => {
    extentEl.setOpacity(Number(opacitySlider.value));
  });
  opacityDetails.appendChild(opacitySlider);
  extentEl._opacitySlider = opacitySlider;

  // Append each <map-select>'s persistent settings block (transcribed
  // <details><summary><select></details>), mirroring MapML.js's
  // createLayerControlForExtent.js `frag.appendChild(mapSelects[i].selectdetails)`.
  const mapSelects = extentEl.querySelectorAll(':scope > map-select');
  const selectDetails = [];
  if (mapSelects.length) {
    const frag = document.createDocumentFragment();
    for (const mapSelect of mapSelects) {
      if (mapSelect.selectdetails) {
        frag.appendChild(mapSelect.selectdetails);
        selectDetails.push(mapSelect.selectdetails);
      }
    }
    settings.appendChild(frag);
  }

  // Track the <map-select> settings blocks for toggleLayerControlDisabled.
  extentEl._selectdetails = selectDetails;

  // Reflect current disabled state onto the freshly built controls.
  extentEl.toggleLayerControlDisabled?.();

  // Drag-to-reorder this sub-layer among its siblings. `stopPropagation` keeps
  // the parent layer row from also starting a drag. On drop the reordered rows
  // drive the DOM order of the `<map-extent>` elements and the OL extent-group
  // order (render stacking). Ported from MapML.js createLayerControlForExtent.js.
  enableLayerControlReorder(fieldset, {
    mapEl: extentEl.getMapEl(),
    stopPropagation: true,
    commit: (controls) => {
      const layerEl = Util.getClosest(extentEl, 'map-layer');
      const node = contentRoot(layerEl);
      for (const row of controls.children) {
        const ext = row._layerControlElement;
        if (!ext) continue;
        // `data-moving` suppresses the disconnect/connect teardown while the
        // element is relocated (MapML.js map-extent.js guard).
        ext.setAttribute('data-moving', '');
        node.append(ext);
        ext.removeAttribute('data-moving');
      }
      // Bring the OL extent-group collection into the new DOM order; render
      // stacking follows collection order (content layers carry no zIndex).
      layerEl._reorderExtentGroups();
    }
  });

  return fieldset;
}
