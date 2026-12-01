// Pure view logic shared by the HTML panel and its tests. No DOM access here.
import type { Changes, FileChange, PullRequest, Snapshot, TargetProblem } from "./protocol";

export type Kind = "added" | "modified" | "deleted" | "renamed" | "conflict";
export type Icon = "code" | "text" | "package" | "config" | "image" | "file";
export type Tone = "success" | "warning" | "danger" | "neutral";

// Status letters follow the stock Changes list: U is untracked, C is a merge conflict.
export function letter(f: FileChange) { return f.group === "Untracked" ? "U" : f.status === "Conflict" ? "C" : f.status; }
export function kind(f: FileChange): Kind {
  if (f.status === "Conflict") return "conflict";
  const l = letter(f);
  return l === "U" || l === "A" ? "added" : l === "D" ? "deleted" : l === "R" || l === "C" ? "renamed" : "modified";
}
export function iconFor(name: string): Icon {
  if (/^package(-lock)?\.json$/.test(name)) return "package";
  if (/\.(md|mdx|txt|rst)$/i.test(name)) return "text";
  if (/\.(png|jpe?g|gif|svg|webp|ico)$/i.test(name)) return "image";
  if (name.startsWith(".") || /\.(ya?ml|toml|ini|lock)$/i.test(name)) return "config";
  if (/\.(tsx?|jsx?|mjs|cjs|json|rb|py|go|rs|css|scss|html|erb|sh|swift|kt|java|c|h|cpp)$/i.test(name)) return "code";
  return "file";
}
export const count = (n?: string) => n && n !== "-" && n !== "0" ? n : "";

type Dir = { dirs: Map<string, Dir>; files: FileChange[]; count: number };
export type Row =
  | { type: "dir"; key: string; name: string; depth: number; count: number; open: boolean }
  | { type: "file"; key: string; name: string; depth: number; file: FileChange; dir?: string };
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });
export const fileKey = (f: FileChange) => f.group + ":" + f.path;

// Folders first, then files, alphabetical, like the stock list. Returns the visible rows and every
// file in display order (collapsed folders included) for Previous/Next.
export function buildTree(files: FileChange[], isOpen: (key: string) => boolean = () => true) {
  const root: Dir = { dirs: new Map(), files: [], count: 0 };
  for (const f of files) {
    let node = root;
    for (const segment of f.path.split("/").slice(0, -1)) {
      if (!node.dirs.has(segment)) node.dirs.set(segment, { dirs: new Map(), files: [], count: 0 });
      node = node.dirs.get(segment)!;
      node.count++;
    }
    node.files.push(f);
  }
  const rows: Row[] = [], order: FileChange[] = [];
  const walk = (node: Dir, prefix: string, depth: number, shown: boolean) => {
    for (const [name, child] of [...node.dirs.entries()].sort(([a], [b]) => byName(a, b))) {
      const key = "d:" + prefix + name, open = isOpen(key);
      if (shown) rows.push({ type: "dir", key, name, depth, count: child.count, open });
      walk(child, prefix + name + "/", depth + 1, shown && open);
    }
    for (const file of [...node.files].sort((a, b) => byName(a.path, b.path))) {
      order.push(file);
      if (shown) rows.push({ type: "file", key: fileKey(file), name: file.path.split("/").pop() || file.path, depth, file });
    }
  };
  walk(root, "", 0, true);
  return { rows, order };
}

// Flat list, sorted by full path like the stock list view; each row carries its folder for the muted suffix.
export function buildList(files: FileChange[]) {
  const order = [...files].sort((a, b) => byName(a.path, b.path));
  const rows: Row[] = order.map(file => {
    const cut = file.path.lastIndexOf("/");
    return { type: "file", key: fileKey(file), name: file.path.slice(cut + 1), depth: 0, file, dir: cut > 0 ? file.path.slice(0, cut) : "" };
  });
  return { rows, order };
}

