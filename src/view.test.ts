import { assert, test } from "orca/testing";
import { graphRows } from "./view";
import { promptChoices, checkTime, mergeCaution, conflictsResolvedLocally, mergeReadiness } from "./view";
import { buildTree, buildList, letter, kind, iconFor, checkSummary, workspaceEmpty, prEmpty, changesEmpty, parseDiff, linearKey, issueBadges, duration, mergeBlock, conflictNotices, tabAttention } from "./view";
import type { PullRequest, Snapshot } from "./protocol";
import type { FileChange } from "./protocol";
const files: FileChange[] = [
  { group: "Untracked", path: "plugin/src/panel.ts", status: "?" },
  { group: "Untracked", path: "plugin/.gitignore", status: "?" },
  { group: "Unstaged", path: "readme.md", status: "M" },
  { group: "Unstaged", path: "specs/spec.md", status: "D" }
];
test("orders folders before files, alphabetically, like the stock list", () => {
  const { rows, order } = buildTree(files);
  assert.deepEqual(rows.map(r => r.name), ["plugin", "src", "panel.ts", ".gitignore", "specs", "spec.md", "readme.md"]);
  assert.deepEqual(order.map(f => f.path), ["plugin/src/panel.ts", "plugin/.gitignore", "specs/spec.md", "readme.md"]);
  assert.equal(rows[0].type === "dir" && rows[0].count, 2);
});
test("hides rows under a collapsed folder but keeps them in navigation order", () => {
  const { rows, order } = buildTree(files, key => key !== "d:plugin");
  assert.deepEqual(rows.map(r => r.name), ["plugin", "specs", "spec.md", "readme.md"]);
  assert.equal(order.length, 4);
});
test("maps git status to stock letters and colours", () => {
  assert.equal(letter(files[0]), "U"); assert.equal(kind(files[0]), "added");
  assert.equal(kind(files[2]), "modified"); assert.equal(kind(files[3]), "deleted");
  assert.equal(kind({ group: "Unstaged", path: "x", status: "Conflict" }), "conflict");
  assert.equal(iconFor("package.json"), "package"); assert.equal(iconFor(".gitignore"), "config"); assert.equal(iconFor("panel.ts"), "code");
});
test("summarises checks with failures first", () => {
  const s = checkSummary({ statusCheckRollup: [{ conclusion: "SUCCESS" }, { conclusion: "FAILURE" }, { status: "IN_PROGRESS" }] } as never);
  assert.equal(s.text, "1 failing, 1 pending, 1 passing"); assert.equal(s.tone, "danger");
});
test("names the actual reason a workspace can't be read", () => {
  assert.equal(workspaceEmpty("no-workspace").title, "No workspace selected");
  assert.equal(workspaceEmpty("folder").title, "Not a Git worktree");
  const git = workspaceEmpty("not-git", "fatal: not a git repository");
  assert.equal(git.title, "Git couldn't read this workspace"); assert.equal(git.detail, "fatal: not a git repository");
  assert.equal(workspaceEmpty(undefined).title, "Loading workspace");
});
test("words pull request empty views from the gh failure", () => {
  const changes = { branch: "topic", head: "a", upstream: "", base: "origin/main", files: [], partial: false, at: 0 };
  const target = { id: "w", projectId: "p", hostId: "local", path: "/x", name: "x" };
  const none = "no pull requests found for branch \"topic\"";
  assert.match(prEmpty({ target, changes, prError: none })!.body, /isn't on GitHub yet\. Publish it/);
  assert.equal(prEmpty({ target, changes, prError: none })!.action, undefined);
  const dirty = { ...changes, upstream: "origin/topic", ahead: 2, files: [{ group: "Unstaged", path: "a.ts", status: "M" }] };
  const dirtyCard = prEmpty({ target, changes: dirty, prError: none })!;
  assert.equal(dirtyCard.body, "topic is on GitHub. 1 uncommitted file isn't included until committed and pushed."); assert.equal(dirtyCard.action?.does, "create-pr");
  assert.match(prEmpty({ target, changes: { ...dirty, files: [] }, prError: none })!.body, /ready for a pull request/);
  const committedOnly = { ...changes, upstream: "origin/topic", files: [{ group: "Committed", path: "a.ts", status: "M" }] };
  assert.equal(prEmpty({ target, changes: committedOnly, prError: none })!.action?.does, "create-pr");
  assert.equal(prEmpty({ target, changes: { ...changes, upstream: "origin/topic" }, prError: none })!.title, "No pull request");
  assert.equal(prEmpty({ target, changes, prError: none })!.title, "No pull request");
  assert.equal(prEmpty({ target, prError: "gh is not installed" })!.title, "GitHub CLI not installed");
  assert.equal(prEmpty({ target, prError: "To get started with GitHub CLI, please run:  gh auth login" })!.title, "Not signed in to GitHub");
  assert.equal(prEmpty({ target, prError: "something odd" })!.detail, "something odd");
  assert.equal(prEmpty({ target })!.title, "Checking for a pull request");
});
test("list view sorts by full path and keeps each file's folder", () => {
  const { rows, order } = buildList(files);
  assert.deepEqual(order.map(f => f.path), ["plugin/.gitignore", "plugin/src/panel.ts", "readme.md", "specs/spec.md"]);
  assert.deepEqual(rows.map(r => r.type === "file" ? r.name + "|" + r.dir : ""), [".gitignore|plugin", "panel.ts|plugin/src", "readme.md|", "spec.md|specs"]);
});
test("words the changes empty view for each filter", () => {
  assert.equal(changesEmpty("uncommitted", "origin/main").title, "No uncommitted changes");
  assert.equal(changesEmpty("all", "origin/main", "topic", { base: "main", number: 155 }).title, "Merged into main");
  assert.equal(changesEmpty("uncommitted", "origin/main", "topic", { base: "main", number: 155 }).title, "No uncommitted changes");
  assert.equal(changesEmpty("committed", "origin/main", "topic").title, "Nothing committed on this branch");
  assert.equal(changesEmpty("committed", "", "topic").title, "No branch base found");
  assert.equal(changesEmpty("all", "origin/main").title, "No changes");
});
test("numbers diff lines from hunk headers and drops git file headers", () => {
  const text = "diff --git a/x b/x\nindex 1..2 100644\n--- a/x\n+++ b/x\n@@ -10,3 +10,4 @@ fn\n keep\n-old\n+new\n+added\n\\ No newline at end of file\n";
  const rows = parseDiff(text);
  assert.deepEqual(rows.map(r => [r.kind, r.old ?? "", r.new ?? "", r.text]), [
    ["hunk", "", "", "@@ -10,3 +10,4 @@ fn"], ["ctx", 10, 10, "keep"], ["del", 11, "", "old"], ["add", "", 11, "new"], ["add", "", 12, "added"], ["note", "", "", "No newline at end of file"]
  ]);
});
test("shows untracked content as added lines and keeps binary notices", () => {
  assert.deepEqual(parseDiff("a\nb\n", true).map(r => [r.kind, r.new]), [["add", 1], ["add", 2]]);
  assert.equal(parseDiff("diff --git a/i b/i\nBinary files a/i and b/i differ\n")[0].kind, "note");
});
test("finds a Linear key in the branch and links it from the PR or the workspace setting", () => {
  assert.equal(linearKey("andypeters/web-123-ship-the-pricing"), "WEB-123");
  assert.equal(linearKey("changes-and-pr-sidebar"), null);
  assert.equal(linearKey("feature/abc-42"), "ABC-42");
  const pr = { linearUrls: ["https://linear.app/acme/issue/WEB-123/ship"], issues: [{ number: 45, url: "https://github.com/o/r/issues/45" }] } as never;
  assert.deepEqual(issueBadges("andypeters/web-123-x", pr, "").map(b => [b.kind, b.label, b.url]), [["linear", "WEB-123", "https://linear.app/acme/issue/WEB-123/ship"], ["github", "#45", "https://github.com/o/r/issues/45"]]);
  assert.equal(issueBadges("web-9-x", undefined, "acme")[0].url, "https://linear.app/acme/issue/WEB-9");
  assert.equal(issueBadges("web-9-x", undefined, "")[0].url, null);
  const titled = { number: 7, title: "Fix login (APP-12) and #8, see #7", url: "https://github.com/o/r/pull/7", issues: [], linearUrls: [] } as unknown as PullRequest;
  assert.deepEqual(issueBadges("main", titled, "acme").map(b => [b.label, b.url]), [["APP-12", "https://linear.app/acme/issue/APP-12"], ["#8", "https://github.com/o/r/issues/8"]]);
  assert.deepEqual(issueBadges("main", { ...titled, title: "Bump utf-8 handling" }, "acme"), []);
  assert.deepEqual(issueBadges("issue-12-fix-login", pr, "acme").filter(b => b.kind === "github").map(b => [b.kind, b.label, b.url]), [["github", "#12", "https://github.com/o/r/issues/12"], ["github", "#45", "https://github.com/o/r/issues/45"]]);
  assert.deepEqual(issueBadges("andypeters/web-45-x", pr, "acme").map(b => [b.kind, b.label]), [["linear", "WEB-123"], ["github", "#45"]]);
  assert.deepEqual(issueBadges("gh-7", undefined, "", "https://github.com/o/r").map(b => [b.kind, b.label, b.url]), [["github", "#7", "https://github.com/o/r/issues/7"]]);
});

const target = { id: "w", projectId: "p", hostId: "local", path: "/x", name: "x" };
const baseChanges = { branch: "topic", head: "h", upstream: "origin/topic", base: "origin/main", baseTip: "abcdef1234", behind: 2, files: [], partial: false, at: 0 };
const pr = (extra: Partial<PullRequest> = {}): PullRequest => ({ number: 7, title: "t", state: "OPEN", isDraft: false, url: "https://github.com/o/r/pull/7", headRefOid: "h", baseRefName: "main", reviewDecision: "", statusCheckRollup: [], at: 0, ...extra });
test("formats check run times like the PR tab", () => {
  assert.equal(duration("2026-11-30T10:00:00Z", "2026-11-30T10:08:50Z"), "8m 50s");
  assert.equal(duration("2026-11-30T10:00:00Z", "2026-11-30T10:00:06Z"), "6s");
  assert.equal(duration("2026-11-30T10:00:00Z", undefined), "");
});
test("names why GitHub won't merge on the merge button", () => {
  assert.equal(mergeBlock(pr({ mergeable: "CONFLICTING" }))?.label, "Conflicts");
  assert.equal(mergeBlock(pr({ mergeStateStatus: "BLOCKED" }))?.label, "Blocked");
  const ci = (state: string, required = true) => ({ name: "ci", status: state === "pending" ? "IN_PROGRESS" : "COMPLETED", conclusion: state === "pending" ? "" : state.toUpperCase(), required });
  assert.equal(mergeBlock(pr({ mergeStateStatus: "BLOCKED", statusCheckRollup: [ci("failure")] }))?.label, "Checks failing");
  assert.equal(mergeBlock(pr({ mergeStateStatus: "BLOCKED", statusCheckRollup: [ci("pending")] }))?.label, "Waiting on checks");
  assert.equal(mergeBlock(pr({ mergeStateStatus: "BLOCKED", reviewDecision: "REVIEW_REQUIRED", statusCheckRollup: [ci("success")] }))?.label, "Needs review");
  const unstable = pr({ mergeStateStatus: "UNSTABLE", statusCheckRollup: [ci("success"), { ...ci("failure", false), name: "lint" }] });
  assert.equal(mergeBlock(unstable), null);
  assert.equal(mergeCaution(unstable)?.label, "Merge anyway"); assert.match(mergeCaution(unstable)!.reason, /lint/);
  assert.equal(mergeCaution(pr({ mergeStateStatus: "CLEAN" })), null);
  assert.equal(mergeReadiness(pr({ mergeable: "CONFLICTING" }), true), "warning");
  assert.equal(mergeBlock(pr({ mergeable: "MERGEABLE", mergeStateStatus: "CLEAN" })), null);
});
test("trusts GitHub for an open PR's conflicts and falls back to the local check without one", () => {
  const changes = { ...baseChanges, conflicts: ["src/a.ts"] };
  const blocked = conflictNotices({ target, changes, pr: pr({ mergeable: "CONFLICTING" }) }).remote!;
  assert.equal(blocked.title, "Conflicts block this PR"); assert.deepEqual(blocked.files, ["src/a.ts"]); assert.equal(blocked.behind, 2);
  assert.equal(conflictNotices({ target, changes, pr: pr({ mergeable: "MERGEABLE" }) }).remote, null);
  assert.equal(conflictNotices({ target, changes }).remote!.title, "Conflicts with main");
  assert.equal(conflictNotices({ target, changes, pr: pr({ state: "MERGED" }) }).remote, null);
  // A PR into another branch keeps GitHub's verdict but not the local files or counts, which describe origin/main.
  const other = conflictNotices({ target, changes, pr: pr({ mergeable: "CONFLICTING", baseRefName: "release" }) }).remote!;
  assert.deepEqual(other.files, []); assert.equal(other.behind, undefined);
});
test("flags conflicted files left by an operation in progress", () => {
  const s: Snapshot = { target, changes: { ...baseChanges, operation: "rebase", files: [{ group: "Unstaged", path: "a.ts", status: "Conflict" }] } };
  const n = conflictNotices(s).local!;
  assert.equal(n.title, "Rebase stopped on conflicts"); assert.equal(n.action, "finish-conflicts"); assert.match(n.body, /1 conflicted file to finish the rebase/);
  assert.equal(tabAttention(s).local, "danger");
});
test("flags failing checks on Remote and open feedback on Reviews", () => {
  const s: Snapshot = { target, changes: baseChanges, pr: pr({ statusCheckRollup: [{ conclusion: "FAILURE" }, { conclusion: "SUCCESS" }], threads: 2 }) };
  assert.deepEqual(tabAttention(s), { local: null, remote: "danger", reviews: "warning" });
  assert.deepEqual(tabAttention({ target, changes: baseChanges, pr: pr({ statusCheckRollup: [{ conclusion: "SUCCESS" }], threads: 0 }) }), { local: null, remote: null, reviews: null });
});
test("a stopped merge replaces the predicted conflict", () => {
  const s: Snapshot = { target, changes: { ...baseChanges, conflicts: ["a.ts"], operation: "merge", files: [{ group: "Unstaged", path: "a.ts", status: "Conflict" }] } };
  const n = conflictNotices(s);
  assert.equal(n.local?.action, "finish-conflicts"); assert.equal(n.remote, null);
});

test("names what stands between a published branch and a pull request", () => {
  const none = "no pull requests found for branch \"topic\"";
  const c = { branch: "topic", head: "a", upstream: "origin/topic", base: "origin/main", ahead: 3, upstreamAhead: 0, files: [], partial: false, at: 0 };
  assert.equal(prEmpty({ target, changes: c, prError: none })!.body, "topic is on GitHub with 3 commits ahead of main, ready for a pull request.");
  const unpushed = prEmpty({ target, changes: { ...c, upstreamAhead: 2 }, prError: none })!;
  assert.equal(unpushed.body, "topic is on GitHub. 2 unpushed commits aren't included until pushed."); assert.equal(unpushed.action?.does, "create-pr"); assert.equal(unpushed.auto?.does, "create-pr-auto");
  const ready = prEmpty({ target, changes: c, prError: none })!;
  assert.equal(ready.action?.does, "create-pr"); assert.equal(ready.auto?.does, "create-pr-auto"); assert.equal(ready.auto?.label, "Auto create"); assert.equal(ready.secondary, undefined);
  const empty = prEmpty({ target, changes: { ...c, ahead: 0 }, prError: none })!;
  assert.match(empty.body, /no commits that main doesn't have/); assert.equal(empty.action, undefined);
});

test("a remote branch without a PR offers the same create action as a local one", () => {
  const remote = { ...target, hostId: "runtime:paired", address: { environment: "paired", worktree: "identity:remote" } };
  const empty = prEmpty({ target: remote, changes: baseChanges, prError: "no pull requests found" })!;
  assert.equal(empty.action?.does, prEmpty({ target, changes: baseChanges, prError: "no pull requests found" })!.action?.does);
});

test("graph keeps a straight lane for linear history and branches out for merges", () => {
  const linear = graphRows([{ sha: "c", parents: ["b"] }, { sha: "b", parents: ["a"] }, { sha: "a", parents: ["z"] }]);
  assert.deepEqual(linear.map(r => [r.lane, r.below.join(",")]), [[0, "0"], [0, "0"], [0, "0"]]);
  assert.equal(linear[0].lanes, 1);
  // m merges x (side branch, in the list) into the line; y's parent is outside the list.
  const merge = graphRows([{ sha: "m", parents: ["b", "x"] }, { sha: "x", parents: ["b"] }, { sha: "b", parents: ["a"] }, { sha: "y", parents: ["a", "out"] }]);
  assert.deepEqual(merge[0].branchesOut, [1]); assert.equal(merge[1].lane, 1);
  assert.deepEqual(merge[2].mergesIn, [1]); assert.equal(merge[2].lane, 0);
  assert.equal(merge[3].stub, true); assert.equal(merge[0].lanes, 2);
});

test("a conflict resolved by a local merge stops asking to resolve, so Push takes over", () => {
  const conflicting = pr({ mergeable: "CONFLICTING", baseRefOid: "abcdef1234" });
  const resolved = { ...baseChanges, behind: 0, conflicts: [], upstreamAhead: 1 };
  assert.equal(conflictNotices({ target, changes: resolved, pr: conflicting }).remote, null);
  // Resolved even when the local base tip is newer than GitHub's (Merge fetched it), but not mid-merge or still behind.
  assert.equal(conflictNotices({ target, changes: { ...resolved, baseTip: "0000000" }, pr: conflicting }).remote, null);
  assert.equal(conflictsResolvedLocally({ target, changes: resolved, pr: conflicting }), true);
  assert.equal(conflictsResolvedLocally({ target, changes: { ...resolved, operation: "merge" }, pr: conflicting }), false);
  assert.notEqual(conflictNotices({ target, changes: { ...resolved, behind: 2, conflicts: ["a.ts"] }, pr: conflicting }).remote, null);
});

test("prompt choices are read from the end of an agent's output", () => {
  const lines = [" Rule Bash(git add:*) says to ask.", " Do you want to proceed?", " ❯ 1. Yes", "   2. Yes, and don't ask again", "   3. No", " Esc to cancel · Tab to amend"];
  assert.deepEqual(promptChoices(lines).map(c => c.key + ":" + c.label), ["1:Yes", "2:Yes, and don't ask again", "3:No"]);
  assert.deepEqual(promptChoices(["Steps:", "1. Read the diff", "Then commit."]), []);
  assert.deepEqual(promptChoices([]), []);
});

test("GitHub's zero date counts as no time", () => {
  assert.ok(Number.isNaN(checkTime("0001-01-01T00:00:00Z")));
  assert.equal(duration("0001-01-01T00:00:00Z", "2026-11-30T10:00:00Z"), "");
  assert.equal(checkTime("2026-11-30T10:00:00Z"), Date.parse("2026-11-30T10:00:00Z"));
});
