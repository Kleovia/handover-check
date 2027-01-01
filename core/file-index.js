// A file index: the list of paths in a project, plus guarded reads of the few
// files the checks actually need.
//
// Two implementations share one interface so the study and the free tool run
// byte-identical checks:
//   LocalFileIndex   - a folder on disk (the free tool; no network)
//   RemoteFileIndex  - a GitHub tree listing (the study)

import { readdirSync, readFileSync, readlinkSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { assertReadable } from './secret-guard.js';

/** Directories that are never part of a project's own source. */
export const IGNORED_DIRS = new Set([
  'node_modules', '.git', '.svn', '.hg', 'dist', 'build', 'out', '.next',
  '.nuxt', '.output', '.svelte-kit', '.turbo', '.vercel', '.netlify',
  'vendor', 'coverage', '.venv', 'venv', '__pycache__', '.cache',
  'target', 'bin', 'obj', '.gradle', '.idea', '.vscode', '.expo',
]);

export function isIgnoredPath(path) {
  return path.split('/').some((seg) => IGNORED_DIRS.has(seg));
}

const MAX_READ_BYTES = 256 * 1024;

/** True when `path` is `root` or inside it. Both must be real, absolute paths. */
const isInside = (root, path) => path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);

/**
 * Where a link points, as a real path. A broken link is judged by the path it
 * names, so one that names somewhere outside the project is still left out.
 */
function linkTarget(full) {
  try { return realpathSync(full); } catch { /* broken link */ }
  try { return resolve(realpathSync(dirname(full)), readlinkSync(full)); } catch { return null; }
}

export class FileIndex {
  /**
   * @param {string[]} paths  every file path, posix style, relative to the root
   * @param {object} [opts]
   * @param {boolean} [opts.truncated]  the listing was cut short by the host
   * @param {object} [opts.meta]        host-supplied metadata (e.g. licence)
   */
  constructor(paths, opts = {}) {
    this.paths = paths.filter((p) => !isIgnoredPath(p));
    this.truncated = !!opts.truncated;
    this.meta = opts.meta ?? {};
    this.#lower = new Map();
    for (const p of this.paths) this.#lower.set(p.toLowerCase(), p);
  }

  #lower;

  /** Exact path match, case-insensitive (Windows and macOS are case-folding). */
  has(path) {
    return this.#lower.has(String(path).toLowerCase());
  }

  /** The real path for a case-insensitive match, or null. */
  resolve(path) {
    return this.#lower.get(String(path).toLowerCase()) ?? null;
  }

  /** Every path matching a regular expression. */
  match(re) {
    return this.paths.filter((p) => re.test(p));
  }

  /** True when any path matches. */
  some(re) {
    return this.paths.some((p) => re.test(p));
  }

  /** Paths directly at the project root. */
  rootPaths() {
    return this.paths.filter((p) => !p.includes('/'));
  }

  /**
   * Read a file's text, or null when absent.
   * Routes through the secret guard: a file that may hold a secret throws.
   * @returns {Promise<string|null>}
   */
  async readText(_path) {
    throw new Error('readText not implemented');
  }

  /** Parsed JSON, or null when absent or unparseable. */
  async readJson(path) {
    const text = await this.readText(path);
    if (text == null) return null;
    try { return JSON.parse(text); } catch { return null; }
  }
}

export class LocalFileIndex extends FileIndex {
  constructor(root, paths, opts = {}) {
    super(paths, opts);
    this.root = root;
    this.realRoot = opts.realRoot ?? realpathSync(root);
  }

  static fromDirectory(root, { maxFiles = 60_000 } = {}) {
    const paths = [];
    let truncated = false;

    const walk = (dir) => {
      if (truncated) return;
      let entries;
      try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const entry of entries) {
        if (truncated) return;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          if (IGNORED_DIRS.has(entry.name)) continue;
          walk(full);
        } else if (entry.isFile() || entry.isSymbolicLink()) {
          // A file or folder that links to somewhere outside the project is
          // left out, as if it were not there.
          if (entry.isSymbolicLink()) {
            const target = linkTarget(full);
            if (!target || !isInside(realRoot, target)) continue;
          }
          if (paths.length >= maxFiles) { truncated = true; return; }
          paths.push(relative(root, full).split(sep).join('/'));
        }
      }
    };

    try { if (!statSync(root).isDirectory()) throw new Error('not a directory'); }
    catch { throw new Error(`Not a folder: ${root}`); }
    const realRoot = realpathSync(root);

    walk(root);
    return new LocalFileIndex(root, paths, { truncated, realRoot });
  }

  async readText(path) {
    assertReadable(path);
    const real = this.resolve(path);
    if (!real) return null;
    try {
      const full = join(this.root, real.split('/').join(sep));
      // Never read anything that resolves outside the project folder.
      if (!isInside(this.realRoot, realpathSync(full))) return null;
      if (statSync(full).size > MAX_READ_BYTES) return null;
      return readFileSync(full, 'utf8');
    } catch {
      return null;
    }
  }
}

export class RemoteFileIndex extends FileIndex {
  /**
   * @param {string[]} paths
   * @param {(path: string) => Promise<string|null>} fetchText
   */
  constructor(paths, fetchText, opts = {}) {
    super(paths, opts);
    this.#fetchText = fetchText;
    this.#cache = new Map();
  }

  #fetchText;
  #cache;

  async readText(path) {
    assertReadable(path);
    const real = this.resolve(path);
    if (!real) return null;
    if (this.#cache.has(real)) return this.#cache.get(real);
    const text = await this.#fetchText(real);
    this.#cache.set(real, text);
    return text;
  }
}
