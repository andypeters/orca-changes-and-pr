# Changes and PR

One Orca sidebar tab for Git changes and your GitHub PR. See what you’ve changed, what’s pushed, and what needs attention.

![Changes and PR for Orca, with the workspace header above Local and Remote.](assets/cover.png)

## Install

Requires **Orca 1.4.282+ on macOS** and **Git 2.38+**. For GitHub checks and pull requests, install the GitHub CLI and sign in with `gh auth login`.

1. In Orca, open **Settings → Plugins**, then choose **Add plugin → From a Git URL…**
2. Use the release URL below.

   ```text
   https://github.com/andypeters/orca-changes-and-pr#v0.5.0
   ```

3. Review and approve the requested access, then open **Changes and PR** from the plugin picker in the right sidebar.

Or install from the terminal.

```sh
orca plugin install andypeters/orca-changes-and-pr
```

## What you can do

- **Workspace header** helps you recognize the project by its icon and keeps the branch, issue, and PR links in view. Use the pencil to rename the workspace or the wand to reset its title.
- **Status dots** flag uncommitted or unpushed work and show whether the PR is ready to merge.
- **Local and Remote** are one click apart. Preview local files and diffs, then switch to the PR, checks, comments, and pushed commits.
- **Actions** let you sync the branch, create, edit, or merge the PR, and hand off fixes or reviews to your chosen agent.
- I added **Activity** because Orca’s plugin API starts agents in separate terminals and returns at launch. The footer shows the status and recent output of agent and Git runs, and lets you reply when an agent needs input.

| Local diff | Remote overview |
| --- | --- |
| ![Local tab with changed files and an inline diff](assets/screenshot-local.png) | ![Remote tab with the full worktree header, pull request card, and collapsed Checks, Description, Comments, and Remote commits sections](assets/screenshot-remote.png) |

Screenshots use sample data.

## Access

- The plugin runs as a trusted worker. It uses local Git and your signed-in GitHub CLI. Actions that change your branch or PR start from the panel controls.
- Agent actions require an agent Orca can launch, such as Claude Code or Codex. The activity footer reads and replies only in sessions the panel starts.
- The macOS panel reads worktrees on this Mac and verified macOS or Linux worktrees on SSH and paired Orca hosts. The owning host needs Node.js 18+ and Git for remote reads, and its own signed-in `gh` for PR data. Push, pull, publish, merge and rebase, PR actions, agent hand-offs, and deleting a merged workspace run on the owning host through Orca. Regenerating the workspace name stays with the host's own Orca session. Orca can only run these in a terminal: paired hosts use their floating workspace, so no tab opens in yours, while SSH worktrees briefly show a "Changes and PR" tab. Use the refresh button next to the list toggle to read the remote workspace on demand.

<details>
<summary>Develop and release</summary>

```sh
npm ci
orca plugin dev load .
npm test
npm run typecheck
```

[Changelog](changelog.md)

Bump the version in `orca-plugin.json` in a pull request. The Release workflow tags and publishes the new version when that change reaches `main`.

</details>

## Shortcut

Press **⌘⌥G** to open the right sidebar directly to **Changes and PR**. Use **⌘L** to hide or show the right sidebar.

## License

[MIT](LICENSE). The bundled Geist font is under the [SIL Open Font License](assets/fonts/geist-license.txt).
