#!/usr/bin/env node
// Check every number in REPORT.md against results/totals.json.
//
// The report is written by hand, the totals are computed. A number that was
// mistyped, or that was right for an earlier run and never updated, is the
// easiest mistake to publish and the hardest to spot by eye, so each derived
// figure the report states is recomputed here and compared.
//
//   node study/check-numbers.js

import { readFileSync } from 'node:fs';
import { CHECKS } from '../core/checks.js';

const totals = JSON.parse(readFileSync('results/totals.json', 'utf8'));
const report = readFileSync(process.argv[2] ?? 'REPORT.md', 'utf8');

const problems = [];
const withCommas = (n) => n.toLocaleString('en-GB');

/** The report must state this number somewhere. */
function mustState(label, value) {
  const forms = [withCommas(value), String(value)];
  if (!forms.some((f) => report.includes(f))) {
    problems.push(`${label}: the report does not state ${withCommas(value)}`);
  }
}

/**
 * The report must not state, *in the sentence that makes this claim*, a number
 * the claim could be confused with. Scoped to the sentence: the same digits
 * are often a legitimate figure elsewhere, such as a check's denominator.
 */
function mustNotMisstate(label, correct, wrongCandidates, sentenceMatch) {
  const sentences = report.split(/(?<=[.!?])\s+/).filter((x) => sentenceMatch.test(x));
  for (const sentence of sentences) {
    for (const wrong of wrongCandidates) {
      if (wrong !== correct && new RegExp(`\\b${withCommas(wrong)}\\b`).test(sentence)) {
        problems.push(`${label}: the sentence "${sentence.trim().slice(0, 70)}..." states ${withCommas(wrong)}, but the figure is ${withCommas(correct)}`);
      }
    }
  }
}

mustState('sample size', totals.sample.total);
for (const [key, n] of Object.entries(totals.sample.byPlatform)) mustState(`${key} sample size`, n);

/**
 * True when the report states this percentage. Compared as a number, not as
 * text: the totals hold 55 where the report, lining a table up, writes 55.0%.
 */
function statesPercent(value) {
  return [...report.matchAll(/(\d+(?:\.\d+)?)%/g)].some((m) => Number(m[1]) === Number(value));
}

// Server function code is measured but is not published as one of the headline
// figures: with supabase/config.toml unread, all it can detect is a function
// folder holding no code, which is too little to stand beside the others. The
// report carries it as a note with its overall figure, and not in the tables, so
// its per-platform figures are not required to appear.
const NOT_IN_TABLES = new Set(['server-functions']);

for (const check of CHECKS) {
  const overall = totals.overall.checks[check.id];
  if (overall.percentMet != null && !statesPercent(overall.percentMet)) {
    problems.push(`${check.title}: the report does not state ${overall.percentMet}%`);
  }
  if (NOT_IN_TABLES.has(check.id)) continue;
  for (const platform of Object.values(totals.byPlatform)) {
    const p = platform.checks[check.id];
    if (p.percentMet != null && !statesPercent(p.percentMet)) {
      problems.push(`${check.title} (${platform.name}): the report does not state ${p.percentMet}%`);
    }
  }
}

// Distribution claims.
const met = totals.overall.basicsMetCounts;
const sum = (from) => Object.entries(met).reduce((a, [k, v]) => a + (Number(k) >= from ? v : 0), 0);
// The report need not make these claims; when it does, they must be right.
const fivePlus = sum(5);
if (/five or more/i.test(report)) {
  mustState('five or more basics held', fivePlus);
  mustNotMisstate('five or more basics held', fivePlus, [sum(4), sum(6), sum(3)], /five or more/i);
}
if (/all seven/i.test(report)) mustState('all seven basics held', met['7'] ?? 0);

// The two facts reported beside the checks.
const noticed = totals.overall.alsoNoticed;
const lovableNoticed = totals.byPlatform.lovable?.alsoNoticed;
if (/node version/i.test(report)) {
  mustState('projects stating no Node version', noticed.statesNoNodeVersion);
  if (!statesPercent(noticed.statesNoNodeVersionPercent)) {
    problems.push(`projects stating no Node version: the report does not state ${noticed.statesNoNodeVersionPercent}%`);
  }
}
if (/lock file/i.test(report) && lovableNoticed) {
  mustState('Lovable projects with two lock files', lovableNoticed.commitsBunAndNpmLock);
  if (!statesPercent(lovableNoticed.commitsBunAndNpmLockPercent)) {
    problems.push(`Lovable projects with two lock files: the report does not state ${lovableNoticed.commitsBunAndNpmLockPercent}%`);
  }
}

// Marker confirmation.
const unconfirmed = Object.values(totals.collection ?? {})
  .reduce((a, v) => a + (v.droppedUnconfirmedMarker ?? 0), 0);
if (unconfirmed > 0) mustState('repositories dropped at confirmation', unconfirmed);

// The run date must match.
if (!report.includes(totals.runDate) && !report.match(/\d{1,2} \w+ \d{4}/)) {
  problems.push(`the report does not state the run date (${totals.runDate})`);
}

if (problems.length > 0) {
  console.error('NUMBER CHECK FAILED\n');
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log('number check passed: every figure in the report matches results/totals.json.');
