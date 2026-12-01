# Changes and PR

An Orca sidebar panel for the focused Git worktree: local changes and diffs, GitHub pull request status and checks, and the everyday Git and PR actions (push, pull, merge or rebase onto the base, create, mark ready, merge, delete the workspace) in one place. Work that needs judgement, such as resolving conflicts, fixing failing checks or writing a commit message, is handed to the agent and model you pick per action.

## Requirements

- Orca 1.4.282 or newer, on macOS
- Git 2.38 or newer
- The GitHub CLI (`gh`), signed in with `gh auth login`, for pull request details
- An agent CLI Orca can launch (Claude Code, Codex and others) for the agent actions

## Install

Install it from Orca's plugin directory, from GitHub, or from a checkout of this repository:

```
orca plugin install andypeters/orca-changes-and-pr
orca plugin install <path-to-this-folder>
```

Orca shows the access the plugin asks for (it runs as a trusted worker) and asks you to approve it.

## How it works

The trusted Node worker runs Git and the authenticated GitHub CLI with your desktop account's access. Reads use Git and `gh` (including read-only GraphQL for review threads, comments and required checks). Writes happen only from a button you press: Push, Pull, Publish Branch, Merge or Rebase onto the base branch, Create PR from the form, Mark ready for review, Delete Workspace, and merging a pull request after you confirm it. PR URL overrides are stored per workspace.

Push, Pull, Publish Branch, Merge <base> and Rebase onto <base> run Git directly in the worker, with no agent: `git push`, `git pull --ff-only`, `git push -u origin <branch>`, and, after fetching the base and requiring no uncommitted changes, `git merge --no-edit <base>` or `git rebase <base>`. A merge or rebase that hits conflicts is left stopped so Resolve conflicts can finish it. They never force, never prompt for credentials (`GIT_TERMINAL_PROMPT=0`, so a missing login fails with a clear message), let Git hooks run, refuse detached HEAD and pushing main or master, and recheck the workspace first. Each run shows in the footer with Git's output. Create PR is offered once the branch is on GitHub; uncommitted files and unpushed commits are noted on the card, since the pull request won't include them yet. Filling in the form yourself runs `gh pr create` in the worker (no agent; refused for main, master or a detached HEAD, listed in the footer); Auto hands it to your agent, which writes the title and description. Mark ready for review runs `gh pr ready` in the worker (no agent; it re-reads the PR first and lists the run in the footer). The other PR and sync actions (Merge and resolve, Resolve, Fix and Address) open an agent in a new terminal with a fixed prompt; that agent does the work, under its own permissions. Delete Workspace lives in the top sync button's menu: greyed out until the pull request is merged, then it becomes the main button and asks for confirmation. It uses no agent: the worker re-reads the PR (it must be merged), refuses uncommitted changes or commits the PR doesn't contain, then runs `orca worktree rm --delete-branch --run-hooks`, so the repository's archive hooks run and a failed hook blocks the removal, (Orca has no plugin API for removing a workspace), so the local branch goes only when Orca can prove it's merged and the remote branch is kept; the merged PR card shows no actions. On Local, a merged PR's committed files show greyed out under "Merged into main" (the PR's base), and its commits are greyed out; commits made after the merged head stay normal, and the files stay normal too when there are any, since they can't be split by commit. When the merge leaves nothing listed (the base already has every commit), Local says "Merged into main" in place of "No changes". Merging is never handed off: the merge split button (merge commit, squash, rebase) asks for confirmation, then runs `gh pr merge` with your GitHub account, pinned to the head commit the panel showed. These actions need the `agent:launch` and `settings:own` capabilities. The gear on the footer bar opens the Agents view (until it has been opened once, the empty footer says "Set up agents" and the gear shows an amber dot), which picks an agent and model for each group of actions: Commit message, Pull request (Auto Create PR), Resolve conflicts, Fix checks, and Address reviews. Groups left alone use the "Default agent" setting (default Claude Code), with Sonnet for routine work and Opus for Resolve and Fix on Claude Code; Reset to defaults goes back to that. Orca doesn't expose models or its default agent to plugins, so the worker reads them from each agent's own config: Claude Code's default from `model` in `~/.claude/settings.json` (models offered: Sonnet, Opus, Haiku, Fable), Codex's default from `model` in `~/.codex/config.toml` and its models from the visible entries in `~/.codex/models_cache.json` (newest five). Other agents run their own default model. Choices are saved in plugin storage. An `agent.launch.before` hook appends `--model` only to the Claude Code or Codex launch the panel just requested in that workspace (same agent, within 15 seconds, once), so sessions started any other way are untouched.

