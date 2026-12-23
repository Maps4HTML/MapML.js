/* 
implemented for both mapml-viewer and web-map; however web-map does not focus on map element in the browser resulting in NVDA 
not being able to read out map-caption and stating that it's an interactive map region
*/
import { Util } from './mapml/utils/Util.js';

export class HTMLMapCaptionElement extends HTMLElement {
  constructor() {
    super();
  }

  // called when element is inserted into DOM (setup code)
  connectedCallback() {
    if (
      this.parentElement.nodeName === 'MAPML-VIEWER' ||
      this.parentElement.nodeName === 'MAP'
    ) {
      setTimeout(() => {
        // Only the map's caption should manage the aria-label: the first, or
        // of several in different languages, the one in the map's language
        if (Util.mapCaption(this.parentElement) !== this) {
          return;
        }

        // calls MutationObserver; needed to observe changes to content between <map-caption> tags and update to aria-label
        let mapcaption = this.textContent;

        this.observer = new MutationObserver(() => {
          let mapcaptionupdate = this.textContent;

          if (mapcaptionupdate !== mapcaption) {
            this.parentElement.setAttribute('aria-label', this.textContent);
          }
        });

        this.observer.observe(this, {
          characterData: true,
          subtree: true,
          attributes: true,
          childList: true
        });

        // don't change aria-label if one already exists from user  (checks when element is first created)
        if (!this.parentElement.hasAttribute('aria-label')) {
          const ariaLabel = this.textContent;
          this.parentElement.setAttribute('aria-label', ariaLabel);
        }
      }, 0);
    }
  }
  disconnectedCallback() {
    if (this.observer) this.observer.disconnect();
  }
}
