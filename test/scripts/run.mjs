// Build one or all MapML.js-derived implementations, copy their build output
// into dist/<name>/, and run the e2e suite against each.
//
// Usage:
//   node scripts/run.mjs [<impl>... | all] [options] [-- <playwright args>]
//
//   <impl>         MapML-Leaflet | MapML-OpenLayers | MapML-MapLibre | gcds-ext-map,
//                  or an alias (leaflet, openlayers/ol, maplibre/ml, gcds).
//                  Default, and `all`: the three in this repository
//                  (packages/); gcds-ext-map, a sibling checkout, only when
//                  named.
//   --no-build     Don't build; copy the implementation's existing dist/.
//   --no-copy      Don't build or copy; test what is already in dist/<name>/.
//   --build-only   Build and copy, but don't run the tests.
//   --converted    Run only the specs marked "converted" in the committed
//                  porting.json (HEAD), i.e. conversions that have been
//                  committed. Any spec files after -- are run as well.
//   --siblings DIR Where external implementations' checkouts (gcds-ext-map)
//                  live (default: the MapML.js repository's parent; or set
//                  MAPML_SIBLINGS).
//   --one-projection[=CBMTILE|OSMTILE]
//                  Quicker, less thorough: in spec files that run in both
//                  CBMTILE and OSMTILE, run only the given projection's tests
//                  (default CBMTILE); every file still runs. Like any filtered
//                  run, it doesn't update porting.json.
//
// Examples:
//   node scripts/run.mjs ol -- test/e2e/core/mapElement.test.js
//   node scripts/run.mjs all --no-build -- --workers=2
//   node scripts/run.mjs all --converted
//   node scripts/run.mjs all --no-copy --one-projection=OSMTILE
//   node scripts/run.mjs maplibre --build-only
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assemble } from '../../scripts/dist.mjs';
import {
  IN_REPO,
  REPO_ROOT,
  SIBLINGS,
  buildInfoPath,
  distDir,
  findImpl,
  implDir,
  installDir
} from '../implementations.js';
import { updateStatus } from '../tools/status.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OTHER_PROJECTION = { CBMTILE: 'OSMTILE', OSMTILE: 'CBMTILE' };

function parseArgs(argv) {
  const dashdash = argv.indexOf('--');
  const own = dashdash === -1 ? argv : argv.slice(0, dashdash);
  const opts = {
    impls: [],
    build: true,
    copy: true,
    test: true,
    converted: false,
    oneProjection: null,
    siblings: SIBLINGS,
    playwrightArgs: dashdash === -1 ? [] : argv.slice(dashdash + 1)
  };
  for (let i = 0; i < own.length; i++) {
    const a = own[i];
    if (a === '--no-build') opts.build = false;
    else if (a === '--no-copy') opts.build = opts.copy = false;
    else if (a === '--build-only') opts.test = false;
    else if (a === '--converted') opts.converted = true;
    else if (a === '--one-projection' || a.startsWith('--one-projection=')) {
      opts.oneProjection = a.split('=')[1] ?? 'CBMTILE';
      if (!(opts.oneProjection in OTHER_PROJECTION)) {
        usage(1, `--one-projection: expected CBMTILE or OSMTILE`);
      }
    }
    else if (a === '--siblings') opts.siblings = resolve(own[++i]);
    else if (a === '-h' || a === '--help') usage(0);
    else if (a.startsWith('-')) usage(1, `Unknown option ${a}`);
    else if (a === 'all') opts.impls.push(...IN_REPO);
    else {
      const impl = findImpl(a);
      if (!impl) usage(1, `Unknown implementation "${a}"`);
      opts.impls.push(impl);
    }
  }
  if (!opts.impls.length) opts.impls = [...IN_REPO];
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

function run(cmd, args, { cwd, env } = {}) {
  const shown = args.map((x) => (x.length > 120 ? `${x.slice(0, 117)}...` : x));
  console.log(`\n$ ${[cmd, ...shown].join(' ')}${cwd ? `   (in ${cwd})` : ''}`);
  const r = spawnSync(cmd, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: 'inherit'
  });
  if (r.error) throw r.error;
  return r.status ?? 1;
}

function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

// The spec files porting.json marks "converted", read from HEAD so that only
// committed conversions count.
function convertedSpecs() {
  const committed = git(ROOT, 'show', 'HEAD:./porting.json');
  if (committed === null) {
    throw new Error('--converted: cannot read porting.json from HEAD.');
  }
  const specs = Object.entries(JSON.parse(committed).specs)
    .filter(([, s]) => s.status === 'converted')
    .map(([file]) => `e2e/${file}`);
  if (!specs.length) {
    throw new Error('--converted: no spec is marked converted at HEAD.');
  }
  return specs;
}