Directly under the title card, two tabs (remembered per plugin), each with a status dot: Local turns amber while files are uncommitted or commits unpushed, Remote is red for failing checks or conflicts, amber while checks run or GitHub blocks the merge, green when ready. The branch line ends with a compact PR chip (icon coloured by state, number, readiness dot) that opens Remote. Above the merge button, an amber line names local work that isn't in the PR and opens Local; the merge confirmation repeats it. Remote shows loading placeholders until GitHub answers. Local shows the Changes list. When a merge, rebase, cherry-pick or revert stops on conflicts, the conflicted files get a Conflicts section at the top of the list, and the sync button's Resolve conflicts is the one place to finish it. Remote starts with the PR card (or the No pull request / Create PR view), then shows conflicts and GitHub checks the way the PR tab does: "Conflicts block this PR" with Resolve when GitHub reports the PR can't merge (or, with no open PR, when merging the branch base would conflict), the commits behind, the base commit and the conflicting files, then a Fix alert for failing checks and the checks list. The checks list sits under a collapsible Checks header with the pass/fail summary. Every check expands. An Actions check shows its status, start and finish times, check and workflow numbers, a View full details link, and its steps (read with `gh run view`); annotations are left to GitHub. Other checks (an app such as CodeRabbit, or a commit status) show their status and times, View full details when they have a link, and a note that they report no steps. Below the checks, a collapsible Comments section lists the PR's conversation comments and reviews with a body (latest 50, oldest first) with All, Humans and Bots filters and a link to each on GitHub. Resolve and Fix hand off to the agent like the other actions. Their prompts are built from the worker's own last snapshot, never from panel text, and neither pushes. The merge button names why GitHub won't merge and stays disabled until it can: Conflicts, Checks failing or Waiting on checks (for checks the base branch requires, read from GitHub's `isRequired` for the PR, with the names in the tooltip), Needs review, Blocked (another branch rule) or Behind base. When only optional checks are failing or running (GitHub's UNSTABLE state), it stays enabled as an amber Merge anyway, and the confirmation names those checks. After a local merge resolves the conflicts, Local and Remote stop asking to resolve, the sync button offers Push, and the merge button reads Push to update until GitHub sees the push.

The footer, always shown at the bottom of the panel, lists the last ten agent sessions and Git runs the panel started in this workspace: status (working, needs you, done, failed), time, the agent and model it ran with, and, when expanded, the selected one's newest output in a small font. The X on the expanded bar removes finished sessions (done, idle, closed, failed) from the list without closing their terminals. When a session needs you, a bar under its output offers a button per numbered choice the agent shows (it sends that number), Esc, and a one-line reply box; the worker types them into that session's terminal with `terminal:send`, only for agent terminals the panel started in that workspace. It needs `agent:read`, `terminal:read` and `terminal:send`; output is read only from terminals the panel started.

Conflicting files come from `git merge-tree --write-tree` (Git 2.38+) against the local base ref, without fetching. The merged tree's objects go to a temporary object directory that is deleted afterwards, so the repository isn't written to. Results are cached per HEAD and base commit.

Remote (SSH or paired host) workspaces are unsupported. Symlink file opening and untracked previews are refused.

Refreshes local data every three seconds while the panel is loaded and GitHub data every sixty seconds. Orca's panel frame always reports `document.visibilityState` as hidden, so the panel can't pause polling when it's out of view. Refresh forces a GitHub read. Status results are bounded to 200 entries, patches to 64 KiB, and checks to 30 rows. Larger subprocess output is rejected explicitly. Review counts require complete pagination within ten pages.

## Development

```
orca plugin dev load .
orca plugin test .
npx tsc -p .
```

## License

MIT. The bundled Geist font is under the SIL Open Font License (`assets/fonts/geist-license.txt`).
