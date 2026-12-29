import test from 'node:test';
import assert from 'node:assert/strict';
import { runChecks, ERROR } from '../core/checks.js';
import { SampleFileIndex } from '../study/sample-index.js';
import { WRITTEN_README } from './helpers.js';

// A record holding every file the checks are allowed to read. If a check starts
// reading something new, the collector must fetch it too -- otherwise this test
// fails with an error status, which is how that bug shows up.
const complete = {
  paths: [
    'README.md', 'package.json', 'requirements.txt',
    'supabase/migrations/20260101_init.sql', 'supabase/functions/send/index.ts',
    'package-lock.json', 'LICENSE', 'src/app.test.ts', '.env.example',
  ],
  readmePath: 'README.md',
  readme: WRITTEN_README,
  packageJson: JSON.stringify({ name: 'a', dependencies: { '@supabase/supabase-js': '^2' } }),
  requirements: 'flask==3.0.0\n',
  license: 'mit',
  treeTruncated: false,
};

test('every file the checks read is one the collector fetches', async () => {
  const { results } = await runChecks(new SampleFileIndex(complete));
  const errors = results.filter((r) => r.status === ERROR);
  assert.deepEqual(errors.map((r) => `${r.id}: ${r.detail}`), [], 'a check read a file the collector does not fetch');
});

test('a file that was listed but not fetched is an error, not a missing basic', async () => {
  // requirements.txt present in the listing, but its text absent.
  const index = new SampleFileIndex({ ...complete, requirements: null, paths: ['requirements.txt'] });
  const { results } = await runChecks(index);
  const pinned = results.find((r) => r.id === 'versions-pinned');
  assert.equal(pinned.status, ERROR);
  assert.match(pinned.detail, /was not collected/);
});

test('the study and the free tool agree on the same project', async () => {
  const { LocalFileIndex } = await import('../core/file-index.js');
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join, dirname } = await import('node:path');

  const dir = mkdtempSync(join(tmpdir(), 'agree-'));
  try {
    const files = {
      'README.md': complete.readme,
      'package.json': complete.packageJson,
      'requirements.txt': complete.requirements,
      'supabase/migrations/20260101_init.sql': 'create table t();',
      'supabase/functions/send/index.ts': 'export default () => {}',
      'package-lock.json': '{}',
      'LICENSE': 'MIT',
      'src/app.test.ts': 'test()',
      '.env.example': 'A=',
    };
    for (const [path, body] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), body);
    }
    // Same options both sides: the only intended difference between the study
    // and the tool is that the tool may read supabase/config.toml, which is
    // covered by its own test in checks.test.js.
    const local = await runChecks(LocalFileIndex.fromDirectory(dir));
    const remote = await runChecks(new SampleFileIndex(complete));
    assert.deepEqual(
      local.results.map((r) => [r.id, r.status]),
      remote.results.map((r) => [r.id, r.status]),
      'the same project must get the same answers from disk and from a collected record'
    );
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
