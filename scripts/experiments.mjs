// Publish one or all MapML implementations to the `experiments` checkout
// beside the MapML.js repository.
//
// The three in this repository are built at the root (npm run build:<impl>,
// which assembles dist/mapml-<impl>/), and their release folder is copied to
// the same place in experiments' dist/ (dist/mapml-leaflet/, ...), with
// dist/mapml-loader.js, so experiments' dist/ is laid out as the release's.
// gcds-ext-map, a sibling checkout, is built there and its dist copied to
// experiments/dist/gcds-ext-map/, where experiments' templates/gcds-ext-map.js
// loads it.
//
// Usage:
//   node scripts/experiments.mjs [<impl>... | all] [options]
//
//   <impl>         MapML-Leaflet | MapML-OpenLayers | MapML-MapLibre | gcds-ext-map,
//                  or an alias (leaflet, openlayers/ol, maplibre/ml, gcds).
//                  Default: all.
//   --no-build     Don't build; copy each one's existing build.
//   --siblings DIR Where the experiments and gcds-ext-map checkouts live
//                  (default: the MapML.js repository's parent; or set
//                  MAPML_SIBLINGS).
//
// Examples:
//   npm run experiments
//   npm run experiments -- ol maplibre
//   npm run experiments:copy -- leaflet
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
} from '../test/implementations.js';
import { LOADER, releaseDir } from './dist.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLISHED = IMPLEMENTATIONS.filter((i) => i.experiments);

function parseArgs(argv) {
  const opts = { impls: [], build: true, siblings: SIBLINGS };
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
      if (!impl.experiments)
        usage(1, `${impl.name} isn't published to experiments`);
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

// Where an implementation's build is, and the files of it to copy.
function source(impl, src) {
  if (impl.release) {
    return {
      from: releaseDir(impl.release),
      include: impl.experiments.include ?? null,
      exclude: []
    };
  }
  return {
    from: join(src, impl.dist),
    include: impl.include,
    exclude: impl.exclude ?? []
  };
}

function copy(impl, src, experiments) {
  const { from, include, exclude } = source(impl, src);
  const to = join(experiments, impl.experiments.dest);
  console.log(`\nCopying ${from} to ${to}`);
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  const skip = new Set(exclude.map((item) => join(from, item)));
  for (const item of include ?? ['.']) {
    cpSync(join(from, item), join(to, item), {
      recursive: true,
      filter: (s) => !skip.has(s)
    });
  }
}

const opts = parseArgs(process.argv.slice(2));
const experiments = join(opts.siblings, 'experiments');
if (!existsSync(experiments)) {
  console.error(
    `No experiments checkout at ${experiments}. Use --siblings DIR.`
  );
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
    if (opts.build) {
      const status = impl.release
        ? run('npm', ['run', `build:${impl.release}`], ROOT)
        : run(impl.build[0], impl.build.slice(1), src);
      if (status !== 0) throw new Error(`build: exit ${status}`);
    }
    // The copy clears the destination first, so never copy a missing build.
    const { from } = source(impl, src);
    const entry = impl.release ? 'mapml.js' : impl.entry;
    if (!existsSync(join(from, entry))) {
      throw new Error(
        `${join(from, entry)} not found; build it first (drop --no-build).`
      );
    }
    copy(impl, src, experiments);
    if (impl.release) {
      cpSync(join(ROOT, 'dist', LOADER), join(experiments, 'dist', LOADER));
    }
    results[impl.name] = 'ok';
  } catch (e) {
    console.error(`\n${impl.name}: ${e.message}`);
    results[impl.name] = `failed: ${e.message}`;
  }
}

console.log(
  `\n=== ${opts.build ? 'Built and copied' : 'Copied'} to ${experiments} ===`
);
for (const [name, r] of Object.entries(results)) console.log(`${name}: ${r}`);
process.exit(Object.values(results).every((r) => r === 'ok') ? 0 : 1);
