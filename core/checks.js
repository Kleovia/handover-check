// The seven handover checks.
//
// One implementation, used by both the study (study/) and the free command-line
// tool (check/). Every check answers from file names, manifests or README text
// only -- never from a file that might hold a secret, and never by building or
// running the project.
//
// Each check returns one of:
//   'met'            the basic is present
//   'not-met'        the basic is missing
//   'not-applicable' the basic cannot apply to this project (e.g. no database)
//
// 'not-applicable' is counted separately and kept out of that check's
// denominator, so a project with no database is not recorded as missing its
// database migrations. METHOD.md states the applicability rule for each check.

import { isExampleSettingsName } from './secret-guard.js';
import { README_RE, novelty, MIN_NOVEL_WORDS } from './readme.js';

export const MET = 'met';
export const NOT_MET = 'not-met';
export const NA = 'not-applicable';
// A check that could not be completed (a read failed, a listing was cut short).
// Kept distinct from 'not-met' so a fault in the collector can never be counted
// as a missing basic. The study drops these from the denominator and reports
// how many there were.
export const ERROR = 'error';

/** Eligibility and judgement thresholds, gathered so METHOD.md can quote them. */
export const THRESHOLDS = {
  minNovelReadmeWords: MIN_NOVEL_WORDS,
  minSourceFilesForRealApp: 8,
};

// ---------------------------------------------------------------------------
// Shared detection helpers
// ---------------------------------------------------------------------------

const SOURCE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|vue|svelte|astro|py|go|rb|php|java|kt|cs|rs|swift|dart)$/i;

/** Scaffold folders that ship with the platform starters and are not app code. */
const SCAFFOLD_DIR = /(^|\/)(components\/ui|src\/components\/ui)\//i;

export function sourceFiles(index) {
  return index.paths.filter((p) => SOURCE_EXT.test(p) && !SCAFFOLD_DIR.test(p));
}

const DB_DEPS = [
  '@supabase/supabase-js', 'supabase', '@prisma/client', 'prisma', 'drizzle-orm',
  'mongoose', 'mongodb', 'pg', 'postgres', 'mysql', 'mysql2', 'sqlite3',
  'better-sqlite3', 'typeorm', 'sequelize', 'knex', 'kysely',
  '@neondatabase/serverless', '@planetscale/database', '@libsql/client',
  'psycopg2', 'psycopg2-binary', 'sqlalchemy', 'alembic', 'django',
];

const MIGRATION_PATTERNS = [
  /(^|\/)supabase\/migrations\/.+\.sql$/i,
  /(^|\/)prisma\/migrations\/.+\.sql$/i,
  /(^|\/)drizzle\/.*\.sql$/i,
  /(^|\/)drizzle\/meta\/_journal\.json$/i,
  /(^|\/)migrations?\/.+\.(sql|js|ts|py|rb)$/i,
  /(^|\/)db\/migrate\/.+\.rb$/i,
  /(^|\/)alembic\/versions\/.+\.py$/i,
];

const LOCK_FILES = [
  'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock',
  'bun.lockb', 'bun.lock', 'poetry.lock', 'Pipfile.lock', 'uv.lock', 'pdm.lock',
  'Cargo.lock', 'go.sum', 'composer.lock', 'Gemfile.lock', 'pubspec.lock',
  'Package.resolved',
];

const MANIFEST_FILES = [
  'package.json', 'requirements.txt', 'pyproject.toml', 'Pipfile', 'go.mod',
  'Cargo.toml', 'composer.json', 'Gemfile', 'pubspec.yaml', 'Package.swift',
];

const TEST_PATTERNS = [
  /(^|\/)[^/]+\.(test|spec)\.(ts|tsx|js|jsx|mjs|cjs)$/i,
  /(^|\/)__tests__\//i,
  /(^|\/)tests?\/.+\.(ts|tsx|js|jsx|mjs|cjs|py|go|rb|php)$/i,
  /(^|\/)cypress\/(e2e|integration)\/.+/i,
  /(^|\/)(e2e|playwright)\/.+\.(ts|js|tsx|jsx)$/i,
  /(^|\/)test_[^/]+\.py$/i,
  /(^|\/)[^/]+_test\.(py|go|rb)$/i,
  /(^|\/)spec\/.+_spec\.rb$/i,
  /(^|\/)src\/.*\.(test|spec)\./i,
];

const PLACEHOLDER_TEST_SCRIPT =
  /^\s*echo\s+.{0,80}(no test|not specified|Error: no test)/i;

