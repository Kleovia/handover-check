#!/usr/bin/env node
// Internal stack profile, part A: what the manifests already collected say.
//
// Kleovia's own working material, not part of the published study. Counts only
// -- never a project name, owner, id or URL. Written to internal/, which git
// ignores and which is NOT deleted when private/ is deleted.
//
// No network. Reads private/sample-*.jsonl, which already holds each project's
// package.json and file list.
//
//   node study/profile-stack.js

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PLATFORMS } from './markers.js';

const INTERNAL_DIR = 'internal';

const FRAMEWORKS = [
  'react', 'react-dom', 'next', 'vue', 'nuxt', 'svelte', '@sveltejs/kit',
  '@angular/core', 'solid-js', 'astro', '@remix-run/react', 'preact',
  'express', 'fastify', 'hono', '@nestjs/core', 'koa', 'flask', 'django', 'fastapi',
];

const BUILD_TOOLS = [
  'vite', 'webpack', 'parcel', 'esbuild', 'rollup', 'react-scripts',
  '@craco/craco', 'next', '@angular/cli', 'gulp', 'snowpack',
];

const LOCK_FILES = {
  'package-lock.json': 'npm', 'npm-shrinkwrap.json': 'npm (shrinkwrap)',
  'pnpm-lock.yaml': 'pnpm', 'yarn.lock': 'yarn', 'bun.lockb': 'bun',
  'bun.lock': 'bun', 'poetry.lock': 'poetry', 'Pipfile.lock': 'pipenv',
  'uv.lock': 'uv', 'Cargo.lock': 'cargo', 'go.sum': 'go', 'composer.lock': 'composer',
  'Gemfile.lock': 'bundler', 'pubspec.lock': 'pub',
};

const SERVICES = {
  payments: ['stripe', '@stripe/stripe-js', '@stripe/react-stripe-js', 'razorpay',
    '@paddle/paddle-js', '@lemonsqueezy/lemonsqueezy.js', '@paypal/react-paypal-js', 'paypal-rest-sdk'],
  email: ['resend', '@sendgrid/mail', 'nodemailer', 'postmark', 'mailgun.js',
    'mailgun-js', '@react-email/components', 'react-email', '@aws-sdk/client-ses'],
  ai: ['openai', '@anthropic-ai/sdk', '@google/generative-ai', '@google/genai', 'ai',
    '@ai-sdk/openai', '@ai-sdk/anthropic', '@ai-sdk/google', 'langchain', '@langchain/core',
    'replicate', 'groq-sdk', 'cohere-ai', 'together-ai', '@huggingface/inference',
    'ollama', '@mistralai/mistralai', 'elevenlabs', '@deepgram/sdk'],
  analytics: ['posthog-js', '@vercel/analytics', '@sentry/react', '@sentry/nextjs',
    'mixpanel-browser', '@amplitude/analytics-browser', 'react-ga4', 'plausible-tracker',
    '@segment/analytics-next', '@datadog/browser-rum', 'logrocket'],
  maps: ['mapbox-gl', 'react-map-gl', 'leaflet', 'react-leaflet', '@react-google-maps/api', '@googlemaps/js-api-loader'],
  auth: ['@clerk/clerk-react', '@clerk/nextjs', 'next-auth', '@auth0/auth0-react', 'firebase'],
};

function bump(map, key, by = 1) {
  if (key == null || key === '') return;
  map.set(key, (map.get(key) ?? 0) + by);
}

function top(map, n) {
  return Object.fromEntries([...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n));
}

/** Reduce "^2.39.1" / "~2.0.0" / ">=2" to a major version line, for counting. */
function majorLine(range) {
  if (typeof range !== 'string') return null;
  const m = range.match(/(\d+)\.(\d+)/);
  if (m) return `${m[1]}.x`;
  const only = range.match(/(\d+)/);
  return only ? `${only[1]}.x` : range.slice(0, 20);
}

