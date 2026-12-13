// Mirrors MapML.js's `grunt experiments` copy step: clean the experiments
// checkout's dist/MapML-OpenLayers/dist folder, then copy this build's dist
// output into it so the experiments site runs against MapML-OpenLayers.
import { existsSync, rmSync, cpSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, '..');

const src = resolve(projectRoot, 'dist');
// The experiments checkout is beside the MapML.js repository.
const dest = resolve(
  projectRoot,
  '../../../experiments/dist/MapML-OpenLayers/dist'
);

if (!existsSync(src)) {
  console.error(
    `Build output not found at ${src}. Run "npm run build" before copying.`
  );
  process.exit(1);
}

rmSync(dest, { recursive: true, force: true });
cpSync(src, dest, { recursive: true });

console.log(`Copied ${src} -> ${dest}`);
