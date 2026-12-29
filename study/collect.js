#!/usr/bin/env node
// Collect the study sample.
//
// Network work only. Everything it learns is written to private/, which git
// ignores and which is deleted once the report is approved (brief rule 6).
// Nothing identifying ever leaves this folder: study/analyse.js reads it and
// writes totals only.
//
//   node study/collect.js --pilot              50 repositories per platform
//   node study/collect.js --target 1000        the full run
//   node study/collect.js --resume             keep what is already collected
//
// Stages:
//   A  frame     code search across file-size strata -> candidate repositories
//   B  metadata  GraphQL in batches -> eligibility (fork, archived, age, ...)
//   C  files     one tree listing per eligible repository -> every file path
//   D  text      GraphQL in batches -> README, package.json, supabase config
//
// Rule 1: GitHub's official API only, inside the published rate limits.
// Rule 4: nothing is ever written to GitHub. Every request is a read.

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import { requireToken } from './env.js';
import { GitHub } from './github.js';
import { PLATFORMS, EXCLUDED_OWNERS, strataQueries } from './markers.js';

const PRIVATE_DIR = 'private';
const MONTHS_ELIGIBLE = 12;
const SAFE_NAME = /^[A-Za-z0-9._-]+$/;

function parseArgs(argv) {
  const args = { pilot: false, target: 1000, resume: false, platforms: Object.keys(PLATFORMS) };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--pilot') { args.pilot = true; args.target = 50; }
    else if (a === '--target') { args.target = Number(argv[++i]); }
    else if (a === '--resume') { args.resume = true; }
    else if (a === '--platform') { args.platforms = [argv[++i]]; }
    else throw new Error(`Unknown option: ${a}`);
  }
  return args;
}

const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);

function ensurePrivateDir() {
  if (!existsSync(PRIVATE_DIR)) mkdirSync(PRIVATE_DIR, { recursive: true });
}

/**
 * The ids already collected, for --resume.
 * Each record holds a repository's whole file list, so the file is read line by
 * line and only the id is taken from each: parsing it all would undo the point
 * of collecting in batches.
 */
function collectedIds(path) {
  const ids = new Set();
  if (!existsSync(path)) return ids;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const m = line.match(/^\{"id":(\d+)/);
    if (m) { ids.add(Number(m[1])); continue; }
    // Key order is not guaranteed, so fall back to parsing this one line.
    try { ids.add(JSON.parse(line).id); } catch { /* a half-written last line */ }
  }
  return ids;
}

// ---------------------------------------------------------------------------
// Stage A: the frame
// ---------------------------------------------------------------------------

async function frame(gh, platform, target) {
  const queries = strataQueries(platform);
  const strataCounts = [];

  log(`[${platform}] measuring ${queries.length} size strata`);
  for (const { size, q } of queries) {
    const { body } = await gh.request('/search/code?per_page=1&q=' + encodeURIComponent(q));
    strataCounts.push({ size, q, total: body.total_count ?? 0 });
    log(`[${platform}]   size:${size.padEnd(12)} ${body.total_count}`);
  }

  const grandTotal = strataCounts.reduce((s, x) => s + x.total, 0);
  // Over-draw: eligibility and marker confirmation remove some candidates, by
  // a factor measured for each platform in the pilot (see study/markers.js).
  const wanted = Math.ceil(target * (PLATFORMS[platform].overDraw ?? 2.6));

  const candidates = new Map();
  for (const stratum of strataCounts) {
    if (stratum.total === 0) continue;
    const share = stratum.total / grandTotal;
    // Proportional to the stratum's size, but every stratum gets a look in, and
    // no stratum may exceed the 1,000 results GitHub will return for a query.
    const quota = Math.min(1000, Math.max(100, Math.ceil(wanted * share)));
    let taken = 0;

    for await (const page of gh.searchCode(stratum.q, { perPage: 100, maxPages: 10 })) {
      for (const item of page.items) {
        const repo = item.repository;
        if (!repo) continue;
        if (!candidates.has(repo.id)) {
          candidates.set(repo.id, {
            id: repo.id,
            fullName: repo.full_name,
            owner: repo.owner?.login ?? repo.full_name.split('/')[0],
            name: repo.name ?? repo.full_name.split('/')[1],
            stratum: stratum.size,
            platform,
          });
        }
      }
      taken += page.items.length;
      if (taken >= quota) break;
    }
    log(`[${platform}]   drew ${taken} from size:${stratum.size} (pool now ${candidates.size})`);
    if (candidates.size >= wanted) break;
  }

  return { candidates: [...candidates.values()], strataCounts, grandTotal };
}

// ---------------------------------------------------------------------------
// Stage B: metadata and eligibility
// ---------------------------------------------------------------------------

