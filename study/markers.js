// How a public repository is recognised as built with Lovable or with Bolt.
//
// Two stages, because a frame built from README text would bias check 1 (a
// project that rewrote its README would drop out of the sample precisely
// because it passed the check we most want to measure):
//
//   1. FRAME   a GitHub code-search query over a file the platform writes, and
//              that a developer has no reason to edit.
//   2. CONFIRM re-checked against the repository's own file list and manifest
//              after collection. A candidate that fails to confirm is dropped.
//
// GitHub caps any one search at 1,000 results, so each frame is cut into file
// size strata and sampled across all of them in proportion to their size.
// METHOD.md records the counts each stratum returned.

export const PLATFORMS = {
  lovable: {
    name: 'Lovable',
    // How many candidates to draw per repository wanted. Measured in the
    // pilot: 68% of Lovable candidates were eligible and 92% of those confirmed,
    // a yield of about 63%.
    overDraw: 2.2,
    // Lovable scaffolds every project with its own Vite plugin, lovable-tagger,
    // as a devDependency. It is machine-written and independent of the README.
    frameQuery: 'lovable-tagger in:file filename:package.json',
    strata: [
      '<1200', '1200..1600', '1600..1800', '1800..2000', '2000..2200',
      '2200..2400', '2400..2600', '2600..2800', '2800..3000', '3000..3200',
      '3200..3400', '3400..3600', '3600..4000', '4000..5000', '5000..6000', '>6000',
    ],
    /** Confirm from the repository's own files. */
    confirm({ dependencies, paths }) {
      if (dependencies.has('lovable-tagger')) return 'lovable-tagger dependency';
      if (paths.some((p) => /^vite\.config\.(ts|js)$/i.test(p)) && dependencies.has('lovable-tagger')) {
        return 'lovable-tagger in vite config';
      }
      return null;
    },
  },

  bolt: {
    name: 'Bolt',
    // Bolt needs a deeper draw: in the pilot only 40% of candidates were
    // eligible (Bolt's public repositories are older), and the frame also
    // catches an unrelated tool that writes its own .bolt/ directory
    // (.bolt/pins.lock, .bolt/policy), concentrated in the smallest size
    // strata. Confirmation removes those, at the cost of a lower yield.
    overDraw: 4.5,
    // Bolt writes a .bolt/ directory (config.json, prompt, ignore) into every
    // project it creates. Developers do not hand-write it.
    frameQuery: 'path:.bolt',
    strata: [
      '<100', '100..200', '200..400', '400..800', '800..1600',
      '1600..3200', '3200..6400', '>6400',
    ],
    confirm({ paths }) {
      const hit = paths.find((p) => /(^|\/)\.bolt\/(config\.json|prompt|ignore)$/i.test(p));
      return hit ? `.bolt directory (${hit.split('/').pop()})` : null;
    },
  },
};

/**
 * Owners whose repositories are never studied: Kleovia's own projects, or its
 * parent company's. Kleovia is listed here; further owners are read from
 * STUDY_EXCLUDED_OWNERS in the local .env, as a comma-separated list.
 */
export function excludedOwners(env = process.env) {
  const extra = (env.STUDY_EXCLUDED_OWNERS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return new Set(['kleovia', ...extra]);
}

export function strataQueries(platform) {
  const def = PLATFORMS[platform];
  return def.strata.map((size) => ({ size, q: `${def.frameQuery} size:${size}` }));
}
