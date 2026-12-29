# Handover basics in public AI-built apps

**Draft for review. Not for publishing.**

More than four in ten public AI-built apps still carry the README they started
with: of 1,599 public repositories built with Lovable or with Bolt, 44.9% had no
README of their own, either because it was still the starter template or because
there was no README at all.

## What was measured

An app changes hands when the person who built it stops working on it. Seven
things a new developer would need were counted, each one something a machine can
confirm from file names, manifests or README text.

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
| Server function code kept in the project | 97.3% | 515 |
| Exact dependency versions pinned in a lock file | 98.3% | 1,591 |
| A licence file stating the terms of use | 12.3% | 1,600 |

Read the other way round:

- **718 of 1,599** had no README beyond the starter template.
- **1,205 of 1,600** had no test of their own.
- **1,160 of 1,600** had no example settings file.
- **203 of 903** that use a database had no migration files saved.

Counting how many of the seven each project holds at once, the middle of the
range is three. Eight projects of 1,600 held all seven, and 237 held five or
more. This count treats a check that cannot apply to a project as not held, so a
project where two checks do not apply cannot appear above five.

### On tests

The figure for tests counts a project as having one only if it holds a test of
its own. Two things are not counted.

The first is a scaffolded example test. Lovable creates `src/test/example.test.ts`
in projects it generates; 40 of these files were read and all 40 were identical,
containing a single assertion that `true` is `true`. It says nothing about the
app around it. Counting it would have recorded 326 projects as having tests when
what they have is the file they were given.

The second is a test command with nothing to run. Twenty-eight projects had a
command such as `vitest run` in their manifest but no test file anywhere; such a
command reports success having tested nothing.

With both counted, the figure would read 46.8% instead of 24.7%.

### On settings files

An example settings file lists the settings an app needs without giving their
values, so that whoever picks the project up knows what to supply. It was in
place in 27.5% of projects.

One thing to note beside that figure. Lovable generates a file,
`src/integrations/supabase/client.ts`, that holds the project's connection to
its database, and 40.8% of the Lovable projects in the sample have it. Sixty of
those that have it and no example settings file were read to see whether the
settings were already inside it. In 11 of the 60, the address and public key
were written into the file, so those apps run without anything being supplied
and have no need of an example settings file. In the other 49, the file reads
its settings from the environment, which means the settings do have to be
supplied and nothing in the project records what they are.

So the absence of an example settings file is, for about four in five of the
projects looked at, a gap rather than a design choice.

### Two basics that are mostly in place

Lock files are in place in 98.3% of projects: both platforms commit one by
default, so this is a basic their users get without doing anything.

Licence files are in place in 12.3%. This is recorded for information only and
no conclusion is drawn from it: a licence is a choice about how others may use
the code, and most of these projects are someone's own app rather than something
meant to be reused.

## By platform

Each platform has enough repositories in the sample to report separately: 1,148
for Lovable and 452 for Bolt.

| Check | Lovable | Bolt |
| --- | --- | --- |
| A README beyond the starter template | 55.0% | 55.3% |
| At least one test | 22.3% | 30.8% |
| An example settings file | 21.3% | 43.1% |
| Database migrations saved | 77.1% | 78.2% |
| Server function code in the project | 97.2% | 97.4% |
| Exact versions pinned | 98.8% | 97.1% |
| A licence file | 12.6% | 11.5% |

At 95% confidence, a figure drawn from the whole sample is accurate to within
**2.45 percentage points**, a Lovable figure to within **2.89 points**, and a
Bolt figure to within **4.61 points**. Those intervals are computed at the point
where a proportion is widest, so they hold for every check in the table. A
difference smaller than the relevant interval is not a difference.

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
  building each project, which was out of scope. A project can hold all seven
  basics and still not rebuild.
- **Only what a repository shows.** A server function written in a hosted
  dashboard and never committed leaves no trace in a repository, so it cannot be
  counted. The figure for server function code is therefore an optimistic one:
  it reflects projects whose functions appear in the repository at all.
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
API, using a file each platform writes into every project it creates, and never
using README text, which would have skewed the README figure. Each candidate was
then re-checked against its own files, which removed 372 repositories that did
not confirm, including an unrelated tool that writes a directory of the same
name as one of the markers.

No repository is named here and none will be. Only totals were recorded. No
repository owner was contacted in any way, no file that might hold a secret was
ever opened, and every request made was a read.

The full method, every threshold and every check's exact definition is published
alongside this report, together with the free command-line tool that runs the
same seven checks on a project folder, so anyone can check their own app.

Run on 29 December 2026, method version 1.0.0. The study repeats every six
months with a fresh sample.

---

The study was run by Kleovia, which is not affiliated with Lovable or with Bolt.
