# Security policy

## Reporting a problem

Please report security problems privately, not in a public issue. On this
repository's **Security** tab, choose **Report a vulnerability**, or go
straight to
[the private report form](https://github.com/Kleovia/handover-check/security/advisories/new).
Only Kleovia can see the report, and we reply there.

Tell us what you found, how to reproduce it, and which version or commit you
used. Please give us a reasonable time to fix it before you make it public.

## In scope

- **The handover check tool**: everything that runs when someone uses
  `npx github:Kleovia/handover-check`, which is the `check/` and `core/`
  folders. The tool should only read the folder it is given: it should never
  send anything over the network, run anything from the project, or open a file
  that might hold a secret. Anything that breaks one of those promises is in
  scope.
- **The study code**: the `study/` folder that collected and analysed the
  public repositories, including anything that could expose a studied project
  or a person's details through `results/` or the report.

## Out of scope

- The projects the tool is run on, and the services they use.
- Reports that need someone to run a changed copy of this code.
- The kleovia.com website. It is not in this repository.

## Supported versions

Only the latest commit on `main` is supported. That is the version `npx`
runs.
