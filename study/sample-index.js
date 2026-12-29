// Turns one collected record into the same FileIndex the free tool uses, so the
// study and the tool cannot drift apart: both call core/checks.js on a
// FileIndex, and nothing in the checks knows where the files came from.

import { FileIndex } from '../core/file-index.js';
import { assertReadable } from '../core/secret-guard.js';

export class SampleFileIndex extends FileIndex {
  /** @param {{paths:string[], readmePath:string|null, readme:string|null, packageJson:string|null, supabaseConfig:string|null, requirements:string|null, license:string|null, treeTruncated:boolean}} record */
  constructor(record) {
    super(record.paths, {
      truncated: record.treeTruncated,
      meta: { license: record.license },
    });
    this.#texts = new Map();
    if (record.readmePath && record.readme != null) this.#texts.set(record.readmePath, record.readme);
    if (record.packageJson != null) this.#texts.set('package.json', record.packageJson);
    if (record.supabaseConfig != null) this.#texts.set('supabase/config.toml', record.supabaseConfig);
    if (record.requirements != null) this.#texts.set('requirements.txt', record.requirements);
  }

  #texts;

  async readText(path) {
    assertReadable(path);
    const real = this.resolve(path);
    if (!real) return null;
    if (this.#texts.has(real)) return this.#texts.get(real);
    // The collector fetches only the files the checks need. Anything else was
    // never downloaded, and a check asking for it is a bug worth surfacing.
    throw new Error(`${real} was not collected`);
  }
}
