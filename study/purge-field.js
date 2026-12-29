#!/usr/bin/env node
// Remove a stored field from the private sample, in place.
//
// Used to drop the contents of supabase/config.toml, which check 5 no longer
// reads. Rewrites line by line so a 25 MB sample never loads into memory at
// once, writes to a temporary file, then replaces the original only once the
// rewrite has finished.
//
//   node study/purge-field.js supabaseConfig

import { createReadStream, createWriteStream, renameSync, existsSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { once } from 'node:events';
import { PLATFORMS } from './markers.js';

const field = process.argv[2];
if (!field) { console.error('Usage: node study/purge-field.js <fieldName>'); process.exit(2); }

for (const platform of Object.keys(PLATFORMS)) {
  const path = join('private', `sample-${platform}.jsonl`);
  if (!existsSync(path)) continue;
  const tmp = `${path}.purging`;

  const before = statSync(path).size;
  let records = 0;
  let hadField = 0;

  const out = createWriteStream(tmp, { encoding: 'utf8' });
  const rl = createInterface({ input: createReadStream(path, 'utf8'), crlfDelay: Infinity });

  for await (const line of rl) {
    if (!line.trim()) continue;
    const rec = JSON.parse(line);
    records += 1;
    if (rec[field] !== undefined && rec[field] !== null) hadField += 1;
    delete rec[field];
    if (!out.write(JSON.stringify(rec) + '\n')) await once(out, 'drain');
  }
  out.end();
  await once(out, 'finish');
  renameSync(tmp, path);

  const after = statSync(path).size;
  console.log(`${platform}: ${records} records, "${field}" removed from ${hadField}; ${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB`);
}
