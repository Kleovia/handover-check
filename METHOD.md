# Method

How the handover basics study was run, precisely enough to repeat it.

- **Method version:** 1.0.0 (recorded in every results file, with a fingerprint
  of the files that make the decisions)
- **Scope:** public GitHub repositories built with Lovable or with Bolt
- **Data source:** GitHub's official REST and GraphQL APIs only. No page
  scraping. Rate limits are respected per endpoint and the collector backs off
  when a limit response comes back.

## What this run produced

Run on 29 December 2026, method version 1.0.0.

| | Lovable | Bolt | Total |
| --- | --- | --- | --- |
| Candidates drawn from the search index | 2,460 | 1,681 | 4,141 |
| Passed eligibility | 1,372 | 628 | 2,000 |
| Confirmed as built with the platform | 1,157 | 471 | 1,628 |
| Analysed, after the real-app threshold | 1,148 | 452 | 1,600 |

2,282 API requests, none of which met a rate limit. Dropped at eligibility:
1,075 Lovable and 1,020 Bolt not pushed to in the last 12 months, 13 and 32
templates, and 1 archived.

At 95% confidence, a figure counted across the whole sample is accurate to within
**2.45 percentage points**, a Lovable figure to within **2.89 points**, and a
Bolt figure to within **4.61 points**. Each margin is computed at the point where
a proportion is widest, so it holds for any figure counted over that many
repositories. It does not hold for a figure counted over fewer. A check that does
not apply to every project is counted over fewer repositories, and its margin is
wider. Database migrations are the main case: they were counted only in the 903
projects that use a database, so that figure is accurate to within **3.26
points** overall, **4.14 points** for Lovable (559 projects) and **5.28 points**
for Bolt (344 projects). The lock file figure was counted over 1,591 projects,
443 of them Bolt, which gives 2.46 and 4.66 points. The README figure was
counted over 1,599 projects, 1,147 of them Lovable, because the check could not
be completed for one Lovable repository. That gives 2.45 and 2.89 points, the
same as the whole-sample and Lovable margins to two decimal places. No
finite-population correction is applied: the number of public repositories built
with either tool is unknown, and leaving it out gives the wider, more cautious
interval.

**Bolt fell short of the 1,000 aim, at 452.** The frame was drawn 4.5 times
deeper than the target and still returned only 1,681 unique candidates, of which
628 were eligible: fewer of Bolt's public repositories have been pushed to in the
last 12 months. Because 452 is above the 300 set before the run as the threshold for
publishing the platform split, the split is published, with the wider margin of
error that a smaller sample carries stated in the report: about 5 percentage
points either way for Bolt, against about 3 for Lovable.

## What is published and what is not

Totals only. No repository name, owner name, URL or any other detail that could
identify a project appears in `results/`, in this document or in the report.
`study/verify-privacy.js` checks the published files against the private working
list and fails the run if anything identifying got through.

The working list lives in `private/`, which git ignores. It never leaves the
machine and is deleted once the report is approved; the final report records the
deletion.

No repository owner was contacted in any way. The study never opens an issue,
pull request, star, follow or email, and every API call it makes is a read.

## Never looking for secrets

A file that might hold a secret is refused in one place, `core/secret-guard.js`,
which sits below the checks so that no check can reach one:

- `.env` and `.env.*` in any folder
- anything whose name suggests keys, tokens, credentials or passwords
- private key and keystore files

An example settings file such as `.env.example` is evidence for check 3. Its
**name** is all that is used. Its contents are never read, and asking to read it
throws. This is covered by tests.

No secret was recorded or published. Settings files such as `.env` were never
opened. `supabase/config.toml`, which was read early in the run, was then
removed from the working data and is no longer read.

Only what each check needs is read. For the study that is the list of file
names, `package.json`, `requirements.txt` and the README. The free
command-line tool reads one file more, `supabase/config.toml`, taking function
names from it and nothing else; see check 5. The tool also ignores any file or
folder that links to somewhere outside the project folder, as if it were not
there.

## Finding the projects

### Platform markers

