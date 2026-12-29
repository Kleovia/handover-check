import test from 'node:test';
import assert from 'node:assert/strict';
import { isSecretPath, isExampleSettingsName, assertReadable, SecretAccessError } from '../core/secret-guard.js';
import { MemoryFileIndex } from './helpers.js';

test('files that may hold secrets are refused', () => {
  for (const path of [
    '.env', '.env.local', '.env.production', 'app/.env', 'secrets.json',
    'credentials.yml', 'api-keys.ts', 'id_rsa', 'server.pem', '.npmrc',
    'service-account.json', 'token.txt',
  ]) {
    assert.equal(isSecretPath(path), true, `${path} should be refused`);
  }
});

test('ordinary project files are readable', () => {
  for (const path of [
    'package.json', 'README.md', 'src/App.tsx', 'supabase/config.toml',
    'vite.config.ts', 'environment.ts', 'src/lib/keyboard.ts',
  ]) {
    assert.equal(isSecretPath(path), false, `${path} should be readable`);
  }
});

test('an example settings file is recognised by name', () => {
  for (const path of ['.env.example', '.env.sample', '.env.template', 'env.example', 'example.env', '.env.local.example']) {
    assert.equal(isExampleSettingsName(path), true, `${path} should count`);
  }
  for (const path of ['.env', '.env.local', 'README.md', 'environment.example.ts']) {
    assert.equal(isExampleSettingsName(path), false, `${path} should not count`);
  }
});

test('an example settings file is still never opened', async () => {
  assert.throws(() => assertReadable('.env.example'), SecretAccessError);
  const index = new MemoryFileIndex({ '.env.example': 'SUPABASE_KEY=should-never-be-read' });
  await assert.rejects(() => index.readText('.env.example'), SecretAccessError);
});
