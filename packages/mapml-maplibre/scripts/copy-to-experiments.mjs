// Copies the built runtime bundle from `dist/` into the sibling `experiments`
// project beside the MapML.js repository, at `dist/MapML-MapLibre/dist`, so demos there load
// the freshly built polyfill.
//
// Run via `npm run experiments` (which builds first). Only the runtime
// files experiments consumes are copied: the main ESM bundle, its sourcemap,
// and the hashed MapLibre worker chunk under `assets/`. TypeScript
// declaration output (`*.d.ts`, `controls/`, `core/`, etc.) is intentionally
// skipped.
//
// The `assets/` folder is removed before copying because the worker filename
// carries a content hash that changes between builds; a plain copy would
// otherwise leave stale worker chunks behind.

import { cp, rm, access, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..');

const distDir = resolve(repoRoot, 'dist');
// The experiments checkout is beside the MapML.js repository.
const destDir = resolve(repoRoot, '../../../experiments/dist/MapML-MapLibre/dist');

async function fail(msg) {
  console.error(`copy:experiments — ${msg}`);
  process.exit(1);
}

// Top-level runtime files to mirror verbatim.
const topLevelFiles = ['mapml-maplibre.js', 'mapml-maplibre.js.map'];

try {
  await access(distDir);
} catch {
  await fail(`no dist/ found at ${distDir}. Run \`npm run build\` first.`);
}

try {
  await access(destDir);
} catch {
  await fail(
    `destination not found at ${destDir}.\n` +
      `Ensure the sibling \`experiments\` project is checked out next to the MapML.js repository.`
  );
}

for (const file of topLevelFiles) {
  const src = resolve(distDir, file);
  try {
    await access(src);
  } catch {
    await fail(`expected build output missing: dist/${file}`);
  }
  await cp(src, resolve(destDir, file));
}

// Refresh assets/ wholesale to drop stale hashed worker chunks.
const srcAssets = resolve(distDir, 'assets');
const destAssets = resolve(destDir, 'assets');
await rm(destAssets, { recursive: true, force: true });
await cp(srcAssets, destAssets, { recursive: true });

const copied = [...topLevelFiles, ...(await readdir(srcAssets)).map((f) => `assets/${f}`)];
console.log(`copy:experiments — copied ${copied.length} file(s) to ${destDir}:`);
for (const f of copied) console.log(`  ${f}`);
