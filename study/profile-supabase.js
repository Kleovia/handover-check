#!/usr/bin/env node
// Internal stack profile, part B: how these projects actually use Supabase.
//
// Kleovia's own working material, not part of the published study. Counts only
// -- never a project name, owner, id or URL. Written to internal/, which git
// ignores and which is NOT deleted when private/ is deleted.
//
// Reads only source files, supabase/functions/* and supabase/migrations/*.
// It never opens .env or .env.*, never opens supabase/config.toml, and never
// opens any file whose name suggests keys, tokens or credentials: every read
// goes through core/secret-guard.js and through the allow-list below.
//
//   node study/profile-supabase.js [--per-platform 200]

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { requireToken } from './env.js';
import { GitHub } from './github.js';
import { PLATFORMS } from './markers.js';
import { isSecretPath } from '../core/secret-guard.js';

const INTERNAL_DIR = 'internal';
const CHUNK = 25;

const LIMITS_NOTE =
  "Lower bounds, not complete counts. To keep the work small, at most 50 source files per project were read (those whose paths most suggest Supabase use first), at most 20 migration files and at most 8 server-function files. A call made in a file that was not read is not counted, so every feature figure here is at least this and may be more. Percentages should be read as 'at least this many of the sampled projects', never as a share of all projects.";

const MAX_SOURCE = 50;
const MAX_MIGRATIONS = 20;
const MAX_FUNCTION_FILES = 8;

/** Only these may be read. Everything else is left alone. */
function isAllowed(path) {
  if (isSecretPath(path)) return false;
  if (/(^|\/)supabase\/config\.toml$/i.test(path)) return false;   // asked to be left unread
  if (/(^|\/)\.env/i.test(path)) return false;
  if (/(^|\/)supabase\/migrations\/.+\.sql$/i.test(path)) return true;
  if (/(^|\/)supabase\/functions\/.+\.(ts|js|tsx|mjs)$/i.test(path)) return true;
  if (/^(src|app|lib|components|pages|hooks)\/.+\.(ts|tsx|js|jsx|mjs|vue|svelte)$/i.test(path)) return true;
  return false;
}

/** Source files most likely to hold Supabase calls come first. */
const RELEVANT = /(auth|login|signin|sign-in|signup|session|user|storage|upload|file|realtime|channel|subscribe|chat|message|supabase|client|api|hook|use[A-Z]|context|provider|service|lib)/;

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