export const titleCase = (s: string) => s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ") : s;
export const checkState = (check: PullRequest["statusCheckRollup"][number]) => check.conclusion || check.state || check.status || "Unknown";
export function checkTone(value: string): Tone {
  const v = value.toUpperCase();
  if (["SUCCESS", "COMPLETED", "NEUTRAL", "SKIPPED"].includes(v)) return "success";
  if (["FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(v)) return "danger";
  if (["PENDING", "QUEUED", "IN_PROGRESS", "EXPECTED", "WAITING", "REQUESTED"].includes(v)) return "warning";
  return "neutral";
}
export function checkSummary(p: PullRequest): { text: string; tone: Tone } {
  const counts: Record<Tone, number> = { success: 0, danger: 0, warning: 0, neutral: 0 };
  for (const check of p.statusCheckRollup) counts[checkTone(checkState(check))]++;
  const parts = [counts.danger && counts.danger + " failing", counts.warning && counts.warning + " pending", counts.success && counts.success + " passing", counts.neutral && counts.neutral + " unknown"].filter(Boolean);
  return { text: parts.join(", ") || "None reported", tone: counts.danger ? "danger" : counts.warning ? "warning" : counts.neutral ? "neutral" : "success" };
}
export function prTone(p: PullRequest): Tone {
  if (p.isDraft) return "neutral";
  return p.state === "OPEN" ? "success" : p.state === "MERGED" ? "neutral" : "danger";
}
export function ago(at: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - at) / 1000));
  return s < 60 ? "just now" : s < 3600 ? Math.floor(s / 60) + "m ago" : s < 86400 ? Math.floor(s / 3600) + "h ago" : Math.floor(s / 86400) + "d ago";
}

// Empty views, worded like Orca's own: a short title, one plain sentence, and an action only when the panel can do it.
export type EmptyAction = "refresh" | "link-pr" | "publish" | "create-pr" | "create-pr-auto";
// auto: when set, the agent-driven create leads a split button and action moves into its menu (with a draft variant).
export type Empty = { title: string; body: string; icon?: "pr"; action?: { label: string; does: EmptyAction }; auto?: { label: string; does: EmptyAction }; secondary?: { label: string; does: EmptyAction }; detail?: string };

