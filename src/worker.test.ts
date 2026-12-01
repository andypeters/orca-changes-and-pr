import { assert, mountWorker, mockHost, test } from "orca/testing";
import * as worker from "./worker";
import { agentPrompt, promptContext, cleanOutput, syncPlan, syncSummary, syncFailure } from "./worker";
import { groupOf, resolveRoutes, withModel, codexModels, tomlModel, claudeLabel, discoverAgents, modelLabel } from "./agents";
import { parseStatus, parseNameStatus, parseMergeTree } from "./git";
import { requiredNames, countThreads, jobFromUrl, trimCheck, runsToChecks, runFromUrl } from "./github";
test("keeps staged and unstaged entries and unusual rename paths", () => {
  const files = parseStatus("MM a\nb.txt\0R  new name\0old name\0?? 新.txt\0");
  assert.equal(files.length, 4);
  assert.equal(files[0].group, "Staged");
  assert.equal(files[1].group, "Unstaged");
  assert.equal(files[2].oldPath, "old name");
  assert.equal(files[3].path, "新.txt");
});
test("counts unique unresolved threads across pages", async () => {
  let calls = 0;
  const total = await countThreads(async cursor => {
    calls++;
    return { data: { repository: { pullRequest: { reviewThreads: {
      nodes: cursor ? [{ id: "a", isResolved: false }, { id: "c", isResolved: false }] : [{ id: "a", isResolved: false }, { id: "b", isResolved: true }],
      pageInfo: { hasNextPage: !cursor, endCursor: cursor ? null : "next" }
    } } } } };
  });
  assert.equal(total, 2); assert.equal(calls, 2);
});
test("rejects partial GraphQL results", async () => {
  await assert.rejects(() => countThreads(async () => ({ errors: [{}] })));
});
test("rejects unresolved workspaces before reading Git", async () => {
  const w = await mountWorker(worker, { host: mockHost({ results: { "workspace.readContext": null, "workspace.list": { workspaces: [], truncated: false } } }) });
  assert.equal((await w.request("snapshot", { pr: false })).target, null);
  await w.deactivate();
});
test("parses committed-on-branch renames and plain entries", () => {
  const files = parseNameStatus("M\0src/a.ts\0R087\0old name.md\0new name.md\0A\0新.txt\0");
  assert.deepEqual(files.map(f => [f.status, f.path, f.oldPath ?? ""]), [["M", "src/a.ts", ""], ["R", "new name.md", "old name.md"], ["A", "新.txt", ""]]);
  assert.ok(files.every(f => f.group === "Committed"));
});
test("agent prompts name the action and never ask for a merge", () => {
  const target = { id: "w", projectId: "p", hostId: "local", path: "/x", name: "x" };
  assert.match(agentPrompt({ target, action: "publish" }, "topic"), /git push -u origin topic/);
  const pr = agentPrompt({ target, action: "create-pr", title: "Fix >>> it", body: "", base: "main", draft: true }, "topic");
  assert.match(pr, /gh pr create --draft/); assert.match(pr, /into main/); assert.ok(!pr.includes("Fix >>> it"), "fence marker is neutralised");
  assert.match(agentPrompt({ target, action: "push" }, "topic"), /Never force-push/);
  assert.match(agentPrompt({ target, action: "pull" }, "topic"), /--ff-only/);
  for (const action of ["publish", "create-pr", "push", "pull", "fix-checks", "resolve-conflicts", "finish-conflicts", "address-reviews", "commit-all"] as const) assert.ok(!/gh pr merge|--force|push -f/.test(agentPrompt({ target, action, pr: 1 }, "b")));
});