function profilePlatform(platform) {
  const path = join('private', `sample-${platform}.jsonl`);
  if (!existsSync(path)) return null;

  const frameworks = new Map();
  const frameworkVersions = new Map();
  const buildTools = new Map();
  const lockTypes = new Map();
  const nodeDeclared = new Map();
  const supabaseVersions = new Map();
  const allDeps = new Map();
  const services = Object.fromEntries(Object.keys(SERVICES).map((k) => [k, new Map()]));
  const serviceAny = Object.fromEntries(Object.keys(SERVICES).map((k) => [k, 0]));
  const typescript = { yes: 0, no: 0 };
  let repos = 0;
  let withPackageJson = 0;
  let nvmrcPresent = 0;

  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const rec = JSON.parse(line);
    repos += 1;

    let pkg = null;
    try { pkg = rec.packageJson ? JSON.parse(rec.packageJson) : null; } catch { pkg = null; }
    if (pkg) withPackageJson += 1;

    const deps = { ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) };
    const names = Object.keys(deps);
    for (const name of names) bump(allDeps, name);

    for (const fw of FRAMEWORKS) {
      if (deps[fw] !== undefined) {
        bump(frameworks, fw);
        bump(frameworkVersions, `${fw}@${majorLine(deps[fw])}`);
      }
    }
    for (const tool of BUILD_TOOLS) if (deps[tool] !== undefined) bump(buildTools, tool);

    if (deps['typescript'] !== undefined || rec.paths.some((p) => /^tsconfig(\..+)?\.json$/i.test(p))) typescript.yes += 1;
    else typescript.no += 1;

    // Count each lock type once per repository: bun.lockb and bun.lock both
    // mean bun, and a project holding both is still one project using bun.
    const rootNames = new Set(rec.paths.map((p) => p.toLowerCase()));
    const typesHere = new Set();
    for (const [file, label] of Object.entries(LOCK_FILES)) {
      if (rootNames.has(file.toLowerCase())) typesHere.add(label);
    }
    if (typesHere.size === 0) typesHere.add('none');
    for (const label of typesHere) bump(lockTypes, label);
    if (typesHere.size > 1) bump(lockTypes, `more than one (${[...typesHere].sort().join(' + ')})`);

    const engines = pkg?.engines?.node;
    bump(nodeDeclared, engines ? String(engines).slice(0, 24) : 'not declared');
    if (rec.paths.some((p) => /^\.nvmrc$/i.test(p))) nvmrcPresent += 1;

    const sb = deps['@supabase/supabase-js'];
    if (sb !== undefined) bump(supabaseVersions, majorLine(sb) ?? 'unparsed');

    for (const [group, list] of Object.entries(SERVICES)) {
      let any = false;
      for (const name of list) if (deps[name] !== undefined) { bump(services[group], name); any = true; }
      if (any) serviceAny[group] += 1;
    }
  }

  return {
    repositories: repos,
    withPackageJson,
    typescript,
    frameworks: top(frameworks, 20),
    frameworkVersions: top(frameworkVersions, 25),
    buildTools: top(buildTools, 15),
    lockFileTypes: top(lockTypes, 15),
    declaredNodeVersion: top(nodeDeclared, 15),
    nvmrcPresent,
    supabaseJsVersions: top(supabaseVersions, 12),
    outsideServices: {
      repositoriesUsingAny: serviceAny,
      byGroup: Object.fromEntries(Object.entries(services).map(([k, v]) => [k, top(v, 15)])),
    },
    topDependencies: top(allDeps, 50),
  };
}

function main() {
  mkdirSync(INTERNAL_DIR, { recursive: true });
  const out = {
    note: 'Kleovia internal stack profile. Counts only; no project names, owners, ids or URLs. Not part of the published study.',
    generated: new Date().toISOString().slice(0, 10),
    source: 'manifests already collected in private/',
    byPlatform: {},
  };
  for (const platform of Object.keys(PLATFORMS)) {
    const profile = profilePlatform(platform);
    if (profile) out.byPlatform[platform] = { name: PLATFORMS[platform].name, ...profile };
  }
  writeFileSync(join(INTERNAL_DIR, 'stack-profile.json'), JSON.stringify(out, null, 2) + '\n');

  for (const [key, p] of Object.entries(out.byPlatform)) {
    console.log(`\n=== ${p.name} (${p.repositories} repositories) ===`);
    console.log('  frameworks     :', JSON.stringify(Object.entries(p.frameworks).slice(0, 6)));
    console.log('  build tools    :', JSON.stringify(Object.entries(p.buildTools).slice(0, 5)));
    console.log('  lock files     :', JSON.stringify(p.lockFileTypes));
    console.log('  node declared  :', JSON.stringify(Object.entries(p.declaredNodeVersion).slice(0, 4)), `(.nvmrc in ${p.nvmrcPresent})`);
    console.log('  supabase-js    :', JSON.stringify(p.supabaseJsVersions));
    console.log('  typescript     :', JSON.stringify(p.typescript));
    console.log('  outside services (repos using any):', JSON.stringify(p.outsideServices.repositoriesUsingAny));
  }
  console.log(`\nwritten to ${join(INTERNAL_DIR, 'stack-profile.json')}`);
}

main();
