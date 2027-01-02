# AGENTS.md

Guidance for every coding agent in this repository (Claude Code reads it through `CLAUDE.md`).
[README.md](README.md) covers what TirelessInvest is, its architecture, local development, tests and
deployment; [docs/PRD.md](docs/PRD.md) and [docs/INFRASTRUCTURE.md](docs/INFRASTRUCTURE.md) hold the
product requirements and the hosting runbook.

## Commands

```bash
cd api && uv sync && uv run pytest       # API tests (database ones need TEST_DATABASE_URL)
cd api && uv run ruff check . && uv run ruff format --check .   # API lint and format
cd web && pnpm install && pnpm test     # web tests (Vitest)
cd web && pnpm build                     # web build
pnpm install && pnpm exec supabase start # local Supabase, with the CLI pinned in package.json
node scripts/sync-agents.mjs --check     # agent config is in sync
node scripts/check-skills.mjs            # installed skills match skills-lock.json
node scripts/lint-agent-neutrality.mjs   # skill and agent sources read correctly from both trees
node scripts/check-docs.mjs              # doc links resolve and docs/agents/docs.md maps every doc
node scripts/check-python-version.mjs    # api/.python-version matches the Dockerfile's Python
node scripts/next-version.mjs            # the version the next merge to main will mint
node scripts/check-changelog.mjs         # the branch's changelog.d/ fragment is valid
node scripts/stamp-changelog.mjs --dry-run   # the sections the release workflow would stamp
node --test "scripts/*.test.mjs"         # tests for these scripts, guard.mjs and guard.md's rules
```

Before running these on a development machine, read
[docs/agents/local-runs.md](docs/agents/local-runs.md); once a PR is open,
[docs/agents/merging.md](docs/agents/merging.md).

## Development flow

<!-- shared:development-flow -->

The flow skills are this repository's binding process for changing code. Read
`.agents/skills/open-pr/settings/dev-flow.md` (the routing, exemptions and issue linking) and
`docs/agents/dev-flow.md` (what this repository adds) before the first edit of a change, and
whenever no ready issue exists. `/ask-matt` maps the flow itself.

- **The gate.** Every code edit starts from a ready issue: an open `ready-for-agent` issue whose
  body is a `/to-spec` spec, a `/to-tickets` ticket or a Filing drift record (labelled
  `documentation`, with `## What's wrong`, `## What's needed` and `## Done when`), or that carries a
  `/triage` brief, or a `bug` issue worked through `/diagnosing-bugs`, which needs the number and
  no spec. With none, stop before the first edit and route the user. Reading code, running tests
  and answering questions need no issue.
- **Private work.** A ready issue in the private tracker counts. Its number stays out of the branch,
  the PR, commits and public issues, and it is closed by hand after the merge.
- **The human starts every phase.** `/wayfinder`, `/grill-with-docs`, `/to-spec`, `/to-tickets`,
  `/implement` and `/triage` stay user-invoked. At a phase boundary, name the next command, say in
  one line why, and wait. Inside a phase, use `/tdd`, `/code-review`, `/diagnosing-bugs`,
  `/domain-modeling`, `/codebase-design`, `/prototype` and `/research` whenever they fit. One
  exception, where `/deliver` is installed: a user who types it starts a delivery run, which takes
  the tickets on its list, and only those, from `/implement` to `/land` without stopping. No agent
  starts one.
- **Exempt from the gate:** dependency bumps, changes touching only docs and agent config, release
  prep, and an explicit user waiver recorded in the PR body as `Flow waived by the user: <reason>`.
- **Linking.** Branches are `<type>/<issue#>-<slug>`; the PR body opens with `Closes #N` or
  `Part of #N`.
- **The flow ends at `/open-pr`.** `/implement` stops at a commit; `/open-pr` refreshes the docs,
  writes the changelog and the PR body, and opens the PR (Claude Code's built-in `/ship` is a
  different command, outside this flow). When the user says to merge it, `/land` merges it
  and confirms its release. `/dependabot` reviews the open Dependabot PRs and hands the ones the
  user names to `/land`; nothing merges a Dependabot PR on its own. `/ask-matt` also routes to
  `/pr`, `/retro` and `/implement-spec`, which are not installed here.
- **Tests are proven, reds are read.** Before `/implement` commits a change that adds or changes
  tests, and in `/code-review`, run `/test-prover`: in a scratch worktree it reverts the fix and
  breaks its guards, and every new test must go red. `/open-pr` runs it too. `/land` and
  `/dependabot` read a red check with `/ci-triage`, which never re-runs anything.
  `/records-audit` checks the board, the trackers, the follow-up wiki and the changelog against
  each other; run it weekly, and `/what-next` says when it is due.
- **`/handoff` is the shared skill.** It parks the session for the next one, on either machine or
  harness, closes it out with `/end-session`, and `/lets-go` resumes it. It does not write the
  portable file `/ask-matt` describes, so a `/prototype` detour stays in the session or uses a
  branch.
- **A wizard is not the record.** A step only a human can take follows the `## Procedure` in
  `.agents/skills/open-pr/settings/human-follow-up.md`, whose instructions stand without the script.
- **Research goes where it is safe to keep.** `/research` findings that would expose private
  material go to the private companion, where there is one, never to an ignored folder with no
  repository behind it. Details of an unpublished vulnerability are a draft advisory, never a
  research file.

