import test from 'node:test';
import assert from 'node:assert/strict';
import { novelty, normaliseReadme, templateCorpus, MIN_NOVEL_WORDS } from '../core/readme.js';
import { WRITTEN_README, STARTER_README } from './helpers.js';

test('the frozen starter fingerprint is not empty', () => {
  assert.ok(templateCorpus().lines.size > 0, 'run study/derive-templates.js to build it');
});

test('a starter README scores below the threshold', () => {
  const { novelWords } = novelty(STARTER_README);
  assert.ok(novelWords < MIN_NOVEL_WORDS, `starter scored ${novelWords} novel words`);
});

test('a hand-written README scores above the threshold', () => {
  const { novelWords } = novelty(WRITTEN_README);
  assert.ok(novelWords >= MIN_NOVEL_WORDS, `written README scored only ${novelWords} novel words`);
});

test('normalising removes the parts of a template that vary', () => {
  const a = normaliseReadme('**URL**: https://lovable.dev/projects/aaaa-1111');
  const b = normaliseReadme('**URL**: https://lovable.dev/projects/bbbb-2222');
  assert.deepEqual(a, b, 'two copies of one template line should normalise alike');
});

test('an empty README is not novel', () => {
  assert.equal(novelty('').novelWords, 0);
  assert.equal(novelty('# Title\n\n').novelWords, 0);
});
