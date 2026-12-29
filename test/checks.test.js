import test from 'node:test';
import assert from 'node:assert/strict';
import { runChecks, MET, NOT_MET, NA, ERROR } from '../core/checks.js';
import { MemoryFileIndex, WRITTEN_README, STARTER_README } from './helpers.js';

const pkg = (extra = {}) => JSON.stringify({ name: 'app', ...extra });

async function statusOf(files, id, opts) {
  const { results } = await runChecks(new MemoryFileIndex(files, opts));
  return results.find((r) => r.id === id);
}

// --- check 1: setup instructions ------------------------------------------

test('check 1: no README is not met', async () => {
  const r = await statusOf({ 'package.json': pkg() }, 'setup-instructions');
  assert.equal(r.status, NOT_MET);
});

test('check 1: a hand-written README is met', async () => {
  const r = await statusOf({ 'README.md': WRITTEN_README }, 'setup-instructions');
  assert.equal(r.status, MET);
});

test('check 1: a README nested in a subfolder does not count', async () => {
  const r = await statusOf({ 'docs/README.md': WRITTEN_README }, 'setup-instructions');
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

test('check 5: a function declared in config but absent is not met', async () => {
  const r = await statusOf({
    'supabase/config.toml': '[functions.send-invoice]\nverify_jwt = false\n',
  }, 'server-functions');
  assert.equal(r.status, NOT_MET);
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

test('check 6: a real test script is met', async () => {
  const r = await statusOf({ 'package.json': pkg({ scripts: { test: 'vitest run' } }) }, 'tests-present');
  assert.equal(r.status, MET);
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
  const setup = results.find((r) => r.id === 'setup-instructions');
  assert.equal(setup.status, ERROR);
  assert.ok(!results.some((r) => r.status === ERROR && r.status === NOT_MET));
  assert.ok(applicable < 7);
});