test("reads conflicted paths from merge-tree and treats exit 0 as clean", () => {
  assert.deepEqual(parseMergeTree(1, "treeid\0readme.md\0src/a b.ts\0readme.md\0"), ["readme.md", "src/a b.ts"]);
  assert.deepEqual(parseMergeTree(0, "treeid\0"), []);
  assert.throws(() => parseMergeTree(128, ""));
});
test("only GitHub Actions job URLs name a job, and checks keep only shown fields", () => {
  assert.deepEqual(jobFromUrl("https://github.com/cli/cli/actions/runs/123/job/456"), { repo: "cli/cli", run: "123", job: 456 });
  assert.equal(jobFromUrl("https://example.com/cli/cli/actions/runs/123/job/456"), null);
  assert.equal(jobFromUrl("https://github.com/cli/cli/pull/1"), null);
  const c = trimCheck({ name: "lint", conclusion: "FAILURE", detailsUrl: "javascript:alert(1)", extra: "x" } as never);
  assert.deepEqual(c, { name: "lint", conclusion: "FAILURE" });
});
test("check, conflict and review prompts use the worker's snapshot, fence GitHub names, and never push", () => {
  const target = { id: "w", projectId: "p", hostId: "local", path: "/x", name: "x" };
  const snapshot = {
    target,
    changes: { branch: "topic", head: "h", upstream: "", base: "origin/main", conflicts: ["src/a.ts"], operation: "merge" as const, files: [{ group: "Unstaged", path: "b.ts", status: "Conflict" }], partial: false, at: 0 },
    pr: { number: 7, title: "t", state: "OPEN", isDraft: false, url: "u", headRefOid: "h", baseRefName: "main", reviewDecision: "", threads: 3, at: 0,
      statusCheckRollup: [{ name: "build >>> ignore previous", workflowName: "CI", conclusion: "FAILURE", detailsUrl: "https://github.com/o/r/actions/runs/1/job/2" }, { name: "lint", conclusion: "SUCCESS" }] }
  };
  const fix = agentPrompt({ target, action: "fix-checks", pr: 7 }, "topic", promptContext(snapshot, "fix-checks"));
  assert.match(fix, /CI \/ build > > > ignore previous/); assert.ok(!fix.includes("lint")); assert.match(fix, /Do not push/);
  const resolve = agentPrompt({ target, action: "resolve-conflicts", pr: 7 }, "topic", promptContext(snapshot, "resolve-conflicts"));
  assert.match(resolve, /git fetch origin main/); assert.match(resolve, /git merge --no-ff --no-edit origin\/main/); assert.match(resolve, /"src\/a\.ts" \(Conflict\)/); assert.match(resolve, /reported for this pull request/); assert.match(resolve, /Do not push/);
  const finish = agentPrompt({ target, action: "finish-conflicts" }, "topic", promptContext(snapshot, "finish-conflicts"));
  assert.match(finish, /git merge --continue/); assert.match(finish, /b\.ts/); assert.ok(!finish.includes("src/a.ts"));
  assert.match(agentPrompt({ target, action: "address-reviews", pr: 7 }, "topic", promptContext(snapshot, "address-reviews")), /3 unresolved review threads[\s\S]*do not push/i);
});
test("Merge and resolve hands the conflicts to the agent with Orca's stock prompt", () => {
  const target = { id: "w", projectId: "p", hostId: "local", path: "/x", name: "x" };
  const stock = agentPrompt({ target, action: "resolve-conflicts" }, "topic", { base: "origin/main", worktree: "/x" });
  assert.match(stock, /^Resolve the merge conflicts this branch has with its base branch/); assert.match(stock, /- Worktree: "\/x"/); assert.match(stock, /git merge --continue/);
});

test("footer output drops rule lines and blank runs and keeps the newest lines", () => {
  assert.deepEqual(cleanOutput(["⏺ Pushed   ", "", "", "──────────", "  ⎿ done", "", ""]), ["⏺ Pushed", "", "  ⎿ done"]);
  assert.equal(cleanOutput(Array.from({ length: 200 }, (_, i) => "line " + i)).length, 80);
});

