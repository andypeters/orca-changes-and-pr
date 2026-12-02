import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { homedir } from "node:os";
import { gunzipSync, gzipSync } from "node:zlib";
import { run } from "./git";
import type { Changes, FileChange, Step, Target } from "./protocol";

export type Address = { environment: string; worktree: string };
type Worktree = {
  id: string; identity?: { key: string }; repoId: string; projectId?: string;
  hostId: string; path: string; displayName: string; address?: Address;
};
type Request = { kind: "changes" } | { kind: "pr"; override: string } |
  { kind: "patch"; file: FileChange } | { kind: "open"; file: FileChange } |
  { kind: "steps"; url: string } |
  { kind: "facts" } | { kind: "run"; bin: "git" | "gh"; args: string[]; timeout: number };
type Results = {
  changes: Changes;
  pr: Awaited<ReturnType<typeof import("./github").readPullRequest>>;
  patch: { text: string; truncated: boolean };
  open: true;
  steps: Step[];
  facts: import("./git").Facts;
  run: { code: number; stdout: string; stderr: string };
};

const cli = () => process.env.ORCA_CLI_COMMAND || (process.env.ORCA_DEV_REPO_ROOT ? "orca-dev" :
  process.platform === "linux" ? "orca-ide" : "orca");

async function orca<T>(environment: string | null, args: string[]) {
  const output = await run(cli(), [...(environment === null ? [] : ["--environment", environment]), ...args, "--json"], homedir(), { timeout: 12000, ...(environment === null ? { env: { ORCA_ENVIRONMENT: "", ORCA_PAIRING_CODE: "" } } : {}) });
  const reply = JSON.parse(output.stdout) as { ok: boolean; result: T; error?: { message?: string } };
  if (!reply.ok || output.code) throw new Error(reply.error?.message || "Orca could not reach the workspace");
  return reply.result;
}

export async function remoteTarget(id: string, host?: string, path?: string): Promise<Target | null> {
  const paired = host?.startsWith("runtime:") ? [host.slice(8)] : [];
  if (!host) {
    const { hosts } = await orca<{ hosts: { kind: string; id: string }[] }>(null, ["host", "list"]);
    paired.push(...hosts.filter(h => h.kind === "environment").map(h => h.id));
  }
  const environments = host?.startsWith("ssh:") ? ["local"] : paired;
  const selector = id.startsWith("identity:") ? id : "id:" + id;
  const candidates = await Promise.all(environments.map(async environment => {
    const result = await orca<{ worktree: Worktree }>(environment, ["worktree", "show", "--worktree", selector]).catch(() => null);
    const w = result?.worktree;
    const actualHost = environment === "local" ? w?.hostId : "runtime:" + environment;
    if (!w || !w.address?.worktree || w.address.environment !== environment ||
        (environment !== "local" && w.hostId !== "local") ||
        (id !== w.id && id !== "identity:" + w.identity?.key) ||
        (host && host !== actualHost) || (path && path !== w.path)) return null;
    return { id, name: w.displayName, projectId: w.projectId || w.repoId, hostId: actualHost!, path: w.path, address: w.address };
  }));
  const found = candidates.filter(t => t !== null);
  return found.length === 1 ? found[0] : null;
}