function metadataQuery(batch) {
  const parts = batch.map((repo, i) => {
    if (!SAFE_NAME.test(repo.owner) || !SAFE_NAME.test(repo.name)) return '';
    return `
    r${i}: repository(owner: "${repo.owner}", name: "${repo.name}") {
      databaseId
      nameWithOwner
      isFork isArchived isTemplate isPrivate isEmpty isDisabled
      pushedAt createdAt diskUsage
      licenseInfo { key }
      defaultBranchRef { name }
    }`;
  });
  return `query {${parts.join('\n')}\n}`;
}

function eligibility(meta, cutoffIso) {
  if (!meta) return 'gone';
  if (meta.isPrivate) return 'private';
  if (meta.isEmpty || meta.isDisabled) return 'empty';
  if (meta.isFork) return 'fork';
  if (meta.isArchived) return 'archived';
  if (meta.isTemplate) return 'template';
  if (!meta.pushedAt || meta.pushedAt < cutoffIso) return 'stale';
  const owner = meta.nameWithOwner.split('/')[0].toLowerCase();
  if (EXCLUDED_OWNERS.has(owner)) return 'excluded-owner';
  if (!meta.defaultBranchRef?.name) return 'no-branch';
  return null;
}

async function fetchMetadata(gh, candidates, cutoffIso) {
  const out = [];
  const rejected = {};
  const BATCH = 40;

  for (let i = 0; i < candidates.length; i += BATCH) {
    const batch = candidates.slice(i, i + BATCH);
    const body = await gh.graphql(metadataQuery(batch));
    batch.forEach((cand, j) => {
      const meta = body.data?.[`r${j}`];
      const reason = eligibility(meta, cutoffIso);
      if (reason) {
        rejected[reason] = (rejected[reason] ?? 0) + 1;
        return;
      }
      out.push({
        ...cand,
        pushedAt: meta.pushedAt,
        createdAt: meta.createdAt,
        diskUsageKb: meta.diskUsage,
        license: meta.licenseInfo?.key ?? null,
        defaultBranch: meta.defaultBranchRef.name,
      });
    });
    if ((i / BATCH) % 10 === 0) log(`   metadata ${Math.min(i + BATCH, candidates.length)}/${candidates.length}`);
  }
  return { eligible: out, rejected };
}

// ---------------------------------------------------------------------------
// Stage C and D: file list, then the few texts the checks need
// ---------------------------------------------------------------------------

const README_AT_ROOT = /^readme(\.(md|markdown|rst|txt|adoc))?$/i;

function textQuery(batch) {
  const parts = batch.map((repo, i) => {
    const want = [];
    if (repo.readmePath) want.push(`readme: object(expression: "HEAD:${repo.readmePath}") { ... on Blob { text isTruncated } }`);
    if (repo.pkgPath) want.push(`pkg: object(expression: "HEAD:${repo.pkgPath}") { ... on Blob { text } }`);
    if (repo.supabaseConfigPath) want.push(`sbconfig: object(expression: "HEAD:${repo.supabaseConfigPath}") { ... on Blob { text } }`);
    if (repo.requirementsPath) want.push(`requirements: object(expression: "HEAD:${repo.requirementsPath}") { ... on Blob { text } }`);
    if (want.length === 0) return '';
    return `
    r${i}: repository(owner: "${repo.owner}", name: "${repo.name}") {
      ${want.join('\n      ')}
    }`;
  });
  const body = parts.filter(Boolean).join('\n');
  return body ? `query {${body}\n}` : null;
}

