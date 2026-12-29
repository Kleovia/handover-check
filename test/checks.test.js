import test from 'node:test';
import assert from 'node:assert/strict';
import { runChecks, MET, NOT_MET, NA, ERROR } from '../core/checks.js';
import { MemoryFileIndex, WRITTEN_README, STARTER_README } from './helpers.js';

const pkg = (extra = {}) => JSON.stringify({ name: 'app', ...extra });

async function statusOf(files, id, opts) {
  const { results } = await runChecks(new MemoryFileIndex(files, opts));
  return results.find((r) => r.id === id);
}

// --- check 1: README beyond the starter template ------------------------------------------

test('check 1: no README is not met', async () => {
  const r = await statusOf({ 'package.json': pkg() }, 'readme-beyond-starter');
  assert.equal(r.status, NOT_MET);
});

test('check 1: a hand-written README is met', async () => {
  const r = await statusOf({ 'README.md': WRITTEN_README }, 'readme-beyond-starter');
  assert.equal(r.status, MET);
});

test('check 1: a README nested in a subfolder does not count', async () => {
  const r = await statusOf({ 'docs/README.md': WRITTEN_README }, 'readme-beyond-starter');
  assert.equal(r.status, NOT_MET);
});

// --- check 2: database migrations -----------------------------------------

test('check 2: no database at all is not applicable', async () => {
  const r = await statusOf({ 'package.json': pkg({ dependencies: { react: '^18' } }) }, 'database-migrations');
  assert.equal(r.status, NA);
});

test('check 2: Supabase without migrations is not met', async () => {
  const r = await statusOf({
    'package.json': pkg({ dependencies: { '@supabase/supabase-js': '^2' } }),
    'src/lib/supabase.ts': 'x',
  }, 'database-migrations');
  assert.equal(r.status, NOT_MET);
});

test('check 2: Supabase with migrations is met', async () => {
  const r = await statusOf({
    'package.json': pkg({ dependencies: { '@supabase/supabase-js': '^2' } }),
    'supabase/migrations/20260101000000_init.sql': 'create table t();',
  }, 'database-migrations');
  assert.equal(r.status, MET);
});

test('check 2: a Prisma schema with no migrations is not met', async () => {
  const r = await statusOf({
    'package.json': pkg({ dependencies: { '@prisma/client': '^5' } }),
    'prisma/schema.prisma': 'model User {}',
  }, 'database-migrations');
  assert.equal(r.status, NOT_MET);
});

// --- check 3: settings listed ---------------------------------------------

test('check 3: an example settings file is met, by name only', async () => {
  const r = await statusOf({ '.env.example': 'NEVER_READ=1' }, 'settings-listed');
  assert.equal(r.status, MET);
});

test('check 3: a real .env does not count as settings being listed', async () => {
  const r = await statusOf({ '.env': 'SECRET=1' }, 'settings-listed');
  assert.equal(r.status, NOT_MET);
});

// --- check 4: versions pinned ---------------------------------------------

test('check 4: no manifest is not applicable', async () => {
  const r = await statusOf({ 'index.html': '<html>' }, 'versions-pinned');
  assert.equal(r.status, NA);
});

test('check 4: package.json with no lock file is not met', async () => {
  const r = await statusOf({ 'package.json': pkg() }, 'versions-pinned');
  assert.equal(r.status, NOT_MET);
});

for (const lock of ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb']) {
  test(`check 4: ${lock} is met`, async () => {
    const r = await statusOf({ 'package.json': pkg(), [lock]: '' }, 'versions-pinned');
    assert.equal(r.status, MET);
  });
}

// --- check 5: server functions --------------------------------------------

test('check 5: no sign of server functions is not applicable', async () => {
  const r = await statusOf({ 'package.json': pkg() }, 'server-functions');
  assert.equal(r.status, NA);
});

test('check 5: function code present is met', async () => {
  const r = await statusOf({
    'supabase/functions/send-invoice/index.ts': 'export default () => {}',
  }, 'server-functions');
  assert.equal(r.status, MET);
});