<!-- /shared:development-flow -->

## MCP servers

The shared servers are listed in `.mcp.json` (Claude Code) and `.codex/config.toml` (Codex, which
loads it only in a trusted project); change both together. Each signs in per person with OAuth or
needs no credentials, so neither file holds a secret. Once per person: approve the project's servers
when Claude Code asks and sign in from `/mcp`; in Codex, trust the project, then run
`codex mcp login <name>` for `cloudflare-api` and `railway`.

- **`context7`**: current docs for any library or service the code calls. The stack is newer than
  training data, so check here before relying on what you remember.
- **`cloudflare-api`**: Cloudflare Pages deployments and DNS for `tirelessinvest.com`.
- **`railway`**: status, logs, metrics and config for the `api` and `price-sync` services. These are
  production, and the server can also change them: deploys, variables, services, volumes, domains
  and Railway's own feature flags (not the app's, which live in Postgres). Use its read tools; make
  a change only when the user asks for that change. Both harnesses enforce this: every mutating
  tool, plus `list-variables` and `get-bucket-credentials` (they return production secrets) and the
  open-ended `railway-agent`, prompts first. Claude Code lists them by name in the `ask` list of
  `.claude/settings.json`, so a tool Railway adds goes on that list; its `allow` list skips the
  prompt only for reads that return no secrets, as it does for the read-only checks in
  [Commands](#commands). Codex prompts for any tool not marked read-only and names those three in
  `.codex/config.toml`.
- **`supabase-local`**: the local `pnpm exec supabase start` stack, so it answers only while that
  runs. Schema changes go in `supabase/migrations/`.

Left out on purpose:

- **Supabase's hosted server.** The one Supabase project is production, and Supabase advises
  against pointing its MCP at production data.
- **1Password.** Production secrets live in the TirelessInvest vault; reach them with `op run` or
  `op read`, which keep secret values out of the model's context.
- **GitHub and GitKraken.** `git` and `gh` already cover them, and the flow skills use those.
- **Alpaca.** Its server can place orders, and live trading waits for the `live_trading` flag.

## Agent skills

Skills are authored in `.agents/skills/` (Codex reads it directly); `.claude/skills/` is a
generated mirror for Claude Code. Never edit the mirror: run `node scripts/sync-agents.mjs`.

### Shared skills

<!-- shared:shared-skills -->

`end-session`, `handoff`, `lets-go`, `open-pr`, `land`, `dependabot`, `docs-updater`, `what-next`,
`test-prover`, `ci-triage`, `records-audit`, `memory-audit`, `deliver` and `tldr` install from
`jwh3times/skills`. Never edit them here. Reinstalling overwrites a local edit.
A fix goes upstream, and what they need to know about this repository goes in the settings files
under `docs/agents/`. Most skills propose missing settings on first run. To opt in to `deliver`,
the maintainer must write both held-path lists and allow runs in the merging guide on `main`.
See `.agents/skills/deliver/settings/delivery.md`.

The other shared skills come from one `mattpocock/skills` snapshot, pinned by commit: v1.3.2 plus
the unreleased upstream commits up to `4cf254eb8a`. It is the same in every repository, and its
skills are never edited here either: what they need to know goes in this file or `docs/agents/`.
Moving to a newer snapshot is a change in `jwh3times/skills`. Keep
`.agents/skills/` out of every formatter: `scripts/check-skills.mjs` fails when an installed copy
differs from `skills-lock.json`, or the lock from these commands.

Re-running the install is the update; never run `npx skills update`, which leaves `.claude/skills/`
linked to its source instead of copied:

```bash
npx skills add jwh3times/skills -s end-session -s handoff -s lets-go -s open-pr -s land -s dependabot -s docs-updater -s what-next -s test-prover -s ci-triage -s records-audit -s memory-audit -s deliver -s tldr -a codex --copy -y
npx skills add mattpocock/skills#4cf254eb8ad1036500595515332f8b3030c25cce \
  -s ask-matt -s code-review -s codebase-design -s diagnosing-bugs -s domain-modeling -s grill-me \
  -s grill-with-docs -s grilling -s implement -s improve-codebase-architecture -s prototype \
  -s research -s setup-matt-pocock-skills -s tdd -s teach -s to-questionnaire -s to-spec \
  -s to-tickets -s triage -s wait-what -s wayfinder -s wizard -s writing-for-agents \
  -a codex --copy -y
node scripts/sync-agents.mjs
```

`scripts/sync-agents.mjs`, `lint-agent-neutrality.mjs`, `check-docs.mjs`, `check-skills.mjs`,
`guard.mjs`, and `sync-main.mjs`, `next-version.mjs`, `check-changelog.mjs` and
`stamp-changelog.mjs` where this repository carries them, are canonical in `jwh3times/skills` with
their tests: fix them there, then copy them here.
`sync-agents.mjs` also writes the marked blocks in this file: change them in `jwh3times/skills`, not
here. It registers `guard.mjs` in `.claude/settings.json` and `.codex/hooks.json` to stop commands and
edits these rules forbid. In Codex, review and trust the entry in `/hooks` after installation and
whenever the entry changes. Codex skips untrusted hooks and lets `ask` through. This repository's
own additions go in `docs/agents/guard.md`.

<!-- /shared:shared-skills -->