// The Playwright args for --one-projection: `args` with a --grep-invert that
// leaves out the other projection's tests in the spec files that have tests
// tagged with both (Playwright matches --grep-invert against the test file's
// path, its titles and its tags). Which those are is read from a --list run.
function oneProjectionArgs(impl, keep, args) {
  const drop = OTHER_PROJECTION[keep];
  const listFile = join(ROOT, 'reports', `${impl.name}.list.json`);
  mkdirSync(dirname(listFile), { recursive: true });
  const listArgs = args.filter(
    (a, i) => !a.startsWith('--reporter') && args[i - 1] !== '--reporter'
  );
  const r = spawnSync(
    'npx',
    ['playwright', 'test', '--list', '--reporter=json', ...listArgs],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        MAPML_IMPL: impl.name,
        PLAYWRIGHT_JSON_OUTPUT_FILE: listFile
      },
      encoding: 'utf8'
    }
  );
  if (r.status !== 0 || !existsSync(listFile)) {
    throw new Error(`--one-projection: listing the tests failed.\n${r.stderr}`);
  }
  const tags = (suite, out = new Set()) => {
    for (const spec of suite.specs ?? []) spec.tags.forEach((t) => out.add(t));
    for (const child of suite.suites ?? []) tags(child, out);
    return out;
  };
  const files = JSON.parse(readFileSync(listFile, 'utf8'))
    .suites.filter((file) => {
      const t = tags(file);
      return t.has(keep) && t.has(drop);
    })
    .map((file) => file.title);
  rmSync(listFile, { force: true });
  console.log(
    `--one-projection: ${files.length} spec files run in ${keep} only.`
  );
  if (!files.length) return args;
  const escape = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let invert = `(?:^|\\s)(?:${files.map(escape).join('|')})\\s.*@${drop}(?:\\s|$)`;
  // An invert of the caller's own is kept: a test either one matches is out.
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--grep-invert') invert = `(?:${args[++i]})|${invert}`;
    else if (a.startsWith('--grep-invert=')) {
      invert = `(?:${a.slice('--grep-invert='.length)})|${invert}`;
    } else rest.push(a);
  }
  return [...rest, '--grep-invert', invert];
}

// The specs expect mapml-extension's English and French messages as installed
// for them; each implementation builds them in from its own install (the
// workspace's, or a sibling checkout's). A git dependency isn't refreshed by
// `npm install` while its version is unchanged, so a sibling's copy can be
// older than its lock file says.
function checkLocales(impl, src) {
  const messages = (from, lang) => {
    try {
      return readFileSync(
        createRequire(join(from, 'package.json')).resolve(
          `mapml-extension/src/_locales/${lang}/messages.json`
        )
      );
    } catch {
      return null;
    }
  };
  const stale = ['en', 'fr'].filter((lang) => {
    const ours = messages(ROOT, lang);
    const theirs = messages(src, lang);
    return ours && (!theirs || !ours.equals(theirs));
  });
  if (stale.length) {
    console.warn(
      `WARNING: ${impl.name}: its mapml-extension has other ${stale.join(' and ')} messages than the suite's; ` +
        `its build won't have the messages the specs expect. ` +
        `Reinstall it: rm -rf node_modules/mapml-extension && npm install, in ${installDir(impl, src)}`
    );
  }
}

function build(impl, src) {
  const installed = installDir(impl, src);
  if (!existsSync(join(installed, 'node_modules'))) {
    throw new Error(
      `${impl.name}: ${installed} has no node_modules; run \`npm ci\` there first.`
    );
  }
  const [cmd, ...args] = impl.build;
  if (run(cmd, args, { cwd: src }) !== 0) {
    throw new Error(`${impl.name}: build failed.`);
  }
}