test('check 5: a function folder holding no code is not met', async () => {
  const r = await statusOf({
    'supabase/functions/send-invoice/README.md': 'todo',
  }, 'server-functions');
  assert.equal(r.status, NOT_MET);
  assert.match(r.detail, /no code saved/i);
});

test('the study never opens supabase/config.toml', async () => {
  // Default behaviour, which is what the study uses.
  const index = new MemoryFileIndex({
    'supabase/config.toml': '[functions.send-invoice]\nverify_jwt = false\n',
    'supabase/functions/send-invoice/index.ts': 'export default () => {}',
  });
  const opened = [];
  const realRead = index.readText.bind(index);
  index.readText = async (path) => { opened.push(path); return realRead(path); };
  await runChecks(index);
  assert.ok(
    !opened.some((p) => /config\.toml$/i.test(p)),
    `config.toml must not be read by the study; reads were ${JSON.stringify(opened)}`
  );
});

test('the offline tool reads the config and names the missing function', async () => {
  const index = new MemoryFileIndex({
    'supabase/config.toml': '[functions.send-invoice]\nverify_jwt = false\n[functions.nightly-report]\n',
    'supabase/functions/send-invoice/index.ts': 'export default () => {}',
  });
  const { results } = await runChecks(index, { readProjectConfig: true });
  const r = results.find((x) => x.id === 'server-functions');
  assert.equal(r.status, NOT_MET);
  assert.match(r.detail, /nightly-report/);
});

test('the offline tool shows function names only, never values from the config', async () => {
  const index = new MemoryFileIndex({
    'supabase/config.toml': '[functions.nightly-report]\nverify_jwt = false\nsecret_token = "do-not-show-me-anywhere"\n',
  });
  const { results } = await runChecks(index, { readProjectConfig: true });
  const shown = JSON.stringify(results);
  assert.ok(shown.includes('nightly-report'), 'the function name should be shown');
  assert.ok(!shown.includes('do-not-show-me-anywhere'), 'no value from the config may be shown');
  assert.ok(!shown.includes('verify_jwt'), 'no setting name from the config may be shown');
});

test('check 5: a shared helper alone is not a function', async () => {
  const r = await statusOf({
    'supabase/functions/_shared/cors.ts': 'export const cors = {}',
  }, 'server-functions');
  assert.equal(r.status, NA);
});

// --- check 6: tests --------------------------------------------------------

test('check 6: a test file is met', async () => {
  const r = await statusOf({ 'src/app.test.ts': 'test()' }, 'tests-present');
  assert.equal(r.status, MET);
});

test('check 6: a test command with no test files is not met', async () => {
  // "vitest run" against a project with no tests reports success having tested
  // nothing. Every project in the first run that had a command but no test file
  // was in exactly this state.
  const r = await statusOf({ 'package.json': pkg({ scripts: { test: 'vitest run' } }) }, 'tests-present');
  assert.equal(r.status, NOT_MET);
  assert.match(r.detail, /no test files for it to run/);
});

test('check 6: a test command with a test file is met', async () => {
  const r = await statusOf({
    'package.json': pkg({ scripts: { test: 'vitest run' } }),
    'src/lib/total.test.ts': 'test()',
  }, 'tests-present');
  assert.equal(r.status, MET);
});

test('check 6: the scaffolded example test does not count', async () => {
  // Lovable writes src/test/example.test.ts into every project; 40 of 40
  // sampled asserted only that true is true.
  const r = await statusOf({
    'package.json': pkg({ scripts: { test: 'vitest run' } }),
    'src/test/example.test.ts': 'expect(true).toBe(true)',
    'src/test/setup.ts': 'import "@testing-library/jest-dom"',
  }, 'tests-present');
  assert.equal(r.status, NOT_MET);
});