A marker had to be something the platform itself writes, that a developer has no
reason to edit, and that is **independent of the README**. A frame built from
README text would have biased check 1 directly: a project that rewrote its
README would have dropped out of the sample precisely because it passed the
check the study most wants to measure.

Markers are applied in two stages.

| Stage | What it does |
| --- | --- |
| Frame | A GitHub code-search query that finds candidate repositories |
| Confirm | The marker is re-checked against the repository's own file list and manifest after collection. A candidate that does not confirm is dropped. |

| Platform | Frame query | Confirmed by |
| --- | --- | --- |
| Lovable | `lovable-tagger in:file filename:package.json` | `lovable-tagger` in the dependencies of `package.json` |
| Bolt | `path:.bolt` | a `.bolt/config.json`, `.bolt/prompt` or `.bolt/ignore` file |

`lovable-tagger` is the Vite plugin Lovable scaffolds into every project it
creates. `.bolt/` is the directory Bolt writes into every project it creates.

### How the markers were verified

A pilot of about 50 repositories per platform was run before the full run, as
follows.

**Lovable.** 74 of 80 candidates confirmed (93%). The six that did not were
repositories where `package.json` is not at the top level, so the manifest the
search matched was never fetched. They are dropped rather than guessed at.

**Bolt.** The frame proved noisy, and the pilot is what caught it. `path:.bolt`
also matches an unrelated tool that writes its own `.bolt/` directory containing
`.bolt/pins.lock` and `.bolt/policy`. Because those files are small, they
concentrate in the smallest file-size strata: in the pilot, 27 of 77 eligible
candidates in the two smallest strata were this other tool. All 27 were rejected
by the confirm stage.

Checked directly against repositories that do hold a `.bolt/` directory, the
confirm rule agreed in 60 of 60 cases, and in a stratum sampled separately it
accepted 44 of 45 and correctly rejected the one that was the other tool. The
conclusion drawn was that the marker is reliable **with** the confirm stage and
should not be relied on without it.

**Known effect of confirming.** A project that has since deleted the platform's
scaffolding no longer confirms and leaves the sample. Projects that removed the
scaffolding, which may be those taken furthest from the platform, are therefore
under-represented.

### Who is included

A repository is eligible when all of the following hold.

| Rule | Threshold |
| --- | --- |
| Not a fork | `isFork` false |
| Not archived | `isArchived` false |
| Not a template | `isTemplate` false |
| Public and not empty | public, non-empty, not disabled |
| Recently worked on | pushed within the last 12 months |
| Has a default branch | a default branch exists |
| Not Kleovia's own | not one of Kleovia's own projects, or its parent company's |
| Enough files to be a real app | at least 8 source files outside the platform's own scaffold |

"Source files" means files with a code extension (`.ts`, `.tsx`, `.js`, `.jsx`,
`.vue`, `.svelte`, `.py`, `.go`, `.rb`, `.php`, and similar), excluding
`node_modules/`, build output, and `components/ui/`, which is the shadcn/ui
component set the Lovable starter scaffolds and which is not the project's own
code. Without that exclusion a bare starter counts as roughly fifty files and
would pass as a real app.

The eight-file threshold is applied in `study/analyse.js` rather than during
collection, so it can be changed without fetching anything again. `results/totals.json` reports the headline at thresholds of 4, 8, 16 and 24
files so the effect of the choice is visible. In this run the choice barely
mattered: the README-beyond-starter figure was 55.1% at a threshold of 4 files,
55.1% at 8, 54.9% at 16 and 56.1% at 24, while the sample fell from 1,624 to
1,402. The threshold of 8 excluded 28 repositories.

A repository whose file listing the host cut short is dropped, because every
path-based check would be unreliable for it.

Duplicates are removed by repository id during collection.

### How the sample was drawn

GitHub returns at most 1,000 results for any one search query, which is far
fewer than the number of matching files. Each frame query is therefore cut into
file-size strata, and the sample is drawn from every stratum in proportion to
the number of matches that stratum holds. The counts each stratum returned are
recorded in `results/totals.json` under `collection`, so the draw can be
audited without the private list.