function copy(impl, src) {
  const from = join(src, impl.dist);
  if (!existsSync(join(from, impl.entry))) {
    throw new Error(
      `${impl.name}: ${join(from, impl.entry)} not found; build it first (drop --no-build).`
    );
  }
  const to = distDir(impl, ROOT);
  if (impl.release) {
    // The release folder (dist/mapml-<release>/ at the root of the repository).
    assemble(impl.release);
  } else {
    rmSync(to, { recursive: true, force: true });
    mkdirSync(to, { recursive: true });
    const skip = new Set((impl.exclude ?? []).map((item) => join(from, item)));
    for (const item of impl.include ?? ['.']) {
      const p = join(from, item);
      if (!existsSync(p)) throw new Error(`${impl.name}: missing ${p}.`);
      cpSync(p, join(to, item), {
        recursive: true,
        filter: (s) => !skip.has(s)
      });
    }
  }
  if (impl.entry !== 'mapml.js') {
    let shim = `// Generated by mapml-test: the fixtures load mapml.js, as upstream.\nimport './${impl.entry}';\n`;
    if (impl.viewerTag) {
      shim +=
        `// The fixtures use <mapml-viewer>: define it as a <${impl.viewerTag}>.\n` +
        `await customElements.whenDefined('${impl.viewerTag}');\n` +
        `customElements.define(\n  'mapml-viewer',\n  class extends customElements.get('${impl.viewerTag}') {}\n);\n`;
    }
    writeFileSync(join(to, 'mapml.js'), shim);
  }
  const info = {
    impl: impl.name,
    source: src,
    branch: git(src, 'rev-parse', '--abbrev-ref', 'HEAD'),
    commit: git(src, 'rev-parse', 'HEAD'),
    // Changes in the implementation's own folder (all of a sibling checkout).
    dirty: Boolean(git(src, 'status', '--porcelain', '--', '.')),
    builtAt: new Date().toISOString()
  };
  mkdirSync(dirname(buildInfoPath(impl, ROOT)), { recursive: true });
  writeFileSync(buildInfoPath(impl, ROOT), JSON.stringify(info, null, 2));
  console.log(
    `Copied ${impl.name} ${info.branch}@${info.commit?.slice(0, 7)}${info.dirty ? ' (dirty)' : ''} -> ${relative(REPO_ROOT, to)}/`
  );
}

function summarize(impl) {
  const file = join(ROOT, 'reports', `${impl.name}.json`);
  if (!existsSync(file)) return null;
  const { stats } = JSON.parse(readFileSync(file, 'utf8'));
  return {
    passed: stats.expected,
    failed: stats.unexpected,
    flaky: stats.flaky,
    skipped: stats.skipped,
    minutes: +(stats.duration / 60000).toFixed(1)
  };
}

const opts = parseArgs(process.argv.slice(2));
if (opts.converted) {
  try {
    const specs = convertedSpecs();
    console.log(`Converted specs (HEAD):\n  ${specs.join('\n  ')}`);
    opts.playwrightArgs.unshift(...specs);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
// Only a run of whole files may update porting.json: a filtered run's counts
// would overwrite a file's full results with a subset.
const filtered =
  opts.oneProjection !== null ||
  opts.playwrightArgs.some(
    (a) =>
      /^(-g|--grep|--grep-invert|--last-failed|--only-changed|--repeat-each|--shard)\b/.test(
        a
      ) || /\.test\.js:\d+/.test(a)
  );
const results = {};
let worst = 0;

for (const impl of opts.impls) {
  console.log(`\n=== ${impl.name} ===`);
  try {
    if (opts.copy) {
      const src = implDir(impl, opts.siblings);
      checkLocales(impl, src);
      if (opts.build) build(impl, src);
      copy(impl, src);
    }
    if (opts.test) {
      if (!existsSync(join(distDir(impl, ROOT), 'mapml.js'))) {
        throw new Error(
          `${impl.name}: ${relative(REPO_ROOT, distDir(impl, ROOT))}/ is empty; drop --no-copy.`
        );
      }
      rmSync(join(ROOT, 'reports', `${impl.name}.json`), { force: true });
      const args = opts.oneProjection
        ? oneProjectionArgs(impl, opts.oneProjection, opts.playwrightArgs)
        : opts.playwrightArgs;
      const status = run(
        'npx',
        ['playwright', 'test', ...args],
        {
          cwd: ROOT,
          env: { MAPML_IMPL: impl.name }
        }
      );
      worst = Math.max(worst, status);
      results[impl.name] = summarize(impl) ?? { error: `exit ${status}` };
      const report = join(ROOT, 'reports', `${impl.name}.json`);
      if (!filtered && existsSync(report)) updateStatus([report]);
    }
  } catch (e) {
    console.error(`\n${e.message}`);
    results[impl.name] = { error: e.message };
    worst = Math.max(worst, 1);
  }
}

if (Object.keys(results).length) {
  console.log('\n=== Summary ===');
  console.table(results);
}
process.exit(worst);
