#!/usr/bin/env node
// Derive the starter-README fingerprint used by check 1, then freeze it.
//
// Check 1 asks whether a README says more than the platform's starter template.
// Rather than guess the template text, it is measured: READMEs that still carry
// an unmistakable starter anchor are collected, and every normalised line that
// appears in at least MIN_SHARE of them is treated as template boilerplate.
//
// The result is written to core/readme-templates.json and committed, so the
// study and the free tool apply the same frozen rule. Only generic template
// lines are written out -- nothing identifying any repository.
//
//   node study/derive-templates.js

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { normaliseReadme, countWords } from '../core/readme.js';

const MIN_SHARE = 0.2;

// Lines that only a starter README contains. Normalised the same way.
const ANCHORS = {
  lovable: [
    /welcome to your lovable project/,
    /changes made via lovable will be committed automatically/,
    /simply visit the lovable project and start prompting/,
  ],
  bolt: [
    /bolt\.?new/,
    /this template provides a minimal setup to get react working in vite/,
    /expanding the eslint configuration/,
  ],
};

function readSample(platform) {
  const path = join('private', `sample-${platform}.jsonl`);
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

function main() {
  const platforms = Object.keys(ANCHORS);
  const lineCounts = new Map();
  const anchored = {};
  let readmesSeen = 0;

  for (const platform of platforms) {
    const records = readSample(platform);
    let count = 0;
    for (const record of records) {
      if (!record.readme) continue;
      readmesSeen += 1;
      const lines = normaliseReadme(record.readme);
      const joined = lines.join('\n');
      if (!ANCHORS[platform].some((re) => re.test(joined))) continue;
      count += 1;
      for (const line of new Set(lines)) {
        if (countWords(line) < 3) continue;
        lineCounts.set(line, (lineCounts.get(line) ?? 0) + 1);
      }
    }
    anchored[platform] = count;
  }

  const totalAnchored = Object.values(anchored).reduce((a, b) => a + b, 0);
  if (totalAnchored === 0) {
    console.error('No starter READMEs found in private/. Run study/collect.js --pilot first.');
    process.exit(1);
  }

  const templateLines = [...lineCounts.entries()]
    .filter(([, n]) => n / totalAnchored >= MIN_SHARE)
    .sort((a, b) => b[1] - a[1])
    .map(([line]) => line);

  writeFileSync(
    join('core', 'readme-templates.json'),
    JSON.stringify({
      version: '1.0.0',
      note: 'Normalised lines that appear in platform starter READMEs. Derived by study/derive-templates.js from starter-anchored READMEs in the pilot sample, then frozen. Generic template text only; nothing identifying any repository.',
      derivedFrom: { anchoredReadmes: anchored, readmesSeen, minShare: MIN_SHARE, derivedOn: new Date().toISOString().slice(0, 10) },
      templateLines,
    }, null, 2) + '\n'
  );

  console.log(`anchored starter READMEs: ${JSON.stringify(anchored)} of ${readmesSeen} seen`);
  console.log(`template lines written: ${templateLines.length}`);
}

main();
