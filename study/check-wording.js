#!/usr/bin/env node
// Check REPORT-DRAFT.md against the study's wording rules.
//
// These are rules a machine can hold to, so they are held to mechanically
// rather than by eye:
//
//   - no claim words: guaranteed, proves, bulletproof
//   - no "builder-proof" while its trademark search is unfinished
//   - no ranking or judging of either platform
//   - Kleovia named once, at the end
//   - the three limits stated plainly: public repositories only, private
//     business apps may differ, a working rebuild was not tested
//   - not affiliated with Lovable or Bolt, said outright
//
//   node study/check-wording.js [file]

import { readFileSync } from 'node:fs';

const BANNED = [
  { re: /\bguarantee(d|s)?\b/i, why: 'the wording rules forbid "guaranteed"' },
  { re: /\bprove[sdn]?\b/i, why: 'the wording rules forbid "proves"' },
  { re: /\bbullet[- ]?proof\b/i, why: 'the wording rules forbid "bulletproof"' },
  { re: /\bbuilder[- ]?proof\b/i, why: 'not to be used until the trademark search is finished' },
  { re: /\bworst\b/i, why: 'the wording rules forbid ranking words' },
  { re: /\bbest\b/i, why: 'the wording rules forbid ranking words' },
  { re: /\bcareless\b/i, why: 'the wording rules forbid judging words' },
  { re: /\bfails?\b/i, why: 'the wording rules forbid "fails"; say "not met" or "no ... found"' },
  { re: /\bfailing\b/i, why: 'the wording rules forbid judging words' },
  { re: /\b(better|worse) than\b/i, why: 'the wording rules forbid ranking the platforms' },
  { re: /\b(sloppy|lazy|negligent|irresponsible)\b/i, why: 'the wording rules forbid judging words' },
];

const REQUIRED = [
  { re: /not affiliated with Lovable/i, what: 'says Kleovia is not affiliated with Lovable' },
  { re: /\bBolt\b/, what: 'names Bolt in that statement' },
  { re: /public repositor/i, what: 'says the study covers public repositories only' },
  { re: /private business apps may differ|private business apps.{0,40}may differ/i, what: 'says private business apps may differ' },
  { re: /working rebuild/i, what: 'says a working rebuild was not tested' },
];

function main() {
  const file = process.argv[2] ?? 'REPORT-DRAFT.md';
  const text = readFileSync(file, 'utf8');
  const problems = [];

  for (const { re, why } of BANNED) {
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(re);
      if (m) problems.push(`banned word "${m[0]}" -- ${why}\n      in: ${line.trim().slice(0, 100)}`);
    }
  }

  for (const { re, what } of REQUIRED) {
    if (!re.test(text)) problems.push(`missing: the draft never ${what}`);
  }

  // Kleovia once, at the end.
  const mentions = [...text.matchAll(/\bKleovia\b/g)];
  if (mentions.length === 0) problems.push('missing: Kleovia is never named as the company that ran the study');
  if (mentions.length > 1) {
    problems.push(`Kleovia is named ${mentions.length} times; the wording rules ask for once, at the end`);
  } else if (mentions.length === 1 && mentions[0].index < text.length * 0.75) {
    problems.push('Kleovia is named too early; the wording rules ask for it at the end');
  }

  if (problems.length > 0) {
    console.error(`WORDING CHECK FAILED for ${file}\n`);
    for (const p of problems) console.error('  - ' + p);
    process.exit(1);
  }
  console.log(`wording check passed for ${file}.`);
}

main();
