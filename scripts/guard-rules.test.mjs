// This repository's own guard rules (docs/agents/guard.md), checked through the real hook:
// scripts/guard.mjs reads a PreToolUse payload on stdin and prints its decision. The shared
// guard.test.mjs tests the matcher against fixture rules; this file tests the rules themselves.
// Unlike guard.mjs and its tests, it is this repository's own, not copied from jwh3times/skills.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const guard = path.join(root, "scripts", "guard.mjs");

// The guard's decision on a Bash command run at the repository root: deny, ask, or none.
function decision(command) {
  const input = JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, cwd: root });
  const run = spawnSync(process.execPath, [guard], { input, cwd: root, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const out = run.stdout.trim();
  if (!out) return "none";
  const reason = JSON.parse(out).hookSpecificOutput?.permissionDecisionReason ?? "";
  assert.doesNotMatch(reason, /guard failed/, reason);
  return JSON.parse(out).hookSpecificOutput?.permissionDecision ?? "none";
}

// Every way this repository runs the Supabase CLI: the pinned binary, `pnpm dlx`, and pnpm
// through npx, whose `npx -y pnpm@10 exec` form docs/agents/local-runs.md recommends (#162, #201).
const LAUNCHERS = [
  "",
  "pnpm exec ",
  "npm exec ",
  "npx ",
  "npx -y ",
  "npx --yes ",
  "npx -y pnpm@10 exec ",
  "npx pnpm exec ",
  "npx --yes pnpm@10 dlx ",
  "pnpm dlx ",
];

for (const launcher of LAUNCHERS) {
  const name = launcher.trim() || "the bare CLI";

  test(`supabase stop --no-backup is denied through ${name}`, () => {
    assert.equal(decision(`${launcher}supabase stop --no-backup`), "deny");
  });

  test(`supabase db reset asks through ${name}`, () => {
    assert.equal(decision(`${launcher}supabase db reset`), "ask");
  });

  test(`supabase db push to the hosted project asks through ${name}`, () => {
    assert.equal(decision(`${launcher}supabase db push --linked`), "ask");
  });

  test(`the harmless supabase commands pass through ${name}`, () => {
    assert.equal(decision(`${launcher}supabase stop`), "none");
    assert.equal(decision(`${launcher}supabase status`), "none");
    assert.equal(decision(`${launcher}supabase db push --local`), "none");
  });
}
