// Build the MapML implementations and copy the release dist/ into the
// GeoServer MapML extension's viewer widget folder, which GeoServer serves at
// /geoserver/mapml/viewer/widget/:
//
//   widget/                     MapML.js (Leaflet), as before, so that
//                               widget/mapml.js stays where it was
//   widget/mapml-leaflet/       the same build
//   widget/mapml-openlayers/    MapML-OpenLayers
//   widget/mapml-maplibre/      MapML-MapLibre
//   widget/mapml-loader.js
//
// Source maps, type declarations and demo pages are left out. Each
// implementation's folder gets the LICENSE.md of the packages its bundle
// includes (the root LICENSE.md is MapML.js (Leaflet)'s, and goes in widget/
// and widget/mapml-leaflet/). GeoServer's own widget/README.md is kept.
//
// Usage:
//   node scripts/geoserver.mjs [options]
//
//   --no-build      Don't build; copy the existing dist/.
//   --geoserver DIR The GeoServer checkout (default: <siblings>/geoserver).
//   --siblings DIR  Where the GeoServer checkout lives (default: the MapML.js
//                   repository's parent; or set MAPML_SIBLINGS).
//
// Examples:
//   npm run geoserver
//   npm run geoserver -- --no-build --geoserver ~/src/geoserver
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SIBLINGS } from "../test/implementations.js";
import { DIST, LOADER, RELEASES } from "./dist.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const WIDGET = "src/extension/mapml/src/main/resources/viewer/widget";
const KEEP = new Set(["README.md"]);

function parseArgs(argv) {
  const opts = { build: true, siblings: SIBLINGS, geoserver: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--no-build") opts.build = false;
    else if (a === "--siblings") opts.siblings = resolve(argv[++i]);
    else if (a === "--geoserver") opts.geoserver = resolve(argv[++i]);
    else if (a === "-h" || a === "--help") usage(0);
    else usage(1, `Unknown argument ${a}`);
  }
  opts.geoserver ??= join(opts.siblings, "geoserver");
  return opts;
}

function usage(code, msg) {
  if (msg) console.error(msg + "\n");
  const header = readFileSync(fileURLToPath(import.meta.url), "utf8")
    .split("\n")
    .filter((l, i, all) => all.slice(0, i + 1).every((x) => x.startsWith("//")))
    .map((l) => l.replace(/^\/\/ ?/, ""));
  console.log(header.join("\n"));
  process.exit(code);
}

function skipped(name) {
  return (
    name.endsWith(".map") || name.endsWith(".d.ts") || name === "index.html"
  );
}

// Copy a dist/ folder, without what skipped() leaves out, or the folders
// that leaves empty.
function copyTrimmed(from, to) {
  let copied = 0;
  for (const name of readdirSync(from)) {
    const src = join(from, name);
    const dest = join(to, name);
    if (statSync(src).isDirectory()) {
      copied += copyTrimmed(src, dest);
    } else if (!skipped(name)) {
      mkdirSync(to, { recursive: true });
      cpSync(src, dest);
      copied++;
    }
  }
  return copied;
}

const opts = parseArgs(process.argv.slice(2));
const widget = join(opts.geoserver, WIDGET);
if (!existsSync(widget)) {
  console.error(
    `No GeoServer MapML widget folder at ${widget}. Use --geoserver DIR.`,
  );
  process.exit(1);
}

if (opts.build) {
  console.log(`\n$ npm run build   (in ${ROOT})`);
  const r = spawnSync("npm", ["run", "build"], { cwd: ROOT, stdio: "inherit" });
  if (r.error) throw r.error;
  if (r.status !== 0) process.exit(r.status ?? 1);
}

// The copy clears the destination first, so never copy a missing build.
const missing = [
  join(DIST, "mapml.js"),
  join(DIST, LOADER),
  ...Object.values(RELEASES).map((r) => join(DIST, r.dir, "mapml.js")),
].filter((f) => !existsSync(f));
if (missing.length) {
  console.error(
    `Not built: ${missing.join(", ")}. Build first (drop --no-build).`,
  );
  process.exit(1);
}

console.log(`\nCopying ${DIST} to ${widget}`);
for (const name of readdirSync(widget)) {
  if (!KEEP.has(name))
    rmSync(join(widget, name), { recursive: true, force: true });
}
const copied = copyTrimmed(DIST, widget);
const license = join(ROOT, "LICENSE.md");
cpSync(license, join(widget, "LICENSE.md"));
cpSync(license, join(widget, RELEASES.leaflet.dir, "LICENSE.md"));
for (const { dir } of Object.values(RELEASES)) {
  if (!existsSync(join(widget, dir, "LICENSE.md"))) {
    console.warn(`Warning: ${dir} has no LICENSE.md`);
  }
}
console.log(`Copied ${copied} files (and licenses) to ${widget}`);
