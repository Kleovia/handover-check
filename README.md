# handover-check

Does an app hold the basics someone else would need to take it over?

This repository holds two things:

- **`check/`** — a free command-line tool that checks one project folder on your
  own machine and tells you, in plain English, which handover basics are in
  place and what to do about the ones that are not.
- **`study/`** — the collector and checker behind a study of handover basics in
  public AI-built apps, with its method in [`METHOD.md`](METHOD.md) and its
  totals in [`results/`](results/).

## Check your own project

Needs [Node.js](https://nodejs.org) 18 or newer, and [Git](https://git-scm.com).
No account, and the check itself makes no network calls. `npx` downloads the
tool from this repository the first time you run it.

```sh
npx github:Kleovia/handover-check            # check the current folder
npx github:Kleovia/handover-check ../my-app  # check another folder
npx github:Kleovia/handover-check --json     # machine-readable output
```

Or from a clone of this repository:

```sh
node check/cli.js ../my-app
```

Example output:

```
Handover check: /Users/sam/projects/bakery-orders

4 of 6 met

  [x] README goes beyond the starter template
      The README has 186 words of its own beyond the starter template.
  [ ] Database changes saved
      The project uses a database, but no migration files are saved in it.
  [x] Settings listed
      An example settings file lists the settings the project needs.
  [x] Exact versions pinned
      Exact versions are pinned in package-lock.json.
  [-] Server functions saved
      No sign that this project uses Supabase server functions.
  [x] Tests present
      3 test files present.
  [ ] Licence stated
      No licence file, so the terms of use are unstated.

What to do next

  Database changes saved
      Export your database changes as migration files and commit them, so the
      database can be rebuilt.
  Licence stated
      Add a LICENSE file so the terms of use are stated.
```

`[x]` is in place, `[ ]` is missing, `[-]` does not apply to your project, and
`[?]` means the check could not be completed. Checks that do not apply are left
out of the count, so a project with no database is not counted as missing its
database migrations.

There is no score and no grade. The count is simply how many of the basics are
in place.

## The seven checks

| # | Check | In place when |
| --- | --- | --- |
| 1 | README goes beyond the starter template | A README exists and says more than the starter template |
| 2 | Database changes saved | Migration files are committed |
| 3 | Settings listed | An example settings file exists, such as `.env.example` |
| 4 | Exact versions pinned | A lock file is committed |
| 5 | Server functions saved | Every server function folder holds code, and every function named in `supabase/config.toml` has code saved |
| 6 | Tests present | At least one test file, or a real test command |
| 7 | Licence stated | A licence file exists |

Each check is defined exactly in [`METHOD.md`](METHOD.md).

## What it never does

- **It never opens a settings or credential file.** `.env`, `.env.*`, key,
  token and credential files are refused by
  [`core/secret-guard.js`](core/secret-guard.js), below the checks, so no check
  can reach one. An example settings file such as `.env.example` is recognised
  by its **name only**; its contents are never read. The one project file it
  does open beyond the manifests and the README is `supabase/config.toml`, from
  which it takes **function names only** — no value and no setting name in it is
  read or shown.
- **It makes no network calls** and sends nothing anywhere.
- **It changes nothing.** Every file is opened read-only.

It reads only what the checks need: the list of file names, `package.json`,
`requirements.txt`, the README, and `supabase/config.toml`. From that last file
it takes **function names only**, to tell you if a server function is declared
but has no code saved; no value or setting name in it is read or shown. The
study does not read that file at all.

## The study

The study counts the same seven basics across public repositories built with
Lovable and with Bolt, and publishes totals only — never a repository name,
owner, URL or anything else that could identify a project.

The first run, on 29 December 2026, covered 1,600 public repositories: 1,148
built with Lovable and 452 built with Bolt. Of those, 55.1% had a README that says
more than the starter template, 27.5% had an example settings file, and 24.7%
had a test of their own. The totals are in
[`results/totals.json`](results/totals.json) and the limits of what they can
support are set out in [`METHOD.md`](METHOD.md).

```sh
cp .env.example .env          # then put a GitHub token in .env
node study/collect.js --pilot # ~50 repositories per platform, to verify markers
node study/collect.js         # the full run
node study/analyse.js         # totals -> results/
node study/verify-privacy.js  # prove results/ holds nothing identifying
```

The working list of repositories is written to `private/`, which git ignores. It
never leaves the machine and is deleted once the report is approved.

The study uses GitHub's official API only, stays inside its published rate
limits, backs off when a limit response comes back, and only ever reads. It
never contacts a repository owner in any way.

## Tests

```sh
npm test
```

## Licence

[MIT](LICENSE). Kleovia is not affiliated with Lovable or with Bolt.
