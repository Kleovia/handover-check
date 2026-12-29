# Handover basics in public AI-built apps

**Draft for review. Not for publishing.**

Seven in ten public AI-built apps do not list the settings they need in order to
run: of 1,600 public repositories built with Lovable or with Bolt, 72.5% had no
example settings file naming the keys and settings the app requires.

## What was measured

An app changes hands when the person who built it stops working on it. Seven
things a new developer needs were counted, each one something a machine can
confirm from file names, manifests or README text.

The sample was 1,600 public repositories: 1,148 built with Lovable and 452 built
with Bolt, all of them worked on in the last 12 months, none of them forks,
templates or archived.

## What was found

Percentages are of the repositories where the check applies. Where a check
cannot apply to a project, that project is left out of that check's figures
rather than counted as missing the basic, and the number it applies to is given.

| What a new developer needs | In place | Of how many |
| --- | --- | --- |
| An example settings file naming what the app needs | 27.5% | 1,600 |
| Written setup instructions, beyond the starter template | 55.1% | 1,599 |
| At least one test | 46.8% | 1,600 |
| Database changes saved as migration files | 77.9% | 912 |
| Server function code kept in the project | 97.3% | 515 |
| Exact dependency versions pinned in a lock file | 98.3% | 1,591 |
| A licence file stating the terms of use | 12.3% | 1,600 |

Read the other way round:

- **1,160 of 1,600** had no example settings file.
- **718 of 1,599** had no setup instructions beyond the starter template, either
  because the README was still the starter template or because there was no
  README at all.
- **852 of 1,600** had no test file and no test command.
- **202 of 912** that use a database had no migration files saved.

Counting how many of the seven each project holds at once, the middle of the
range is three: 12 projects of 1,600 held all seven, and 289 held five or more.
This count treats a check that cannot apply to a project as not held, so a
project where two checks do not apply cannot appear above five.

### The two most and least often in place

Lock files are in place in 98.3% of projects: both platforms commit one by
default, so this is a basic their users get without doing anything.

Licence files are in place in 12.3%. This one is recorded for information only
and no conclusion is drawn from it: a licence is a choice about how others may
use the code, and most of these projects are someone's own app rather than
something meant to be reused.

## By platform

Each platform has enough repositories in the sample to report separately: 1,148
for Lovable and 452 for Bolt. Both figures are given for every check. No
comparison or ranking between the two is intended or supported by these numbers,
and the two groups differ in ways the study did not measure, including how long
each platform has existed and what people build with it.

| Check | Lovable | Bolt |
| --- | --- | --- |
| An example settings file | 21.3% | 43.1% |
| Written setup instructions | 55.0% | 55.3% |
| At least one test | 52.2% | 33.0% |
| Database migrations saved | 77.1% | 79.0% |
| Server function code in the project | 97.2% | 97.4% |
| Exact versions pinned | 98.8% | 97.1% |
| A licence file | 12.6% | 11.5% |

With a sample of 1,148, a Lovable figure is accurate to about 3 percentage
points either way. With 452, a Bolt figure is accurate to about 5 points either
way. Differences smaller than those are not differences.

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
- **Setup instructions were judged against the starter template.** A README
  passes this check by saying more than the template it started as. It can do
  that by describing the project without giving installation steps, so the
  55.1% figure is the share with a README of their own, not the share with
  working instructions.

## How it was done

Public repositories built with each tool were found through GitHub's official
API, using a file each platform writes into every project it creates, and never
using README text, which would have skewed the setup instructions figure. Each
candidate was then re-checked against its own files, which removed 372
repositories that did not confirm, including an unrelated tool that writes a
directory of the same name as one of the markers.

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
