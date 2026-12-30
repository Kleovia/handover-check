#!/usr/bin/env node
// Turn the collected sample into totals.
//
// Offline and deterministic: it makes no network calls, reads only private/,
// and writes only counts and percentages to results/. Re-running it on the same
// sample gives the same numbers, which is what makes the study reproducible.
//
// Totals only. No repository name, owner, URL or any other
// identifying detail is ever written here. study/verify-privacy.js proves it.
//
//   node study/analyse.js

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { createReadStream } from 'node:fs';
import { runChecks, CHECKS, sourceFiles, THRESHOLDS, MET, NOT_MET, NA, ERROR } from '../core/checks.js';
import { methodStamp } from '../core/method.js';
import { PLATFORMS } from './markers.js';
import { SampleFileIndex } from './sample-index.js';

const PRIVATE_DIR = 'private';
const RESULTS_DIR = 'results';
// The platform split is published only when each platform reaches this many
// repositories: 300 gives a margin of error of about +/-6 percentage points.
const MIN_FOR_SPLIT = 300;
// "Enough files to be a real app rather than an empty starter": the number of
// source files outside the platform's own scaffold. Applied here rather than
// during collection so it can be varied without fetching anything again; the
// sensitivity of every headline to this threshold is reported alongside.
const MIN_SOURCE_FILES = THRESHOLDS.minSourceFilesForRealApp;
const SENSITIVITY_THRESHOLDS = [4, 8, 16, 24];

const pct = (n, d) => (d === 0 ? null : Math.round((n / d) * 1000) / 10);

/**
 * Margin of error in percentage points, at 95% confidence.
 *
 * Taken at p = 0.5, which is the widest a proportion can be, so the figure
 * holds for any check counted over n repositories. A check that does not apply
 * to every project is counted over fewer, and its margin is wider.
 * No finite-population correction is applied: the number of public
 * repositories built with either tool is not known, and leaving it out gives
 * the more cautious, wider interval.
 */
const marginOfError = (n) => (n > 0 ? Math.round(1.96 * Math.sqrt(0.25 / n) * 10000) / 100 : null);

function emptyTally() {
  const byCheck = {};
  for (const check of CHECKS) byCheck[check.id] = { met: 0, notMet: 0, notApplicable: 0, errors: 0 };
  return {
    repos: 0, byCheck, truncatedListings: 0,
    excluded: { tooSmall: 0, truncatedTree: 0 },
    // Two facts worth reporting beside the checks, counted over exactly the
    // same repositories so the figures can be read together.
    noticed: { declaresNode: 0, bunAndNpmLock: 0 },
  };
}

function record(tally, results, truncated) {
  tally.repos += 1;
  if (truncated) tally.truncatedListings += 1;
  let met = 0;
  let applicable = 0;
  for (const result of results) {
    const slot = tally.byCheck[result.id];
    if (result.status === MET) { slot.met += 1; met += 1; applicable += 1; }
    else if (result.status === NOT_MET) { slot.notMet += 1; applicable += 1; }
    else if (result.status === NA) { slot.notApplicable += 1; }
    else { slot.errors += 1; }
  }
  tally.metCounts ??= {};
  tally.metCounts[met] = (tally.metCounts[met] ?? 0) + 1;
  // How many checks applied is published too: a project where two checks do not
  // apply can hold at most five, so the distribution of basics in place cannot
  // be read without it.
  tally.applicableCounts ??= {};
  tally.applicableCounts[applicable] = (tally.applicableCounts[applicable] ?? 0) + 1;
}

function summarise(tally) {
  const checks = {};
  for (const check of CHECKS) {
    const slot = tally.byCheck[check.id];
    const applicable = slot.met + slot.notMet;
    checks[check.id] = {
      ...slot,
      applicable,
      percentMet: pct(slot.met, applicable),
      percentNotMet: pct(slot.notMet, applicable),
    };
  }
  return {
    repositories: tally.repos,
    checks,
    alsoNoticed: {
      statesNoNodeVersion: tally.repos - tally.noticed.declaresNode,
      statesNoNodeVersionPercent: pct(tally.repos - tally.noticed.declaresNode, tally.repos),
      commitsBunAndNpmLock: tally.noticed.bunAndNpmLock,
      commitsBunAndNpmLockPercent: pct(tally.noticed.bunAndNpmLock, tally.repos),
    },
    basicsMetCounts: tally.metCounts ?? {},
    checksApplicableCounts: tally.applicableCounts ?? {},
    excludedFromAnalysis: tally.excluded,
  };
}

