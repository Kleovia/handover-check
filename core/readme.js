// Check 1 support: telling a written README from an unedited starter template.
//
// The rule (also stated in METHOD.md):
//   A README passes when it exists at the project root AND contains at least
//   MIN_NOVEL_WORDS words that are not part of a recognised starter template.
//
// The template line corpus in readme-templates.json is derived empirically from
// the pilot sample (study/derive-templates.js) and then frozen, so the study and
// the free command-line tool apply exactly the same rule.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

export const MIN_NOVEL_WORDS = 40;

let templates = null;
export function templateCorpus() {
  if (!templates) {
    const raw = JSON.parse(readFileSync(join(here, 'readme-templates.json'), 'utf8'));
    templates = { version: raw.version, lines: new Set(raw.templateLines) };
  }
  return templates;
}

/** README file names recognised at the project root. */
export const README_RE = /^readme(\.(md|markdown|rst|txt|adoc))?$/i;

/**
 * Normalise a README into comparable lines.
 * Strips URLs, code fences, markdown punctuation and badge images, so that a
 * starter template still matches after the project id in its links changes.
 */
export function normaliseReadme(text) {
  const withoutFences = String(text).replace(/```[\s\S]*?```/g, '\n');
  return withoutFences
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')        // images and badges
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')      // links -> their text
        .replace(/https?:\/\/\S+/g, ' ')              // bare urls
        .replace(/<[^>]+>/g, ' ')                     // html and placeholders
        .replace(/[#*_`~>|\\-]+/g, ' ')               // markdown punctuation
        .replace(/[^\p{L}\p{N}\s.,:;!?/()']/gu, ' ')  // stray symbols
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase()
    )
    .filter((line) => line.length > 0);
}

export function countWords(line) {
  const words = line.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  return words.length;
}

/**
 * Words in the README that are not part of any recognised starter template.
 * @returns {{novelWords:number, novelLines:string[], totalWords:number}}
 */
export function novelty(text) {
  const { lines: templateLines } = templateCorpus();
  const lines = normaliseReadme(text);
  const novelLines = [];
  let novelWords = 0;
  let totalWords = 0;
  for (const line of lines) {
    const words = countWords(line);
    totalWords += words;
    // One- and two-word lines are headings or fragments; they carry no
    // instructions either way, so they count towards neither side.
    if (words < 3) continue;
    if (templateLines.has(line)) continue;
    novelLines.push(line);
    novelWords += words;
  }
  return { novelWords, novelLines, totalWords };
}
