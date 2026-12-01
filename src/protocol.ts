export type FileChange = { group: string; path: string; oldPath?: string; status: string; added?: string; deleted?: string };
export type Target = { id: string; projectId: string; hostId: string; path: string; name: string; address?: { environment: string; worktree: string } };
// files: uncommitted entries (Staged, Unstaged, Untracked) then Committed entries since `base` (empty when none was found).
// conflicts: files that would conflict if `base` were merged into HEAD (undefined when not checked); operation: what
// left conflicted files in the worktree, when any are.
export type Operation = "merge" | "rebase" | "cherry-pick" | "revert";
// A commit for the Commits lists. pushed: on the upstream (Local list); incoming: on the upstream but not local
// (Remote list, not pulled yet).
export type Commit = { sha: string; parents: string[]; subject: string; author: string; at: number; pushed?: boolean; incoming?: boolean };
// commits: the branch's commits since its base, newest first (at most 50); remoteCommits: the same for the upstream
// as of the last fetch; repoUrl: the github.com repository, for commit links.
export type Changes = { commits?: Commit[]; remoteCommits?: Commit[]; repoUrl?: string; branch: string; head: string; upstream: string; base: string; baseTip?: string; operation?: Operation; conflicts?: string[]; conflictError?: string; ahead?: number; behind?: number; upstreamAhead?: number; upstreamBehind?: number; unpushed?: number; files: FileChange[]; partial: boolean; at: number };
// required: the base branch requires this check to pass before merging (GitHub's isRequired for this PR).
export type Check = { required?: boolean; name?: string; context?: string; state?: string; status?: string; conclusion?: string; workflowName?: string; startedAt?: string; completedAt?: string; detailsUrl?: string; targetUrl?: string };
// A conversation comment or a review with a body, for Remote's Comments section. bot: GitHub reports a Bot author.
// avatar: the author's GitHub profile image as a data URL (the panel can't load remote images).
export type Comment = { author: string; avatar?: string; bot: boolean; body: string; at: string; url: string; review?: string };
export type Review = { login: string; state: string; submittedAt?: string };
export type Step = { number: number; name: string; status: string; conclusion: string };
export type PullRequest = { number: number; title: string; description?: string; state: string; isDraft: boolean; url: string; headRefOid: string; baseRefName?: string; baseRefOid?: string; mergeable?: string; mergeStateStatus?: string; updatedAt?: string; reviewDecision: string; statusCheckRollup: Check[]; reviews?: Review[]; comments?: number; commentList?: Comment[]; threads?: number; threadError?: string; requiredKnown?: boolean; issues?: { number: number; url: string }[]; linearUrls?: string[]; at: number };
// Why no workspace could be read. The panel turns each into an empty view.
export type TargetProblem = "no-workspace" | "unresolved" | "folder" | "remote" | "platform" | "git-missing" | "not-git";
// runs: with no PR, the GitHub Actions runs for the branch's newest pushed commit (runsSha), shaped like PR checks.
export type Snapshot = { target: Target | null; error?: string; problem?: TargetProblem; changes?: Changes; gitError?: string; pr?: PullRequest; prError?: string; override?: string; runs?: Check[]; runsSha?: string; runsBranch?: string; runsError?: string };
// PR actions run by opening the agent chosen in the plugin's settings with a fixed prompt. Merge is not one of them.
// Merge runs gh pr merge directly when the person confirms; it is never handed to an agent.
export type MergeMethod = "merge" | "squash" | "rebase";
// fix-checks, resolve-conflicts, finish-conflicts and address-reviews build their prompt from the worker's own last
// snapshot (failing checks, conflicted files, thread count), never from text the panel sends.
export type AgentAction = "publish" | "create-pr" | "push" | "pull" | "fix-checks" | "resolve-conflicts" | "finish-conflicts" | "address-reviews" | "commit-all";
// label: what the footer calls the session ("Merge and resolve origin/main"); display only, never part of the prompt.
// background: start the agent without bringing its tab forward; the footer shows it instead.
// Agent routing, set in the panel's Agents view: an agent and model per group of actions. model "" is the agent's default.
export type RouteGroup = "commit" | "pr" | "resolve" | "checks" | "reviews";
export type Route = { agent: string; model: string };
export type Routes = Record<RouteGroup, Route>;
export type ModelChoice = { id: string; label: string };
// defaultLabel: the model the agent uses when none is passed, read from its own config ("" when unknown).
export type AgentChoice = { id: string; label: string; defaultLabel: string; models: ModelChoice[] };
export type AgentRequest = { target: Target; action: AgentAction; label?: string; background?: boolean; pr?: number; title?: string; body?: string; base?: string; draft?: boolean };
// Agent sessions this panel started, for the footer. state comes from Orca's agent status; "closed" means the terminal
// is gone. lines: the newest terminal output of the session the footer has open.
// Git runs (Push, Pull, Publish run directly by the worker) are listed too, with agent "git", an id starting "git:",
// a final state of done or failed, and their output kept with them.
export type SessionState = "working" | "blocked" | "waiting" | "done" | "idle" | "closed" | "failed";
export type Session = { terminalId: string; agent: string; label: string; startedAt: number; state: SessionState; stateStartedAt?: number; model?: string };
// A worktree's pull request as gh pr list reports it: enough to draw the PR chip and the card's first line before
// the full gh pr view lands.
export type PrHint = { number: number; title: string; state: string; isDraft: boolean };
export type SyncKind = "push" | "pull" | "publish" | "merge" | "rebase" | "abort";
declare module "orca" {
  interface PluginRequests {
    "snapshot": { input: { pr: boolean; force?: boolean }; output: Snapshot };
    "patch": { input: { target: Target; file: FileChange }; output: { text: string; truncated: boolean } };
    "open": { input: { target: Target; file: FileChange }; output: { opened: true } };
    "configure": { input: { target: Target; url: string }; output: { ok: true } };
    "launchAgent": { input: AgentRequest; output: { agent: string; terminalId: string; focused: boolean } };
    "activity": { input: { workspaceId?: string; read?: string }; output: { workspaceId: string | null; sessions: Session[]; lines?: string[] } };
    "dismissSession": { input: { workspaceId?: string; terminalId?: string; terminalIds?: string[] }; output: { ok: true } };
    "createPr": { input: { target: Target; title: string; body: string; base: string; draft: boolean }; output: { ok: boolean; summary: string; url?: string } };
    "prIndex": { input: Record<string, never>; output: { prs: Record<string, PrHint> } };
    "sync": { input: { target: Target; action: SyncKind }; output: { ok: boolean; summary: string } };
    "routes": { input: Record<string, never>; output: { groups: { id: RouteGroup; label: string; detail: string }[]; routes: Routes; agents: AgentChoice[] } };
    "setRoute": { input: { group: RouteGroup; route: Route | null }; output: { routes: Routes } };
    "deleteWorkspace": { input: { target: Target; pr: number }; output: { removed: true } };
    "replySession": { input: { workspaceId?: string; terminalId: string; text: string; enter: boolean }; output: { accepted: boolean } };
    "markReady": { input: { target: Target; pr: number }; output: { ok: boolean; summary: string } };
    "editPr": { input: { target: Target; pr: number; title?: string; body?: string }; output: { ok: boolean; summary: string } };
    "closePr": { input: { target: Target; pr: number }; output: { ok: boolean; summary: string } };
    "showTerminal": { input: { terminalId: string }; output: { focused: boolean } };
    "projectIcon": { input: { target: Target }; output: { dataUrl: string | null } };
    "autoName": { input: { target: Target }; output: { name: string } };
    "rename": { input: { target: Target; name: string }; output: { name: string } };
    "steps": { input: { target: Target; url: string }; output: { steps: Step[] } };
    "merge": { input: { target: Target; url: string; number: number; method: MergeMethod; headRefOid: string }; output: { merged: true } };
  }
}