export function workspaceEmpty(problem: TargetProblem | undefined, detail?: string): Empty {
  switch (problem) {
    case "no-workspace": return { title: "No workspace selected", body: "Select a workspace in the sidebar to see its changes." };
    case "unresolved": return { title: "Workspace not found", body: "Orca couldn't match the focused workspace to a project. Select it again in the sidebar.", action: { label: "Refresh", does: "refresh" } };
    case "folder": return { title: "Not a Git worktree", body: "This workspace is a plain folder. Changes and PR works with Git worktrees." };
    case "remote": return { title: "Remote workspace unavailable", body: "Orca couldn't verify how to reach this workspace. Check the host connection and refresh.", action: { label: "Refresh", does: "refresh" }, detail };
    case "platform": return { title: "Not available here", body: "Changes and PR currently runs on macOS only." };
    case "git-missing": return { title: "Git not found", body: "Install Git, then refresh.", action: { label: "Refresh", does: "refresh" } };
    case "not-git": return { title: "Git couldn't read this workspace", body: "The workspace folder isn't the root of a Git worktree, or Git failed to open it.", action: { label: "Refresh", does: "refresh" }, detail };
    default: return { title: "Loading workspace", body: "Reading the focused workspace…" };
  }
}
// merged: the branch's PR is merged and its base now holds every commit, so nothing is listed as committed.
export function changesEmpty(filter = "all", base = "", branch = "", merged?: { base: string; number: number }): Empty {
  if (merged && filter !== "uncommitted") return { title: "Merged into " + merged.base, body: "Everything committed on " + (branch || "this branch") + " is in " + merged.base + " through #" + merged.number + ", and nothing is uncommitted." };
  if (filter === "uncommitted") return { title: "No uncommitted changes", body: "The working tree is clean. Edits, new files and deletions show up here." };
  if (!base) return { title: filter === "committed" ? "No branch base found" : "No changes", body: filter === "committed" ? "Couldn't find where " + (branch || "this branch") + " left main or master, so committed changes can't be listed." : "The working tree is clean, and the branch's base couldn't be found to list committed changes." };
  if (filter === "committed") return { title: "Nothing committed on this branch", body: "No commits since " + (branch || "this branch") + " left " + base + "." };
  return { title: "No changes", body: "The working tree is clean and nothing is committed since " + (branch || "this branch") + " left " + base + "." };
}
export function prEmpty(s: Snapshot): Empty | null {
  if (s.pr) return null;
  const c = s.changes, error = s.prError || "";
  if (!error) return { title: "Checking for a pull request", body: "Asking GitHub about this branch…" };
  if (/gh is not installed/i.test(error)) return { title: "GitHub CLI not installed", body: "Install gh and run gh auth login in a terminal to see pull request details." };
  if (/gh auth login|not logged in|authentication|HTTP 401/i.test(error)) return { title: "Not signed in to GitHub", body: "Run gh auth login in a terminal, then refresh.", action: { label: "Refresh", does: "refresh" } };
  if (/no git remotes|none of the git remotes|not a github|could not determine base repo/i.test(error)) return { title: "No GitHub remote", body: "This repository has no GitHub remote, so there's no pull request to show." };
  if (/no pull requests found/i.test(error)) {
    if (s.target?.address) return { icon: "pr", title: "No pull request", body: "GitHub has no pull request for this branch.", action: { label: "Link a pull request", does: "link-pr" } };
    // Like the stock PR tab: uncommitted work first, then publishing (done from the sync bar), then creating the PR.
    // Every no-PR state is titled "No pull request" with the PR icon, so the section reads as the PR area; the body
    // says exactly what's in the way, with counts, so it never reads as stale.
    const plural = (n: number, word: string) => n + " " + word + (n === 1 ? "" : "s");
    const create = { action: { label: "Create PR", does: "create-pr" as const }, auto: { label: "Auto create", does: "create-pr-auto" as const } };
    const base = (c?.base || "").replace(/^origin\//, "") || "the base branch";
    const dirty = new Set((c?.files || []).filter(f => f.group !== "Committed").map(f => f.path)).size;
    // Only a branch that isn't on GitHub blocks Create PR. Uncommitted files and unpushed commits are noted, since the
    // pull request won't include them, but don't block it.
    if (c && !c.upstream && !s.override) return { icon: "pr", title: "No pull request", body: "This branch isn't on GitHub yet. Publish it with the button above, then create the pull request." };
    if (c && c.ahead === 0 && !c.upstreamAhead && !dirty && !s.override) return { icon: "pr", title: "No pull request", body: "This branch has no commits that " + base + " doesn't have, so there's nothing to open a pull request for yet." };
    const unpushed = c?.upstreamAhead || 0;
    const left = [unpushed ? plural(unpushed, "unpushed commit") : "", dirty ? plural(dirty, "uncommitted file") : ""].filter(Boolean);
    if (left.length) return { icon: "pr", title: "No pull request", body: (c?.branch || "This branch") + " is on GitHub. " + left.join(" and ") + (left.length === 1 && (unpushed + dirty) === 1 ? " isn't" : " aren't") + " included until " + (unpushed && dirty ? "committed and pushed." : unpushed ? "pushed." : "committed and pushed."), ...create };
    return { icon: "pr", title: "No pull request", body: c?.ahead ? (c.branch || "This branch") + " is on GitHub with " + plural(c.ahead, "commit") + " ahead of " + base + ", ready for a pull request." : "There's no pull request for " + (c?.branch || "this branch") + " yet.", ...create };
  }
  if (/could not resolve|timed? ?out|network|connection|ENOTFOUND|ECONNRESET|HTTP 5\d\d/i.test(error)) return { title: "Couldn't reach GitHub", body: "Check your connection, then try again.", action: { label: "Try again", does: "refresh" } };
  return { title: "Pull request unavailable", body: "GitHub didn't return details for this branch.", action: { label: "Try again", does: "refresh" }, detail: error };
}

// Unified diff to display rows with old and new line numbers, like Orca's diff view. Git's file headers are
// dropped (the preview header already names the file); binary and "no newline" notices become note rows.
export type DiffRow = { kind: "hunk" | "add" | "del" | "ctx" | "note"; old?: number; new?: number; text: string };
export function parseDiff(text: string, untracked = false, limit = 4000): DiffRow[] {
  const lines = text.split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  if (untracked) return lines.slice(0, limit).map((line, i) => ({ kind: "add", new: i + 1, text: line }));
  const rows: DiffRow[] = [];
  let o = 0, n = 0, inHunk = false;
  for (const line of lines) {
    if (rows.length >= limit) break;
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line);
    if (hunk) { o = Number(hunk[1]); n = Number(hunk[2]); inHunk = true; rows.push({ kind: "hunk", text: line }); continue; }
    if (line.startsWith("diff --git ")) { inHunk = false; continue; }
    if (!inHunk) { if (/^(Binary files|GIT binary patch)/.test(line) || !/^(index |--- |\+\+\+ |new file mode|deleted file mode|old mode|new mode|similarity index|dissimilarity index|rename from|rename to|copy from|copy to)/.test(line)) rows.push({ kind: "note", text: line }); continue; }
    if (line.startsWith("\\")) rows.push({ kind: "note", text: line.slice(2) });
    else if (line.startsWith("+")) rows.push({ kind: "add", new: n++, text: line.slice(1) });
    else if (line.startsWith("-")) rows.push({ kind: "del", old: o++, text: line.slice(1) });
    else rows.push({ kind: "ctx", old: o++, new: n++, text: line.slice(1) });
  }
  return rows;
}