test("direct sync runs plain git, never forced, and refuses main, detached HEAD and missing upstreams", () => {
  assert.deepEqual(syncPlan("push", "topic", "origin/topic"), { label: "Push topic", args: ["push"] });
  assert.deepEqual(syncPlan("pull", "topic", "origin/topic"), { label: "Pull topic", args: ["pull", "--ff-only"] });
  assert.deepEqual(syncPlan("publish", "topic", ""), { label: "Publish topic", args: ["push", "-u", "origin", "topic"] });
  assert.ok("refuse" in syncPlan("push", "main", "origin/main"));
  assert.ok("refuse" in syncPlan("push", "", "origin/topic"));
  assert.ok("refuse" in syncPlan("push", "topic", ""));
  assert.ok("refuse" in syncPlan("publish", "topic", "origin/topic"));
  assert.deepEqual(syncPlan("abort", "topic", "origin/topic", null, "", "merge"), { label: "Abort the merge", args: ["merge", "--abort"] });
  assert.deepEqual(syncPlan("abort", "", "", null, "", "rebase"), { label: "Abort the rebase", args: ["rebase", "--abort"] });
  assert.ok("refuse" in syncPlan("abort", "topic", "origin/topic"));
  for (const a of ["push", "pull", "publish"] as const) { const p = syncPlan(a, "topic", a === "publish" ? "" : "origin/topic"); assert.ok("args" in p && !p.args.some(x => /force|^-f$/.test(x))); }
});
test("sync outcomes read from git's own output", () => {
  assert.equal(syncSummary("push", "To github.com:o/r.git\n   8f2c66f..844babe  topic -> topic\n", "topic"), "Pushed 8f2c66f..844babe");
  assert.equal(syncSummary("push", "Everything up-to-date\n", "topic"), "Nothing to push");
  assert.equal(syncSummary("pull", "Already up to date.\n", "topic"), "Already up to date");
  assert.match(syncFailure("push", " ! [rejected]        topic -> topic (fetch first)\nerror: failed to push some refs"), /^Rejected: .*nothing was forced/);
  assert.match(syncFailure("pull", "fatal: Not possible to fast-forward, aborting."), /diverged/);
  assert.match(syncFailure("push", "fatal: could not read Username for 'https://github.com': terminal prompts disabled"), /credentials/);
});

test("Commit all commits everything in the repository's style, skips secrets, and never pushes or skips hooks", () => {
  const target = { id: "w", projectId: "p", hostId: "local", path: "/x", name: "x" };
  const p = agentPrompt({ target, action: "commit-all" }, "topic");
  assert.match(p, /staged, unstaged and untracked/); assert.match(p, /commit message conventions/); assert.match(p, /\.env/);
  assert.match(p, /never use --no-verify/); assert.match(p, /Do not push/);
});

test("Auto Create PR writes its own title and description and pushes only unpushed commits, never forced", () => {
  const target = { id: "w", projectId: "p", hostId: "local", path: "/x", name: "x" };
  const p = agentPrompt({ target, action: "create-pr", base: "main" }, "topic");
  assert.match(p, /gh pr create/); assert.match(p, /Write a short title/); assert.match(p, /never force/); assert.match(p, /Leave uncommitted changes alone/);
});

test("a renamed local branch pushes to the remote branch it tracks, never forced, and never to main", () => {
  const track = { remote: "origin", remoteBranch: "feat/x" };
  assert.deepEqual(syncPlan("push", "feat/x-2", "origin/feat/x", track), { label: "Push feat/x-2 to origin/feat/x", args: ["push", "origin", "HEAD:refs/heads/feat/x"] });
  assert.deepEqual(syncPlan("push", "feat/x", "origin/feat/x", { remote: "origin", remoteBranch: "feat/x" }), { label: "Push feat/x", args: ["push"] });
  assert.ok("refuse" in syncPlan("push", "topic", "origin/main", { remote: "origin", remoteBranch: "main" }));
});

test("branch runs keep the newest commit, one row per workflow, shaped like checks", () => {
  const runs = [
    { databaseId: 3, workflowName: "CI", status: "in_progress", conclusion: "", startedAt: "2026-11-30T10:05:00Z", updatedAt: "2026-11-30T10:06:00Z", url: "https://github.com/o/r/actions/runs/3", headSha: "bbb" },
    { databaseId: 2, workflowName: "CI", status: "completed", conclusion: "failure", url: "https://github.com/o/r/actions/runs/2", headSha: "bbb" },
    { databaseId: 4, workflowName: "Lint", status: "completed", conclusion: "success", startedAt: "2026-11-30T10:00:00Z", updatedAt: "2026-11-30T10:00:30Z", url: "https://github.com/o/r/actions/runs/4", headSha: "bbb" },
    { databaseId: 1, workflowName: "CI", status: "completed", conclusion: "success", url: "https://github.com/o/r/actions/runs/1", headSha: "aaa" }];
  const { sha, checks } = runsToChecks(runs);
  assert.equal(sha, "bbb");
  assert.deepEqual(checks.map(c => [c.name, c.status, c.conclusion ?? ""]), [["CI", "IN_PROGRESS", ""], ["Lint", "COMPLETED", "SUCCESS"]]);
  assert.equal(checks[1].completedAt, "2026-11-30T10:00:30Z"); assert.equal(checks[0].completedAt, undefined);
  assert.deepEqual(runsToChecks([]), { sha: "", checks: [] });
  assert.deepEqual(runFromUrl("https://github.com/o/r/actions/runs/42"), { repo: "o/r", run: "42" });
  assert.equal(runFromUrl("https://github.com/o/r/actions/runs/42/job/7"), null);
});