async function analysePlatform(platform, overall, sensitivity) {
  const path = join(PRIVATE_DIR, `sample-${platform}.jsonl`);
  const tally = emptyTally();
  if (!existsSync(path)) return tally;

  const rl = createInterface({ input: createReadStream(path, 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    const rec = JSON.parse(line);
    const index = new SampleFileIndex(rec);

    // A file listing cut short by the host would make every path-based check
    // unreliable, so such a repository is dropped rather than guessed at.
    if (rec.treeTruncated) { tally.excluded.truncatedTree += 1; overall.excluded.truncatedTree += 1; continue; }

    const sourceCount = sourceFiles(index).length;
    const { results } = await runChecks(index);
    const pkg = await index.readJson('package.json');
    const declaresNode = !!pkg?.engines?.node;
    const bunAndNpm = index.has('bun.lockb') || index.has('bun.lock')
      ? index.has('package-lock.json')
      : false;

    // Sensitivity: the same repository counted at each candidate threshold.
    for (const threshold of SENSITIVITY_THRESHOLDS) {
      if (sourceCount < threshold) continue;
      const slot = (sensitivity[threshold] ??= { repositories: 0, setupMet: 0, setupApplicable: 0 });
      slot.repositories += 1;
      const setup = results.find((r) => r.id === 'readme-beyond-starter');
      if (setup.status === MET) slot.setupMet += 1;
      if (setup.status === MET || setup.status === NOT_MET) slot.setupApplicable += 1;
    }

    if (sourceCount < MIN_SOURCE_FILES) { tally.excluded.tooSmall += 1; overall.excluded.tooSmall += 1; continue; }

    record(tally, results, rec.treeTruncated);
    record(overall, results, rec.treeTruncated);
    for (const t of [tally, overall]) {
      if (declaresNode) t.noticed.declaresNode += 1;
      if (bunAndNpm) t.noticed.bunAndNpmLock += 1;
    }
  }
  return tally;
}

async function main() {
  const pilot = process.argv.includes('--pilot');
  const runFile = join(PRIVATE_DIR, pilot ? 'run-pilot.json' : 'run.json');
  const runMeta = existsSync(runFile) ? JSON.parse(readFileSync(runFile, 'utf8')) : {};

  const overall = emptyTally();
  const sensitivity = {};
  const byPlatform = {};
  for (const platform of Object.keys(PLATFORMS)) {
    byPlatform[platform] = await analysePlatform(platform, overall, sensitivity);
  }

  const sizes = Object.fromEntries(Object.entries(byPlatform).map(([k, v]) => [k, v.repos]));
  const splitPublishable = Object.values(sizes).every((n) => n >= MIN_FOR_SPLIT);

  // Database migrations apply only to projects that use a database, so their
  // margin is wider than the whole-sample one; the note states it.
  const db = overall.byCheck['database-migrations'];
  const dbApplicable = db.met + db.notMet;

  const totals = {
    study: 'Handover basics in public AI-built apps',
    runDate: new Date().toISOString().slice(0, 10),
    ...methodStamp(),
    pilot,
    sample: {
      total: overall.repos,
      byPlatform: sizes,
      minimumForPlatformSplit: MIN_FOR_SPLIT,
      platformSplitPublishable: splitPublishable,
      eligibilityWindowMonths: runMeta.monthsEligible ?? 12,
      minimumSourceFiles: MIN_SOURCE_FILES,
    },
    marginOfErrorPercentagePoints: {
      note: `At 95% confidence, taken at p = 0.5. Each margin holds for a figure counted over that many repositories: the whole sample, or one platform. A check counted over fewer repositories, because it does not apply to every project, has a wider margin; database migrations, counted in ${dbApplicable} projects, are accurate to within ${marginOfError(dbApplicable)} points overall. A difference smaller than the relevant margin should not be read as a difference.`,
      overall: marginOfError(overall.repos),
      byPlatform: Object.fromEntries(Object.entries(byPlatform).map(([k, v]) => [k, marginOfError(v.repos)])),
    },
    sensitivityToMinimumSourceFiles: Object.fromEntries(
      Object.entries(sensitivity).map(([threshold, s]) => [threshold, {
        repositories: s.repositories,
        readmeBeyondStarterPercentMet: pct(s.setupMet, s.setupApplicable),
      }])
    ),
    notTested: [
      'A working rebuild. Showing it would mean building each project, which was out of scope.',
    ],
    checkDefinitions: CHECKS.map((c) => ({
      id: c.id, number: c.number, title: c.title, plain: c.plain, checklistItem: c.checklistItem,
    })),
    overall: summarise(overall),
    byPlatform: Object.fromEntries(Object.entries(byPlatform).map(([k, v]) => [k, { name: PLATFORMS[k].name, ...summarise(v) }])),
  };

  // Frame and eligibility counts, so the sample can be audited without the
  // private list. Counts only.
  if (runMeta.platforms) {
    totals.collection = Object.fromEntries(Object.entries(runMeta.platforms).map(([k, v]) => [k, {
      searchIndexMatches: v.frameTotal,
      candidatesDrawn: v.candidates,
      eligibilityRejections: v.eligibilityRejections,
      droppedUnconfirmedMarker: v.droppedUnconfirmed,
      collected: v.collected,
      strataCounts: v.strataCounts?.map((s) => ({ size: s.size, matches: s.total })),
    }]));
  }

  mkdirSync(RESULTS_DIR, { recursive: true });
  mkdirSync(join(RESULTS_DIR, 'charts'), { recursive: true });
  writeFileSync(join(RESULTS_DIR, 'totals.json'), JSON.stringify(totals, null, 2) + '\n');
  writeCharts(totals, splitPublishable);

  console.log(`sample: ${overall.repos} (${JSON.stringify(sizes)})  platform split publishable: ${splitPublishable}`);
  for (const check of CHECKS) {
    const o = totals.overall.checks[check.id];
    console.log(`  ${check.number}. ${check.title.padEnd(26)} met ${String(o.met).padStart(5)}/${String(o.applicable).padEnd(5)} = ${o.percentMet ?? '-'}%  (n/a ${o.notApplicable}, error ${o.errors})`);
  }
}

function writeCharts(totals, splitPublishable) {
  const dir = join(RESULTS_DIR, 'charts');

  // 1. How often each basic is in place, overall.
  writeFileSync(join(dir, 'basics-in-place.json'), JSON.stringify({
    title: 'How often each handover basic is in place',
    subtitle: `Public AI-built apps, ${totals.sample.total} repositories`,
    unit: 'percent of repositories where the check applies',
    series: [{
      name: 'In place',
      points: CHECKS.map((c) => ({
        label: c.title,
        value: totals.overall.checks[c.id].percentMet,
        of: totals.overall.checks[c.id].applicable,
      })),
    }],
  }, null, 2) + '\n');

  // 2. The same, split by platform. Written only when both platforms are large
  //    enough; otherwise a note says why.
  writeFileSync(join(dir, 'basics-by-platform.json'), JSON.stringify(
    splitPublishable
      ? {
          title: 'How often each handover basic is in place, by platform',
          unit: 'percent of repositories where the check applies',
          series: Object.entries(totals.byPlatform).map(([key, p]) => ({
            name: p.name,
            of: p.repositories,
            points: CHECKS.map((c) => ({ label: c.title, value: p.checks[c.id].percentMet })),
          })),
        }
      : {
          title: 'How often each handover basic is in place, by platform',
          published: false,
          note: `Not published: the platform split is only shown when each platform reaches ${totals.sample.minimumForPlatformSplit} repositories. Sample sizes were ${JSON.stringify(totals.sample.byPlatform)}.`,
        },
    null, 2) + '\n');

  // 3. How many of the basics one project holds at once.
  const dist = totals.overall.basicsMetCounts;
  writeFileSync(join(dir, 'basics-met-per-project.json'), JSON.stringify({
    title: 'How many of the seven handover basics one project holds',
    subtitle: `Public AI-built apps, ${totals.sample.total} repositories`,
    unit: 'number of repositories',
    note: 'Checks that do not apply to a project count as not held, so a project where two checks do not apply can appear no higher than five. The number of checks that applied is in totals.json as checksApplicableCounts.',
    series: [{
      name: 'Repositories',
      points: Array.from({ length: 8 }, (_, i) => ({ label: `${i}`, value: dist[i] ?? 0 })),
    }],
  }, null, 2) + '\n');

  // 4. The headline, as a single pair.
  const setup = totals.overall.checks['readme-beyond-starter'];
  writeFileSync(join(dir, 'readme-beyond-starter.json'), JSON.stringify({
    title: 'READMEs that go beyond the starter template',
    subtitle: `Public AI-built apps, ${setup.applicable} repositories`,
    unit: 'number of repositories',
    series: [{
      name: 'Repositories',
      points: [
        { label: 'Says more than the starter template', value: setup.met },
        { label: 'Starter template only, or no README', value: setup.notMet },
      ],
    }],
  }, null, 2) + '\n');
}

main().catch((err) => { console.error(err); process.exit(1); });