// Issue badges for the header. Linear keys come from the branch name (WEB-123 from "andypeters/web-123-ship-it"),
// the PR title, and linear.app issue URLs in the PR description. Each link comes from such a URL, else the configured
// Linear workspace, else none. GitHub issues are the ones the PR closes, plus #N references in the PR title.
export type IssueBadge = { kind: "linear" | "github"; label: string; url: string | null; hint: string };
export function linearKey(branch: string): string | null {
  for (const segment of branch.split("/")) {
    const m = /^([a-z][a-z0-9]{1,9})-(\d{1,6})(?:-|$)/i.exec(segment);
    if (m) return m[1].toUpperCase() + "-" + m[2];
  }
  return null;
}
// Linear keys written in text, such as "Fix login (WEB-123)". Upper case only, so words like "utf-8" don't match.
export function linearKeysIn(text: string): string[] {
  return [...new Set([...text.matchAll(/\b([A-Z][A-Z0-9]{1,9})-(\d{1,6})\b/g)].map(m => m[1] + "-" + m[2]))];
}
export function linearUrl(key: string, pr: PullRequest | undefined, linearWorkspace: string): string | null {
  const fromPr = (pr?.linearUrls || []).find(u => new RegExp("/issue/" + key + "(?:/|$)", "i").test(u));
  const slug = linearWorkspace.trim().replace(/^https?:\/\/linear\.app\//, "").replace(/\/.*$/, "");
  return fromPr || (/^[\w-]{1,60}$/.test(slug) ? "https://linear.app/" + slug + "/issue/" + key : null);
}
// The repository's github.com URL, from the PR's own URL.
export function repoFromPr(pr: PullRequest | undefined): string | null {
  const m = /^(https:\/\/github\.com\/[^/]+\/[^/]+)\/pull\/\d+/.exec(pr?.url || "");
  return m ? m[1] : null;
}
const GITHUB_ISSUE_PREFIXES = new Set(["issue", "issues", "gh", "fix", "fixes", "bug", "bugfix", "hotfix", "feat", "feature", "chore", "pr", "task"]);
export function issueBadges(branch: string, pr: PullRequest | undefined, linearWorkspace: string, repoUrl?: string): IssueBadge[] {
  const out: IssueBadge[] = [];
  const fromUrls = (pr?.linearUrls || []).map(u => /\/issue\/([A-Za-z][A-Za-z0-9]*-\d+)/.exec(u)?.[1].toUpperCase()).filter((k): k is string => Boolean(k));
  const branchKey = linearKey(branch);
  const number = branchKey ? Number(branchKey.split("-")[1]) : 0;
  const githubIssue = branchKey && !fromUrls.includes(branchKey) &&
    (GITHUB_ISSUE_PREFIXES.has(branchKey.split("-")[0].toLowerCase()) || pr?.issues?.some(i => i.number === number));
  const keys = [...new Set([githubIssue ? null : branchKey, ...linearKeysIn(pr?.title || ""), ...fromUrls].filter((k): k is string => Boolean(k)))].slice(0, 6);
  for (const key of keys) {
    const url = linearUrl(key, pr, linearWorkspace);
    out.push({ kind: "linear", label: key, url, hint: url ? "Open " + key + " in Linear" : "Set your Linear workspace in this plugin's settings to open " + key });
  }
  const issues = [...(pr?.issues || [])];
  const repo = repoFromPr(pr) || repoUrl ||
    /^(https:\/\/github\.com\/[^/]+\/[^/]+)\/issues\/\d+$/.exec(issues[0]?.url || "")?.[1];
  if (githubIssue && !issues.some(i => i.number === number)) {
    const url = repo ? repo + "/issues/" + number : null;
    out.push({ kind: "github", label: "#" + number, url, hint: url ? "Open #" + number + " on GitHub" : "Issue #" + number + " from the branch name" });
  }
  if (repo) for (const m of (pr?.title || "").matchAll(/(?:^|[\s(])#(\d{1,7})\b/g)) {
    const n = Number(m[1]);
    if (n !== pr?.number && !issues.some(i => i.number === n)) issues.push({ number: n, url: repo + "/issues/" + n });
  }
  for (const issue of issues.slice(0, 6)) out.push({ kind: "github", label: "#" + issue.number, url: issue.url, hint: "Open #" + issue.number + " on GitHub" });
  return out;
}

// Run time of a check, like the PR tab's "8m 50s" or "6s". Empty while it hasn't finished or the times are missing.
// A check time as epoch ms, or NaN. GitHub sends 0001-01-01T00:00:00Z for times it doesn't have (a pending commit
// status), which would read as "739949d ago"; anything before 2000 counts as missing.
export function checkTime(value?: string): number {
  const t = Date.parse(value || "");
  return Number.isFinite(t) && t >= 946684800000 ? t : NaN;
}
export function duration(start?: string, end?: string): string {
  const a = checkTime(start), b = checkTime(end);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return "";
  const s = Math.round((b - a) / 1000);
  return s < 60 ? s + "s" : s < 3600 ? Math.floor(s / 60) + "m " + (s % 60) + "s" : Math.floor(s / 3600) + "h " + Math.floor((s % 3600) / 60) + "m";
}
// Why GitHub won't merge an open PR right now, shown on the merge button like the PR tab's "Conflicts" and "Blocked".
export function mergeBlock(p: PullRequest): { label: string; reason: string } | null {
  if (p.mergeable === "CONFLICTING" || p.mergeStateStatus === "DIRTY") return { label: "Conflicts", reason: "Resolve the merge conflicts before merging" };
  if (p.mergeStateStatus === "BLOCKED") {
    // Name the cause when the required checks explain it; reviews or other rules otherwise.
    const req = (p.statusCheckRollup || []).filter(c => c.required);
    const names = (list: typeof req) => list.slice(0, 5).map(c => c.name || c.context || "Check").join(", ") + (list.length > 5 ? ", …" : "");
    const failing = req.filter(c => checkTone(checkState(c)) === "danger"), pending = req.filter(c => checkTone(checkState(c)) === "warning");
    if (failing.length) return { label: "Checks failing", reason: "Required checks must pass before merging: " + names(failing) };
    if (pending.length) return { label: "Waiting on checks", reason: "Required checks are still running: " + names(pending) };
    if (p.reviewDecision === "REVIEW_REQUIRED" || p.reviewDecision === "CHANGES_REQUESTED") return { label: "Needs review", reason: p.reviewDecision === "CHANGES_REQUESTED" ? "Changes were requested; a new approval is needed" : "An approving review is required before merging" };
    return { label: "Blocked", reason: "A branch rule blocks merging; open it on GitHub for details" };
  }
  if (p.mergeStateStatus === "BEHIND") return { label: "Behind base", reason: "The base branch requires this branch to be up to date first" };
  return null;
}
// GitHub would merge, but optional checks are failing or still running (mergeStateStatus UNSTABLE): the button stays
// enabled as "Merge anyway" and the confirmation names them.
export function mergeCaution(p: PullRequest): { label: string; reason: string } | null {
  if (p.mergeStateStatus !== "UNSTABLE") return null;
  const open = (p.statusCheckRollup || []).filter(c => !c.required && checkTone(checkState(c)) !== "success");
  const list = open.slice(0, 5).map(c => c.name || c.context || "Check").join(", ") + (open.length > 5 ? ", …" : "");
  return { label: "Merge anyway", reason: open.length ? "Not required, but not passing: " + list : "Some checks aren't passing; none are required" };
}
export const failingChecks = (p?: PullRequest) => (p?.statusCheckRollup || []).filter(c => checkTone(checkState(c)) === "danger");

// Conflict notices. Local: files a merge, rebase, cherry-pick or revert left conflicted in the worktree. Remote: the
// PR can't merge (GitHub's answer, trusted while the PR is open and known), or, with no open PR or an unknown answer,
// merging the branch base locally would conflict.
export type ConflictNotice = { title: string; body: string; files: string[]; action: "finish-conflicts" | "resolve-conflicts"; base?: string; behind?: number; baseTip?: string };
// GitHub still calls the PR conflicting, but this worktree has merged its base cleanly: pushing is what's left.
export function conflictsResolvedLocally(s: Snapshot): boolean {
  const c = s.changes, p = s.pr;
  if (!c || !p || p.state !== "OPEN" || !(p.mergeable === "CONFLICTING" || p.mergeStateStatus === "DIRTY")) return false;
  const prBase = p.baseRefName ? "origin/" + p.baseRefName : "";
  if (prBase && prBase !== c.base) return false;
  return !c.operation && !c.files.some(f => f.status === "Conflict") && c.behind === 0 && Array.isArray(c.conflicts) && c.conflicts.length === 0;
}
export function conflictNotices(s: Snapshot): { local: ConflictNotice | null; remote: ConflictNotice | null } {
  const c = s.changes, p = s.pr;
  let local: ConflictNotice | null = null, remote: ConflictNotice | null = null;
  const conflicted = [...new Set((c?.files || []).filter(f => f.status === "Conflict").map(f => f.path))];
  if (conflicted.length) {
    const op = c?.operation;
    const n = conflicted.length + " conflicted file" + (conflicted.length === 1 ? "" : "s");
    local = { title: op ? op.charAt(0).toUpperCase() + op.slice(1) + " stopped on conflicts" : "Conflicts in this worktree", body: "Resolve " + n + " to finish the " + (op || "merge") + ".", files: conflicted, action: "finish-conflicts" };
  }
  const base = c?.base || "", baseName = base.replace(/^origin\//, "");
  const prBase = p?.baseRefName ? "origin/" + p.baseRefName : "";
  // Local facts (conflicted files, commits behind, base commit) describe the branch base; drop them when the PR
  // targets a different branch.
  const sameBase = !prBase || prBase === base;
  const files = sameBase && c?.conflicts ? c.conflicts : [];
  const facts = sameBase ? { base: prBase || base, behind: c?.behind, baseTip: c?.baseTip } : { base: prBase };
  const open = p && p.state === "OPEN";
  // GitHub only sees what's pushed, so it keeps calling the PR conflicting after a local merge resolves it. When the
  // branch already contains the same base commit GitHub has, nothing is left to merge locally: the fix is to push
  // (the sync button then offers Push), not to resolve again.
  // The base only moves forward, so containing the local base tip (fetched by Merge) covers GitHub's base too, unless
  // the base moved again since; then the next push lets GitHub say so.
  const resolvedLocally = conflictsResolvedLocally(s);
  if (open && !resolvedLocally && (p.mergeable === "CONFLICTING" || p.mergeStateStatus === "DIRTY")) remote = { title: "Conflicts block this PR", body: "Resolve conflicts before checks and merge can complete.", files, action: "resolve-conflicts", ...facts };
  else if ((!open || !p.mergeable || p.mergeable === "UNKNOWN") && c?.conflicts?.length) remote = { title: "Conflicts with " + baseName, body: "Merging " + baseName + " into this branch will conflict.", files: c.conflicts, action: "resolve-conflicts", base, behind: c.behind, baseTip: c.baseTip };
  if (p && p.state !== "OPEN") remote = null;
  // While an operation is stopped on conflicts, finishing it is the fix; the predicted conflict would only repeat it.
  if (local) remote = null;
  return { local, remote };
}
// What the tab labels flag: failing checks or conflicts on Remote, and changes requested or unresolved threads on Reviews.
export function tabAttention(s: Snapshot): { local: Tone | null; remote: Tone | null; reviews: Tone | null } {
  const n = conflictNotices(s), p = s.pr;
  return {
    local: n.local ? "danger" : null,
    remote: n.remote || failingChecks(p).length ? "danger" : p && p.statusCheckRollup.some(c => checkTone(checkState(c)) === "warning") ? "warning" : null,
    reviews: p && (p.reviewDecision === "CHANGES_REQUESTED" || (p.threads || 0) > 0) ? "warning" : null
  };
}

// Commit graph rows, like Orca's Graph view. Each row has the commit's lane, the lanes passing from the row's top to
// its centre and from its centre to its bottom, lanes merging into the commit from above, lanes it branches out to
// below, and whether a second parent lies outside the list (drawn as a short stub). Lanes are capped at maxLanes.
export type GraphRow = { lane: number; above: number[]; below: number[]; mergesIn: number[]; branchesOut: number[]; stub: boolean; lanes: number };
export function graphRows(commits: { sha: string; parents: string[] }[], maxLanes = 5): GraphRow[] {
  const inList = new Set(commits.map(c => c.sha));
  const active: (string | null)[] = [];
  const free = (skip = -1) => { for (let i = 0; i < active.length; i++) if (active[i] === null && i !== skip) return i; return Math.min(active.length, maxLanes - 1); };
  const rows: GraphRow[] = [];
  for (const c of commits) {
    const above = active.map((v, i) => v !== null ? i : -1).filter(i => i >= 0);
    const mine = above.filter(i => active[i] === c.sha);
    const lane = mine.length ? mine[0] : free();
    const mergesIn = mine.slice(1);
    for (const i of mine) active[i] = null;
    while (active.length <= lane) active.push(null);
    active[lane] = c.parents[0] || null;
    const branchesOut: number[] = [];
    let stub = false;
    for (const p of c.parents.slice(1)) {
      if (!inList.has(p)) { stub = true; continue; }
      const existing = active.indexOf(p);
      if (existing >= 0) { branchesOut.push(existing); continue; }
      const j = free(lane);
      while (active.length <= j) active.push(null);
      active[j] = p; branchesOut.push(j);
    }
    while (active.length && active[active.length - 1] === null) active.pop();
    const below = active.map((v, i) => v !== null ? i : -1).filter(i => i >= 0);
    rows.push({ lane, above, below, mergesIn, branchesOut, stub, lanes: 0 });
  }
  const width = Math.max(1, ...rows.map(r => Math.max(r.lane, ...r.above, ...r.below) + 1));
  for (const r of rows) r.lanes = width;
  return rows;
}

// Whether an open PR is ready to merge, for the Remote tab dot and the header chip: danger for failing checks or
// conflicts, warning while checks run or GitHub blocks or wants the branch updated, success when GitHub reports it
// clean. Null for closed, merged or unknown states.
export function mergeReadiness(p?: PullRequest, resolvedLocally = false): Tone | null {
  if (!p || p.state !== "OPEN") return null;
  if (failingChecks(p).length || (!resolvedLocally && (p.mergeable === "CONFLICTING" || p.mergeStateStatus === "DIRTY"))) return "danger";
  if (resolvedLocally) return "warning";
  if (p.statusCheckRollup.some(c => checkTone(checkState(c)) === "warning") || p.mergeStateStatus === "BLOCKED" || p.mergeStateStatus === "BEHIND" || p.mergeStateStatus === "UNSTABLE") return "warning";
  if (!p.isDraft && (p.mergeStateStatus === "CLEAN" || p.mergeStateStatus === "HAS_HOOKS")) return "success";
  return null;
}
// What's in this worktree but not on GitHub: changed files not yet committed, and commits not yet pushed (to the
// branch's remote, or to any remote before it's published).
export function localGap(c?: Changes): { files: number; commits: number } {
  if (!c) return { files: 0, commits: 0 };
  const files = new Set(c.files.filter(f => f.group !== "Committed").map(f => f.path)).size;
  const commits = (c.upstream ? c.upstreamAhead : c.unpushed) || 0;
  return { files, commits };
}

// The numbered choices of an agent prompt at the end of its output ("❯ 1. Yes", "  2. No"), for answer buttons.
// Only the last block of consecutive numbered lines within the final 12 lines counts, and only 1-9.
export function promptChoices(lines: string[]): { key: string; label: string }[] {
  const tail = lines.slice(-12);
  let out: { key: string; label: string }[] = [];
  let run: { key: string; label: string }[] = [];
  for (const line of tail) {
    const m = /^\s*(?:[❯>›]\s*)?([1-9])[.)]\s+(.{1,80}?)\s*$/.exec(line);
    if (m && (run.length === 0 || Number(m[1]) === Number(run[run.length - 1].key) + 1)) run.push({ key: m[1], label: m[2] });
    else { if (run.length >= 2) out = run; run = m && m[1] === "1" ? [{ key: "1", label: m[2] }] : []; }
  }
  if (run.length >= 2) out = run;
  return out.length >= 2 && out[0].key === "1" ? out : [];
}
