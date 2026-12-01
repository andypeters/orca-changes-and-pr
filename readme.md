# Changes and PR

Review local diffs, track GitHub checks, and manage pull requests from the Orca sidebar for your current worktree.

![Changes and PR for Orca. The Remote panel shows a pull request, its GitHub checks, and a Fix action for a failing check.](assets/cover.png)

## Install

Requires **Orca 1.4.282+ on macOS** and **Git 2.38+**. For GitHub checks and pull requests, install the GitHub CLI and sign in with `gh auth login`.

1. In Orca, open **Settings → Plugins**, then choose **Add plugin → From a Git URL…**
2. Use the release URL below.

   ```text
   https://github.com/andypeters/orca-changes-and-pr#v0.1.0
   ```

3. Review and approve the requested access, then open **Changes and PR** from the plugin picker in the right sidebar.

You can also install the latest release from the terminal.

```sh
orca plugin install andypeters/orca-changes-and-pr
```

## What you can do

- **Local** shows staged, uncommitted, and committed files. Open a file in Orca or preview its diff inline.
- **Remote** shows your pull request, checks, description, and comments. Expand a GitHub Actions check to see its steps.
- **Git and PR actions** let you push, pull, sync with the base branch, and create, edit, or merge a pull request. After merging, you can remove the workspace from the panel.
- **Agent actions** can commit changes, draft pull requests, resolve conflicts, fix checks, and address reviews. Use the footer gear to choose an agent and model for each action, then follow its output under **Activity**.

| Local diff | Remote checks |
| --- | --- |
| ![Local tab with changed files and an inline diff](assets/screenshot-local.png) | ![Remote tab with a pull request, check results, and the Fix action](assets/screenshot-remote.png) |

Screenshots show the current development version with sample worktree and pull request data.

## Access

- The plugin runs as a trusted worker. It uses local Git and your signed-in GitHub CLI. Actions that change your branch or PR start from the panel controls.
- Agent actions require an agent Orca can launch, such as Claude Code or Codex. The activity footer reads and replies only in sessions the panel starts.
- The panel works with local Git worktrees on macOS.

<details>
<summary>Develop and release</summary>

```sh
npm ci
orca plugin dev load .
npm test
npm run typecheck
```

Bump the version in `orca-plugin.json` in a pull request. The Release workflow tags and publishes the new version when that change reaches `main`.

</details>

## License

[MIT](LICENSE). The bundled Geist font is under the [SIL Open Font License](assets/fonts/geist-license.txt).