// Files that match a test pattern but are not themselves tests.
//
// 1. Test harness and configuration: a setup file or a pytest conftest holds no
//    test, it only prepares the runner.
// 2. The scaffolded example test. Lovable creates src/test/example.test.ts in
//    every project. 40 of 40 sampled from this run were byte-identical:
//
//        describe("example", () => { it("should pass", () => {
//          expect(true).toBe(true); }); });
//
//    It asserts a constant and says nothing about the app, so counting it would
//    credit 326 of the 602 projects that appeared to have tests with having
//    none. A project that writes real tests into that exact file is not
//    credited for them; a project that writes them anywhere else is.
const NOT_A_TEST = [
  /(^|\/)(setup|setupTests|setup-tests|test-setup|vitest\.setup|jest\.setup|conftest)\.(ts|tsx|js|jsx|mjs|cjs|py)$/i,
  /(^|\/)[^/]*\.config\.(ts|js|mjs|cjs|json)$/i,
  /(^|\/)src\/test\/example\.test\.(ts|tsx|js|jsx)$/i,
];

const LICENCE_RE = /^(licen[cs]e|copying|unlicen[cs]e)(\.(md|txt|rst))?$/i;

// ---------------------------------------------------------------------------
// The checks
// ---------------------------------------------------------------------------

async function checkReadmeBeyondStarter(index) {
  const readmePath = index.rootPaths().find((p) => README_RE.test(p));
  if (!readmePath) {
    return { status: NOT_MET, detail: 'No README file at the top level of the project.' };
  }
  const text = await index.readText(readmePath);
  if (text == null) {
    return { status: NOT_MET, detail: 'A README exists but its text could not be read.' };
  }
  const { novelWords, totalWords } = novelty(text);
  if (novelWords < MIN_NOVEL_WORDS) {
    return {
      status: NOT_MET,
      detail: `The README is the starter template with little added (${novelWords} words of its own).`,
      evidence: { novelWords, totalWords },
    };
  }
  return {
    status: MET,
    detail: `The README has ${novelWords} words of its own beyond the starter template.`,
    evidence: { novelWords, totalWords },
  };
}

/**
 * Does this project use a database?
 *
 * Judged only from signals that exist whether or not migrations were saved:
 * a dependency in the manifest, a Supabase project file other than a migration,
 * a Prisma schema, or a Drizzle config. Deciding it from a `supabase/` path of
 * any kind would include `supabase/migrations/` itself, which would make the
 * question circular: a project would count as using a database *because* it
 * saved migrations, so it could then only ever be recorded as having them.
 */
function usesDatabase(index, deps) {
  if (DB_DEPS.some((d) => deps.has(d))) return 'a database package in the manifest';
  if (index.some(/(^|\/)supabase\/(?!migrations\/)/i)) return 'Supabase project files';
  if (index.some(/(^|\/)prisma\/schema\.prisma$/i)) return 'a Prisma schema';
  if (index.some(/(^|\/)drizzle\.config\.(ts|js|mjs|cjs|json)$/i)) return 'a Drizzle config';
  return null;
}

async function checkDatabaseMigrations(index, ctx) {
  const deps = ctx.dependencies;
  const dbSignal = usesDatabase(index, deps);
  const firebaseOnly =
    !dbSignal && (deps.has('firebase') || deps.has('firebase-admin'));

  if (firebaseOnly) {
    return { status: NA, detail: 'The project uses Firebase, which has no migration files to save.' };
  }
  if (!dbSignal) {
    return { status: NA, detail: 'No sign of a database in this project.' };
  }

  const migrations = index.paths.filter((p) => MIGRATION_PATTERNS.some((re) => re.test(p)));
  if (migrations.length === 0) {
    return { status: NOT_MET, detail: 'The project uses a database, but no migration files are saved in it.' };
  }
  return { status: MET, detail: `${migrations.length} migration file${migrations.length === 1 ? '' : 's'} saved.` };
}

async function checkSettingsListed(index) {
  // Name only. The contents of an example settings file are never read.
  const examples = index.paths.filter((p) => isExampleSettingsName(p));
  if (examples.length === 0) {
    return { status: NOT_MET, detail: 'No example settings file (such as .env.example).' };
  }
  return { status: MET, detail: 'An example settings file lists the settings the project needs.' };
}

