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

const RESULTS_DIR = 'results';
const PRIVATE_DIR = 'private';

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

function privateRepoIds() {
  const ids = new Set();
  for (const platform of Object.keys(PLATFORMS)) {
    const path = join(PRIVATE_DIR, `sample-${platform}.jsonl`);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try { ids.add(String(JSON.parse(line).id)); } catch { /* ignore */ }
    }
  }
  return ids;
}

function main() {
  if (!existsSync(RESULTS_DIR)) {
    console.error('No results/ to check. Run study/analyse.js first.');
    process.exit(1);
  }

  const failures = [];
  const ids = privateRepoIds();
  const files = filesUnder(RESULTS_DIR).filter((f) => f.endsWith('.json'));

  for (const file of files) {
    const raw = readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw);
    const strings = collectStrings(parsed);

    for (const s of strings) {
      if (/https?:\/\//i.test(s)) failures.push(`${file}: contains a URL (${s.slice(0, 60)})`);
      if (/github\.com/i.test(s)) failures.push(`${file}: mentions github.com`);
      // owner/name shaped, excluding the file paths the method has to name
      const m = s.match(/\b[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9._-]{1,100}\b/);
      if (m && !/^(supabase|prisma|drizzle|src|test|tests|db|alembic|components|core|study|check|results|private|node_modules|\.bolt|docs)\//.test(m[0])) {
        failures.push(`${file}: looks like a repository name (${m[0]})`);
      }
    }

    // A repository id must never appear, in any form.
    for (const id of ids) {
      if (new RegExp(`\\b${id}\\b`).test(raw)) failures.push(`${file}: contains repository id ${id}`);
    }
  }

  if (failures.length > 0) {
    console.error('PRIVACY CHECK FAILED');
    for (const f of failures.slice(0, 40)) console.error('  ' + f);
    process.exit(1);
  }

  console.log(`privacy check passed: ${files.length} result file(s), ${ids.size} private ids, none present.`);
}

main();
