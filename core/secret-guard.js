// A hard stop on reading anything that might hold a secret.
//
// Brief rule 5: never open a file named .env or .env.*, or any file whose name
// suggests keys, tokens or credentials. For an example settings file such as
// .env.example, check only that the name exists -- never read the contents.
//
// This is enforced in one place, below the checks, so no check can reach a
// secret file even by mistake. Every reader in this project routes through it.

/** Basenames that are example/sample settings files: name may be seen, contents never read. */
const EXAMPLE_SUFFIX = /(example|sample|template|dist|defaults|placeholder)$/i;

const SECRET_NAME_PATTERNS = [
  /^\.env$/i,
  /^\.env\./i,
  /^env$/i,
  /^.*\.env$/i,
  /(^|[._-])secrets?([._-]|$)/i,
  /(^|[._-])credentials?([._-]|$)/i,
  /(^|[._-])(api[._-]?)?keys?([._-]|$)/i,
  /(^|[._-])tokens?([._-]|$)/i,
  /(^|[._-])password[s]?([._-]|$)/i,
  /^id_(rsa|dsa|ecdsa|ed25519)/i,
  /\.(pem|key|p12|pfx|jks|keystore|ppk)$/i,
  /^\.npmrc$/i,
  /^\.netrc$/i,
  /^\.pgpass$/i,
  /^service[._-]?account.*\.json$/i,
  /^gha?-?creds/i,
];

export function basename(path) {
  const parts = String(path).split('/');
  return parts[parts.length - 1];
}

/**
 * True when the file must never be opened.
 * Example settings files are included: their NAME is evidence for check 3,
 * their CONTENTS are never needed and never read.
 */
export function isSecretPath(path) {
  const name = basename(path);
  return SECRET_NAME_PATTERNS.some((re) => re.test(name));
}

/** True when the name looks like an example settings file (check 3 evidence). */
export function isExampleSettingsName(path) {
  const name = basename(path).toLowerCase();
  // .env.example, .env.sample, .env.local.example, env.example, example.env ...
  if (/^\.?env(\..+)?$/.test(name)) {
    const stem = name.replace(/^\./, '');
    const segs = stem.split('.');
    if (segs.length >= 2 && EXAMPLE_SUFFIX.test(segs[segs.length - 1])) return true;
  }
  if (/^(example|sample|template)\.env$/.test(name)) return true;
  if (/^\.?env\.(example|sample|template)$/.test(name)) return true;
  return false;
}

export class SecretAccessError extends Error {
  constructor(path) {
    super(`Refused to read ${basename(path)}: this project never opens files that may hold secrets.`);
    this.name = 'SecretAccessError';
  }
}

/** Throws if the path must not be read. Call this in every reader. */
export function assertReadable(path) {
  if (isSecretPath(path)) throw new SecretAccessError(path);
  return path;
}
