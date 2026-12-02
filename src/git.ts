import { execFile } from "node:child_process";
import { realpath, open, mkdtemp, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, relative, isAbsolute, join } from "node:path";
import type { FileChange, Changes, Operation, Commit } from "./protocol";

// Runs a subprocess and resolves with its exit code, so callers can treat a non-zero exit as an answer (merge-tree).
export function run(bin: string, args: string[], cwd: string, options: { cap?: number; env?: Record<string, string>; timeout?: number } = {}): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { cwd, timeout: options.timeout || 15000, maxBuffer: options.cap || 2097152, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0", GH_PROMPT_DISABLED: "1", GIT_LITERAL_PATHSPECS: "1", ...options.env } }, (error, stdout, stderr) => {
      if (error && typeof error.code !== "number") reject(new Error(error.code === "ENOENT" ? bin + " is not installed" : String(stderr || error.message).slice(0, 1500)));
      else resolve({ code: error ? Number(error.code) : 0, stdout: String(stdout), stderr: String(stderr) });
    });
  });
}
export async function command(bin: string, args: string[], cwd: string, cap = 2097152): Promise<string> {
  const result = await run(bin, args, cwd, { cap });
  if (result.code !== 0) throw new Error(String(result.stderr || bin + " exited with " + result.code).slice(0, 1500));
  return result.stdout;
}
export const git = (cwd: string, args: string[], cap?: number) => command("git", ["-c", "core.fsmonitor=false", ...args], cwd, cap);

// The current branch's tracking setup. A worktree made from an existing branch can have a renamed local branch
// (feat/x-2) tracking the original remote branch (origin/feat/x); `remoteBranch` is the name on the remote.
export async function tracking(cwd: string): Promise<{ branch: string; remote: string; remoteBranch: string } | null> {
  const branch = (await git(cwd, ["branch", "--show-current"]).catch(() => "")).trim();
  if (!branch) return null;
  const read = (k: string) => git(cwd, ["config", "--get", "branch." + branch + "." + k]).then(v => v.trim(), () => "");
  const [remote, merge] = await Promise.all([read("remote"), read("merge")]);
  if (!remote || remote === "." || !merge.startsWith("refs/heads/")) return null;
  return { branch, remote, remoteBranch: merge.slice("refs/heads/".length) };
}
// The branch name to ask GitHub about: the remote branch when it differs from the local name, else "" (gh's default).
export async function prBranch(cwd: string): Promise<string> {
  const t = await tracking(cwd).catch(() => null);
  return t && t.remoteBranch !== t.branch ? t.remoteBranch : "";
}

