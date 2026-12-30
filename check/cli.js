#!/usr/bin/env node
// handover-check: does this project hold the basics someone else would need to
// take it over?
//
// Needs no network and no account. It reads file names, manifests and the
// README of one folder on your machine, and prints what it finds.
// It never opens a file that might hold a secret.

import { resolve } from 'node:path';
import { LocalFileIndex } from '../core/file-index.js';
import { runChecks, MET, NOT_MET, NA, ERROR } from '../core/checks.js';
import { METHOD_VERSION } from '../core/method.js';

// Supplied once the page is live. Kept as one constant so it is a one-line edit.
const CHECKLIST_URL = 'https://kleovia.com/checklist';          // TODO: real URL
const CHECKLIST_NAME = 'the handover checklist';

const USAGE = `
handover-check -- check whether a project holds the basics for a handover

  npx github:Kleovia/handover-check [folder]

  folder    the project to check. Defaults to the current folder.

  --json    print the result as JSON instead of text
  --help    show this message

It reads only file names, manifests and the README. It never opens a file that
might hold a secret, it makes no network calls, and it changes nothing.
`.trim();

function parseArgs(argv) {
  const args = { dir: '.', json: false, help: false };
  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--json') args.json = true;
    else if (arg.startsWith('-')) throw new Error(`Unknown option: ${arg}`);
    else args.dir = arg;
  }
  return args;
}

function line(result) {
  const mark =
    result.status === MET ? '[x]' :
    result.status === NA ? '[-]' :
    result.status === ERROR ? '[?]' : '[ ]';
  return `  ${mark} ${result.title}`;
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    console.error('\n' + USAGE);
    process.exit(2);
  }

  if (args.help) {
    console.log(USAGE);
    return;
  }

  const dir = resolve(args.dir);
  let index;
  try {
    index = LocalFileIndex.fromDirectory(dir);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }

  // This tool runs on a folder its own user chose, offline, and sends nothing
  // anywhere, so it may read supabase/config.toml to spot a server function
  // that is declared but never saved. Only function names are taken from it.
  const { results, met } = await runChecks(index, { readProjectConfig: true });
  const applicable = results.filter((r) => r.status === MET || r.status === NOT_MET);
  const missing = results.filter((r) => r.status === NOT_MET);
  const notApplicable = results.filter((r) => r.status === NA);

  if (args.json) {
    console.log(JSON.stringify({
      folder: dir,
      methodVersion: METHOD_VERSION,
      met,
      applicable: applicable.length,
      checks: results.map(({ id, number, title, status, detail }) => ({ id, number, title, status, detail })),
    }, null, 2));
    return;
  }

  console.log('');
  console.log(`Handover check: ${dir}`);
  console.log('');
  console.log(`${met} of ${applicable.length} met`);
  console.log('');

  for (const result of results) {
    console.log(line(result));
    console.log(`      ${result.detail}`);
  }

  if (missing.length > 0) {
    console.log('');
    console.log('What to do next');
    console.log('');
    for (const result of missing) {
      console.log(`  ${result.title}`);
      console.log(`      ${result.tip}`);
    }
  }

  if (notApplicable.length > 0) {
    console.log('');
    console.log(`Not counted: ${notApplicable.map((r) => r.title.toLowerCase()).join(', ')} -- ${notApplicable.length === 1 ? 'it does' : 'they do'} not apply to this project.`);
  }

  console.log('');
  console.log(`More on each of these: ${CHECKLIST_NAME} -- ${CHECKLIST_URL}`);
  console.log('');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
