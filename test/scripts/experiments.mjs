// Publish one or all MapML.js-derived implementations to the `experiments`
// checkout beside the MapML.js repository, by running each project's own
// `experiments` target (which builds, then copies dist/ into
// experiments/dist/<name>/dist, where <name> is MapML-Leaflet for MapML.js).
// gcds-ext-map has no such target: this script builds it and copies its dist
// into experiments/dist/gcds-ext-map/dist/gcds-ext-map.
//
// Usage:
//   node scripts/experiments.mjs [<impl>... | all] [options]
//
//   <impl>         MapML.js | MapML-OpenLayers | MapML-MapLibre | gcds-ext-map,
//                  or an alias (leaflet, openlayers/ol, maplibre/ml, gcds).
//                  Default: all.
//   --no-build     Don't build; copy each project's existing dist/ only.
//   --siblings DIR Where the experiments and gcds-ext-map checkouts live
//                  (default: the MapML.js repository's parent; or set
//                  MAPML_SIBLINGS).
//
// Examples:
//   node scripts/experiments.mjs
//   node scripts/experiments.mjs ol maplibre
//   node scripts/experiments.mjs all --no-build
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  IMPLEMENTATIONS,
  SIBLINGS,
  findImpl,
  implDir,
  installDir
} from '../implementations.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLISHED = IMPLEMENTATIONS.filter((i) => i.experiments);

function parseArgs(argv) {
  const opts = {
    impls: [],
    build: true,
    siblings: SIBLINGS
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--no-build') opts.build = false;
    else if (a === '--siblings') opts.siblings = resolve(argv[++i]);
    else if (a === '-h' || a === '--help') usage(0);
    else if (a.startsWith('-')) usage(1, `Unknown option ${a}`);
    else if (a === 'all') opts.impls.push(...PUBLISHED);
    else {
      const impl = findImpl(a);
      if (!impl) usage(1, `Unknown implementation "${a}"`);
      if (!impl.experiments) usage(1, `${impl.name} has no experiments target`);
      opts.impls.push(impl);
    }
  }
  if (!opts.impls.length) opts.impls = [...PUBLISHED];
  opts.impls = [...new Set(opts.impls)];
  return opts;
}

function usage(code, msg) {
  if (msg) console.error(msg + '\n');
  const header = readFileSync(fileURLToPath(import.meta.url), 'utf8')
    .split('\n')
    .filter((l, i, all) => all.slice(0, i + 1).every((x) => x.startsWith('//')))
    .map((l) => l.replace(/^\/\/ ?/, ''));
  console.log(header.join('\n'));
  process.exit(code);
}

function run(cmd, args, cwd) {
  console.log(`\n$ ${[cmd, ...args].join(' ')}   (in ${cwd})`);
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit' });
  if (r.error) throw r.error;
  return r.status ?? 1;
}

// For an implementation without its own experiments target: copy its build
// (the files run.mjs copies into mapml-test's dist/) into experiments/<dest>.
function copyDist(impl, src) {
  const from = join(src, impl.dist);
  const to = join(experiments, impl.experiments.dest);
  console.log(`\nCopying ${from} to ${to}`);
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  const skip = new Set((impl.exclude ?? []).map((item) => join(from, item)));
  for (const item of impl.include ?? ['.']) {
    cpSync(join(from, item), join(to, item), {
      recursive: true,
      filter: (s) => !skip.has(s)
    });
  }
}

const opts = parseArgs(process.argv.slice(2));
const experiments = join(opts.siblings, 'experiments');
if (!existsSync(experiments)) {
  console.error(`No experiments checkout at ${experiments}. Use --siblings DIR.`);
  process.exit(1);
}

const results = {};
for (const impl of opts.impls) {
  console.log(`\n=== ${impl.name} ===`);
  try {
    const src = implDir(impl, opts.siblings);
    const installed = installDir(impl, src);
    if (!existsSync(join(installed, 'node_modules'))) {
      throw new Error(
        `${installed} has no node_modules; run \`npm ci\` there first.`
      );
    }
    // The copy steps clear the destination first, so never copy a missing build.
    if (!opts.build && !existsSync(join(src, impl.dist, impl.entry))) {
      throw new Error(
        `${join(src, impl.dist, impl.entry)} not found; build it first (drop --no-build).`
      );
    }
    if (impl.experiments.dest) {
      if (opts.build) {
        const [cmd, ...args] = impl.build;
        const status = run(cmd, args, src);
        if (status !== 0) throw new Error(`exit ${status}`);
      }
      if (!existsSync(join(src, impl.dist, impl.entry))) {
        throw new Error(
          `${join(src, impl.dist, impl.entry)} not found after the build.`
        );
      }
      copyDist(impl, src);
    } else {
      const [cmd, ...args] = opts.build
        ? impl.experiments.build
        : impl.experiments.copy;
      const status = run(cmd, args, src);
      if (status !== 0) throw new Error(`exit ${status}`);
    }
    results[impl.name] = 'ok';
  } catch (e) {
    console.error(`\n${impl.name}: ${e.message}`);
    results[impl.name] = `failed: ${e.message}`;
  }
}

console.log(`\n=== ${opts.build ? 'Built and copied' : 'Copied'} to ${experiments} ===`);
for (const [name, r] of Object.entries(results)) console.log(`${name}: ${r}`);
process.exit(Object.values(results).every((r) => r === 'ok') ? 0 : 1);
