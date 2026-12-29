import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(repoRoot, 'check', 'cli.js');

function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), 'handover-'));
  for (const [path, contents] of Object.entries(files)) {
    const full = join(dir, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, contents);
  }
  return dir;
}

const run = (dir, ...args) => execFileSync(process.execPath, [cli, dir, ...args], { encoding: 'utf8' });

test('the tool reports a bare project honestly', () => {
  const dir = fixture({ 'index.html': '<html></html>' });
  try {
    const out = run(dir);
    assert.match(out, /0 of \d+ met/);
    assert.match(out, /No README file/);
    assert.match(out, /What to do next/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the tool never opens a real .env, and still sees .env.example', () => {
  const dir = fixture({
    '.env': 'SUPABASE_SERVICE_KEY=super-secret-value-abc123',
    '.env.example': 'SUPABASE_SERVICE_KEY=',
    'package.json': JSON.stringify({ name: 'a' }),
  });
  try {
    const out = run(dir);
    assert.match(out, /An example settings file/);
    assert.doesNotMatch(out, /super-secret-value-abc123/);
    assert.doesNotMatch(out, /SUPABASE_SERVICE_KEY/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the count never presents itself as a score or a grade', () => {
  const dir = fixture({ 'package.json': JSON.stringify({ name: 'a' }) });
  try {
    const out = run(dir).toLowerCase();
    for (const word of ['score', 'grade', 'rating', 'fail', 'pass', '%', '/7', 'out of 7']) {
      assert.ok(!out.includes(word), `output should not say "${word}"`);
    }
    assert.match(out, /\d+ of \d+ met/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the tool ends with one line pointing at the checklist', () => {
  const dir = fixture({ 'package.json': JSON.stringify({ name: 'a' }) });
  try {
    const lines = run(dir).trimEnd().split(/\r?\n/);
    assert.match(lines[lines.length - 1], /checklist/i);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--json gives machine-readable output', () => {
  const dir = fixture({ 'package.json': JSON.stringify({ name: 'a' }), 'LICENSE': 'MIT' });
  try {
    const parsed = JSON.parse(run(dir, '--json'));
    assert.equal(parsed.checks.length, 7);
    assert.equal(parsed.checks.find((c) => c.id === 'licence-stated').status, 'met');
    assert.ok(typeof parsed.met === 'number');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a folder that does not exist is reported, not crashed on', () => {
  assert.throws(
    () => execFileSync(process.execPath, [cli, join(tmpdir(), 'definitely-not-here-123')], { encoding: 'utf8', stdio: 'pipe' }),
    /Not a folder|ENOENT/
  );
});
