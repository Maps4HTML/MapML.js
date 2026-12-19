// Vite/Rollup plugin that resolves the virtual `generated-locale` module from
// the `mapml-extension` devDependency at build time — the single upstream
// source of truth for all MapML UI strings. Ported from MapML.js's
// `load-locales.js` (CommonJS rollup plugin) to ESM so DefaultMapOptions.js can
// keep its `import { locale, localeFr } from 'generated-locale'` line
// diffable against upstream. Nothing is vendored/committed: the strings are
// generated in-memory whenever Vite (dev, build, vitest) resolves the module.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// mapml-extension in this package's node_modules or the workspace's.
const require = createRequire(import.meta.url);

// Rollup/Vite virtual-module convention: resolve the public id to a `\0`-
// prefixed internal id so Vite's import-analysis leaves it alone.
const VIRTUAL_ID = 'generated-locale';
const RESOLVED_ID = '\0generated-locale';

export default function loadLocalePlugin() {
  return {
    name: 'load-locale',
    resolveId(source) {
      if (source === VIRTUAL_ID) return RESOLVED_ID;
      return null;
    },
    load(id) {
      if (id === RESOLVED_ID) {
        const enMessagesPath =
          require.resolve('mapml-extension/src/_locales/en/messages.json');
        const frMessagesPath =
          require.resolve('mapml-extension/src/_locales/fr/messages.json');

        const enMessages = JSON.parse(readFileSync(enMessagesPath, 'utf-8'));
        const frMessages = JSON.parse(readFileSync(frMessagesPath, 'utf-8'));

        // Flatten `{ key: { message, description } }` → `{ key: message }`,
        // dropping the extension-only metadata entries.
        const transformMessages = (messages) => {
          return Object.keys(messages).reduce((acc, key) => {
            if (key !== 'extName' && key !== 'extDescription') {
              acc[key] = messages[key].message;
            }
            return acc;
          }, {});
        };

        // The default locale's language is unknown (GlobalM.js gives
        // localeEn, its copy, 'en'); French knows its own, which an
        // extension catalogue may not say (yet).
        const locale = transformMessages(enMessages);
        const localeFr = { lang: 'fr', ...transformMessages(frMessages) };

        return `export const locale = ${JSON.stringify(locale)};
                export const localeFr = ${JSON.stringify(localeFr)};`;
      }
      return null;
    }
  };
}