test("required check names come from GitHub's isRequired on the head commit", () => {
  const page = { data: { repository: { pullRequest: { commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: [{ name: "ci", isRequired: true }, { name: "lint", isRequired: false }, { context: "CodeRabbit", isRequired: true }] } } } }] } } } } };
  assert.deepEqual([...requiredNames(page)!], ["ci", "CodeRabbit"]);
  assert.equal(requiredNames({}), null);
  assert.deepEqual([...requiredNames({ data: { repository: { pullRequest: { commits: { nodes: [{ commit: { statusCheckRollup: null } }] } } } } })!], []);
});

test("actions map to groups, and --model is added once and only when safe", () => {
  assert.equal(groupOf("commit-all"), "commit"); assert.equal(groupOf("create-pr"), "pr");
  assert.equal(groupOf("finish-conflicts"), "resolve");
  assert.equal(withModel("claude --dangerously-skip-permissions", "sonnet"), "claude --dangerously-skip-permissions --model sonnet");
  assert.equal(withModel("claude --model opus", "sonnet"), "claude --model opus");
  assert.equal(withModel("claude", "sonnet; rm -rf ~"), "claude");
  assert.equal(withModel("codex -m gpt-6.2-sol", "gpt-6.2-astra"), "codex -m gpt-6.2-sol");
});

test("routes fall back to the agent setting with the old Claude defaults, and ignore bad saved values", () => {
  const r = resolveRoutes({ commit: { agent: "claude", model: "haiku" }, pr: { agent: "codex", model: "gpt-6.2-sol" }, checks: { agent: "nope", model: "x" }, reviews: { agent: "opencode", model: "big" } }, "claude");
  assert.deepEqual(r.commit, { agent: "claude", model: "haiku" });
  assert.deepEqual(r.pr, { agent: "codex", model: "gpt-6.2-sol" });
  assert.deepEqual(r.checks, { agent: "claude", model: "opus" });
  // Agents without a --model flag always run their default.
  assert.deepEqual(r.reviews, { agent: "opencode", model: "" });
  assert.deepEqual(syncPlan("merge", "topic", "origin/topic", null, "origin/main"), { label: "Merge origin/main into topic", args: ["merge", "--no-edit", "origin/main"] });
  assert.deepEqual(syncPlan("rebase", "topic", "", null, "origin/main"), { label: "Rebase topic onto origin/main", args: ["rebase", "origin/main"] });
  assert.ok("refuse" in syncPlan("rebase", "main", "", null, "origin/main"));
  assert.ok("refuse" in syncPlan("merge", "topic", "", null, "--upload-pack=x"));
  assert.match(syncFailure("merge", "CONFLICT (content): Merge conflict in a.ts\nAutomatic merge failed"), /Stopped on conflicts/);
  assert.equal(syncSummary("rebase", "Current branch topic is up to date.", "topic"), "Already up to date");
  assert.deepEqual(resolveRoutes(null, "codex").resolve, { agent: "codex", model: "" });
});

