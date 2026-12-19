# Release Guide
**Publishing packages to npmjs.com / NPM**

One package, `@maps4html/mapml`, releases all three implementations. In the
root `package.json` verify the name and update the version; it is the
release's only version (the packages under `packages/` are private, and each
bundle's banner comment reads the root's).

```json
{
    "name": "@maps4html/mapml",
    "version":  "X.X.X",
    ...
    "files": [
      "dist",
      "LICENSE.md",
      "README.md",
      "CONTRIBUTING.md"
    ]
}
```

Keep the `files` array as an explicit allowlist. Do **not** delete it: with no
`files` field, npm publishes the entire repo minus standard ignores (`src/`,
`test/`, configs, etc.), which bloats the package and leaks dev files. Avoid
globs like `"*.md"` here — they can sweep in transient files (e.g. per-release
notes) you did not intend to ship. Add a new entry only when a file genuinely
needs to ship, and prefer stable filenames over version-specific ones.

Release notes are **not** shipped in the npm tarball — they live on the GitHub
release (see "Preparing release notes" below), so there is nothing to add here
for them.

Build and test the release from a clean install, at the root:

```bash
npm ci
npm run build    # builds the three, then assembles dist/ (scripts/dist.mjs)
npm test         # the cross-port suite against the three release folders
```

`dist/` then holds:

- at its root, MapML.js (on Leaflet), exactly as in earlier releases, so pages
  that load `dist/mapml.js` from a CDN keep working;
- `dist/mapml-leaflet/`, `dist/mapml-openlayers/` and `dist/mapml-maplibre/`,
  each implementation's build, with a `mapml.js` at its root;
- `dist/mapml-loader.js`, which loads the implementation a page's `data-impl`
  names.

You are distributing Leaflet, OpenLayers, MapLibre, proj4 and more, so their
license texts must go with the builds: the root `LICENSE.md` has MapML.js's
dependencies', and each port's `LICENSE.md` (with the packages its bundle
includes) is copied into its `dist/` folder. When a port's bundle starts
including another package, add that package's license to its `LICENSE.md`.

Verify the exact contents of the tarball before publishing:
```bash
npm pack --dry-run
```

Open the command prompt and cd into the root of the MapML.js repository.

Type in –
```bash
npm login
```
– fill in your NPM credentials, then publish using:
```bash
npm publish --access=public
```
When it publishes successfully you should see:
```bash
+@maps4html/mapml@X.X.X
```

**Preparing release notes**

Release notes live on the GitHub release, not in the repo or the npm package.
To write them ahead of time and still be able to edit before publishing, draft
them in a local, **uncommitted** scratch file (any name, e.g.
`RELEASE-NOTES-X.Y.Z.md`). Seed the file from the commit history since the last tag, 
replacing `<previous-tag>` with the actual prior release tag (e.g. `v0.18.0`):

```bash
git log <previous-tag>..HEAD --pretty=format:'- %s (%h, %an)'
```

**GitHub release procedure**

Create the release from the canonical `Maps4HTML/MapML.js` repository so the tag
and release are authoritative. Two options:

_Via the web UI:_ visit the [release page](https://github.com/Maps4HTML/MapML.js/releases)
and click `Draft a new release`. In the `Choose a tag` dropdown, type the new
`vX.Y.Z` tag (GitHub creates it on publish), set the target to the merged
release commit on `main`, paste in your notes, and publish.

**Publishing packages to GitHub**

Create a personal access (classic) token on [GitHub](https://github.com/settings/tokens/new)
and check `write:packages` and `delete:packages`.

Open the command prompt and cd into the root of the MapML.js repository. Enter:
```bash
npm login --scope=@Maps4HTML --registry=https://npm.pkg.github.com
``` 
For the credentials, enter:
```bash
Username: GitHub username
Password: Personal access token
Email: GitHub email
```
In `package.json`, add: 
```json
"publishConfig": {
  "registry":"https://npm.pkg.github.com"
},
```
Publish to GitHub using:
```bash
npm publish
```
When it publishes successfully you should see:
```bash
+@maps4html/mapml@X.X.X
```
Now `"publishConfig"` can be removed from `package.json`.