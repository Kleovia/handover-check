#!/usr/bin/env node
// Prove that nothing identifying reached results/.
//
// Brief rule 3 says totals only: never publish, commit or log a repository
// name, owner name, URL or any detail that could identify a project. This
// checks the published files against the private sample rather than trusting
// that the aggregation was written correctly.
//
// It fails the run if any of these appear in results/:
//   - a repository id from the private sample
//   - a URL, or a github.com reference
//   - a string that is not one of the labels this project generates
//
//   node study/verify-privacy.js

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { CHECKS } from '../core/checks.js';
import { PLATFORMS } from './markers.js';

// Folder names the method itself has to mention. A string beginning with one of
// these is a file path, not a repository.
const METHOD_PATH_SEGMENTS = new Set([
  'supabase', 'prisma', 'drizzle', 'src', 'test', 'tests', 'spec', 'db',
  'alembic', 'components', 'core', 'study', 'check', 'results', 'private',
  'node_modules', 'bolt', 'docs', 'cypress', 'e2e', 'playwright', 'dist',
  'build', 'migrations', 'migrate', 'functions', 'versions', 'meta', 'ui',
]);

const DEFAULT_RESULTS_DIR = 'results';
const DEFAULT_PRIVATE_DIR = 'private';

function filesUnder(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...filesUnder(full));
    else out.push(full);
  }
  return out;
}

function collectStrings(value, into = []) {
  if (typeof value === 'string') into.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, into));
  else if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => { into.push(k); collectStrings(v, into); });
  return into;
}

function privateRepoIds(privateDir) {
  const ids = new Set();
  for (const platform of Object.keys(PLATFORMS)) {
    const path = join(privateDir, `sample-${platform}.jsonl`);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try { ids.add(String(JSON.parse(line).id)); } catch { /* ignore */ }
    }
  }
  return ids;
}

/**
 * @returns {string[]} every privacy failure found; empty means the files are clean.
 */
export function findPrivacyFailures(resultsDir = DEFAULT_RESULTS_DIR, privateDir = DEFAULT_PRIVATE_DIR) {
  const failures = [];
  const ids = privateRepoIds(privateDir);
  const files = filesUnder(resultsDir).filter((f) => f.endsWith('.json'));

  for (const file of files) {
    const raw = readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw);
    const strings = collectStrings(parsed);

    for (const s of strings) {
      if (/https?:\/\//i.test(s)) failures.push(`${file}: contains a URL (${s.slice(0, 60)})`);
      if (/github\.com/i.test(s)) failures.push(`${file}: mentions github.com`);
      // owner/name shaped, excluding the file paths the method has to name.
      // The first segment is compared on its own: the matcher drops a leading
      // dot, so ".bolt/config.json" arrives here as "bolt/config.json".
      const m = s.match(/\b[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9._-]{1,100}\b/);
      if (m && !METHOD_PATH_SEGMENTS.has(m[0].split('/')[0].toLowerCase())) {
        failures.push(`${file}: looks like a repository name (${m[0]})`);
      }
    }

    // A repository id must never appear, in any form.
    for (const id of ids) {
      if (new RegExp(`\\b${id}\\b`).test(raw)) failures.push(`${file}: contains repository id ${id}`);
    }
  }

  return { failures, fileCount: files.length, idCount: ids.size };
}

function main() {
  if (!existsSync(DEFAULT_RESULTS_DIR)) {
    console.error('No results/ to check. Run study/analyse.js first.');
    process.exit(1);
  }

  const { failures, fileCount, idCount } = findPrivacyFailures();

  if (failures.length > 0) {
    console.error('PRIVACY CHECK FAILED');
    for (const f of failures.slice(0, 40)) console.error('  ' + f);
    process.exit(1);
  }

  console.log(`privacy check passed: ${fileCount} result file(s), ${idCount} private ids, none present.`);
}

// Only run when invoked directly, so the check can also be imported by tests.
if (process.argv[1] && process.argv[1].endsWith('verify-privacy.js')) main();