function seededShuffle(array, seed) {
  let state = seed;
  const next = () => (state = (state * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const out = [...array];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function pickFiles(paths) {
  const allowed = paths.filter(isAllowed);
  const migrations = allowed.filter((p) => /\/migrations\/.+\.sql$/i.test(p)).slice(0, MAX_MIGRATIONS);
  const functions = allowed.filter((p) => /\/supabase\/functions\//i.test(p)).slice(0, MAX_FUNCTION_FILES);
  const source = allowed
    .filter((p) => !/\/migrations\//i.test(p) && !/\/supabase\/functions\//i.test(p))
    .sort((a, b) => (RELEVANT.test(b) ? 1 : 0) - (RELEVANT.test(a) ? 1 : 0))
    .slice(0, MAX_SOURCE);
  return { migrations, functions, source };
}

function blobQuery(owner, name, paths, offset) {
  const fields = paths.map((p, i) =>
    `f${offset + i}: object(expression: "HEAD:${p.replace(/"/g, '\\"')}") { ... on Blob { text } }`
  );
  return `query { repository(owner: "${owner}", name: "${name}") { ${fields.join('\n')} } }`;
}

async function fetchTexts(gh, owner, name, paths) {
  const texts = [];
  for (let i = 0; i < paths.length; i += CHUNK) {
    const chunk = paths.slice(i, i + CHUNK);
    let body;
    try { body = await gh.graphql(blobQuery(owner, name, chunk, i)); } catch { continue; }
    chunk.forEach((_, j) => {
      const t = body?.data?.repository?.[`f${i + j}`]?.text;
      if (typeof t === 'string') texts.push(t);
    });
  }
  return texts;
}

function newTally() {
  return {
    repositoriesSampled: 0,
    repositoriesRead: 0,
    signIn: new Map(),
    oauthProviders: new Map(),
    usesStorage: 0,
    usesRealtime: 0,
    callsServerFunctions: 0,
    serverFunctionCounts: new Map(),
    functionImportStyles: new Map(),
    pgExtensions: new Map(),
    scheduledJobs: 0,
    rlsEnabled: 0,
    rlsPolicies: 0,
    anyMigrations: 0,
    fileCountBuckets: new Map(),
  };
}

const bump = (m, k, by = 1) => m.set(k, (m.get(k) ?? 0) + by);

function analyse(tally, rec, texts, functionDirCount) {
  const source = texts.join('\n');

  // Sign-in methods.
  const SIGN_IN = {
    'email and password': /signInWithPassword\s*\(/,
    'magic link or one-time code': /signInWithOtp\s*\(|verifyOtp\s*\(/,
    'third-party (OAuth)': /signInWithOAuth\s*\(/,
    'single sign-on (SSO)': /signInWithSSO\s*\(/,
    'ID token': /signInWithIdToken\s*\(/,
    'anonymous': /signInAnonymously\s*\(/,
    'sign-up with email': /\.auth\s*\.\s*signUp\s*\(|supabase\.auth\.signUp\s*\(/,
  };
  for (const [label, re] of Object.entries(SIGN_IN)) if (re.test(source)) bump(tally.signIn, label);

  for (const m of source.matchAll(/provider\s*:\s*['"]([a-z0-9_]+)['"]/gi)) {
    const p = m[1].toLowerCase();
    if (['google', 'github', 'apple', 'azure', 'facebook', 'twitter', 'discord', 'gitlab',
         'bitbucket', 'linkedin', 'linkedin_oidc', 'slack', 'spotify', 'twitch', 'notion',
         'zoom', 'kakao', 'keycloak', 'workos', 'figma'].includes(p)) bump(tally.oauthProviders, p);
  }

  if (/\.storage\s*\.\s*from\s*\(|storage\.createBucket|from\(['"]avatars['"]\)/.test(source)) tally.usesStorage += 1;
  if (/\.channel\s*\(|postgres_changes|removeChannel\s*\(/.test(source)) tally.usesRealtime += 1;
  if (/functions\s*\.\s*invoke\s*\(/.test(source)) tally.callsServerFunctions += 1;

  // How server functions bring in packages.
  const IMPORTS = {
    'npm: specifier': /from\s+['"]npm:/,
    'esm.sh': /from\s+['"]https:\/\/esm\.sh\//,
    'deno.land': /from\s+['"]https:\/\/deno\.land\//,
    'jsr: specifier': /from\s+['"]jsr:/,
    'skypack or unpkg': /from\s+['"]https:\/\/(cdn\.skypack\.dev|unpkg\.com)\//,
  };
  for (const [label, re] of Object.entries(IMPORTS)) if (re.test(source)) bump(tally.functionImportStyles, label);

  // Migrations.
  const sql = texts.filter((t) => /create table|alter table|create policy|create extension/i.test(t)).join('\n');
  if (sql) {
    tally.anyMigrations += 1;
    for (const m of sql.matchAll(/create\s+extension\s+(?:if\s+not\s+exists\s+)?["']?([a-z0-9_\-]+)["']?/gi)) {
      bump(tally.pgExtensions, m[1].toLowerCase());
    }
    if (/cron\.schedule\s*\(|pg_cron/i.test(sql)) tally.scheduledJobs += 1;
    if (/enable\s+row\s+level\s+security/i.test(sql)) tally.rlsEnabled += 1;
    if (/create\s+policy/i.test(sql)) tally.rlsPolicies += 1;
  }

  const n = functionDirCount;
  bump(tally.serverFunctionCounts, n === 0 ? '0' : n <= 2 ? '1-2' : n <= 5 ? '3-5' : n <= 10 ? '6-10' : '11+');

  const files = rec.paths.length;
  bump(tally.fileCountBuckets,
    files < 50 ? 'under 50' : files < 100 ? '50-99' : files < 200 ? '100-199' :
    files < 400 ? '200-399' : files < 800 ? '400-799' : '800+');
}

function finish(tally) {
  const obj = (m) => Object.fromEntries([...m.entries()].sort((a, b) => b[1] - a[1]));
  return {
    repositoriesSampled: tally.repositoriesSampled,
    repositoriesRead: tally.repositoriesRead,
    signInMethods: obj(tally.signIn),
    oauthProviders: obj(tally.oauthProviders),
    usesFileStorage: tally.usesStorage,
    usesRealtime: tally.usesRealtime,
    callsServerFunctions: tally.callsServerFunctions,
    serverFunctionsPerApp: obj(tally.serverFunctionCounts),
    functionImportStyles: obj(tally.functionImportStyles),
    postgresExtensions: obj(tally.pgExtensions),
    scheduledJobsInMigrations: tally.scheduledJobs,
    rowLevelSecurityEnabled: tally.rlsEnabled,
    rowLevelSecurityPolicies: tally.rlsPolicies,
    repositoriesWithReadableMigrations: tally.anyMigrations,
    appSizeByFileCount: obj(tally.fileCountBuckets),
  };
}

async function main() {
  const perPlatform = Number(process.argv.includes('--per-platform')
    ? process.argv[process.argv.indexOf('--per-platform') + 1] : 200);
  const gh = new GitHub(requireToken(), { log: (m) => log('   ' + m) });
  mkdirSync(INTERNAL_DIR, { recursive: true });

  const out = {
    note: 'Kleovia internal Supabase profile. Counts only; no project names, owners, ids or URLs. Not part of the published study.',
    generated: new Date().toISOString().slice(0, 10),
    readOnly: 'source files, supabase/functions and supabase/migrations. Never .env*, never supabase/config.toml, never any file whose name suggests a secret.',
    perPlatformTarget: perPlatform,
    limits: LIMITS_NOTE,
    fileCaps: { sourceFiles: MAX_SOURCE, migrationFiles: MAX_MIGRATIONS, functionFiles: MAX_FUNCTION_FILES },
    byPlatform: {},
  };

  for (const platform of Object.keys(PLATFORMS)) {
    const path = join('private', `sample-${platform}.jsonl`);
    if (!existsSync(path)) continue;
    const records = readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const sample = seededShuffle(records, 31337).slice(0, perPlatform);
    const tally = newTally();

    for (const [i, rec] of sample.entries()) {
      tally.repositoriesSampled += 1;
      const { migrations, functions, source } = pickFiles(rec.paths);
      const functionDirs = new Set(
        rec.paths.map((p) => p.match(/supabase\/functions\/([^/]+)\//i)?.[1])
          .filter((n) => n && n !== '_shared')
      );

      let repo;
      try {
        const res = await gh.request(`/repositories/${rec.id}`);
        repo = res.body;
      } catch { repo = null; }
      if (!repo?.full_name) { analyse(tally, rec, [], functionDirs.size); continue; }
      const [owner, name] = repo.full_name.split('/');

      const texts = await fetchTexts(gh, owner, name, [...source, ...functions, ...migrations]);
      if (texts.length) tally.repositoriesRead += 1;
      analyse(tally, rec, texts, functionDirs.size);

      if ((i + 1) % 25 === 0) log(`[${platform}] ${i + 1}/${sample.length}`);
    }

    out.byPlatform[platform] = { name: PLATFORMS[platform].name, ...finish(tally) };
    log(`[${platform}] done`);
  }

  out.apiRequests = gh.stats;
  writeFileSync(join(INTERNAL_DIR, 'supabase-profile.json'), JSON.stringify(out, null, 2) + '\n');
  log('written to internal/supabase-profile.json', JSON.stringify(gh.stats));
}

main().catch((e) => { console.error(e); process.exit(1); });