More candidates are drawn than are needed, because eligibility and confirmation
remove some: 2.2 candidates per repository wanted for Lovable, and 4.5 for Bolt,
both measured in the pilot. Bolt needs a deeper draw because fewer of its public
repositories have been pushed to in the last 12 months, and because its frame
catches the unrelated tool described above.

### Known limits of the sample

These are limits of what the numbers can support, and the report states them.

1. **Public repositories only.** Private business apps are not visible and may
   differ. This is the main limit.
2. **Not a random sample.** Within each size stratum the sample is the head of
   the order GitHub's search returns, which is not random and which the study
   cannot control. It is spread across all strata to avoid depending on any one
   slice.
3. **Only repositories that are on GitHub at all.** Projects that were never
   pushed to GitHub, or that are not indexed by code search, cannot appear.
   Pushing a project to GitHub is itself a choice a more engaged developer
   makes, so the sample may hold more carefully kept projects than the full
   population.
4. **Only repositories that still carry the marker**, as described above.
5. **A working rebuild was not tested.** Showing it would mean building each
   project, which is out of scope. The report says so plainly.
6. **Counts are of what a repository shows.** Something kept outside the
   repository, such as a server function written in a hosted dashboard and never
   committed, leaves no trace to count. Check 5 can only see what the repository
   mentions.

## The checks

Each check answers from file names, manifests or README text. Each returns one
of three answers:

- **met** — the basic is in place
- **not met** — the basic is missing
- **not applicable** — the basic cannot apply to this project

**Not applicable is kept out of that check's denominator.** A project with no
database is not recorded as missing its database migrations. Every percentage in
`results/` is over the repositories where the check applies, and the applicable
count is published alongside it.

A check that could not be completed is recorded as an **error**, separately from
"not met", so a fault in the collector can never be published as a missing
basic. Error counts appear in `results/totals.json`.

### 1. README goes beyond the starter template — *a manual*

**Met when** a README exists at the top level of the repository and contains at
least **40 words that are not part of a recognised starter template**.

A README in a subfolder does not count: someone taking the project over starts
at the top.

*How "more than the starter template" is decided.* Rather than guess at the
template text, it was measured. READMEs that still carry an unmistakable starter
anchor, such as "Welcome to your Lovable project" or "Changes made via Lovable
will be committed automatically to this repo", were collected, and every
normalised line appearing in at least 20% of them was taken to be template
boilerplate. The resulting line list is frozen in `core/readme-templates.json`
and used identically by the study and the free tool. Deriving it is
`study/derive-templates.js`.

Normalising strips code fences, URLs, link targets, images and markdown
punctuation, and lowercases what is left, so a starter template still matches
after the project id in its links changes. Lines of fewer than three words are
headings or fragments and count towards neither side.

*Checked against known starters.* Of seven READMEs in the pilot that were
unmistakably the Lovable starter, six scored 0 to 5 novel words and the seventh
scored 45, having had a real paragraph added to it. READMEs that were not
starters had a median of 213 novel words. The threshold of 40 words sits in the
gap between the two, not inside either.

*Bolt ships no standard README, and that matters here.* Of 375 Bolt
repositories with a README, 4 were the Vite starter README, and the most common
single line appeared in 6% of them. Lovable's template, by contrast, appears in
30% to 36%. So there is no Bolt starter template being missed by the
fingerprint; there is almost nothing there to miss. The same rule is applied to
both platforms, but subtracting template text only has material effect on
Lovable. A Bolt repository passes or not on whether it has a README with 40
words in it at all, and 96 of 471 Bolt repositories had no README.

*Why it is named this way.* It was first called "setup instructions", which
claims more than it measures: a README can say a great deal about a project
without telling anyone how to install it. The check is named for what it
actually tests, and the report does not claim more than that.

### 2. Database changes saved — *data*

**Met when** at least one migration file is committed:

- `supabase/migrations/**.sql`
- `prisma/migrations/**.sql`
- `drizzle/**.sql` or `drizzle/meta/_journal.json`
- `migrations/**.{sql,js,ts,py,rb}`, `db/migrate/**.rb`, `alembic/versions/**.py`

**Not applicable when** there is no sign of a database: no database dependency
in the manifest and no `supabase/`, `prisma/` or `drizzle/` folder. Also not
applicable when the only database is Firebase, which has no migration files to
save.

*Edge case decided here.* The study's plan listed this check without a condition, but a
project with no database at all cannot save database changes, and counting it as
missing them would overstate the finding. It is counted as not applicable
instead, and the applicable count is published so the denominator is visible.

*Whether a project uses a database is decided independently of its migrations.*
The signals are a database package in the manifest, a Supabase project file that
is **not** a migration, a Prisma schema, or a Drizzle config. An earlier version
of this check accepted a `supabase/` path of any kind, which included
`supabase/migrations/` itself. That made the question circular: a project
counted as using a database *because* it had saved migrations, so it could then
only ever be recorded as having them. Ten repositories in this run were
applicable on that basis alone, each of them necessarily a pass, and the fix
removed them from the denominator. The figure moved from 77.9% to 77.5%.

A Prisma schema with no migrations folder is **not met**: a schema records the
shape wanted, not the steps to get a database there.

### 3. Settings listed — *keys and secrets*

**Met when** a file whose **name** marks it as an example settings file exists:
`.env.example`, `.env.sample`, `.env.template`, `.env.local.example`,
`env.example`, `example.env` and similar.

Judged by file name only. The file is never opened. A real `.env` does not count
and is never read.

*Whether the missing file is a gap or a design choice was tested, not assumed.*
Lovable generates `src/integrations/supabase/client.ts`, which holds a project's
connection to its database; 40.8% of Lovable repositories in the sample have it,
against 1.5% of Bolt's. It was suggested that such projects write their address
and public key straight into that file and so need no example settings file.
Sixty repositories that have the file and no example settings file were sampled
and the file read. In 11 the values were written into the file, so those apps do
run with nothing supplied. In the other 49 the file reads its settings from the
environment, so the settings must be supplied and nothing in the project records
what they are. The suggestion holds for about one project in five of those
looked at, not for most, and the report says so in those terms.

Only the shape of the file was recorded — whether values are inline or read from
the environment. No value was logged, stored or published.

### 4. Exact versions pinned — *code*

**Met when** a lock file is committed: `package-lock.json`,
`npm-shrinkwrap.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lockb`, `bun.lock`,
`poetry.lock`, `Pipfile.lock`, `uv.lock`, `pdm.lock`, `Cargo.lock`, `go.sum`,
`composer.lock`, `Gemfile.lock`, `pubspec.lock` or `Package.resolved`. A
`requirements.txt` in which every line is pinned with `==` also counts.

**Not applicable when** there is no dependency manifest at all, so there are no
versions to pin.

### 5. Server functions saved — *code*

**Met when** every server function folder the repository holds contains code: a
`supabase/functions/<name>/` folder with at least one `.ts`, `.js`, `.tsx` or
`.mjs` file in it. `_shared/` is a helpers folder, not a function.

**Not met when** a function folder is present but holds no code.

**Not applicable when** the repository has no `supabase/functions/` folder.

*The study does not read `supabase/config.toml`; the free tool does.* That file
can record that a function exists, but it can also carry project settings, and
the study reads other people's repositories and publishes findings about them,
so it leaves the file alone. Any contents collected before that decision were
deleted from the working sample with `study/purge-field.js` (469 Lovable and 88
Bolt records).

The free command-line tool runs offline, on a folder its own user chose, and
sends nothing anywhere. There the file is read, and **only function names** are
taken from it — the `[functions.<name>]` headings. No value and no setting name
from the file is read, shown or stored, and a test asserts it. The tool will
therefore name a function that is declared but has no code saved, which is the
case that matters most in a handover. `runChecks` takes an explicit
`readProjectConfig` option, set only by the tool, so the difference is one
switch in one place rather than two implementations.