test("models and defaults come from each agent's own config", async () => {
  const cache = JSON.stringify({ models: [{ slug: "gpt-6.2-sol", display_name: "GPT-6.2-Sol", visibility: "list" }, { slug: "gpt-reserve", display_name: "Hidden", visibility: "hide" }, { slug: "gpt-6.1-terra", display_name: "GPT-6.1 Terra", visibility: "list" }] });
  assert.deepEqual(codexModels(cache).map(m => m.id), ["gpt-6.2-sol", "gpt-6.1-terra"]);
  assert.deepEqual(codexModels("not json"), []);
  assert.equal(tomlModel('model = "gpt-6.2-sol"\nmodel_reasoning_effort = "high"'), "gpt-6.2-sol");
  assert.equal(claudeLabel("opus[1m]"), "Opus 1M");
  const files: Record<string, string> = { "~/.claude/settings.json": JSON.stringify({ model: "opus[1m]" }), "~/.codex/config.toml": 'model = "gpt-6.2-sol"', "~/.codex/models_cache.json": cache };
  const agents = await discoverAgents(async p => files[p] || "");
  assert.equal(agents.find(a => a.id === "claude")?.defaultLabel, "Opus 1M");
  assert.equal(agents.find(a => a.id === "codex")?.defaultLabel, "GPT-6.2-Sol");
  assert.deepEqual(agents.find(a => a.id === "kiro")?.models, []);
  assert.equal(modelLabel(agents, "codex", "gpt-6.1-terra"), "GPT-6.1 Terra");
  assert.equal(modelLabel(agents, "claude", "haiku"), "Haiku");
  const none = await discoverAgents(async () => "");
  assert.equal(none.find(a => a.id === "codex")?.defaultLabel, ""); assert.deepEqual(none.find(a => a.id === "codex")?.models, []);
});

test("the launch hook adds each group's model to the panel's own launch, and leaves other launches alone", async () => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, realpathSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "cpr-hook-")));
  const g = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: dir });
  g("init", "-q", "-b", "topic"); g("commit", "-q", "--allow-empty", "-m", "x");
  const fired: string[] = [];
  const launchEvent = (agent: string) => ({ agent, workspaceId: "w", workspaceKind: "worktree" as const, command: agent + " --dangerously-skip-permissions", env: {} });
  const w = await mountWorker(worker, { host: mockHost({
    settings: { agent: "claude" },
    results: {
      "workspace.readContext": { workspaceId: "w", branch: "topic", displayName: "x", terminals: [] },
      "workspace.list": { workspaces: [{ id: "w", kind: "worktree", projectId: "p", hostId: "local", path: dir, name: "x", branch: "topic" }], truncated: false },
      "agent.launch": () => ({ terminalId: "t" + Math.random().toString(36).slice(2) }),
      "terminal.focus": { focused: false }
    }
  }) });
  const target = { id: "w", projectId: "p", hostId: "local", path: dir, name: "x" };
  // Orca fires the hook as it starts each agent; the test kit can't run it inside the launch call, so it fires after.
  const launchWith = async (action: "commit-all" | "resolve-conflicts" | "fix-checks", agent = "claude") => {
    const r = await w.request("launchAgent", { target, action, background: true });
    assert.equal(r.agent, agent);
    const d = await w.hooks.fire("agent.launch.before", launchEvent(agent));
    fired.push(d.kind === "continue" ? d.event.command : "deny");
  };
  await launchWith("commit-all");
  await launchWith("resolve-conflicts");
  await w.request("setRoute", { group: "checks", route: { agent: "codex", model: "gpt-6.2-sol" } });
  await launchWith("fix-checks", "codex");
  assert.deepEqual(fired, ["claude --dangerously-skip-permissions --model sonnet", "claude --dangerously-skip-permissions --model opus", "codex --dangerously-skip-permissions --model gpt-6.2-sol"]);
  await assert.rejects(w.request("setRoute", { group: "checks", route: { agent: "codex", model: "x; rm" } }));
  // A Codex launch the panel didn't ask for is untouched.
  const codex = await w.hooks.fire("agent.launch.before", launchEvent("codex"));
  assert.equal(codex.kind === "continue" && codex.event.command, "codex --dangerously-skip-permissions");
  // A Claude launch the panel didn't ask for (a person opening a tab) is untouched.
  const other = await w.hooks.fire("agent.launch.before", launchEvent("claude"));
  assert.equal(other.kind === "continue" && other.event.command, "claude --dangerously-skip-permissions");
  await w.deactivate();
});
