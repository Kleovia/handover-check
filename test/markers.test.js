import { test } from 'node:test';
import assert from 'node:assert/strict';
import { excludedOwners } from '../study/markers.js';

test('Kleovia is always excluded from the study', () => {
  assert.deepEqual([...excludedOwners({})], ['kleovia']);
});

test('further excluded owners come from the local settings, in lower case', () => {
  const owners = excludedOwners({ STUDY_EXCLUDED_OWNERS: ' Example-Org , other ' });
  assert.ok(owners.has('kleovia'));
  assert.ok(owners.has('example-org'));
  assert.ok(owners.has('other'));
});
