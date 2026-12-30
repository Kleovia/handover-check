// Loads the local .env into process.env without ever printing its contents.
//
// The person running the study creates the token and puts it in .env; the token is
// never printed, logged or committed. Nothing in this module returns the token
// value to a caller that might log it -- callers ask for it by name and hand it
// straight to the HTTP layer.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ENV_FILE = '.env';

/** Parse KEY=VALUE lines. Ignores comments, blanks and malformed lines. */
function parse(text) {
  const out = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    // Strip one layer of matching quotes if present.
    if (value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.at(-1) === value[0]) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

/**
 * Load .env from `dir` into process.env. Existing process.env values win, so a
 * token exported in the shell or supplied by CI is not overwritten.
 */
export function loadEnv(dir = process.cwd()) {
  const path = join(dir, ENV_FILE);
  if (!existsSync(path)) return;
  const parsed = parse(readFileSync(path, 'utf8'));
  for (const [key, value] of Object.entries(parsed)) {
    if (process.env[key] === undefined || process.env[key] === '') {
      process.env[key] = value;
    }
  }
}

/**
 * Return the GitHub token, or exit with a message that does not reveal it.
 * The only place this value should ever travel is an Authorization header.
 */
export function requireToken(dir = process.cwd()) {
  loadEnv(dir);
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    console.error(
      'No GITHUB_TOKEN found.\n' +
      'Copy .env.example to .env and put a GitHub token in it.\n' +
      'A fine-grained token with "Public repositories (read-only)" is enough.'
    );
    process.exit(1);
  }
  return token;
}

/** Redact anything token-shaped from a string before it is logged. */
export function scrub(text) {
  return String(text).replace(/\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, '[redacted]');
}
