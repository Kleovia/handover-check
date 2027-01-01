// A file or folder that links to somewhere outside the project folder is left
// out, as if it were not there. Links that stay inside the folder still count.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LocalFileIndex } from '../core/file-index.js';
import { WRITTEN_README } from './helpers.js';

const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'check', 'cli.js');

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'handover-links-'));
  const outside = join(dir, 'outside');
  const project = join(dir, 'project');
  mkdirSync(join(outside, 'supabase', 'migrations'), { recursive: true });
  mkdirSync(join(project, 'notes'), { recursive: true });
  writeFileSync(join(outside, 'README.md'), WRITTEN_README);
  writeFileSync(join(outside, 'package.json'), JSON.stringify({ name: 'outside', dependencies: { react: '18.2.0' } }));
  writeFileSync(join(outside, 'supabase', 'migrations', '20260101000000_init.sql'), 'create table t (id int);');
  writeFileSync(join(project, 'index.html'), '<html></html>');
  return { dir, outside, project };
}

test('links to files and folders outside the project are left out', () => {
  const { dir, outside, project } = setup();
  try {
    symlinkSync(join(outside, 'README.md'), join(project, 'README.md'));       // absolute link out
    symlinkSync('../outside/package.json', join(project, 'package.json'));     // relative link out
    symlinkSync(join(outside, 'supabase'), join(project, 'supabase'));         // a folder link out
    symlinkSync('../../outside/gone.txt', join(project, 'notes', 'gone.txt')); // a broken link out
    const index = LocalFileIndex.fromDirectory(project);
    assert.deepEqual([...index.paths].sort(), ['index.html']);

    const out = execFileSync(process.execPath, [cli, project, '--json'], { encoding: 'utf8' });
    const result = JSON.parse(out);
    assert.equal(result.checks.find((c) => c.id === 'readme-beyond-starter').status, 'not-met', 'the outside README is not counted');
    assert.equal(result.met, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('links that stay inside the project still count', () => {
  const { dir, project } = setup();
  try {
    writeFileSync(join(project, 'notes', 'about.md'), WRITTEN_README);
    symlinkSync('notes/about.md', join(project, 'README.md'));
    const index = LocalFileIndex.fromDirectory(project);
    assert.ok(index.has('README.md'));
    const out = JSON.parse(execFileSync(process.execPath, [cli, project, '--json'], { encoding: 'utf8' }));
    assert.equal(out.checks.find((c) => c.id === 'readme-beyond-starter').status, 'met');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a read never leaves the project, even for a path the index was given', async () => {
  const { dir, outside, project } = setup();
  try {
    symlinkSync(join(outside, 'README.md'), join(project, 'README.md'));
    const index = new LocalFileIndex(project, ['README.md']);
    assert.equal(await index.readText('README.md'), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
