// An in-memory file index, so the checks can be tested without touching disk.

import { FileIndex } from '../core/file-index.js';
import { assertReadable } from '../core/secret-guard.js';

export class MemoryFileIndex extends FileIndex {
  /** @param {Record<string,string>} files path -> contents */
  constructor(files, opts = {}) {
    super(Object.keys(files), opts);
    this.files = files;
  }

  async readText(path) {
    assertReadable(path);
    const real = this.resolve(path);
    return real == null ? null : (this.files[real] ?? null);
  }
}

/** A README long enough to count as written by hand. */
export const WRITTEN_README = `# Orchard Lane Bakery ordering

This app takes pre-orders for the bakery counter and prints a picking list for
the morning shift. Orders close at nine the night before, and the kitchen
tablet reloads the list every two minutes so the bakers always see the latest
batch without touching anything.

## Running it locally

Copy .env.example to .env and ask Mira for the Supabase keys, then install the
dependencies and start the dev server on port 5173.
`;

/** The Lovable starter README, near enough for tests. */
export const STARTER_README = `# Welcome to your Lovable project

## Project info

**URL**: https://lovable.dev/projects/abc

## How can I edit this code?

There are several ways of editing your application.

**Use Lovable**

Simply visit the Lovable Project and start prompting.

Changes made via Lovable will be committed automatically to this repo.

## What technologies are used for this project?

This project is built with:

- Vite
- TypeScript
- React
- shadcn-ui
- Tailwind CSS
`;
