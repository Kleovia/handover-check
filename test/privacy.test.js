import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findPrivacyFailures } from '../study/verify-privacy.js';

function dirs(resultsFiles, sampleIds) {
  const base = mkdtempSync(join(tmpdir(), 'privacy-'));
  const results = join(base, 'results');
  const priv = join(base, 'private');
  mkdirSync(results, { recursive: true });
  mkdirSync(priv, { recursive: true });
  for (const [name, body] of Object.entries(resultsFiles)) {
    writeFileSync(join(results, name), JSON.stringify(body, null, 2));
  }
  writeFileSync(join(priv, 'sample-lovable.jsonl'), sampleIds.map((id) => JSON.stringify({ id })).join('\n'));
  return { base, results, priv };
}

test('clean totals pass', () => {
  const { base, results, priv } = dirs(
    { 'totals.json': { sample: { total: 1200 }, overall: { checks: { 'tests-present': { met: 90, percentMet: 7.5 } } } } },
    [12345678]
  );
  try {
    assert.deepEqual(findPrivacyFailures(results, priv).failures, []);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test('a leaked repository id is caught', () => {
  const { base, results, priv } = dirs(
    { 'totals.json': { note: 'repo 12345678 had no tests' } },
    [12345678]
  );
  try {
    const { failures } = findPrivacyFailures(results, priv);
    assert.equal(failures.length, 1);
    assert.match(failures[0], /repository id 12345678/);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test('a leaked repository name is caught', () => {
  const { base, results, priv } = dirs({ 'totals.json': { example: 'some-user/their-app' } }, []);
  try {
    assert.match(findPrivacyFailures(results, priv).failures.join(), /looks like a repository name/);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test('a leaked URL is caught', () => {
  const { base, results, priv } = dirs({ 'totals.json': { source: 'https://github.com/a/b' } }, []);
  try {
    assert.match(findPrivacyFailures(results, priv).failures.join(), /URL|github\.com/);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test('the file paths the method has to name are not mistaken for repositories', () => {
  const { base, results, priv } = dirs(
    { 'totals.json': { patterns: ['supabase/migrations', 'prisma/migrations', 'src/components', '.bolt/config.json'] } },
    []
  );
  try {
    assert.deepEqual(findPrivacyFailures(results, priv).failures, []);
  } finally { rmSync(base, { recursive: true, force: true }); }
});