// What the write actions check before they run, read together so a remote host answers in one round trip.
// dirty: tracked changes only (what blocks a merge or rebase); dirtyAll: untracked files count too.
export type Facts = { branch: string; upstream: string; tracking: Awaited<ReturnType<typeof tracking>>; operation?: Operation; dirty: boolean; dirtyAll: boolean; head: string };
export async function facts(cwd: string): Promise<Facts> {
  const [branch, upstream, track, op, dirty, dirtyAll, head] = await Promise.all([
    git(cwd, ["branch", "--show-current"]).then(s => s.trim()),
    git(cwd, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"]).then(s => s.trim(), () => ""),
    tracking(cwd).catch(() => null),
    operation(cwd).catch(() => undefined),
    git(cwd, ["status", "--porcelain", "--untracked-files=no"]).then(s => !!s.trim()),
    git(cwd, ["status", "--porcelain", "--untracked-files=normal"]).then(s => !!s.trim()),
    git(cwd, ["rev-parse", "HEAD"]).then(s => s.trim(), () => "")
  ]);
  return { branch, upstream, tracking: track, ...(op ? { operation: op } : {}), dirty, dirtyAll, head };
}

// Files that would conflict if `base` were merged into HEAD, from git merge-tree (Git 2.38+). merge-tree writes the
// merged tree's objects, so they go to a throwaway object directory with the repository's objects as an alternate;
// the repository itself is never written to. Cached by both commits, since the answer can't change until one moves.
const conflictCache = new Map<string, string[]>();
export function parseMergeTree(code: number, stdout: string): string[] {
  if (code === 0) return [];
  if (code !== 1) throw new Error("git merge-tree exited with " + code);
  // -z --name-only --no-messages: the tree id, then each conflicted path, NUL-terminated.
  return [...new Set(stdout.split("\0").slice(1).filter(Boolean))];
}
export async function baseConflicts(cwd: string, head: string, baseTip: string): Promise<string[]> {
  const k = head + ":" + baseTip;
  const hit = conflictCache.get(k);
  if (hit) return hit;
  const objects = (await git(cwd, ["rev-parse", "--path-format=absolute", "--git-path", "objects"])).trim();
  const scratch = await mkdtemp(join(tmpdir(), "changes-and-pr-merge-"));
  try {
    const result = await run("git", ["-c", "core.fsmonitor=false", "merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", head, baseTip], cwd, { env: { GIT_OBJECT_DIRECTORY: scratch, GIT_ALTERNATE_OBJECT_DIRECTORIES: objects } });
    if (result.code > 1 && /unknown option|usage: git merge-tree/i.test(result.stderr)) throw new Error("Conflict checks need Git 2.38 or newer");
    const files = parseMergeTree(result.code, result.stdout).slice(0, 50);
    if (conflictCache.size > 50) conflictCache.clear();
    conflictCache.set(k, files);
    return files;
  } finally { await rm(scratch, { recursive: true, force: true }); }
}
// What left conflict markers in the worktree: a merge, rebase, cherry-pick or revert in progress.
export async function operation(cwd: string): Promise<Operation | undefined> {
  const names: [string, Operation][] = [["rebase-merge", "rebase"], ["rebase-apply", "rebase"], ["MERGE_HEAD", "merge"], ["CHERRY_PICK_HEAD", "cherry-pick"], ["REVERT_HEAD", "revert"]];
  const paths = (await git(cwd, ["rev-parse", "--path-format=absolute", ...names.flatMap(([n]) => ["--git-path", n])])).trim().split("\n");
  for (let i = 0; i < names.length; i++) if (paths[i] && await access(paths[i]).then(() => true, () => false)) return names[i][1];
  return undefined;
}

export function parseStatus(text: string): FileChange[] {
  const parts = text.split("\0");
  const files: FileChange[] = [];
  for (let i = 0; i < parts.length; i++) {
    const row = parts[i];
    if (!row) continue;
    const xy = row.slice(0, 2), path = row.slice(3);
    const oldPath = /[RC]/.test(xy) ? parts[++i] : undefined;
    if (xy === "??") files.push({ group: "Untracked", path, status: "?" });
    else if (xy.includes("U") || ["AA", "DD"].includes(xy)) files.push({ group: "Unstaged", path, status: "Conflict" });
    else for (const [index, group] of [[0, "Staged"], [1, "Unstaged"]] as const) {
      if (xy[index] !== " ") files.push({ group, path, status: xy[index], ...(oldPath ? { oldPath } : {}) });
    }
  }
  return files;
}
function stats(text: string) {
  const result = new Map<string, [string, string]>();
  const rows = text.split("\0");
  for (let i = 0; i < rows.length; i++) {
    const match = /^(\d+|-)\t(\d+|-)\t(.*)$/s.exec(rows[i]);
    if (!match) continue;
    let path = match[3];
    if (!path) { i++; path = rows[++i]; }
    result.set(path, [match[1], match[2]]);
  }
  return result;
}
// Name-status output of `git diff -z -M base HEAD`: "M\0path\0", "R100\0old\0new\0".
export function parseNameStatus(text: string): FileChange[] {
  const parts = text.split("\0");
  const files: FileChange[] = [];
  for (let i = 0; i < parts.length; i++) {
    const code = parts[i];
    if (!code) continue;
    const status = code[0];
    if (status === "R" || status === "C") { const oldPath = parts[++i], path = parts[++i]; if (path) files.push({ group: "Committed", path, oldPath, status }); }
    else { const path = parts[++i]; if (path) files.push({ group: "Committed", path, status }); }
  }
  return files;
}
// The point this branch left the repository's default branch. Tries origin/HEAD, then the usual names.
export async function branchBase(cwd: string): Promise<{ sha: string; name: string } | null> {
  const remoteHead = (await git(cwd, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]).catch(() => "")).trim();
  for (const name of [remoteHead, "origin/main", "origin/master", "main", "master"].filter(Boolean)) {
    const sha = (await git(cwd, ["merge-base", name, "HEAD"]).catch(() => "")).trim();
    if (sha) return { sha, name };
  }
  return null;
}
async function committed(cwd: string) {
  const base = await branchBase(cwd);
  if (!base) return { base: null, files: [] as FileChange[] };
  const [names, numbers] = await Promise.all([
    git(cwd, ["diff", "--name-status", "-z", "-M", "--no-ext-diff", base.sha, "HEAD"]),
    git(cwd, ["diff", "--numstat", "-z", "-M", "--no-ext-diff", "--no-textconv", base.sha, "HEAD"])
  ]);
  const files = parseNameStatus(names), n = stats(numbers);
  for (const f of files) { const v = n.get(f.path); if (v) [f.added, f.deleted] = v; }
  return { base, files };
}
export async function changes(cwd: string): Promise<Changes> {
  const [status, staged, unstaged, branch, head, upstream] = await Promise.all([
    git(cwd, ["status", "--porcelain=v1", "-z", "-uall"]),
    git(cwd, ["diff", "--cached", "--numstat", "-z", "--no-ext-diff", "--no-textconv"]),
    git(cwd, ["diff", "--numstat", "-z", "--no-ext-diff", "--no-textconv"]),
    git(cwd, ["branch", "--show-current"]),
    git(cwd, ["rev-parse", "HEAD"]).catch(() => ""),
    git(cwd, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"]).catch(() => "")
  ]);
  const branchWork = await committed(cwd);
  const files = parseStatus(status), a = stats(staged), b = stats(unstaged);
  for (const f of files) {
    const n = (f.group === "Staged" ? a : b).get(f.path);
    if (n) [f.added, f.deleted] = n;
  }
  await Promise.all(files.slice(0, 200).filter(f => f.group === "Untracked").map(async f => {
    const lines = await countLines(cwd, f.path).catch(() => undefined);
    if (lines !== undefined) { f.added = String(lines); f.deleted = "0"; }
  }));
  // Commits on the branch since its base (ahead) and on the base since the branch left it (behind), like the stock header.
  let ahead: number | undefined, behind: number | undefined;
  if (branchWork.base) {
    const counts = (await git(cwd, ["rev-list", "--left-right", "--count", branchWork.base.name + "...HEAD"]).catch(() => "")).trim().split(/\s+/);
    if (counts.length === 2) { behind = Number(counts[0]); ahead = Number(counts[1]); }
  }
  // Against the branch's own remote, so the panel can tell Push from Pull.
  let upstreamAhead: number | undefined, upstreamBehind: number | undefined;
  if (upstream.trim()) {
    const counts = (await git(cwd, ["rev-list", "--left-right", "--count", "@{upstream}...HEAD"]).catch(() => "")).trim().split(/\s+/);
    if (counts.length === 2) { upstreamBehind = Number(counts[0]); upstreamAhead = Number(counts[1]); }
  }
  // Without an upstream, "to push" means commits that aren't on any remote yet, as the stock tab shows.
  let unpushed: number | undefined;
  if (!upstream.trim()) {
    const n = Number((await git(cwd, ["rev-list", "--count", "HEAD", "--not", "--remotes"]).catch(() => "")).trim());
    if (Number.isFinite(n)) unpushed = n;
  }
  // Conflicts: files left conflicted by an operation in progress, and files that would conflict with the base.
  const op = files.some(f => f.status === "Conflict") ? await operation(cwd).catch(() => undefined) : undefined;
  let baseTip = "", conflicts: string[] | undefined, conflictError: string | undefined;
  if (branchWork.base) {
    baseTip = (await git(cwd, ["rev-parse", "--verify", "--quiet", branchWork.base.name + "^{commit}"]).catch(() => "")).trim();
    if (behind && baseTip && head.trim()) {
      try { conflicts = await baseConflicts(cwd, head.trim(), baseTip); }
      catch (error) { conflictError = error instanceof Error ? error.message : String(error); }
    } else if (baseTip) conflicts = [];
  }
  // Commits since the base (or the latest 30 without one), and the upstream's, as of the last fetch (no fetching here).
  const range = (tip: string) => branchWork.base ? [branchWork.base.sha + ".." + tip] : ["-n", "30", tip];
  const [commits, remoteCommits, notPushed, notPulled, origin] = await Promise.all([
    head.trim() ? commitLog(cwd, range("HEAD")).catch(() => undefined) : Promise.resolve(undefined),
    upstream.trim() ? commitLog(cwd, range("@{upstream}")).catch(() => undefined) : Promise.resolve(undefined),
    upstream.trim() ? git(cwd, ["rev-list", "-n", "200", "@{upstream}..HEAD"]).then(v => new Set(v.split("\n").filter(Boolean)), () => null) : Promise.resolve(null),
    upstream.trim() ? git(cwd, ["rev-list", "-n", "200", "HEAD..@{upstream}"]).then(v => new Set(v.split("\n").filter(Boolean)), () => null) : Promise.resolve(null),
    git(cwd, ["remote", "get-url", "origin"]).then(v => v.trim(), () => "")]);
  if (commits) for (const c of commits) c.pushed = notPushed ? !notPushed.has(c.sha) : false;
  if (remoteCommits && notPulled) for (const c of remoteCommits) if (notPulled.has(c.sha)) c.incoming = true;
  const gh = /github\.com[:/]([A-Za-z0-9-]{1,39})\/([\w.-]{1,100}?)(?:\.git)?$/.exec(origin);
  const shown = [...files.slice(0, 200), ...branchWork.files.slice(0, 200)];
  return { commits, remoteCommits, repoUrl: gh ? "https://github.com/" + gh[1] + "/" + gh[2] : undefined, branch: branch.trim() || "Detached HEAD", head: head.trim(), upstream: upstream.trim(), base: branchWork.base?.name || "", baseTip, ahead, behind, upstreamAhead, upstreamBehind, unpushed, operation: op, conflicts, conflictError, files: shown, partial: files.length > 200 || branchWork.files.length > 200, at: Date.now() };
}
// git log in topological order, newest first, with parents for the graph: at most 50 commits.
export function parseLog(text: string): Commit[] {
  return text.split("\x1e").map(r => r.replace(/^\n/, "")).filter(Boolean).map(r => {
    const [sha, parents, subject, author, at] = r.split("\x1f");
    return { sha, parents: (parents || "").split(" ").filter(Boolean), subject: (subject || "").slice(0, 300), author: (author || "").slice(0, 100), at: Number(at) * 1000 || 0 };
  }).filter(c => /^[0-9a-f]{40,64}$/.test(c.sha));
}
async function commitLog(cwd: string, range: string[]): Promise<Commit[]> {
  return parseLog(await git(cwd, ["log", "--topo-order", "-n", "50", "--format=%H%x1f%P%x1f%s%x1f%an%x1f%ct%x1e", ...range, "--"]));
}
// Line count for an untracked file, matching what `git add -N` would report. Skips binaries and files over 1 MiB.
async function countLines(root: string, path: string): Promise<number | undefined> {
  const handle = await open(await safePath(root, path), "r");
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > 1048576) return undefined;
    const buffer = Buffer.alloc(info.size);
    const { bytesRead } = await handle.read(buffer, 0, info.size, 0);
    const bytes = buffer.subarray(0, bytesRead);
    if (bytes.includes(0)) return undefined;
    let lines = 0;
    for (const byte of bytes) if (byte === 10) lines++;
    return bytes.length && bytes[bytes.length - 1] !== 10 ? lines + 1 : lines;
  } finally { await handle.close(); }
}
export async function safePath(root: string, path: string): Promise<string> {
  if (!path || isAbsolute(path)) throw new Error("Invalid file path");
  const full = resolve(root, path), rel = relative(root, full);
  if (rel.startsWith("..") || isAbsolute(rel)) throw new Error("File is outside this worktree");
  const actual = await realpath(full);
  if (actual !== full) throw new Error("Symbolic-link paths are not supported");
  return full;
}
export async function patch(root: string, file: FileChange) {
  let text: string;
  if (file.group === "Untracked") {
    const full = await safePath(root, file.path);
    const handle = await open(full, "r");
    try {
      if (!(await handle.stat()).isFile()) throw new Error("Preview supports regular files only");
      const buffer = Buffer.alloc(65537);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      if (buffer.subarray(0, bytesRead).includes(0)) return { text: "Binary file — no text preview.", truncated: false };
      text = buffer.subarray(0, bytesRead).toString("utf8");
    } finally { await handle.close(); }
  } else {
    const range = file.group === "Committed" ? await branchBase(root).then(b => { if (!b) throw new Error("The branch's base could not be found"); return [b.sha, "HEAD"]; }) : file.group === "Staged" ? ["--cached"] : [];
    text = await git(root, ["diff", ...range, ...(file.group === "Committed" ? ["-M"] : []), "--no-ext-diff", "--no-textconv", "--no-color", "--", ...(file.oldPath ? [file.oldPath] : []), file.path], 8388608);
  }
  const bytes = Buffer.from(text);
  return { text: bytes.subarray(0, 65536).toString("utf8") || "No text patch available.", truncated: bytes.length > 65536 };
}
