// The method version, recorded with every run so each study can be reproduced.
//
// Bump MINOR when a check's wording or reporting changes but its decisions do
// not; bump MAJOR when a check could decide differently about the same project.
// The fingerprint is derived from the files that make the decisions, so a change
// that was not matched by a version bump is still visible in the results.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

export const METHOD_VERSION = '1.0.0';

const DECIDING_FILES = ['checks.js', 'readme.js', 'secret-guard.js', 'file-index.js', 'readme-templates.json'];

export function methodFingerprint() {
  const hash = createHash('sha256');
  for (const name of DECIDING_FILES) {
    hash.update(name);
    hash.update(readFileSync(join(here, name)));
  }
  return hash.digest('hex').slice(0, 12);
}

export function methodStamp() {
  return { methodVersion: METHOD_VERSION, methodFingerprint: methodFingerprint() };
}
