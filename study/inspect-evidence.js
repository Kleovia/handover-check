#!/usr/bin/env node
// Show the evidence behind a check's answer, for a random sample of
// repositories, so the check can be verified by hand rather than trusted.
//
// Prints file paths and manifest fragments only -- never a repository name,
// owner or id. Paths are what the check itself looks at.
//
//   node study/inspect-evidence.js tests-present lovable 20
//   node study/inspect-evidence.js database-migrations lovable 20

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runChecks, MET } from '../core/checks.js';
import { SampleFileIndex } from './sample-index.js';

/** A seeded shuffle, so the same sample can be looked at twice. */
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

const EVIDENCE = {
  'tests-present': (rec, index) => {
    const TEST_RE = [
      /(^|\/)[^/]+\.(test|spec)\.(ts|tsx|js|jsx|mjs|cjs)$/i, /(^|\/)__tests__\//i,
      /(^|\/)tests?\/.+\.(ts|tsx|js|jsx|mjs|cjs|py|go|rb|php)$/i,
      /(^|\/)cypress\/(e2e|integration)\/.+/i, /(^|\/)(e2e|playwright)\/.+\.(ts|js|tsx|jsx)$/i,
      /(^|\/)test_[^/]+\.py$/i, /(^|\/)[^/]+_test\.(py|go|rb)$/i,
      /(^|\/)spec\/.+_spec\.rb$/i, /(^|\/)src\/.*\.(test|spec)\./i,
    ];
    const files = index.paths.filter((p) => TEST_RE.some((re) => re.test(p)));
    let script = null;
    try { script = JSON.parse(rec.packageJson ?? '{}')?.scripts?.test ?? null; } catch { /* ignore */ }
    return { files, script, reason: files.length ? 'test files' : 'test script only' };
  },
  'database-migrations': (rec, index) => {
    const MIG_RE = [
      /(^|\/)supabase\/migrations\/.+\.sql$/i, /(^|\/)prisma\/migrations\/.+\.sql$/i,
      /(^|\/)drizzle\/.*\.sql$/i, /(^|\/)drizzle\/meta\/_journal\.json$/i,
      /(^|\/)migrations?\/.+\.(sql|js|ts|py|rb)$/i, /(^|\/)db\/migrate\/.+\.rb$/i,
      /(^|\/)alembic\/versions\/.+\.py$/i,
    ];
    return { files: index.paths.filter((p) => MIG_RE.some((re) => re.test(p))), script: null, reason: 'migration files' };
  },
};

async function main() {
  const [checkId, platform, countRaw, seedRaw] = process.argv.slice(2);
  const count = Number(countRaw ?? 20);
  const seed = Number(seedRaw ?? 20261229);
  if (!EVIDENCE[checkId]) {
    console.error(`No evidence view for "${checkId}". Available: ${Object.keys(EVIDENCE).join(', ')}`);
    process.exit(2);
  }

  const records = readFileSync(join('private', `sample-${platform}.jsonl`), 'utf8')
    .split('\n').filter(Boolean).map((l) => JSON.parse(l));

  const passing = [];
  for (const rec of records) {
    const index = new SampleFileIndex(rec);
    const { results } = await runChecks(index);
    if (results.find((r) => r.id === checkId)?.status === MET) passing.push({ rec, index });
  }

  const sample = seededShuffle(passing, seed).slice(0, count);
  console.log(`${passing.length} ${platform} repositories pass "${checkId}". Showing ${sample.length}, seed ${seed}.\n`);

  sample.forEach(({ rec, index }, i) => {
    const ev = EVIDENCE[checkId](rec, index);
    console.log(`#${String(i + 1).padStart(2)}  ${ev.files.length} matching file(s), ${index.paths.length} files in project  [${ev.reason}]`);
    for (const f of ev.files.slice(0, 6)) console.log(`      ${f}`);
    if (ev.files.length > 6) console.log(`      ... and ${ev.files.length - 6} more`);
    if (ev.script != null) console.log(`      package.json test script: ${JSON.stringify(ev.script)}`);
    console.log('');
  });
}

main().catch((e) => { console.error(e); process.exit(1); });
