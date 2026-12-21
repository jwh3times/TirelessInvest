# Merging

From an open pull request to a merged, deployed release. What CI runs is in the README ("Tests")
and `open-pr.md`; this file holds the steps around a merge and what has gone wrong.

## Before merging

- **Bound every wait on checks.** A check can stay `pending` in `gh pr checks` (and `IN_PROGRESS` in
  `statusCheckRollup`) after its job finished, so `gh pr checks --watch` hangs. When the run reads
  `completed` and one check is still pending, read the job directly
  (`gh api repos/jwh3times/TirelessInvest/actions/jobs/<id>`): merge when it has a `conclusion` of
  success and the PR's `mergeStateStatus` is `CLEAN`.
- **`BLOCKED` with every check green is usually a new CodeQL alert.** The `main` ruleset blocks a
  merge on any new alert (errors and warnings, or medium security severity and up), and neither
  `gh pr view` nor GraphQL says why. Query the PR's head ref, not its merge ref:
  `gh api "repos/jwh3times/TirelessInvest/code-scanning/alerts?ref=refs/pull/<N>/head&state=open"`,
  and read the `CodeQL` check run's summary ("1 new alert…"). A job with no `permissions:` of its
  own, in a workflow with no top-level block, raises `actions/missing-workflow-permissions`; both
  workflows set one, so a new workflow needs it too.
- **`BLOCKED` with every check green and no open alert can be a CodeQL language still analysing.**
  Check the `Analyze (<language>)` check runs: the `CodeQL` check run and the required checks can
  all be green while one of those runs is still going, and the code-scanning rule holds the merge
  until each language's analysis registers
  (`gh api "repos/jwh3times/TirelessInvest/code-scanning/analyses?ref=refs/pull/<N>/head"` lists
  one per `/language:…` category). Wait for it; don't push. On #153,
  `Analyze (javascript-typescript)` ran three minutes past the other checks, and the PR turned
  `CLEAN` on its own when it finished.
- **`BLOCKED` right after a catch-up can be stale.** After `gh pr update-branch`, the first
  `land.mjs pr --expect-head <new head> --wait 300` can return `blocked` (not `timedOut`) with every
  check green, nothing missing, no alert, all three languages' analyses registered on the new head
  and no review thread. Read the PR once more before treating it as a block: on #233 and #234
  (2026-12-08) the next read, seconds later, was `ready` and `CLEAN`.
