# Changes and PR changelog

## 0.5.0

- Run paired-host reads and actions in the host's floating workspace, so they no longer open terminal tabs in the main area.
- End helper terminals on their own when Orca can't close them, on paired and SSH hosts.
- Delete paired and SSH workspaces from the panel once their pull request is merged. Delete Workspace takes the main button there, as it does for local workspaces.

## 0.4.0

- Run Git sync, pull request actions, renames, and agent hand-offs on SSH and paired Orca worktrees instead of showing them read-only.
- Move Refresh remote workspace into the filter row next to the list toggle and drop the read-only label.

## 0.3.0

- Read Git changes, commits, diff previews, pull requests, and check details for verified SSH and paired Orca worktrees.
- Label remote workspaces read-only in the panel and keep workspace and GitHub write actions local.
- Show GitHub issue keys in branch names as GitHub badges when the repository has a GitHub remote.
