// The tool people run with `npx github:Kleovia/handover-check` must send
// nothing and run nothing from the project it checks. These tests hold it to
// that: one reads the tool's own code, one runs it with every way of reaching
// the network or starting a program booby-trapped.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(repoRoot, 'check', 'cli.js');

// The only built-in modules the tool may use: reading files and paths, and
// hashing the method text.
const ALLOWED_BUILTINS = new Set(['node:path', 'node:fs', 'node:url', 'node:crypto']);

// Anything that reaches the network, starts a program or loads code at run time.
const FORBIDDEN_CODE = [
  [/\bimport\s*\(/, 'a dynamic import()'],
  [/\brequire\s*\(/, 'require()'],
  [/\bcreateRequire\b/, 'createRequire'],
  [/\bfetch\s*\(/, 'fetch()'],
  [/\b(WebSocket|XMLHttpRequest|EventSource)\b/, 'a browser network API'],
  [/\beval\s*\(/, 'eval()'],
  [/\bnew\s+Function\b/, 'new Function'],
  [/\bprocess\.(binding|dlopen)\b/, 'process.binding or process.dlopen'],
  [/\bchild_process\b/, 'child_process'],
];

/** Every file the tool loads, following its imports from check/cli.js. */
function toolFiles() {
  const seen = new Map();
  const visit = (file) => {
    if (seen.has(file)) return;
    const code = readFileSync(file, 'utf8');
    seen.set(file, code);
    for (const m of code.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm)) {
      const spec = m[1] ?? m[2];
      if (spec.startsWith('.')) visit(resolve(dirname(file), spec));
      else seen.set(`builtin:${spec}`, spec);
    }
  };
  visit(cli);
  return seen;
}

/** The code without comments and string contents, so prose can't trip a rule. */
const codeOnly = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|[^:\\])\/\/.*$/gm, '$1')
  .replace(/`(?:\\[\s\S]|[^`\\])*`|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, "''");

test('the tool imports no network module and nothing outside check/ and core/', () => {
  const files = toolFiles();
  const builtins = [...files.keys()].filter((k) => k.startsWith('builtin:')).map((k) => files.get(k));
  const code = [...files.keys()].filter((k) => !k.startsWith('builtin:'));
  assert.ok(code.length >= 4, 'followed the imports from check/cli.js');
  for (const spec of builtins) {
    assert.ok(ALLOWED_BUILTINS.has(spec), `the tool imports "${spec}"; only ${[...ALLOWED_BUILTINS].join(', ')} are allowed`);
  }
  for (const file of code) {
    const rel = relative(repoRoot, file);
    assert.match(rel, /^(check|core)\//, `the tool loads ${rel}, outside check/ and core/`);
  }
});

test('the tool code has no way to reach the network, start a program or load code at run time', () => {
  const files = toolFiles();
  for (const [file, src] of files) {
    if (file.startsWith('builtin:')) continue;
    const code = codeOnly(src);
    for (const [re, what] of FORBIDDEN_CODE) {
      assert.ok(!re.test(code), `${relative(repoRoot, file)} uses ${what}`);
    }
  }
});

test('installing the tool runs nothing: no dependencies and no install scripts', () => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));
  assert.deepEqual(Object.keys(pkg.dependencies ?? {}), [], 'the tool has no dependencies');
  assert.deepEqual(Object.keys(pkg.optionalDependencies ?? {}), []);
  assert.deepEqual(Object.keys(pkg.peerDependencies ?? {}), []);
  for (const hook of ['preinstall', 'install', 'postinstall', 'prepare', 'prepack', 'postpack']) {
    assert.equal(pkg.scripts?.[hook], undefined, `package.json has a "${hook}" script, which npx would run`);
  }
});

// Loaded into the tool's process before it starts. Every way out is replaced
// with one that writes to a log and throws.
const TRAP = `
import { writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import tls from 'node:tls';
import dns from 'node:dns';
import dgram from 'node:dgram';
import http from 'node:http';
import https from 'node:https';
import http2 from 'node:http2';
import cp from 'node:child_process';
import wt from 'node:worker_threads';
const log = process.env.TRAP_LOG;
const trap = (name) => function () { writeFileSync(log, name + '\\n', { flag: 'a' }); throw new Error('blocked: ' + name); };
net.Socket.prototype.connect = trap('net.Socket.connect');
for (const [mod, name, fns] of [
  [net, 'net', ['connect', 'createConnection', 'createServer']],
  [tls, 'tls', ['connect', 'createServer']],
  [dns, 'dns', ['lookup', 'resolve', 'resolve4', 'resolve6', 'resolveAny']],
  [dns.promises, 'dns.promises', ['lookup', 'resolve']],
  [dgram, 'dgram', ['createSocket']],
  [http, 'http', ['request', 'get', 'createServer']],
  [https, 'https', ['request', 'get', 'createServer']],
  [http2, 'http2', ['connect', 'createServer']],
  [cp, 'child_process', ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']],
]) for (const fn of fns) mod[fn] = trap(name + '.' + fn);
wt.Worker = trap('worker_threads.Worker');
globalThis.fetch = trap('fetch');
globalThis.WebSocket = trap('WebSocket');
globalThis.EventSource = trap('EventSource');
process.dlopen = trap('process.dlopen');
syncBuiltinESMExports();
`;

test('run on a project, the tool sends nothing and runs none of the project', () => {
  const dir = mkdtempSync(join(tmpdir(), 'handover-safety-'));
  const project = join(dir, 'project');
  const marker = join(dir, 'RAN');
  const trapFile = join(dir, 'trap.mjs');
  const trapLog = join(dir, 'trap.log');
  // Each of these would leave a marker if anything ran or loaded it.
  const mark = `require('fs').writeFileSync(${JSON.stringify(marker)}, __filename)`;
  const markEsm = `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(marker)}, import.meta.url);`;
  const files = {
    'package.json': JSON.stringify({
      name: 'trap-project',
      version: '1.0.0',
      main: 'index.js',
      scripts: { preinstall: 'node mark.cjs', install: 'node mark.cjs', postinstall: 'node mark.cjs', prepare: 'node mark.cjs', start: 'node mark.cjs', test: 'node mark.cjs', build: 'node mark.cjs' },
      dependencies: { react: '18.2.0' },
    }),
    'package-lock.json': JSON.stringify({ name: 'trap-project', lockfileVersion: 3, packages: {} }),
    'mark.cjs': mark,
    'index.js': mark,
    'vite.config.js': markEsm,
    'vite.config.ts': markEsm,
    'next.config.js': mark,
    'eslint.config.js': markEsm,
    'postcss.config.cjs': mark,
    'tailwind.config.js': markEsm,
    'supabase/functions/hello/index.ts': markEsm,
    'supabase/migrations/20260101000000_init.sql': 'create table t (id int);',
    '.nvmrc': '20',
    'README.md': '# Trap project\n\nA project whose every script and config file would leave a marker if anything ran it. It exists to test that the handover check only reads.\n',
    'node_modules/.bin/vite': '#!/bin/sh\ntouch ' + JSON.stringify(marker) + '\n',
  };
  try {
    for (const [path, contents] of Object.entries(files)) {
      mkdirSync(dirname(join(project, path)), { recursive: true });
      writeFileSync(join(project, path), contents);
    }
    writeFileSync(trapFile, TRAP);
    const env = { PATH: process.env.PATH, TRAP_LOG: trapLog };
    for (const args of [[], ['--json']]) {
      const out = execFileSync(process.execPath, ['--import', trapFile, cli, project, ...args], { encoding: 'utf8', env, cwd: dir });
      assert.match(out, args.length ? /"met":/ : /\d+ of \d+ met/, 'the tool ran to the end');
    }
    assert.equal(existsSync(trapLog) ? readFileSync(trapLog, 'utf8') : '', '', 'the tool tried to reach the network or start a program');
    assert.equal(existsSync(marker), false, 'the tool ran or loaded a file from the project');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the trap itself works, so the test above would catch a network call', () => {
  const dir = mkdtempSync(join(tmpdir(), 'handover-trap-'));
  try {
    writeFileSync(join(dir, 'trap.mjs'), TRAP);
    writeFileSync(join(dir, 'leaky.mjs'), "import https from 'node:https';\ntry { https.get('https://example.com'); } catch {}\ntry { await fetch('https://example.com'); } catch {}\nimport { spawnSync } from 'node:child_process';\ntry { spawnSync('true'); } catch {}\n");
    execFileSync(process.execPath, ['--import', join(dir, 'trap.mjs'), join(dir, 'leaky.mjs')], { env: { PATH: process.env.PATH, TRAP_LOG: join(dir, 'log') } });
    assert.equal(readFileSync(join(dir, 'log'), 'utf8'), 'https.get\nfetch\nchild_process.spawnSync\n');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