*For the study, this leaves the check too weak to publish as a figure.* All it
can detect is a function folder holding no code: 2 repositories of 514 in this
run, giving 99.6%. The earlier version, which read `config.toml`, gave 97.3%.
Neither says that these apps keep all their server functions in the repository,
because a function created in a hosted dashboard leaves no trace to count. The
report therefore carries this item as a note explaining why there is no figure,
and publishes six figures, not seven.

### 6. Tests present — *code*

**Met when** at least one test file exists, or `package.json` has a real `test`
script.

Test files are recognised as `*.test.*` and `*.spec.*`, anything under
`__tests__/`, `test/`, `tests/`, `spec/`, `cypress/e2e/`, `e2e/` or
`playwright/`, and the Python, Go and Ruby naming conventions. Files under
`node_modules/` and build output never count.

The placeholder script npm writes by default, `echo "Error: no test specified"
&& exit 1`, is **not met**: it runs no tests.

Three kinds of file match a test pattern without being a test, and none of them
count.

1. **Test harness and configuration.** A `setup.ts`, `vitest.setup.ts` or a
   pytest `conftest.py` prepares the runner and holds no test.
2. **The scaffolded example test.** Lovable creates `src/test/example.test.ts`
   in projects it generates. Forty of these files were read from this run's
   sample and all forty were identical:

   ```js
   describe("example", () => { it("should pass", () => { expect(true).toBe(true); }); });
   ```

   It asserts a constant and says nothing about the app. Counting it would have
   recorded 326 of the 602 Lovable projects that appeared to have tests as
   having them when what they have is the file they were given. A project that
   writes real tests into that exact file is not credited for them; a project
   that writes them anywhere else is.
3. **A test command with nothing to run.** A command alone is no longer enough.
   Twenty-eight projects, 19 Lovable and 9 Bolt, had a command such as
   `vitest run`, `jest` or `craco test` but no test file anywhere; each was
   checked and none had tests in an unusual place. Such a command reports
   success having tested nothing.

This is stricter than the study's original plan, which asked for "at least one
test file or test script". The evidence above is why. With the looser rule the figure
reads 46.8%; with this one it reads 24.7%, and the report states both.

### 7. Licence stated — *accounts and ownership, informational*

**Met when** a `LICENSE`, `LICENCE`, `COPYING` or `UNLICENSE` file exists at the
top level, in either spelling, or GitHub records a licence for the repository.

Informational, as the study's plan marked it. It is reported but drawn no conclusion
from.

### Not tested

**A working rebuild.** Showing that an app rebuilds would mean building each
project, which is out of scope, and building strangers' code is not something
this study does. The report states that this item was not tested.

## Reproducing a run

```sh
cp .env.example .env            # then put a GitHub token in .env
npm test                        # the tests over the checks and the tool
node study/collect.js --pilot   # verify the markers first
node study/collect.js           # the full run, writing to private/
node study/derive-templates.js  # freeze the starter-README fingerprint
node study/analyse.js           # totals -> results/
node study/verify-privacy.js    # check results/ holds nothing identifying
node study/check-numbers.js    # every figure in the report matches the totals
node study/check-wording.js    # the report keeps to the study's wording rules
```

`check-numbers.js` recomputes every figure the report states from
`results/totals.json` and compares them. A figure that was mistyped, or that was
right for an earlier run and never updated, is the easiest thing to publish by
mistake and the hardest to catch by eye; one such error was caught this way in
this run. `check-wording.js` holds the report to the wording rules that a machine
can hold it to.

A fine-grained token with **Public repositories (read-only)** is enough. The
token is read from `.env`, which git ignores, and is never printed or logged.

`study/analyse.js` makes no network calls and is deterministic: run twice on the
same `private/` sample it produces the same numbers. Collection and analysis are
separate so the thresholds and the check definitions can be changed and the
numbers recomputed without fetching anything again.

The study repeats every six months with a fresh sample. Each run records its
method version and a fingerprint of the files that make the decisions, so a
change to a check that was not matched by a version bump is still visible when
two runs are compared.