test('check 6: a real test alongside the scaffold still counts', async () => {
  const r = await statusOf({
    'src/test/example.test.ts': 'expect(true).toBe(true)',
    'src/lib/invoice.test.ts': 'test("totals", () => {})',
  }, 'tests-present');
  assert.equal(r.status, MET);
});

test('check 6: a test harness file is not a test', async () => {
  const r = await statusOf({ 'src/test/setup.ts': 'import "@testing-library/jest-dom"' }, 'tests-present');
  assert.equal(r.status, NOT_MET);
});

test('check 6: the placeholder test script is not met', async () => {
  const r = await statusOf({
    'package.json': pkg({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }),
  }, 'tests-present');
  assert.equal(r.status, NOT_MET);
});

test('check 6: a test inside node_modules does not count', async () => {
  const r = await statusOf({ 'node_modules/left-pad/index.test.js': 'test()' }, 'tests-present');
  assert.equal(r.status, NOT_MET);
});

// --- check 7: licence ------------------------------------------------------

test('check 7: a LICENSE file is met', async () => {
  const r = await statusOf({ 'LICENSE': 'MIT' }, 'licence-stated');
  assert.equal(r.status, MET);
});

test('check 7: British spelling is accepted', async () => {
  const r = await statusOf({ 'LICENCE.md': 'MIT' }, 'licence-stated');
  assert.equal(r.status, MET);
});

test('check 7: a licence recorded by the host is met', async () => {
  const r = await statusOf({ 'package.json': pkg() }, 'licence-stated', { meta: { license: 'mit' } });
  assert.equal(r.status, MET);
});

test('check 7: no licence is not met', async () => {
  const r = await statusOf({ 'package.json': pkg() }, 'licence-stated');
  assert.equal(r.status, NOT_MET);
});

// --- counting --------------------------------------------------------------

test('not-applicable checks stay out of the denominator', async () => {
  const { results, met, applicable } = await runChecks(new MemoryFileIndex({
    'README.md': WRITTEN_README,
    'package.json': pkg({ dependencies: { react: '^18' } }),
    'package-lock.json': '',
    '.env.example': 'API_URL=',
    'LICENSE': 'MIT',
    'src/app.test.ts': 'test()',
  }));
  const na = results.filter((r) => r.status === NA).map((r) => r.id);
  assert.deepEqual(na.sort(), ['database-migrations', 'server-functions']);
  assert.equal(applicable, 5);
  assert.equal(met, 5);
});

test('a check that throws is an error, never a missing basic', async () => {
  const broken = new MemoryFileIndex({ 'README.md': 'x' });
  broken.readText = async () => { throw new Error('read failed'); };
  const { results, applicable } = await runChecks(broken);
  const setup = results.find((r) => r.id === 'readme-beyond-starter');
  assert.equal(setup.status, ERROR);
  assert.ok(!results.some((r) => r.status === ERROR && r.status === NOT_MET));
  assert.ok(applicable < 7);
});

// --- check 2: applicability must not depend on the migrations folder --------

test('check 2: migrations alone do not make the check apply', async () => {
  // No database package and no other database file: a bare migrations folder
  // must not make this project count as using a database, or the check would
  // only ever record projects that already saved migrations.
  const r = await statusOf({
    'package.json': pkg({ dependencies: { react: '^18' } }),
    'supabase/migrations/20260101_init.sql': 'create table t();',
  }, 'database-migrations');
  assert.equal(r.status, NA);
});

test('check 2: a Supabase project file other than a migration makes it apply', async () => {
  const r = await statusOf({
    'package.json': pkg({ dependencies: { react: '^18' } }),
    'supabase/config.toml': 'project_id = "x"',
  }, 'database-migrations');
  assert.equal(r.status, NOT_MET);
});

test('check 2: a database package alone makes it apply', async () => {
  const r = await statusOf({
    'package.json': pkg({ dependencies: { '@supabase/supabase-js': '^2' } }),
  }, 'database-migrations');
  assert.equal(r.status, NOT_MET);
});
