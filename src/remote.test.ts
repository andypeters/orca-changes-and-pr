import { assert, mountWorker, mockHost, test } from "orca/testing";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readRemote } from "./remote";
import * as worker from "./worker";
import type { Target } from "./protocol";

// A stand-in for the Orca CLI that runs terminal commands in a local shell, so the real remote program runs end to end.
const CLI = `#!/usr/bin/env node
const fs = require("node:fs"), { spawn } = require("node:child_process");
const dir = __dirname, a = process.argv.slice(2), arg = n => a[a.indexOf(n) + 1];
fs.appendFileSync(dir + "/calls", JSON.stringify(a) + "\\n");
const reply = result => console.log(JSON.stringify({ ok: true, result }));
const has = (...w) => w.every(x => a.includes(x));
if (has("terminal", "create")) {
  if (fs.existsSync(dir + "/no-floating") && arg("--worktree") === "id:global-floating-terminal") {
    console.log(JSON.stringify({ ok: false, error: { code: "selector_not_found", message: "selector_not_found" } }));
    process.exit(1);
  }
  const out = fs.openSync(dir + "/out", "w");
  const child = spawn("sh", ["-c", arg("--command")], { detached: true, stdio: ["ignore", out, out] });
  child.unref();
  reply({ terminal: { handle: String(child.pid) } });
} else if (has("terminal", "read")) {
  const lines = fs.readFileSync(dir + "/out", "utf8").split("\\n").slice(0, -1), from = Number(arg("--cursor"));
  reply({ terminal: { status: "running", tail: lines.slice(from), nextCursor: lines.length } });
} else if (has("terminal", "close")) {
  // The shell became Node (exec), so its own pid is the one to stop.
  process.kill(Number(arg("--terminal")));
  reply({});
} else if (has("worktree", "show")) reply({ worktree: JSON.parse(fs.readFileSync(dir + "/worktree", "utf8")) });
else if (has("worktree", "rm")) reply({ removed: true });
`;

async function fixture(body: (f: { dir: string; repo: string; head: string; target: Target; calls: () => string[][]; pr: (p: object) => void }) => Promise<void>) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "changes-and-pr-test-"))), repo = join(dir, "it's a repo");
  const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
  const saved = { cli: process.env.ORCA_CLI_COMMAND, path: process.env.PATH };
  try {
    git("init", "-q", "-b", "topic", repo);
    git("-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "one");
    const write = (name: string, text: string) => { writeFileSync(join(dir, name), text); chmodSync(join(dir, name), 0o755); };
    write("orca", CLI);
    write("gh", "#!/bin/sh\ncat \"" + dir + "/pr\"\n");
    process.env.ORCA_CLI_COMMAND = join(dir, "orca");
    process.env.PATH = dir + ":" + saved.path;
    const address = { environment: "paired", worktree: "identity:wt" };
    write("worktree", JSON.stringify({ id: "wt", repoId: "p", hostId: "local", path: repo, displayName: "Topic", address }));
    await body({
      dir, repo, head: git("-C", repo, "rev-parse", "HEAD"),
      target: { id: "wt", name: "Topic", projectId: "p", hostId: "runtime:paired", path: repo, address },
      calls: () => existsSync(join(dir, "calls")) ? readFileSync(join(dir, "calls"), "utf8").trim().split("\n").map(l => JSON.parse(l)) : [],
      pr: p => write("pr", JSON.stringify(p))
    });
  } finally {
    if (saved.cli === undefined) delete process.env.ORCA_CLI_COMMAND; else process.env.ORCA_CLI_COMMAND = saved.cli;
    process.env.PATH = saved.path;
    rmSync(dir, { recursive: true, force: true });
  }
}
const createdIn = (calls: string[][]) => calls.filter(c => c.includes("create")).map(c => c[c.indexOf("--worktree") + 1]);

test("paired hosts run helpers in the floating workspace and close them", () => fixture(async ({ target, head, calls }) => {
  const facts = await readRemote(target, { kind: "facts" });
  assert.equal(facts.head, head); assert.equal(facts.branch, "topic");
  assert.deepEqual(createdIn(calls()), ["id:global-floating-terminal"]);
  assert.equal(calls().filter(c => c.includes("close")).length, 1);
}));
test("SSH worktrees, and hosts without a floating workspace, use the worktree", () => fixture(async ({ dir, target, calls }) => {
  await readRemote({ ...target, hostId: "ssh:box", address: { environment: "local", worktree: "identity:wt" } }, { kind: "facts" });
  assert.deepEqual(createdIn(calls()), ["identity:wt"]);
  writeFileSync(join(dir, "no-floating"), "");
  await readRemote(target, { kind: "facts" });
  assert.deepEqual(createdIn(calls()), ["identity:wt", "id:global-floating-terminal", "identity:wt"]);
}));
test("a remote workspace is deleted on its own host, only once merged, clean and fully in the PR", () => fixture(async ({ repo, target, head, calls, pr }) => {
  const w = await mountWorker(worker, { host: mockHost({ results: {
    "workspace.readContext": { workspaceId: "wt", branch: "topic", displayName: "Topic", terminals: [] },
    "workspace.list": { workspaces: [{ id: "wt", kind: "worktree", name: "Topic", projectId: "p", path: repo, branch: "topic", hostId: "runtime:paired" }], truncated: false }
  } }) });
  const remove = () => w.request("deleteWorkspace", { target, pr: 7 });
  const removals = () => calls().filter(c => c.includes("rm"));
  try {
    pr({ number: 7, state: "OPEN", headRefOid: head });
    await assert.rejects(remove, /isn't merged/);
    pr({ number: 7, state: "MERGED", headRefOid: "0".repeat(40) });
    await assert.rejects(remove, /commits that aren't in #7/);
    pr({ number: 7, state: "MERGED", headRefOid: head });
    writeFileSync(join(repo, "new.txt"), "x");
    await assert.rejects(remove, /uncommitted changes/);
    assert.equal(removals().length, 0);
    rmSync(join(repo, "new.txt"));
    assert.deepEqual(await remove(), { removed: true });
    assert.deepEqual(removals(), [["worktree", "rm", "--environment", "paired", "--worktree", "identity:wt", "--delete-branch", "--run-hooks", "--json"]]);
  } finally { await w.deactivate(); }
}));