async function collectPlatform(gh, platform, args, runMeta) {
  ensurePrivateDir();
  const samplePath = join(PRIVATE_DIR, `sample-${platform}.jsonl`);
  const framePath = join(PRIVATE_DIR, `frame-${platform}.json`);

  const already = args.resume ? collectedIds(samplePath) : new Set();
  if (!args.resume && existsSync(samplePath)) writeFileSync(samplePath, '');
  if (already.size) log(`[${platform}] resuming; ${already.size} already collected`);

  const cutoff = new Date(Date.now() - MONTHS_ELIGIBLE * 30.44 * 864e5).toISOString();

  // A: frame
  const { candidates, strataCounts, grandTotal } = await frame(gh, platform, args.target);
  writeFileSync(framePath, JSON.stringify({ platform, strataCounts, grandTotal, candidates: candidates.length }, null, 2));
  log(`[${platform}] ${candidates.length} candidate repositories`);

  // B: metadata and eligibility
  const fresh = candidates.filter((c) => !already.has(c.id));
  const { eligible, rejected } = await fetchMetadata(gh, fresh, cutoff);
  log(`[${platform}] ${eligible.length} pass eligibility; dropped: ${JSON.stringify(rejected)}`);

  // C and D together, in small batches.
  //
  // The founder's machine has 8 GB of RAM, so the collector never holds the
  // whole sample. Each batch fetches its file listings, fetches the few texts
  // the checks need, appends to private/ and is then dropped, which caps peak
  // memory at one batch of repositories rather than all of them.
  const BATCH = 25;
  const cap = Math.ceil(args.target * 1.6);
  let written = 0;
  let listings = 0;
  const dropped = { unconfirmed: 0, samples: [] };

  for (let i = 0; i < eligible.length && written < cap; i += BATCH) {
    const slice = eligible.slice(i, i + BATCH);

    // C: one file listing per repository.
    const withFiles = [];
    for (const repo of slice) {
      let tree;
      try {
        tree = await gh.tree(repo.owner, repo.name, repo.defaultBranch);
      } catch (err) {
        log(`   file listing failed (${err.message.slice(0, 60)})`);
        continue;
      }
      if (!tree) continue;
      listings += 1;
      const paths = tree.paths.filter((e) => e.type === 'blob').map((e) => e.path);
      withFiles.push({
        ...repo,
        paths,
        treeTruncated: tree.truncated,
        readmePath: paths.find((p) => !p.includes('/') && README_AT_ROOT.test(p)) ?? null,
        pkgPath: paths.find((p) => p === 'package.json') ?? null,
        supabaseConfigPath: paths.find((p) => /^supabase\/config\.toml$/i.test(p)) ?? null,
        requirementsPath: paths.find((p) => /^requirements\.txt$/i.test(p)) ?? null,
      });
    }
    if (withFiles.length === 0) continue;

    // D: the few texts the checks need, in one request for the batch.
    const query = textQuery(withFiles);
    const body = query ? await gh.graphql(query) : { data: {} };

    for (const [j, repo] of withFiles.entries()) {
      const got = body.data?.[`r${j}`] ?? {};
      const pkgText = got.pkg?.text ?? null;

      let pkg = null;
      try { pkg = pkgText ? JSON.parse(pkgText) : null; } catch { pkg = null; }
      const dependencies = new Set([
        ...Object.keys(pkg?.dependencies ?? {}),
        ...Object.keys(pkg?.devDependencies ?? {}),
      ]);

      // CONFIRM the platform marker from the repository's own files.
      const confirmation = PLATFORMS[platform].confirm({ dependencies, paths: repo.paths, pkg });
      if (!confirmation) {
        dropped.unconfirmed += 1;
        // Why a candidate failed to confirm matters: it is the difference
        // between a weak marker and a bug in this collector. Counts and a few
        // generic path shapes only; written to private/.
        dropped.samples.push({
          files: repo.paths.length,
          truncated: repo.treeTruncated,
          hadPkg: !!pkgText,
          markerish: repo.paths.filter((p) => /bolt|lovable/i.test(p)).slice(0, 4),
          deps: dependencies.size,
        });
        continue;
      }

      appendFileSync(samplePath, JSON.stringify({
        id: repo.id,
        platform,
        stratum: repo.stratum,
        pushedAt: repo.pushedAt,
        createdAt: repo.createdAt,
        diskUsageKb: repo.diskUsageKb,
        license: repo.license,
        confirmation,
        treeTruncated: repo.treeTruncated,
        paths: repo.paths,
        readmePath: repo.readmePath,
        readme: got.readme?.text ?? null,
        packageJson: pkgText,
        supabaseConfig: got.sbconfig?.text ?? null,
        requirements: got.requirements?.text ?? null,
      }) + '\n');
      written += 1;
    }

    log(`[${platform}]   ${Math.min(i + BATCH, eligible.length)}/${eligible.length} examined, ${written} collected`);
  }

  log(`[${platform}] ${listings} file listings`);
  log(`[${platform}] collected ${written}; dropped unconfirmed ${dropped.unconfirmed}`);
  if (dropped.samples.length) {
    writeFileSync(join(PRIVATE_DIR, `unconfirmed-${platform}.json`), JSON.stringify(dropped.samples, null, 2));
    const truncated = dropped.samples.filter((s) => s.truncated).length;
    const noPkg = dropped.samples.filter((s) => !s.hadPkg).length;
    log(`[${platform}]   of those: ${truncated} truncated listings, ${noPkg} without package.json`);
  }
  runMeta.platforms[platform] = {
    strataCounts, frameTotal: grandTotal, candidates: candidates.length,
    eligibilityRejections: rejected, collected: written, droppedUnconfirmed: dropped.unconfirmed,
    cutoff,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const gh = new GitHub(requireToken(), { log: (m) => log('   ' + m) });

  ensurePrivateDir();
  const runMeta = {
    runStarted: new Date().toISOString(),
    pilot: args.pilot,
    target: args.target,
    monthsEligible: MONTHS_ELIGIBLE,
    platforms: {},
  };

  for (const platform of args.platforms) {
    await collectPlatform(gh, platform, args, runMeta);
  }

  runMeta.runFinished = new Date().toISOString();
  runMeta.apiRequests = gh.stats;
  writeFileSync(join(PRIVATE_DIR, args.pilot ? 'run-pilot.json' : 'run.json'), JSON.stringify(runMeta, null, 2));
  log('done.', JSON.stringify(gh.stats));
}

main().catch((err) => { console.error(err); process.exit(1); });