async function checkVersionsPinned(index) {
  const root = new Set(index.rootPaths().map((p) => p.toLowerCase()));
  const hasManifest = MANIFEST_FILES.some((m) => root.has(m.toLowerCase()));
  if (!hasManifest) {
    return { status: NA, detail: 'No dependency manifest, so there are no versions to pin.' };
  }
  const lock = LOCK_FILES.find((f) => index.has(f) || index.some(new RegExp(`(^|/)${f.replace('.', '\\.')}$`, 'i')));
  if (lock) {
    return { status: MET, detail: `Exact versions are pinned in ${lock}.` };
  }
  // A fully pinned requirements.txt counts. It is not a secret file.
  if (root.has('requirements.txt')) {
    const text = await index.readText(index.resolve('requirements.txt'));
    if (text) {
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
      const pinned = lines.filter((l) => /==/.test(l));
      if (lines.length > 0 && pinned.length === lines.length) {
        return { status: MET, detail: 'Exact versions are pinned in requirements.txt.' };
      }
    }
  }
  return { status: NOT_MET, detail: 'No lock file, so a rebuild may pull different versions.' };
}

async function checkServerFunctions(index, _ctx, options = {}) {
  const CODE = /\.(ts|js|tsx|mjs)$/i;
  const under = index.match(/(^|\/)supabase\/functions\/[^/]+\/.+/i)
    .filter((p) => !/\/_shared\//i.test(p));

  const allDirs = new Set();
  const dirsWithCode = new Set();
  for (const path of under) {
    const name = path.match(/supabase\/functions\/([^/]+)\//i)?.[1];
    if (!name) continue;
    allDirs.add(name);
    if (CODE.test(path)) dirsWithCode.add(name);
  }

  // supabase/config.toml can record that a function exists. The study never
  // reads it: it can carry project settings, and the study publishes findings
  // about other people's repositories. The free tool runs offline on a folder
  // its own user chose and sends nothing anywhere, so there it is read, and
  // only function NAMES are taken from it -- the [functions.<name>] headings.
  // No value from the file is read, shown or stored.
  let declared = [];
  if (options.readProjectConfig) {
    const configPath = index.resolve('supabase/config.toml');
    if (configPath) {
      const toml = await index.readText(configPath);
      if (toml) {
        declared = [...toml.matchAll(/^\s*\[functions\.([A-Za-z0-9_-]+)\]/gm)].map((m) => m[1]);
      }
    }
  }

  if (allDirs.size === 0 && declared.length === 0) {
    return { status: NA, detail: 'No sign that this project uses Supabase server functions.' };
  }

  const missing = declared.filter((name) => !dirsWithCode.has(name));
  const empty = [...allDirs].filter((name) => !dirsWithCode.has(name));
  const absent = [...new Set([...missing, ...empty])];

  if (absent.length > 0) {
    return {
      status: NOT_MET,
      detail: `No code saved for ${absent.length} server function${absent.length === 1 ? '' : 's'}: ${absent.sort().join(', ')}.`,
    };
  }
  return {
    status: MET,
    detail: `Code for ${dirsWithCode.size} server function${dirsWithCode.size === 1 ? '' : 's'} is saved in the project.`,
  };
}

async function checkTests(index, ctx) {
  const testFiles = index.paths.filter(
    (p) => TEST_PATTERNS.some((re) => re.test(p)) && !NOT_A_TEST.some((re) => re.test(p))
  );
  if (testFiles.length > 0) {
    return { status: MET, detail: `${testFiles.length} test file${testFiles.length === 1 ? '' : 's'} present.` };
  }

  // A test command on its own is not enough. Every project in this run that had
  // a command but no test file had nothing for the command to run: "vitest run"
  // and "jest" against an empty project report success having tested nothing.
  const script = ctx.pkg?.scripts?.test;
  if (typeof script === 'string' && script.trim() && !PLACEHOLDER_TEST_SCRIPT.test(script)) {
    return { status: NOT_MET, detail: 'A test command is set up, but there are no test files for it to run.' };
  }
  return { status: NOT_MET, detail: 'No test files and no test command.' };
}

async function checkLicence(index) {
  const hasFile = index.rootPaths().some((p) => LICENCE_RE.test(p));
  if (hasFile) return { status: MET, detail: 'A licence file states who may use the code.' };
  if (index.meta?.license) {
    return { status: MET, detail: `A licence is recorded (${index.meta.license}).` };
  }
  return { status: NOT_MET, detail: 'No licence file, so the terms of use are unstated.' };
}

// ---------------------------------------------------------------------------
// Definitions, in the order the study lists them
// ---------------------------------------------------------------------------

export const CHECKS = [
  {
    id: 'readme-beyond-starter',
    number: 1,
    title: 'README goes beyond the starter template',
    checklistItem: 'A manual',
    plain: 'A README that says more than the starter template',
    tip: 'Replace the starter README with what this app is and how to install, configure and run it.',
    run: checkReadmeBeyondStarter,
  },
  {
    id: 'database-migrations',
    number: 2,
    title: 'Database changes saved',
    checklistItem: 'Data',
    plain: 'Database changes saved as migration files',
    tip: 'Export your database changes as migration files and commit them, so the database can be rebuilt.',
    run: checkDatabaseMigrations,
  },
  {
    id: 'settings-listed',
    number: 3,
    title: 'Settings listed',
    checklistItem: 'Keys and secrets',
    plain: 'An example settings file listing what the app needs',
    tip: 'Add a .env.example listing every setting name the app needs, with no real values in it.',
    run: checkSettingsListed,
  },
  {
    id: 'versions-pinned',
    number: 4,
    title: 'Exact versions pinned',
    checklistItem: 'Code',
    plain: 'A lock file fixing exact dependency versions',
    tip: 'Commit your lock file (package-lock.json, pnpm-lock.yaml, yarn.lock or bun.lockb).',
    run: checkVersionsPinned,
  },
  {
    id: 'server-functions',
    number: 5,
    title: 'Server functions saved',
    checklistItem: 'Code',
    plain: 'Server function code kept in the project',
    tip: 'Pull your server functions down into supabase/functions and commit them.',
    run: checkServerFunctions,
  },
  {
    id: 'tests-present',
    number: 6,
    title: 'Tests present',
    checklistItem: 'Code',
    plain: 'At least one test',
    tip: 'Add one test that covers your most important flow, so a change that breaks it is noticed.',
    run: checkTests,
  },
  {
    id: 'licence-stated',
    number: 7,
    title: 'Licence stated',
    checklistItem: 'Accounts and ownership',
    plain: 'A licence file stating the terms of use',
    tip: 'Add a LICENSE file so the terms of use are stated.',
    run: checkLicence,
  },
];

/** Gather the few manifests the checks share, so each is read at most once. */
async function buildContext(index) {
  const pkg = index.has('package.json') ? await index.readJson(index.resolve('package.json')) : null;
  const dependencies = new Set([
    ...Object.keys(pkg?.dependencies ?? {}),
    ...Object.keys(pkg?.devDependencies ?? {}),
    ...Object.keys(pkg?.peerDependencies ?? {}),
  ]);
  // Python projects list their dependencies elsewhere. Gathering them is best
  // effort: a file that cannot be read here must not abort every check, so the
  // individual check that needs it reports the problem instead.
  if (index.has('requirements.txt')) {
    try {
      const text = await index.readText(index.resolve('requirements.txt'));
      for (const line of (text ?? '').split(/\r?\n/)) {
        const name = line.trim().split(/[=<>!~\[;\s]/)[0].toLowerCase();
        if (name && !name.startsWith('#')) dependencies.add(name);
      }
    } catch { /* reported by the check that reads it */ }
  }
  return { pkg, dependencies };
}

/**
 * Run all seven checks over a file index.
 *
 * @param {object} [options]
 * @param {boolean} [options.readProjectConfig] read supabase/config.toml, to
 *   spot a server function declared there but never saved. Only the offline
 *   command-line tool sets this; the study never reads that file.
 * @returns {Promise<{results: object[], met: number, applicable: number, methodVersion: string}>}
 */
export async function runChecks(index, options = {}) {
  const ctx = await buildContext(index);
  const results = [];
  for (const check of CHECKS) {
    let outcome;
    try {
      outcome = await check.run(index, ctx, options);
    } catch (err) {
      outcome = { status: ERROR, detail: `Could not be checked: ${err.message}` };
    }
    results.push({
      id: check.id,
      number: check.number,
      title: check.title,
      plain: check.plain,
      checklistItem: check.checklistItem,
      tip: check.tip,
      ...outcome,
    });
  }
  const applicable = results.filter((r) => r.status === MET || r.status === NOT_MET).length;
  const met = results.filter((r) => r.status === MET).length;
  return { results, met, applicable, context: { hasPackageJson: !!ctx.pkg } };
}
