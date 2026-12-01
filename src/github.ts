import { command, prBranch, tracking } from "./git";
import type { PullRequest, Check, Step, Comment } from "./protocol";

type Page = { errors?: unknown[]; data?: { repository?: { pullRequest?: { comments?: { totalCount: number }; reviewThreads: { nodes: { id: string; isResolved: boolean }[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } } } };
export async function countThreads(load: (cursor: string | null) => Promise<Page>): Promise<number> {
  const seen = new Map<string, boolean>();
  const cursors = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < 10; page++) {
    const result = await load(cursor);
    const connection = result.data?.repository?.pullRequest?.reviewThreads;
    if (result.errors?.length || !connection) throw new Error("Review threads unavailable");
    for (const node of connection.nodes) seen.set(node.id, node.isResolved);
    if (!connection.pageInfo.hasNextPage) return [...seen.values()].filter(v => !v).length;
    cursor = connection.pageInfo.endCursor;
    if (!cursor || cursors.has(cursor)) throw new Error("Review thread pagination incomplete");
    cursors.add(cursor);
  }
  throw new Error("Review thread pagination budget reached");
}
type RequiredPage = { data?: { repository?: { pullRequest?: { commits?: { nodes?: { commit?: { statusCheckRollup?: { contexts?: { nodes?: { name?: string; context?: string; isRequired?: boolean }[] } } | null } }[] } } } } };
// Names of the required checks on the PR's head commit, or null when GitHub didn't answer.
export function requiredNames(page: RequiredPage): Set<string> | null {
  const commits = page.data?.repository?.pullRequest?.commits?.nodes;
  if (!commits) return null;
  const nodes = commits[0]?.commit?.statusCheckRollup?.contexts?.nodes || [];
  return new Set(nodes.filter(n => n.isRequired).map(n => String(n.name || n.context || "")).filter(Boolean));
}
// Keeps only the check fields the panel shows; GitHub-controlled strings are length-capped.
const cap = (v: unknown, n = 300) => typeof v === "string" ? v.slice(0, n) : undefined;
export function trimCheck(c: Check): Check {
  const out: Check = {};
  for (const k of ["name", "context", "state", "status", "conclusion", "workflowName", "startedAt", "completedAt"] as const) { const v = cap(c[k]); if (v) out[k] = v; }
  for (const k of ["detailsUrl", "targetUrl"] as const) { const v = cap(c[k], 1000); if (v && /^https:\/\//.test(v)) out[k] = v; }
  return out;
}
export async function pullRequest(cwd: string, override: string): Promise<PullRequest> {
  // A renamed local branch (feat/x-2 tracking origin/feat/x) is looked up by its remote branch, where the PR's head is.
  const selector = override || await prBranch(cwd);
  const raw = await command("gh", ["pr", "view", ...(selector ? [selector] : []), "--json", "number,title,state,isDraft,url,headRefOid,baseRefName,baseRefOid,mergeable,mergeStateStatus,updatedAt,reviewDecision,statusCheckRollup,latestReviews,closingIssuesReferences,body"], cwd);
  const parsed = JSON.parse(raw) as PullRequest & { body?: string; closingIssuesReferences?: { number: number; url: string }[]; latestReviews?: { author?: { login?: string }; state?: string; submittedAt?: string }[] };
  // Issues the PR closes, and Linear issue links in its description; the description itself is not kept.
  const issues = (parsed.closingIssuesReferences || []).slice(0, 10).map(i => ({ number: i.number, url: i.url })).filter(i => /^https:\/\/github\.com\//.test(i.url));
  const linearUrls = [...new Set((parsed.body || "").match(/https:\/\/linear\.app\/[\w-]+\/issue\/[A-Za-z][A-Za-z0-9]*-\d+/g) || [])].slice(0, 10);
  // Each reviewer's latest review state; review bodies are dropped.
  const reviews = (parsed.latestReviews || []).slice(0, 20).map(r => ({ login: cap(r.author?.login, 60) || "unknown", state: cap(r.state, 40) || "", submittedAt: cap(r.submittedAt, 40) }));
  const statusCheckRollup = (parsed.statusCheckRollup || []).slice(0, 100).map(trimCheck);
  parsed.description = (parsed.body || "").slice(0, 20000);
  delete parsed.body; delete parsed.closingIssuesReferences; delete parsed.latestReviews;
  const pr: PullRequest = { ...parsed, statusCheckRollup, reviews, issues, linearUrls, at: Date.now() };
  const match = /^https:\/\/github.com\/([^/]+)\/([^/]+)\/pull\/(\d+)$/.exec(pr.url);
  try {
    if (!match) throw new Error("Only github.com review threads are supported");
    pr.threads = await countThreads(async cursor => {
      const page = JSON.parse(await command("gh", [
        "api", "graphql", "-f", "query=query($owner:String!,$repo:String!,$number:Int!,$cursor:String){repository(owner:$owner,name:$repo){pullRequest(number:$number){comments{totalCount} reviewThreads(first:100,after:$cursor){nodes{id isResolved} pageInfo{hasNextPage endCursor}}}}}",
        "-f", "owner=" + match[1], "-f", "repo=" + match[2], "-F", "number=" + match[3],
        ...(cursor ? ["-f", "cursor=" + cursor] : [])
      ], cwd)) as Page;
      const total = page.data?.repository?.pullRequest?.comments?.totalCount;
      if (!cursor && typeof total === "number") pr.comments = total;
      return page;
    });
  } catch (error) { pr.threadError = String(error); }
  // Which checks the base branch requires (rulesets or branch protection), so the merge button can tell required
  // checks from optional ones. Matched by check name or status context; unknown when the query fails.
  if (match) {
    try {
      const page = JSON.parse(await command("gh", ["api", "graphql", "-f", "query=query($owner:String!,$repo:String!,$number:Int!){repository(owner:$owner,name:$repo){pullRequest(number:$number){commits(last:1){nodes{commit{statusCheckRollup{contexts(first:100){nodes{__typename ... on CheckRun{name isRequired(pullRequestNumber:$number)} ... on StatusContext{context isRequired(pullRequestNumber:$number)}}}}}}}}}}",
        "-f", "owner=" + match[1], "-f", "repo=" + match[2], "-F", "number=" + match[3]], cwd)) as RequiredPage;
      const required = requiredNames(page);
      if (required) { for (const c of pr.statusCheckRollup) if (required.has(c.name || c.context || "")) c.required = true; pr.requiredKnown = true; }
    } catch { /* required checks unknown: the merge button falls back to GitHub's merge state alone */ }
  }
  if (match) {
    try { pr.commentList = await prComments(cwd, match[1], match[2], match[3]); }
    catch { /* the section shows the count only when the list can't be read */ }
  }
  return pr;
}
export async function readPullRequest(cwd: string, override: string) {
  try {
    return { pr: await pullRequest(cwd, override) };
  } catch (error) {
    const prError = error instanceof Error ? error.message : String(error);
    if (!/no pull requests found/i.test(prError)) return { prError };
    // A branch with no PR can still have its own GitHub Actions runs.
    try { return { prError, runs: await branchRuns(cwd) }; }
    catch (error) { return { prError, runsError: error instanceof Error ? error.message : String(error) }; }
  }
}

// Steps of one GitHub Actions job, for an expanded check row. The job is named by its github.com details URL.
export function jobFromUrl(url: string) {
  const m = /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})\/([\w.-]{1,100})\/actions\/runs\/(\d{1,20})\/job\/(\d{1,20})(?:[/?#].*)?$/.exec(url);
  return m ? { repo: m[1] + "/" + m[2], run: m[3], job: Number(m[4]) } : null;
}
// A whole workflow run (no PR yet): its URL ends at the run, and expanding it lists the run's jobs as rows.
export function runFromUrl(url: string) {
  const m = /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})\/([\w.-]{1,100})\/actions\/runs\/(\d{1,20})\/?$/.exec(url);
  return m ? { repo: m[1] + "/" + m[2], run: m[3] } : null;
}
// With no PR, GitHub Actions runs for the branch on GitHub (the tracked remote branch), limited to its newest pushed
// commit, as check rows. Null when the branch isn't on GitHub.
type Run = { databaseId: number; workflowName?: string; name?: string; status?: string; conclusion?: string; startedAt?: string; createdAt?: string; updatedAt?: string; url?: string; headSha?: string };
export function runsToChecks(runs: Run[]): { sha: string; checks: Check[] } {
  const sha = runs[0]?.headSha || "";
  // gh lists newest first; keep one row per workflow for the newest commit (a re-run replaces the older one).
  const seen = new Set<string>(), checks: Check[] = [];
  for (const r of runs) {
    if (r.headSha !== sha) continue;
    const name = r.workflowName || r.name || "Workflow";
    if (seen.has(name)) continue;
    seen.add(name);
    checks.push(trimCheck({ name, status: (r.status || "").toUpperCase(), conclusion: (r.conclusion || "").toUpperCase(), startedAt: r.startedAt || r.createdAt, completedAt: r.status === "completed" ? r.updatedAt : undefined, detailsUrl: r.url }));
  }
  return { sha, checks };
}
export async function branchRuns(cwd: string): Promise<{ branch: string; sha: string; checks: Check[] } | null> {
  const t = await tracking(cwd).catch(() => null);
  if (!t) return null;
  const raw = await command("gh", ["run", "list", "--branch", t.remoteBranch, "--limit", "30", "--json", "databaseId,workflowName,name,status,conclusion,startedAt,createdAt,updatedAt,url,headSha"], cwd);
  return { branch: t.remoteBranch, ...runsToChecks(JSON.parse(raw) as Run[]) };
}
export async function jobSteps(cwd: string, url: string): Promise<Step[]> {
  const whole = runFromUrl(url);
  if (whole) {
    const parsed = JSON.parse(await command("gh", ["run", "view", whole.run, "-R", whole.repo, "--json", "jobs"], cwd)) as { jobs?: { databaseId: number; name: string; status: string; conclusion: string }[] };
    return (parsed.jobs || []).slice(0, 80).map((j, i) => ({ number: i + 1, name: cap(j.name, 200) || "Job", status: cap(j.status, 40) || "", conclusion: cap(j.conclusion, 40) || "" }));
  }
  const job = jobFromUrl(url);
  if (!job) throw new Error("Steps are only available for GitHub Actions jobs");
  const parsed = JSON.parse(await command("gh", ["run", "view", job.run, "-R", job.repo, "--json", "jobs"], cwd)) as { jobs?: { databaseId: number; steps?: { number: number; name: string; status: string; conclusion: string }[] }[] };
  const found = (parsed.jobs || []).find(j => j.databaseId === job.job);
  if (!found) throw new Error("GitHub didn't return this job");
  return (found.steps || []).slice(0, 80).map(st => ({ number: Number(st.number), name: cap(st.name, 200) || "Step", status: cap(st.status, 40) || "", conclusion: cap(st.conclusion, 40) || "" }));
}

// The latest 50 conversation comments and reviews with a body, oldest first, like the PR tab's Comments list.
type Author = { login?: string; avatarUrl?: string; __typename?: string } | null;
type CommentNode = { author: Author; body?: string; createdAt?: string; url?: string };
type ReviewNode = CommentNode & { state?: string; submittedAt?: string };
export function toComments(comments: CommentNode[], reviews: ReviewNode[]): Comment[] {
  const one = (n: CommentNode, at: string | undefined, review?: string): Comment | null => {
    const body = (n.body || "").trim(), url = cap(n.url, 1000) || "";
    if (!body || !/^https:\/\/github\.com\//.test(url)) return null;
    return { author: cap(n.author?.login, 60) || "ghost", bot: n.author?.__typename === "Bot", body: body.slice(0, 6000), at: cap(at, 40) || "", url, ...(review ? { review } : {}) };
  };
  const out = [...comments.map(n => one(n, n.createdAt)), ...reviews.map(n => one(n, n.submittedAt || n.createdAt, cap(n.state, 40) || "COMMENTED"))].filter((c): c is Comment => Boolean(c));
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-50);
}
async function prComments(cwd: string, owner: string, repo: string, number: string): Promise<Comment[]> {
  const raw = await command("gh", [
    "api", "graphql", "-f", "query=query($owner:String!,$repo:String!,$number:Int!){repository(owner:$owner,name:$repo){pullRequest(number:$number){comments(last:50){nodes{author{login avatarUrl(size:48) __typename} body createdAt url}} reviews(last:50){nodes{author{login avatarUrl(size:48) __typename} body state submittedAt createdAt url}}}}}",
    "-f", "owner=" + owner, "-f", "repo=" + repo, "-F", "number=" + number
  ], cwd);
  const pr = (JSON.parse(raw) as { data?: { repository?: { pullRequest?: { comments?: { nodes: CommentNode[] }; reviews?: { nodes: ReviewNode[] } } } } }).data?.repository?.pullRequest;
  if (!pr) throw new Error("Comments unavailable");
  const list = toComments(pr.comments?.nodes || [], pr.reviews?.nodes || []);
  // Profile images by login, from GitHub's own avatarUrl (works for bots too), fetched once per worker.
  const urls = new Map<string, string>();
  for (const n of [...(pr.comments?.nodes || []), ...(pr.reviews?.nodes || [])]) if (n.author?.login && n.author.avatarUrl) urls.set(n.author.login, n.author.avatarUrl);
  await Promise.all([...urls].map(async ([login, url]) => { if (!avatarCache.has(login)) avatarCache.set(login, await avatarData(url)); }));
  for (const c of list) { const a = avatarCache.get(c.author); if (a) c.avatar = a; }
  return list;
}
const avatarCache = new Map<string, string | null>();
async function avatarData(url: string): Promise<string | null> {
  if (!/^https:\/\/[a-z0-9.-]*githubusercontent\.com\//.test(url)) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const type = response.headers.get("content-type") || "";
    const bytes = Buffer.from(await response.arrayBuffer());
    return response.ok && /^image\/(png|jpeg|gif|webp)/.test(type) && bytes.length < 100000 ? "data:" + type.split(";")[0] + ";base64," + bytes.toString("base64") : null;
  } catch { return null; }
}