- **`BLOCKED` with every check green and no CodeQL cause can be an unresolved review thread.** The
  ruleset requires every review thread resolved before a merge. A CodeQL alert's comment on a line
  opens one (#109 had two, `Inefficient regular expression`, resolved before it merged), and so
  would a Copilot review (`docs/INFRASTRUCTURE.md` §8.1). List the threads, or read the PR's
  **Conversation** tab:

  ```bash
  gh api graphql -F n=<N> -f query='query($n: Int!) {
    repository(owner: "jwh3times", name: "TirelessInvest") {
      pullRequest(number: $n) { reviewThreads(first: 100) { nodes { isResolved path line } } }
    }
  }'
  ```

  Stop and report each unresolved thread: answering it with a change, or resolving it, is the
  user's call, so resolve none yourself.
- **No runs at all on the head means GitHub dropped the event.** During an Actions incident on
  githubstatus.com, a PR can open with no CI or CodeQL run created: `land.mjs pr` reports
  `missing-checks`, `mergeStateStatus` is `BLOCKED`, `gh run list --branch <branch>` is empty and
  `gh api repos/jwh3times/TirelessInvest/commits/<sha>/check-runs` has a `total_count` of 0.
  GitHub does not replay a dropped event, so waiting for the recovery brings no runs (#179 waited
  two hours). Once Actions is operational again, ask the user before pushing an empty commit to the
  branch (`git commit --allow-empty`): it moves the PR's head. Every check then runs on it.

## Merging several PRs

`main` requires branches up to date, and auto-merge is disabled for the repository (`--auto` is
refused). Once one PR merges, the next shows `BEHIND`: `gh pr update-branch <n>`, poll
`mergeStateStatus` until `CLEAN` (about two minutes), then `gh pr merge <n> --merge`.

- **PRs merge in any order.** No branch names a version or edits `CHANGELOG.md`: each writes its
  own `changelog.d/<branch-slug>.md` fragment
  ([ADR 0003](../adr/0003-stamp-changelog-on-tag.md)), so open PRs don't collide over the changelog.
- **Wait for the stamp before updating the next branch.** About a minute after each merge, the
  release workflow's `tag` job pushes a `chore(release): v<x.y.z> [skip ci]` commit that moves
  `main` again. Run `gh pr update-branch` after that, or the branch needs a second update and a
  second CI run.

## After the merge

**Find the release run by commit.** Select the `Release` run whose `headSha` is the merge commit
(`gh run list --workflow release.yml --json databaseId,headSha,status,conclusion`); right after a
merge, `--limit 1` can return the previous one. Its `tag` job stamps the merge's section into
`CHANGELOG.md`, deletes its fragment, pushes the stamp commit as `release-stamper[bot]`, tags the
merge commit and creates the GitHub Release. Confirm with `git tag --points-at <merge commit>`: the
tag is on the merge, not on `main`'s new tip. A run whose stamp found `main` moved ends green with a
notice and skips `web`; the next merge's run releases both and deploys the web app.

**The stamp commit runs no workflow, and Railway's push-triggered deploy normally skips it.** Its
`[skip ci]` keeps CI and `Release` off it, so its CodeQL analysis is the only run it shows. The
services' watch paths exclude `CHANGELOG.md` and `changelog.d/` (`docs/INFRASTRUCTURE.md` §8.5),
so `/health` normally reports the merge commit, and Railway's deployment list shows the stamp
commit under **Show Skipped**. A deploy started by hand builds `main`'s tip whatever the watch
paths say, so it can put the stamp commit live, harmlessly (`docs/INFRASTRUCTURE.md` §8.2).

**A stamp-commit deploy not started by hand** (no creator, seconds after the merge) supersedes the
merge's deploy. Railway can start one with the watch paths intact, on one service or both
(`docs/INFRASTRUCTURE.md` §8.2 has the cases). Read both services' watch paths back, with the
Railway MCP's read-only `get-service-config` or each service's **Settings**, and do every step
below that applies:

- **Intact** (`**`, `!/CHANGELOG.md`, `!/changelog.d/**`) **and the deploy succeeded:** harmless.
  It builds the merge's code and runs the same pre-deploy migrations, and the `web` job accepts a
  commit that contains the merge.
- **Lost or changed:** restore them (`docs/INFRASTRUCTURE.md` §8.5).
- **The stamp deploy failed**, as on `v0.7.14`: the API stays on the previous release and the `web`
  job times out (ADR 0003). Redeploy in Railway, then re-run the failed `Release` jobs.

A merge that changes only `CHANGELOG.md` or `changelog.d/` is skipped like a stamp commit, and its
`web` job fails the same way (`docs/INFRASTRUCTURE.md` §11).

**When the `web` job fails its 15-minute wait**, the API never reported the merge or a later commit
that contains it. Check the `api` deploy in Railway, then follow the matching failure row of
`docs/INFRASTRUCTURE.md` §11, which separates a code failure from a deploy Railway itself failed.

**A Cloudflare Pages API outage in the `web` job is a known red**, met after the merge in the
`Release` run, not in a PR's checks. It is identified by all of these:

- the `web` job (**Deploy the web app after the API**) failed at its **Deploy to Cloudflare Pages**
  step, after **Wait for the API to run this commit or a later one**, **Build** and **Load the
  Cloudflare token** passed;
- the step's log shows `Received a malformed response from the API`, `no healthy upstream` or
  `503 Service Unavailable` from the Pages API, as on `v0.8.4` (Release run 46795284264);
- the log shows no `401` or `403`: an authentication error is the token, not an outage, and is
  reported.

Remedy, applied once: wait about ten minutes, then `gh run rerun <run id> --failed`, which re-runs
only the `web` job (nothing depends on it); on `v0.8.4` that deployed the web app. A second failure,
or a failure that does not match all three, stops `/land`: report it.

**A release App private key GitHub no longer accepts is a known red**, met after the merge in the
`Release` run's `tag` job. It is identified by both of these:

- the `tag` job (**Stamp the changelog and tag**) failed at its first step, **Create release App
  token** (`actions/create-github-app-token`);
- the step's log shows `A JSON web token could not be decoded`, from a `401` on
  `GET /repos/jwh3times/TirelessInvest/installation`, as on the merges of #261, #262 and #263
  (2026-12-20 and 2026-12-21) with `release.yml` unchanged since the last good release. Why the
  earlier key stopped working is not known.

Remedy, which needs the owner, so `/land` stops and reports it: generate a new private key for the
release App and set it as the `production` environment secret `RELEASE_APP_PRIVATE_KEY`
(`docs/INFRASTRUCTURE.md` §11). Then re-run only the newest merge's `Release` run,
`gh run rerun <run id> --failed`: its stamp releases every untagged merge, and its `web` job deploys
the web app. On those three merges one stamp commit tagged v0.9.34, v0.9.35 and v0.9.36.

**Check a migration reached production through Railway's logs**, not by querying the production
database. With the Railway MCP read tools: find the project and its `api` service, then read that
service's logs from just before the release workflow ran, filtered on `migration`. The pre-deploy
runner logs `INFO applied N migration(s): <versions>`. Railway tags that line `severity: error`
because Python logging writes to stderr; a real failure logs `migration failed:` and fails the
deploy ([ADR 0001](../adr/0001-railway-applies-migrations-at-deploy.md)).

## `CHANGELOG.md`

No branch writes its sections: the release workflow stamps each merge's section, and the changelog
check fails a branch that adds, removes or renumbers a section or adds entries to `Unreleased`.
The one exception is a backfill: a section for a version already tagged with none, which only a
merge from before the move to stamping can lack (v0.7.4, v0.7.5 and v0.7.10 were backfilled this
way in #163). Write it as the stamp would, dated by the tag's commit (`git log -1 --format=%cs
v<x.y.z>`), with the `### Changed` bullet `prTitleEntry` in `scripts/stamp-changelog.mjs` makes
from the merge commit's message.
The file is UTF-8. Until 0.7.12 the 0.1.0 footer example held a lone Latin-1 middle dot (`0xB7`),
so UTF-8 editors and tools refused the file, and one rewrite turned it into a replacement
character. If a tool refuses the file again, a
non-UTF-8 byte has come back: find it with `grep -naxv '.*' CHANGELOG.md` and fix it on a branch
of its own, instead of editing around it.

## Release workflow

`release.yml`
