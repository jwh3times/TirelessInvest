# Each merge's changelog section is stamped after it lands

A branch writes its changelog entries to its own `changelog.d/<branch-slug>.md` fragment and never
edits `CHANGELOG.md`. After each merge to `main`, the release workflow runs
`scripts/stamp-changelog.mjs`, which turns that merge's fragments (or, when it added none, its PR
title) into a dated section for the version it mints. One `chore(release): v<x.y.z> [skip ci]`
commit adds the sections and deletes the fragments, the tag goes on the merge commit, and both are
pushed together with a token from the release GitHub App, the `main` ruleset's one bypass actor. A
GitHub Release is created from each section (`Scheme: stamp-on-tag` in `docs/agents/releases.md`,
the scheme the `jwh3times/skills` development flow shares).

## Considered options

- **Keep `per-merge`, where each branch writes the section for the version it predicts with
  `scripts/next-version.mjs`.** The prediction holds only for the branch that merges next. With
  several pull requests open, each claims the same version, so every merge sends the others back
  to renumber and re-run CI, and two sections inserted at the same place conflict. A Dependabot
  merge was exempt from the check and minted a tag with no section (`Skipped tags: roll up`), which
  the next section then had to cover.
- **Stamp from the release workflow with `GITHUB_TOKEN`.** The ruleset requires pull requests and
  status checks on `main`, and `GITHUB_TOKEN` cannot bypass a ruleset, so the stamp commit's push
  would be refused. The App adds a variable, a secret and a bypass actor, and is the only bypass.

## Consequences

- Pull requests merge in any order with no renumbering, and Dependabot's merges get a one-bullet
  section from their PR titles. The tags rolled up before the move (`v0.7.4`, `v0.7.5`, `v0.7.10`)
  keep no section; `v0.7.13` is on the last merge before it, so the move's own merge is the first
  one stamped.
- The required `changelog` check keeps its name. `node scripts/check-changelog.mjs` now fails a
  pull request that adds, removes or renumbers a version section, adds entries to `[Unreleased]`,
  edits or deletes a fragment already on `main`, or adds one that does not parse. It never requires
  a fragment.
- The tag job's stamps take turns in a concurrency group that never cancels a running stamp. A push
  rejected because `main` moved is not a failure: the run behind it stamps both merges, and its
  `web` job deploys a web app that contains the first. Only the newest merge's run deploys the web
  app then; the earlier run skips `web`.
- `main` moves twice per merge: the merge, then the stamp commit about a minute later. The ruleset
  requires branches to be up to date, so updating the next branch waits for the `Release` run.
- **Railway skips the stamp commit through watch paths.** Its docs describe no commit-message
  skip, so `[skip ci]` stops only GitHub Actions. Both services' watch paths are `**`,
  `!/CHANGELOG.md` and `!/changelog.d/**`: a change outside those paths still deploys, and the
  stamp commit, which touches only them, does not. Neither does a merge that touches only them, so
  its `web` job fails until the API is redeployed. `/health` reports the merge commit, the one the
  tag is on.
- (Corrected 2026-11-20: this record first expected Railway to deploy the stamp commit, harmlessly,
  since it is the merge's code and leaves no migration to apply
  ([ADR 0001](0001-railway-applies-migrations-at-deploy.md)). On `v0.7.14` it was not harmless.
  Railway started a deploy for the stamp commit 13 seconds after the merge's; the merge's deploy
  failed as it was superseded, and the stamp commit's failed too. The API stayed on the previous
  release for over 30 minutes, the `web` job timed out after 15, and a Railway redeploy and a
  re-run of the release run finished the release. The watch paths were added then.)
- (Amended 2026-11-25: watch paths filter only Railway's push-triggered deploys. A deploy started
  by hand (Deploy Latest Commit, or applying a service setting change) builds `main`'s tip, which
  right after a release is the stamp commit; on `v0.7.15` one did, and `/health` reported the stamp
  commit. That is harmless, since it is the merge's code with no migration left, and the `web` job's
  ancestry check accepts it. So `/health` reports the merge commit after a push-triggered deploy,
  not necessarily after one started by hand, and a deploy started by hand is not the "deployer that
  does not honor the watch paths" below. The decision stands. `docs/INFRASTRUCTURE.md` §8.2 holds
  the details.)
- (Amended 2026-12-05: the watch paths stop most push-triggered stamp deploys, not every one. On
  `v0.8.3` `price-sync` deployed the stamp commit while `api` skipped it, and on `v0.8.4` the
  reverse, with both services' watch paths intact; the cause is unconfirmed. Both deploys
  succeeded, so, unlike `v0.7.14`, they were harmless: the merge's code, whose pre-deploy step
  applies the same migrations, and the `web` job accepts a commit that contains the merge. The
  decision stands. Such a deploy that fails would be the `v0.7.14` case again, and reason to
  reopen this. `docs/agents/merging.md` ("After the merge") says how to tell it from lost watch
  paths.)
- Reopen this if releases stop following merges, if anything starts to act on the stamp commit (a
  tag-triggered workflow, a deployer that does not honor the watch paths), or if
  the App's access has to widen beyond pushing the stamp commit and tags.