// Load the same Git and GitHub functions on the execution host using Node's built-in modules.
// A compressed, ASCII-only request and numbered output rows survive the terminal transport.
const moduleUrl = (source: string) => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
let sources: Promise<string[]> | undefined;
async function remoteProgram() {
  sources ??= Promise.all(["git.ts", "github.ts"].map(async name =>
    stripTypeScriptTypes(await readFile(new URL(name, import.meta.url), "utf8"))));
  const [git, github] = await sources;
  const gitUrl = moduleUrl(git);
  const ghUrl = moduleUrl(github.replace("from \"./git\"", "from " + JSON.stringify(gitUrl)));
  return `
    (async () => {
      const { realpath } = require("node:fs/promises");
      const { gzipSync } = require("node:zlib");
      const { root, request, marker } = input;
      let result;
      try {
        const git = await import(${JSON.stringify(gitUrl)});
        const path = await realpath(root);
        if ((await git.git(path, ["rev-parse", "--show-toplevel"])).trim() !== path)
          throw new Error("The workspace folder is not the root of a Git worktree");
        if (request.kind === "changes") result = await git.changes(path);
        if (request.kind === "open" || request.kind === "patch") {
          const files = (await git.changes(path)).files;
          const f = request.file;
          const file = files.find(x => x.path === f.path && x.group === f.group && x.status === f.status && x.oldPath === f.oldPath);
          if (!file) throw new Error("File changed; refresh and select it again");
          if (request.kind === "open") {
            if (file.status === "D") throw new Error("Deleted files cannot be opened");
            if (file.path.includes(String.fromCharCode(92))) throw new Error("Orca cannot open this file path");
            await git.safePath(path, file.path);
            result = true;
          } else result = await git.patch(path, file);
        }
        if (request.kind === "facts") result = await git.facts(path);
        // Write actions: only git and gh, run with the same environment as on this Mac (never prompts).
        if (request.kind === "run") {
          if (request.bin !== "git" && request.bin !== "gh") throw new Error("Only git and gh can run remotely");
          const r = await git.run(request.bin, request.args, path, { timeout: request.timeout, cap: 1048576 });
          result = { code: r.code, stdout: r.stdout.slice(-60000), stderr: r.stderr.slice(-60000) };
        }
        if (request.kind === "pr" || request.kind === "steps") {
          const gh = await import(${JSON.stringify(ghUrl)});
          result = request.kind === "steps" ? await gh.jobSteps(path, request.url) :
            await gh.readPullRequest(path, request.override);
        }
        result = { result };
      } catch (error) { result = { error: String(error.message || error).slice(0, 1500) }; }
      // Drop avatars to keep room for PR text in the bounded terminal output.
      const payload = gzipSync(JSON.stringify(result, (key, value) => key === "avatar" ? undefined : value)).toString("base64");
      if (payload.length > 240000) {
        console.log(marker + ":large");
        return;
      }
      for (let n = 0; n < payload.length; n += 512) console.log(marker + ":" + n + ":" + payload.slice(n, n + 512));
      console.log(marker + ":end");
    })().catch(() => process.exitCode = 1);
  `;
}

export async function readRemote<K extends Request["kind"]>(target: Target, request: Extract<Request, { kind: K }> & { kind: K }): Promise<Results[K]> {
  const address = target.address;
  if (!address) throw new Error("The remote workspace has no verified Orca address");
  const marker = "orca-sidebar-" + randomUUID();
  const input = JSON.stringify({ root: target.path, request, marker });
  const source = "const input = " + input + ";\n" + await remoteProgram();
  const encoded = gzipSync(source).toString("base64");
  // Only plugin-owned code and JSON literals are transported. Base64 uses no shell metacharacters.
  const bootstrap = `eval(require("node:zlib").gunzipSync(Buffer.from(process.argv[1],"base64")).toString())`;
  const { terminal } = await orca<{ terminal: { handle: string } }>(address.environment,
    ["terminal", "create", "--worktree", address.worktree, "--title", "Changes and PR read",
      "--command", "node -e '" + bootstrap + "' '" + encoded + "'"]);
  try {
    const deadline = Date.now() + ("timeout" in request ? Number(request.timeout) + 30000 : 45000);
    let cursor: number | null = 0;
    let payload = "";
    while (Date.now() < deadline) {
      const reply: { terminal: { tail: string[]; nextCursor: number | null; limited?: boolean } } = await orca(
        address.environment, ["terminal", "read", "--terminal", terminal.handle, "--limit", "1000",
          ...(cursor === null ? [] : ["--cursor", String(cursor)])]);
      const output = reply.terminal;
      for (const line of output.tail) {
        if (/(?:command not found: node|node: (?:command not found|not found))\s*$/.test(line)) {
          throw new Error("Node.js is required on the remote host");
        }
        if (!line.startsWith(marker + ":")) continue;
        const chunk = line.slice(marker.length + 1);
        if (chunk === "large") throw new Error("The remote response is too large to display");
        if (chunk === "end") {
          const reply = JSON.parse(gunzipSync(Buffer.from(payload, "base64"), { maxOutputLength: 4 * 1024 * 1024 }).toString()) as { result?: Results[K]; error?: string };
          if (reply.error || reply.result === undefined) throw new Error(reply.error || "The remote read returned no data");
          return reply.result;
        }
        const part = /^(\d+):([A-Za-z0-9+/=]+)$/.exec(chunk);
        if (!part || Number(part[1]) !== payload.length || payload.length + part[2].length > 240000) {
          throw new Error("Orca returned an incomplete remote read");
        }
        payload += part[2];
      }
      if (output.nextCursor === null) payload = "";
      cursor = output.nextCursor;
      if (!output.limited) await new Promise(resolve => setTimeout(resolve, 750));
    }
    throw new Error("Orca timed out reading the remote workspace");
  } finally {
    await orca(address.environment, ["terminal", "close", "--terminal", terminal.handle]).catch(() => undefined);
  }
}
