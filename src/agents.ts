import type { AgentAction, AgentChoice, ModelChoice, Route, RouteGroup, Routes } from "./protocol";

// Which agent and model each panel action uses. Actions are grouped so the Agents view stays a short list.
export const ROUTE_GROUPS: { id: RouteGroup; label: string; detail: string; actions: AgentAction[] }[] = [
  { id: "commit", label: "Commit message", detail: "Commit all", actions: ["commit-all"] },
  { id: "pr", label: "Pull request", detail: "Create PR (Auto)", actions: ["create-pr", "publish", "push", "pull"] },
  { id: "resolve", label: "Resolve conflicts", detail: "Resolve, finish a stopped merge or rebase", actions: ["resolve-conflicts", "finish-conflicts"] },
  { id: "checks", label: "Fix checks", detail: "Fix failing checks", actions: ["fix-checks"] },
  { id: "reviews", label: "Address reviews", detail: "Unresolved review threads", actions: ["address-reviews"] },
];
export const groupOf = (action: AgentAction): RouteGroup => ROUTE_GROUPS.find(g => g.actions.includes(action))?.id || "pr";

// Agents Orca can launch that the panel offers, in the order shown.
export const AGENTS: { id: string; label: string }[] = [
  { id: "claude", label: "Claude Code" }, { id: "codex", label: "Codex" }, { id: "opencode", label: "OpenCode" },
  { id: "copilot", label: "GitHub Copilot" }, { id: "cursor", label: "Cursor" }, { id: "droid", label: "Droid" },
  { id: "kiro", label: "Kiro" }, { id: "qwen-code", label: "Qwen Code" },
];
// Agents whose CLI takes --model; the launch hook adds it only for these.
export const MODEL_FLAG_AGENTS = ["claude", "codex"];

// Defaults when nothing is saved: the plugin's agent setting, and for Claude Code the models the old settings
// defaulted to (Opus for work that resolves something, Sonnet for routine work).
const HEAVY: RouteGroup[] = ["resolve", "checks"];
export function defaultRoute(group: RouteGroup, agent: string): Route {
  return { agent, model: agent === "claude" ? (HEAVY.includes(group) ? "opus" : "sonnet") : "" };
}
// Saved routes win, but only with a known agent and a model id the launch hook would accept.
export function resolveRoutes(saved: unknown, agent: string): Routes {
  const s = saved && typeof saved === "object" ? saved as Record<string, unknown> : {};
  const out = {} as Routes;
  for (const g of ROUTE_GROUPS) {
    const r = s[g.id] as Partial<Route> | undefined;
    const valid = r && typeof r.agent === "string" && AGENTS.some(a => a.id === r.agent) && typeof r.model === "string" && (r.model === "" || validModel(r.model));
    out[g.id] = valid ? { agent: r.agent as string, model: MODEL_FLAG_AGENTS.includes(r.agent as string) ? r.model as string : "" } : defaultRoute(g.id, agent);
  }
  return out;
}

export const validModel = (model: string) => /^[a-z0-9][a-z0-9.\-[\]]{0,39}$/i.test(model);
// Adds --model to an agent command unless it already names one.
export function withModel(command: string, model: string): string {
  if (!validModel(model) || /(^|\s)(--model|-m)(\s|=)/.test(command)) return command;
  return command + " --model " + model;
}

const CLAUDE_MODELS: ModelChoice[] = [{ id: "sonnet", label: "Sonnet" }, { id: "opus", label: "Opus" }, { id: "haiku", label: "Haiku" }, { id: "fable", label: "Fable" }];
// "opus[1m]" -> "Opus 1M", "claude-sonnet-5-5" -> "claude-sonnet-5-5".
export function claudeLabel(model: string): string {
  const m = /^([a-z]+)(\[(\w+)\])?$/i.exec(model);
  if (!m) return model;
  return m[1].charAt(0).toUpperCase() + m[1].slice(1) + (m[3] ? " " + m[3].toUpperCase() : "");
}
// Codex's own model cache: the models its picker lists, newest first as Codex orders them.
export function codexModels(cacheJson: string, limit = 5): ModelChoice[] {
  try {
    const data = JSON.parse(cacheJson) as { models?: { slug?: unknown; display_name?: unknown; visibility?: unknown }[] };
    return (data.models || []).filter(m => m.visibility === "list" && typeof m.slug === "string" && validModel(m.slug))
      .slice(0, limit).map(m => ({ id: m.slug as string, label: typeof m.display_name === "string" ? m.display_name : m.slug as string }));
  } catch { return []; }
}
export const tomlModel = (toml: string) => /^\s*model\s*=\s*"([^"]+)"/m.exec(toml)?.[1] || "";
export function jsonModel(json: string): string {
  try { const v = (JSON.parse(json) as { model?: unknown }).model; return typeof v === "string" ? v : ""; } catch { return ""; }
}

// The agents and models the Agents view offers, read from each agent's own config: Orca doesn't expose models or its
// default agent to plugins. read returns "" for a missing file.
export async function discoverAgents(read: (path: string) => Promise<string>): Promise<AgentChoice[]> {
  const [claudeSettings, codexConfig, codexCache] = await Promise.all([read("~/.claude/settings.json"), read("~/.codex/config.toml"), read("~/.codex/models_cache.json")]);
  const claudeDefault = jsonModel(claudeSettings), codexDefault = tomlModel(codexConfig);
  const codexList = codexModels(codexCache);
  const codexDefaultLabel = codexList.find(m => m.id === codexDefault)?.label || codexDefault;
  return AGENTS.map(a => {
    if (a.id === "claude") return { ...a, defaultLabel: claudeDefault ? claudeLabel(claudeDefault) : "", models: CLAUDE_MODELS };
    if (a.id === "codex") return { ...a, defaultLabel: codexDefaultLabel, models: codexList };
    return { ...a, defaultLabel: "", models: [] };
  });
}
// What the footer shows for a session's model: the picker label when known, else the id.
export function modelLabel(agents: AgentChoice[], agent: string, model: string): string {
  return agents.find(a => a.id === agent)?.models.find(m => m.id === model)?.label || (agent === "claude" ? claudeLabel(model) : model);
}
