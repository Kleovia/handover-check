# How handover-ready are AI-built apps? A study of 1,600 public Lovable and Bolt projects (Edition 1, December 2026)

**Draft for review. Not for publishing.**

More than four in ten public AI-built apps have no README of their own: of 1,599
public repositories built with Lovable or with Bolt, 44.9% had no README beyond
the starter template, either because it was still the template or because there
was no README at all.

## What was measured

An app changes hands when the person who built it stops working on it. Six
things a new developer would need were counted, each one something a machine can
confirm from file names, manifests or README text. A seventh, whether server
function code is kept in the project, was examined and is reported below as a
note rather than as a figure, because it cannot be measured reliably from a
repository.

The sample was 1,600 public repositories: 1,148 built with Lovable and 452 built
with Bolt, all worked on in the last 12 months, none of them forks, templates or
archived.

## What was found

Percentages are of the repositories where the check applies. Where a check
cannot apply to a project, that project is left out of that check's figures
rather than counted as missing the basic, and the number it applies to is given.

| What a new developer needs | In place | Of how many |
| --- | --- | --- |
| A README that says more than the starter template | 55.1% | 1,599 |
| At least one test | 24.7% | 1,600 |
| An example settings file naming what the app needs | 27.5% | 1,600 |
| Database changes saved as migration files | 77.5% | 903 |
| Exact dependency versions pinned in a lock file | 98.3% | 1,591 |
| A licence file stating the terms of use | 12.3% | 1,600 |

Read the other way round:

- **718 of 1,599** had no README beyond the starter template.
- **1,205 of 1,600** had no test of their own.
- **1,160 of 1,600** had no example settings file.
- **203 of 903** that use a database had no migration files saved.

### On tests

The figure for tests counts a project as having one only if it holds a test of
its own. Two things are not counted.

The first is a scaffolded example test. 326 Lovable projects contain the same
example test file, `src/test/example.test.ts`; 40 of these files were read and
all 40 were identical, containing a single assertion that `true` is `true`. It
says nothing about the app around it. Counting it would have recorded those 326
projects as having tests when what they have is a placeholder.

The second is a test command with nothing to run. Twenty-eight projects had a
command such as `vitest run` in their manifest but no test file anywhere; such a
command reports success having tested nothing.

With both counted, the figure would read 46.8% instead of 24.7%.

### On settings files

An example settings file lists the settings an app needs without giving their
values, so that whoever picks the project up knows what to supply. It was in
place in 27.5% of projects.

One thing to note beside that figure. 40.8% of the Lovable projects in the
sample contain a file, `src/integrations/supabase/client.ts`, that holds the
connection to the database. Sixty of
those that have it and no example settings file were read to see whether the
settings were already inside it. In 11 of the 60, the address and public key
were written into the file, so those apps run without anything being supplied
and have no need of an example settings file. In the other 49, the file reads
its settings from the environment, which means the settings do have to be
supplied and nothing in the project records what they are.

So the absence of an example settings file is, for about four in five of the
projects looked at, a gap rather than a design choice.

### A note on server function code: why there is no figure

Whether an app keeps its server function code in the project matters for a
handover, and it is the one item here that a repository cannot answer reliably.

All a repository can show is a function folder that is present but holds no
code. Across the 514 projects with such a folder, two were in that state. That
is not a measure of the thing worth knowing. A function created in a hosted
dashboard and never committed leaves no trace in a repository at all, and
`supabase/config.toml`, which can record that a function exists, is not read by
this study. So a project whose functions live only in the dashboard looks the
same here as one with no functions.

The 99.6% that follows from those two projects is therefore not published as one
of the figures above. It would read as though these apps keep their server
function code in the project, which is not what it shows.

The free command-line tool, which runs on a folder you already have and sends
nothing anywhere, does read `supabase/config.toml`, and will name any function
declared there whose code is not saved.

### Lock files and licences

Lock files are in place in 98.3% of projects.

Licence files are in place in 12.3%. This is recorded for information only and
no conclusion is drawn from it. A licence governs how others may use the code,
which is a separate question from handing over.

## Also noticed

Two further facts, counted across the same 1,600 repositories.

- **1,541 projects, 96.3%, state no version of Node.** The project does not
  record which version of the language runtime it was built against.
- **834 Lovable projects, 72.6% of the 1,148 in the sample, commit both a Bun
  lock file and an npm lock file.** The two record dependency versions
  separately and can disagree with each other.

## By platform

Each platform has enough repositories in the sample to report separately: 1,148
for Lovable and 452 for Bolt.

| Check | Lovable | Bolt |
| --- | --- | --- |
| A README beyond the starter template | 55.0% | 55.3% |
| At least one test | 22.3% | 30.8% |
| An example settings file | 21.3% | 43.1% |
| Database migrations saved | 77.1% | 78.2% |
| Exact versions pinned | 98.8% | 97.1% |
| A licence file | 12.6% | 11.5% |

At 95% confidence, a figure counted across the whole sample is accurate to within
**2.45 percentage points**, a Lovable figure to within **2.89 points**, and a
Bolt figure to within **4.61 points**. Database migrations are the exception,
because they were counted only in the 903 projects that use a database. That
figure is accurate to within **3.26 points** overall, and the two platform
figures for migrations are less exact than the others in the table. A difference
smaller than the relevant interval should not be read as a difference.

Figures counted over fewer projects have wider margins, and the study method lists each one.

No comparison or ranking between the two platforms is intended or supported by
these numbers. The two groups differ in ways the study did not measure,
including how long each platform has existed, what people build with it, and
what each one puts into a project when it creates it.

## What this does not cover

- **Public repositories only.** Everything here was counted in repositories
  anyone can see. Private business apps were not looked at and may differ. This
  is the most important limit on these numbers.
- **A working rebuild was not tested.** Whether any of these apps can actually
  be rebuilt and run by someone new was not checked. Doing that would mean
  building each project, which was out of scope. A project can hold all six
  basics and still not rebuild.
- **Only what a repository shows.** Anything kept outside the repository, such
  as a server function written in a hosted dashboard, leaves no trace to count.
- **Projects that removed the platform's scaffolding** are not in the sample,
  because that scaffolding is how a repository was identified as built with
  either tool. Projects taken furthest from the platform are under-represented.
- **Pushing a project to GitHub is itself a choice**, and one a more engaged
  developer makes. The sample may hold more carefully kept projects than the
  full population of apps built with these tools.
- **The README check measures what it says.** A README passes by saying more
  than the template it started as. It can do that by describing the project
  without giving installation steps, so 55.1% is the share with a README of
  their own, not the share with working instructions.

## How it was done

Public repositories built with each tool were found through GitHub's official
API, using marker files the platforms add to projects, and never using README
text, which would have skewed the README figure. Each candidate was then
re-checked against its own files, which removed 372 repositories that did not
confirm, including an unrelated tool that writes a directory of the same name as
one of the markers.

No repository is named here and none will be. Only totals were recorded. No
repository owner was contacted in any way, and every request made was a read. No
secret was recorded or published. Settings files such as `.env` were never
opened. `supabase/config.toml`, which was read early in the run, was then
removed from the working data and is no longer read.

The full method, every threshold and every check's exact definition is published
alongside this report, together with the free command-line tool. The tool runs
these six checks on a project folder, and the server function check as well,
which it can answer where this study cannot, so anyone can check their own app.

Run on 29 December 2026, method version 1.0.0. The study repeats every six
months with a fresh sample.

---

The study was run by Kleovia, which is not affiliated with Lovable or with Bolt.
