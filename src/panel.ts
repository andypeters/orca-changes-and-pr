// HTML panel. Styled to match Orca's stock Changes list; colours and fonts come from the --orca-* theme variables.
// Every value from Git or GitHub is written with textContent, never innerHTML.
import type { Snapshot, FileChange, Target, PullRequest, AgentRequest, MergeMethod, Check, Step, Session, Commit, Comment, Routes, RouteGroup, AgentChoice, Route, PrHint } from "./protocol";
import { graphRows, mergeReadiness, localGap } from "./view";
import { promptChoices } from "./view";
import { buildTree, buildList, parseDiff, issueBadges, letter, kind, iconFor, count, fileKey, titleCase, checkState, checkTone, checkSummary, ago, duration, checkTime, mergeBlock, mergeCaution, conflictsResolvedLocally, failingChecks, conflictNotices, tabAttention, workspaceEmpty, changesEmpty, prEmpty, type Icon, type Row, type Empty, type ConflictNotice, type Tone, type IssueBadge } from "./view";

const CSS = `
:root { color-scheme: dark; --add: #73c991; --mod: #e2c08d; --del: #e5534b; --ren: #73c991; --con: #e5534b; --plus: #81b88b; --merged: #a371f7; --diff-add: rgba(115, 201, 145, 0.12); --diff-del: rgba(229, 83, 75, 0.13); --diff-add-gutter: rgba(115, 201, 145, 0.22); --diff-del-gutter: rgba(229, 83, 75, 0.24); }
html.light { color-scheme: light; --add: #2f8a4b; --mod: #9a6700; --del: #c4302b; --ren: #2f8a4b; --con: #c4302b; --plus: #2f8a4b; --merged: #8250df; --diff-add: rgba(47, 138, 75, 0.10); --diff-del: rgba(196, 48, 43, 0.10); --diff-add-gutter: rgba(47, 138, 75, 0.20); --diff-del-gutter: rgba(196, 48, 43, 0.20); }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: var(--orca-background); color: var(--orca-foreground); font-family: var(--orca-font-sans, system-ui, sans-serif); font-size: 13px; line-height: 1.4; -webkit-font-smoothing: antialiased; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
svg { flex: none; display: block; }
.top { padding: 14px 10px 16px 14px; border-bottom: 1px solid var(--orca-border); }
.top-row { display: flex; align-items: center; gap: 6px; min-height: 36px; }
/* Right column: issue badges on top, actions underneath. */
.top-right { flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
.top-right .acts { display: flex; gap: 2px; }
.badges { display: flex; gap: 4px; margin-left: auto; flex: none; }
.badge { display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 6px; border-radius: 5px; border: 1px solid var(--orca-border); font-size: 10.5px; font-weight: 500; color: var(--orca-muted-foreground); font-variant-numeric: tabular-nums; }
.badge svg { flex: none; }
.badge.link { cursor: pointer; color: var(--orca-foreground); }
.badge.link:hover { background: var(--orca-accent); }
.badge.linear svg { color: #5e6ad2; }
.badge.more { padding: 0 5px; }
.issues-menu { top: 24px; min-width: 140px; }
.issues-menu .m-item svg.linear-mark { color: #5e6ad2; }
.proj-img { flex: none; width: 15px; height: 15px; border-radius: 4px; object-fit: cover; }
/* Title block like Orca's Agent Session History header: workspace name, branch beneath, actions centred on the right. */
.titles { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.t-line { display: flex; align-items: center; gap: 6px; min-width: 0; }
.t-line > svg { flex: none; color: var(--orca-muted-foreground); }
/* Rename: a pencil shows on hover beside the title; clicking swaps in an input with Save. */
.t-line .rename-btn, .t-line .auto-btn { opacity: 0; width: 20px; height: 20px; flex: none; }
.t-line:hover .auto-btn, .t-line:focus-within .auto-btn { opacity: 1; }
.t-line:hover .rename-btn, .t-line:focus-within .rename-btn { opacity: 1; }
.prcard-title.t-line { display: flex; align-items: flex-start; gap: 4px; }
.prcard-title.t-line .rename-btn { margin-top: -1px; }
.rename-form { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; }
.rename-form input { flex: 1; min-width: 0; height: 24px; padding: 0 7px; border-radius: 6px; border: 1px solid var(--orca-input); background: color-mix(in srgb, var(--orca-foreground) 4%, transparent); color: var(--orca-foreground); font: inherit; font-size: 13px; font-weight: 600; }
.rename-form input:focus { outline: 1px solid var(--orca-ring); }
.rename-form .save { flex: none; height: 24px; padding: 0 10px; border-radius: 6px; background: var(--orca-foreground); color: var(--orca-background); font-size: 12px; font-weight: 500; }
.rename-form .save:disabled { opacity: 0.5; }
.pr-title-form input { font-weight: 400; font-size: 12.5px; }
/* Branch icon: neutral for now; reserved for a branch or worktree status colour later. */
.branch-status { opacity: 0.85; margin: 0 1px; }
.t-line > .t-sub { flex: 1; min-width: 0; }
.pr-chip { flex: none; margin-left: 12px; margin-right: -6px; display: inline-flex; align-items: center; gap: 5px; height: 20px; padding: 0 6px; border-radius: 5px; font-size: 12px; font-weight: 500; color: var(--orca-muted-foreground); cursor: pointer; }
.pr-chip:hover { background: var(--orca-accent); }
.pr-chip .num { color: color-mix(in srgb, var(--orca-foreground) 80%, transparent); }
.pr-chip:hover .num { color: var(--orca-foreground); }
.pr-chip.pr-open svg { color: var(--add); }
.pr-chip.pr-merged svg { color: var(--merged); }
.pr-chip.pr-closed svg { color: var(--del); }
.t-title { font-size: 13.5px; font-weight: 600; line-height: 1.25; color: var(--orca-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.t-sub { font-size: 12px; line-height: 1.35; color: var(--orca-muted-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.top-sub { display: flex; align-items: center; gap: 8px; margin-top: 9px; font-size: 12px; }
/* Sync split button, like the stock tab's Push button: outlined, the action for the branch's state, more in the menu. */
.sync-bar { margin-top: 12px; }
.sync-split { display: flex; height: 24px; position: relative; }
.sync-split .main, .sync-split .caret { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: 1px solid var(--orca-border); background: color-mix(in srgb, var(--orca-foreground) 5%, transparent); color: var(--orca-foreground); font-size: 12px; font-weight: 500; }
.sync-split .main { flex: 1; border-radius: 7px 0 0 7px; }
.sync-split .caret { width: 28px; border-left: none; border-radius: 0 7px 7px 0; }
.sync-split .main:hover:not(:disabled), .sync-split .caret:hover { background: color-mix(in srgb, var(--orca-foreground) 10%, transparent); }
.sync-split .main:disabled { color: var(--orca-muted-foreground); cursor: default; }
.sync-split .menu { top: 28px; }
/* Amber cue text on a sync action (the warning icon uses .cue too). */
.sync-split .cue { color: #fe9a00; font-weight: 500; }
.ws-name { flex: 1; min-width: 0; color: var(--orca-muted-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.totals { display: flex; gap: 6px; font-size: 11.5px; font-variant-numeric: tabular-nums; }
.filter-row { display: flex; align-items: center; gap: 6px; padding: 10px 10px 2px 14px; }
.picker { position: relative; display: flex; align-items: center; gap: 1px; font-size: 13px; font-weight: 500; }
.picker select { position: absolute; inset: 0; opacity: 0; cursor: pointer; font: inherit; }
.picker:hover { opacity: 0.85; }
.total { color: var(--orca-muted-foreground); font-size: 13px; margin-left: 0; }
.spacer { flex: 1; }
.icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 5px; color: var(--orca-muted-foreground); }
.icon-btn:hover { background: var(--orca-accent); color: var(--orca-foreground); }
.icon-btn:disabled { opacity: 0.35; cursor: default; background: none; }
.section-head { display: flex; align-items: center; gap: 3px; height: 28px; padding: 0 8px 0 12px; margin-top: 6px; cursor: pointer; user-select: none; }
.section-head .title { font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--orca-muted-foreground); }
.section-head .num { margin-left: 1px; font-size: 12px; font-weight: 600; color: var(--orca-muted-foreground); }
.section-head:hover .title { color: var(--orca-foreground); }
.chev { color: var(--orca-muted-foreground); transition: transform 0.1s; }
.closed > .chev { transform: rotate(-90deg); }
.row { display: flex; align-items: center; gap: 4px; height: 24px; font-size: 12px; padding-right: 13px; cursor: pointer; user-select: none; }
.row:hover { background: color-mix(in srgb, var(--orca-accent) 60%, transparent); }
.row.current { background: var(--orca-accent); }
.row:focus-visible { outline: 1px solid var(--orca-ring); outline-offset: -1px; }
.row .name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.row .name .dir { margin-left: 6px; font-size: 11.5px; color: var(--orca-muted-foreground); }
.row.dir .name { color: var(--orca-muted-foreground); }
.folder-icon { color: var(--orca-muted-foreground); opacity: 0.8; stroke-width: 1.5; margin: 0 1px 0 0; }
.row .meta { display: flex; align-items: center; gap: 4px; font-size: 10.5px; }
.row .dircount { font-size: 10.5px; font-weight: 600; color: var(--orca-muted-foreground); }
.row .letter { width: 12px; margin-left: 2px; text-align: center; font-weight: 600; font-size: 10.5px; }
.added { color: var(--add); } .modified { color: var(--mod); } .deleted { color: var(--del); } .renamed { color: var(--ren); } .conflict { color: var(--con); }
.plus { color: var(--plus); } .minus { color: var(--del); }
.row.deleted-file .name { text-decoration: line-through; opacity: 0.8; }
.note { padding: 6px 14px; color: var(--orca-muted-foreground); font-size: 12px; }
/* Notices follow Orca's plain style: a quiet rounded box, no coloured edge. */
.callout { margin: 6px 12px; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--orca-border); background: color-mix(in srgb, var(--orca-foreground) 4%, transparent); font-size: 12px; line-height: 1.45; color: var(--orca-muted-foreground); overflow-wrap: anywhere; }
.callout b { display: block; margin-bottom: 2px; font-weight: 500; color: var(--orca-foreground); }
.callout.danger b { color: var(--del); }
.empty { padding: 12px 14px 16px; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
.empty .e-title { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 500; color: var(--orca-foreground); }
.empty .e-body { font-size: 12.5px; line-height: 1.5; color: var(--orca-muted-foreground); }
.empty .e-detail { font-family: var(--orca-font-mono, ui-monospace, monospace); font-size: 11px; color: var(--orca-muted-foreground); opacity: 0.8; overflow-wrap: anywhere; }
.empty .e-action { margin-top: 6px; padding: 5px 10px; border-radius: 8px; background: var(--orca-foreground); color: var(--orca-background); font-size: 12.5px; font-weight: 500; }
.empty .e-action:hover { opacity: 0.9; }
.empty .e-actions { display: flex; align-items: center; gap: 12px; margin-top: 6px; }
.empty .e-actions .e-action { margin-top: 0; }
.empty .e-link { font-size: 12.5px; color: var(--orca-muted-foreground); text-decoration: underline; text-underline-offset: 2px; }
.empty .e-link:hover { color: var(--orca-foreground); }
.empty.compact { flex-direction: row; align-items: center; gap: 8px; min-height: 42px; padding: 9px 10px 9px 14px; }
.empty.compact .e-title { flex: 1; min-width: 0; gap: 7px; font-size: 12px; line-height: 18px; }
.empty.compact .e-title span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.empty.compact .e-title svg { width: 14px; height: 14px; color: var(--orca-muted-foreground); }
.empty.compact .e-body, .empty.compact .e-detail { display: none; }
.empty.compact .e-actions { flex: none; gap: 8px; margin: 0; }
.empty.compact .e-action { height: 24px; margin: 0; padding: 0 7px; border-radius: 5px; background: var(--orca-accent); color: var(--orca-foreground); font-size: 12px; }
.empty.compact .e-auto, .empty.compact .e-link { font-size: 12px; }
.prcard .empty.compact { padding: 16px 10px 16px 14px; min-height: 56px; }
.create-split .main { padding: 0 9px; }
.create-split .main.busy:disabled { color: var(--orca-foreground); }

.preview { margin: 8px 10px; border: 1px solid var(--orca-border); border-radius: var(--orca-radius, 6px); overflow: hidden; }
.preview-head { display: flex; align-items: center; gap: 6px; padding: 6px 6px 6px 10px; border-bottom: 1px solid var(--orca-border); background: var(--orca-card); }
.preview-head .label { flex: 1; min-width: 0; }
.preview-head .file { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.preview-head .sub { font-size: 11px; color: var(--orca-muted-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.diff { font-family: var(--orca-font-mono, ui-monospace, monospace); font-size: 11.5px; line-height: 1.55; max-height: 460px; overflow: auto; display: grid; grid-template-columns: auto auto 1fr; align-content: start; }
.diff > div { display: contents; }
.diff .ln { padding: 0 6px; text-align: right; color: var(--orca-muted-foreground); opacity: 0.7; user-select: none; font-variant-numeric: tabular-nums; min-width: 2.6em; }
.diff .code { padding: 0 10px 0 1.4em; white-space: pre-wrap; overflow-wrap: anywhere; min-height: 1.55em; }
.diff .code::before { display: inline-block; width: 1.1em; margin-left: -1.1em; color: var(--orca-muted-foreground); }
.diff .add > * { background: var(--diff-add); } .diff .add .ln { background: var(--diff-add-gutter); opacity: 1; } .diff .add .code::before { content: "+"; color: var(--add); }
.diff .del > * { background: var(--diff-del); } .diff .del .ln { background: var(--diff-del-gutter); opacity: 1; } .diff .del .code::before { content: "−"; color: var(--del); }
.diff .hunk > * { background: var(--orca-muted); color: var(--orca-muted-foreground); padding-top: 2px; padding-bottom: 2px; }
.diff .hunk .code { grid-column: 1 / -1; padding-left: 10px; }
.diff .note .code { grid-column: 1 / -1; padding-left: 10px; color: var(--orca-muted-foreground); font-style: italic; }
.row .act { opacity: 0; display: inline-flex; }
.row:hover .act, .row:focus-within .act, .row.current .act { opacity: 1; }
.row .act .icon-btn { width: 20px; height: 20px; }
.icon-btn.on { color: var(--orca-foreground); background: color-mix(in srgb, var(--orca-foreground) 14%, transparent); }
.prcard { border-bottom: 1px solid var(--orca-border); }
.prcard-main { padding: 12px 10px 12px 14px; display: flex; flex-direction: column; gap: 8px; }
.prcard-row { display: flex; align-items: center; gap: 10px; }
.prcard-icon { color: var(--orca-muted-foreground); }
/* PR icon tinted by state, like the workspace hover card's. */
.prcard-icon.pr-open { color: var(--add); } .prcard-icon.pr-merged { color: var(--merged); } .prcard-icon.pr-closed { color: var(--del); }
.prcard-num { font-size: 12.5px; font-weight: 600; color: var(--orca-foreground); cursor: pointer; }
.prcard-num:hover { text-decoration: underline; }
.state { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: 5px; font-size: 9.5px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; border: 1px solid currentColor; }
.state.open { color: var(--add); background: color-mix(in srgb, var(--add) 12%, transparent); border-color: color-mix(in srgb, var(--add) 45%, transparent); }
.state.draft { color: var(--orca-muted-foreground); background: var(--orca-muted); border-color: var(--orca-border); }
.state.merged { color: var(--merged); background: color-mix(in srgb, var(--merged) 12%, transparent); border-color: color-mix(in srgb, var(--merged) 45%, transparent); }
.state.closed { color: var(--del); background: color-mix(in srgb, var(--del) 12%, transparent); border-color: color-mix(in srgb, var(--del) 45%, transparent); }
.prcard-title { font-size: 12.5px; line-height: 1.5; overflow-wrap: anywhere; }
.prcard-time { font-size: 10.5px; color: var(--orca-muted-foreground); opacity: 0.8; }
.prline { display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 0 10px 0 14px; border-top: 1px solid var(--orca-border); font-size: 13px; color: var(--orca-muted-foreground); }
.prline.toggle { cursor: pointer; user-select: none; }
.prline.toggle:hover { background: color-mix(in srgb, var(--orca-accent) 50%, transparent); }
.prline .chev { transform: rotate(-90deg); }
.prline.open .chev { transform: none; }
.prline .lead { width: 14px; flex: none; }
.checks { display: flex; flex-direction: column; padding: 0 10px 8px 50px; font-size: 12px; }
.check { display: flex; align-items: center; gap: 8px; min-height: 24px; }
.check .cname { flex: 1; min-width: 0; color: var(--orca-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fetched { font-size: 11px; color: var(--orca-muted-foreground); }
.sk { display: inline-block; flex: none; border-radius: 4px; background: linear-gradient(90deg, color-mix(in srgb, var(--orca-foreground) 7%, transparent) 25%, color-mix(in srgb, var(--orca-foreground) 14%, transparent) 50%, color-mix(in srgb, var(--orca-foreground) 7%, transparent) 75%); background-size: 200% 100%; animation: shimmer 1.4s ease-in-out infinite; }
.sk.pill { border-radius: 5px; }
.sk.dot { width: 14px; height: 14px; border-radius: 50%; margin: 0 10px 0 2px; }
.sk.grow { margin-right: auto; }
.sk-lines { display: flex; flex-direction: column; gap: 6px; padding: 2px 0; }
.sk-icon { color: var(--orca-muted-foreground); opacity: 0.45; }
.sk-gap { width: 10px; }
.wide-sk { display: block; width: 100%; height: 24px; border-radius: 7px; }
@keyframes shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
@media (prefers-reduced-motion: reduce) { .sk { animation: none; } }
.prcard-actions { display: flex; flex-direction: column; gap: 8px; margin-top: 4px; }
.wide { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; height: 24px; border-radius: 7px; font-size: 12px; font-weight: 500; }
.wide.light { background: var(--orca-foreground); color: var(--orca-background); }
.wide.green { background: #00a63f; color: #fff; }
/* Merge anyway: GitHub allows it, but optional checks aren't passing. */
.wide.green.caution { background: transparent; color: #fe9a00; border: 1px solid color-mix(in srgb, #fe9a00 55%, transparent); }
.split { display: flex; width: 100%; height: 24px; border-radius: 7px; overflow: visible; position: relative; }
.split .wide { border-radius: 7px 0 0 7px; }
.split .caret { flex: none; width: 28px; display: inline-flex; align-items: center; justify-content: center; background: #009539; color: #fff; border-radius: 0 7px 7px 0; border-left: 1px solid rgba(0,0,0,0.18); }
.split .caret:hover { filter: brightness(1.08); }
.split.caution .caret { background: transparent; color: #fe9a00; border: 1px solid color-mix(in srgb, #fe9a00 55%, transparent); border-left: none; }
.split .menu { top: 28px; }
.t-del { color: var(--del); }
/* Merged PR: the branch's committed files and merged commits, greyed out under "Merged into main". */
.merged-section .row, .merged-section [role="treeitem"], .c-row.merged { opacity: 0.5; }
.merged-section .section-head .title { color: var(--merged); }
.merged-empty .e-title { color: var(--merged); }
.sync-wrap { display: flex; flex-direction: column; gap: 8px; }
.wide.danger-outline { width: auto; align-self: flex-start; padding: 0 12px; background: transparent; color: var(--del); border: 1px solid var(--orca-border); }
.wide.danger { background: var(--del); color: #fff; }
.wide.ghost { background: transparent; color: var(--orca-foreground); border: 1px solid var(--orca-border); }
.wide:hover { filter: brightness(1.08); }
.wide:disabled { opacity: 0.5; cursor: default; filter: none; }
.confirm { display: flex; flex-direction: column; gap: 8px; padding: 10px; border: 1px solid var(--orca-border); border-radius: 10px; font-size: 12.5px; color: var(--orca-muted-foreground); }
.confirm .row2 { display: flex; gap: 8px; }
/* Action result under the PR card: green check when the agent started or the merge went through, red when it failed. */
.notice { display: flex; align-items: flex-start; gap: 6px; font-size: 12px; line-height: 1.45; color: var(--orca-muted-foreground); overflow-wrap: anywhere; }
.notice > svg { margin-top: 1px; }
.notice.success > svg { color: var(--add); }
.notice.danger { color: var(--del); }
.notice .show-link { margin-left: 6px; color: var(--orca-foreground); text-decoration: underline; text-underline-offset: 2px; }
.menu-wrap { position: relative; }
.menu { position: absolute; right: 0; top: 28px; z-index: 5; min-width: 200px; padding: 4px; border-radius: 8px; background: var(--orca-popover); color: var(--orca-popover-foreground); border: 1px solid var(--orca-border); box-shadow: 0 8px 24px rgba(0,0,0,0.35); }
.menu button { display: block; width: 100%; text-align: left; padding: 6px 10px; border-radius: 5px; font-size: 12.5px; }
.menu button:hover { background: var(--orca-accent); }
.menu .tick { display: inline-flex; align-items: center; width: 18px; vertical-align: -1px; }
.menu .m-item { display: flex; align-items: center; gap: 8px; }
.menu .m-item svg { flex: none; color: var(--orca-muted-foreground); }
.menu .m-item.t-del svg { color: var(--del); }
.menu .m-sep { height: 1px; margin: 4px -4px; background: var(--orca-border); }
.menu button:disabled { opacity: 0.4; cursor: default; background: none; }
.prform { padding: 12px 10px 14px 14px; display: flex; flex-direction: column; gap: 10px; border-bottom: 1px solid var(--orca-border); }
.prform-head { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 500; }
.prform input[type=text], .prform textarea { width: 100%; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--orca-input); background: color-mix(in srgb, var(--orca-foreground) 4%, transparent); color: var(--orca-foreground); font: inherit; font-size: 13px; }
.prform textarea { min-height: 110px; resize: vertical; }
.prform input:focus, .prform textarea:focus { outline: 1px solid var(--orca-ring); }
.prform .field-head { display: flex; justify-content: space-between; font-size: 12px; color: var(--orca-muted-foreground); }
.prform .check { display: flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer; }
.prform .row2 { display: flex; gap: 8px; }
.top-sub .sync { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 6px; color: var(--orca-muted-foreground); font-size: 11px; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; }
.top-sub .sync .vs { margin-left: 4px; font-size: 10.5px; opacity: 0.75; }
.top-sub .sync .grp { white-space: nowrap; flex: none; }
/* At narrow widths the remote group shortens first, so the base group and the conflict cue stay readable. */
.top-sub .sync .grp.shrink { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.top-sub .sync .conflict { flex: none; display: inline-flex; align-items: center; gap: 3px; align-self: center; color: #fe9a00; font-size: 11.5px; font-weight: 500; }
.top-sub .sync .conflict:hover { text-decoration: underline; text-underline-offset: 2px; }
.top-sub .sync .dot { opacity: 0.5; }
/* Each count: a smaller arrow with a little room before its number; pairs spaced apart. */
.top-sub .sync .cnt { display: inline-flex; align-items: baseline; }
.top-sub .sync .cnt + .cnt { margin-left: 3px; }
.top-sub .sync .arr { font-size: 9.5px; margin-right: 2px; opacity: 0.85; }
.t-success { color: var(--add); } .t-danger { color: var(--del); } .t-warning { color: var(--mod); } .t-neutral { color: var(--orca-muted-foreground); }
.config { margin: 4px 10px 8px; padding: 10px; border: 1px solid var(--orca-border); border-radius: var(--orca-radius, 6px); display: flex; flex-direction: column; gap: 8px; }
.config label { font-size: 12px; color: var(--orca-muted-foreground); }
.config input { width: 100%; padding: 5px 8px; border-radius: 5px; border: 1px solid var(--orca-input); background: var(--orca-background); color: var(--orca-foreground); font: inherit; }
.config input:focus { outline: 1px solid var(--orca-ring); }
.config .actions { display: flex; justify-content: flex-end; gap: 6px; }
.btn { padding: 4px 10px; border-radius: 5px; font-size: 12px; }
.btn.primary { background: var(--orca-primary); color: var(--orca-primary-foreground); }
.btn.ghost:hover { background: var(--orca-accent); }
/* Local / Remote / Reviews: a segmented control like Orca's search panel (Names / Contents), measured from it: 28px
   track at 7% foreground, 2px inset, active segment at 18% overall (12% stacked on the track). */
.tabs { display: flex; gap: 2px; height: 28px; padding: 2px; margin: 8px 10px 0 14px; border-radius: 7px; background: color-mix(in srgb, var(--orca-foreground) 7%, transparent); }
.tab { flex: 1; min-width: 0; display: inline-flex; align-items: center; justify-content: center; gap: 5px; border-radius: 5px; font-size: 12px; font-weight: 500; color: var(--orca-muted-foreground); white-space: nowrap; }
.tab:hover { color: var(--orca-foreground); }
.tab.on { background: color-mix(in srgb, var(--orca-foreground) 12%, transparent); color: var(--orca-foreground); }
.tab:focus-visible { outline: 1px solid var(--orca-ring); }
.tab .n { font-variant-numeric: tabular-nums; opacity: 0.75; }
.tab .flag { width: 6px; height: 6px; border-radius: 50%; background: var(--del); }
.tab .flag.warning { background: var(--mod); }
.tab .flag.success { background: var(--add); }
.ready-line { display: flex; align-items: flex-start; gap: 6px; font-size: 11.5px; line-height: 1.4; color: var(--orca-muted-foreground); }
.ready-line svg { flex: none; margin-top: 2px; }
.ready-line.warn { color: color-mix(in srgb, var(--mod) 75%, var(--orca-muted-foreground)); line-height: 1.3; }
.ready-line { align-items: baseline; gap: 8px; text-align: left; cursor: pointer; }
.ready-line.warn:hover { color: var(--mod); }
.ready-act { flex: none; color: var(--orca-muted-foreground); opacity: 0.8; text-decoration: underline; text-underline-offset: 2px; font-size: 11.5px; }
.ready-act:disabled { opacity: 0.6; text-decoration: none; cursor: default; }
/* Alert rows with an agent button, like the PR tab's "Conflicts block this PR" with Resolve. */
.alert { display: flex; align-items: center; gap: 8px; padding: 14px 10px 14px 14px; border-bottom: 1px solid var(--orca-border); }
.alert > svg { align-self: flex-start; margin: 2px 0 0; }
.alert .a-text { flex: 1; min-width: 0; }
.alert .a-title { font-size: 13px; font-weight: 500; line-height: 18px; color: var(--orca-foreground); }
.alert .a-body { font-size: 12px; line-height: 17px; color: var(--orca-muted-foreground); }
.alert.compact { gap: 7px; padding: 9px 10px 9px 14px; }
.alert.compact > svg { align-self: center; margin: 0; color: var(--orca-muted-foreground); }
.alert.compact .a-title { font-size: 12px; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.alert.compact .a-body { display: none; }
.alert.compact .agent-btn { height: 24px; gap: 4px; padding: 0 7px; border-radius: 5px; background: var(--orca-accent); color: var(--orca-foreground); font-size: 12px; }
.alert.compact .agent-btn svg { width: 13px; height: 13px; }
.t-amber { color: #fe9a00; }
/* The shell drawn on a worktree switch, before its first snapshot, can't be clicked. */
body.holding { pointer-events: none; }
.agent-btn { flex: none; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 11px 0 9px; border-radius: 7px; background: color-mix(in srgb, var(--orca-foreground) 90%, var(--orca-background)); color: var(--orca-background); font-size: 13.5px; font-weight: 500; }
.agent-btn:hover { opacity: 0.9; }
.agent-btn:disabled { opacity: 0.5; cursor: default; }
.facts { display: flex; flex-direction: column; gap: 8px; padding: 14px 10px 16px 14px; border-bottom: 1px solid var(--orca-border); font-size: 12.5px; color: var(--orca-muted-foreground); }
.facts .mono, .file-box { font-family: var(--orca-font-mono, ui-monospace, monospace); }
.facts .mono { font-size: 12.5px; }
.facts .label { display: flex; align-items: center; gap: 8px; margin-top: 2px; }
.file-box { display: flex; flex-direction: column; justify-content: center; min-height: 36px; padding: 7px 11px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--orca-foreground) 10%, transparent); background: color-mix(in srgb, var(--orca-foreground) 4%, transparent); font-size: 13px; line-height: 20px; color: var(--orca-foreground); overflow-wrap: anywhere; }
/* GitHub Actions rows, measured from the PR tab: 36px rows, status icon at 31px, name at 54px, duration right-aligned,
   then the age and an external link on the right. */
.cklist { padding: 4px 0; border-bottom: 1px solid var(--orca-border); }
.ck { display: flex; align-items: center; height: 36px; padding: 0 8px 0 11px; }
.ck.expandable { cursor: pointer; user-select: none; }
.ck.expandable:hover { background: color-mix(in srgb, var(--orca-accent) 50%, transparent); }
.ck:focus-visible { outline: 1px solid var(--orca-ring); outline-offset: -1px; }
.ck .chev-r { width: 14px; color: var(--orca-muted-foreground); transition: transform 0.1s; }
.ck.open .chev-r { transform: rotate(90deg); }
.ck .st { margin-left: 7px; }
.ck .cname { flex: 1; min-width: 0; margin-left: 8px; font-size: 13px; color: var(--orca-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ck .dur { flex: none; margin-left: 8px; font-size: 11.5px; color: var(--orca-muted-foreground); font-variant-numeric: tabular-nums; text-align: right; }
.ck .when { flex: none; width: 43px; margin-left: 26px; font-size: 11.5px; color: var(--orca-muted-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ck .icon-btn { flex: none; }
/* Summary line above the checks ("4 passing"): 32px, smaller text, chevron at 11px. */
.ck-sum { display: flex; align-items: center; height: 32px; padding: 0 8px 0 12px; border-bottom: 1px solid var(--orca-border); font-size: 11px; color: var(--orca-muted-foreground); cursor: pointer; user-select: none; }
.ck-sum:hover { background: color-mix(in srgb, var(--orca-accent) 50%, transparent); }
.ck-sum .chev { transform: rotate(-90deg); }
.ck-sum.open .chev { transform: none; }
.ck-sum .st { margin-left: 10px; }
.ck-sum span { margin-left: 4px; }
.steps { padding: 0 0 2px; }
.sec-title, .ck-sum .sec-title { margin-left: 3px; font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--orca-muted-foreground); }
.ck-sum .sec-title + .st { margin-left: 10px; }
.ck-detail { margin: 0 10px 6px 30px; padding: 8px 0 4px 12px; border-left: 1px solid var(--orca-border); }
.ck-dhead { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 500; color: var(--orca-foreground); }
.ck-dhead > span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ck-view { flex: none; display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--orca-border); font-size: 11.5px; color: var(--orca-foreground); }
.ck-view:hover { background: var(--orca-accent); }
.ck-meta { display: flex; flex-wrap: wrap; gap: 2px 12px; margin-top: 6px; font-size: 11.5px; color: var(--orca-muted-foreground); }
.ck-meta .mono { font-family: var(--orca-font-mono, ui-monospace, monospace); font-size: 11px; }
.ck-label { margin: 10px 0 2px; font-size: 10.5px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--orca-muted-foreground); }
.ck-sum .sec-num { margin-left: 4px; font-size: 12px; font-weight: 600; color: var(--orca-muted-foreground); }
.n-pill { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 16px; padding: 0 5px; border-radius: 8px; background: color-mix(in srgb, var(--orca-foreground) 10%, transparent); font-size: 10.5px; font-variant-numeric: tabular-nums; }
.cm-tabs { margin: 8px 10px 4px 14px; }
.cm-list { padding: 4px 10px 8px 14px; display: flex; flex-direction: column; gap: 8px; }
.cm { border: 1px solid var(--orca-border); border-radius: 8px; padding: 10px 12px; min-width: 0; }
.cm-head { display: flex; align-items: center; gap: 8px; }
.cm-av { flex: none; width: 20px; height: 20px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--orca-foreground) 12%, transparent); font-size: 10.5px; font-weight: 600; }
.cm-av.bot { border-radius: 5px; }
img.cm-av { object-fit: cover; background: none; }
.cm-who { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 6px; font-size: 12px; color: var(--orca-muted-foreground); white-space: nowrap; overflow: hidden; }
.cm-who b { color: var(--orca-foreground); font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
.md { margin-top: 8px; font-size: 12.5px; line-height: 1.5; color: var(--orca-foreground); overflow-wrap: anywhere; }
.md > * { margin: 0 0 6px; } .md > :last-child { margin-bottom: 0; }
.md h3 { font-size: 13.5px; font-weight: 600; } .md h4 { font-size: 12.5px; font-weight: 600; }
.md ul, .md ol { padding-left: 18px; }
.md code { padding: 0 4px; border-radius: 4px; background: color-mix(in srgb, var(--orca-foreground) 10%, transparent); font-family: var(--orca-font-mono, ui-monospace, monospace); font-size: 11.5px; }
.md pre { padding: 6px 8px; border-radius: 6px; background: color-mix(in srgb, var(--orca-foreground) 6%, transparent); font-family: var(--orca-font-mono, ui-monospace, monospace); font-size: 11px; white-space: pre-wrap; max-height: 240px; overflow: auto; }
.md blockquote { padding-left: 8px; border-left: 2px solid var(--orca-border); color: var(--orca-muted-foreground); }
.md a { color: var(--orca-foreground); text-decoration: underline; text-underline-offset: 2px; }
.step { display: flex; align-items: center; gap: 8px; min-height: 24px; font-size: 12px; color: var(--orca-muted-foreground); }
.step span { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pane-empty { padding: 14px 10px 16px 14px; font-size: 12.5px; line-height: 1.5; color: var(--orca-muted-foreground); }
.who { display: flex; align-items: center; gap: 8px; min-height: 28px; padding: 0 10px 0 36px; font-size: 12.5px; }
.who .login { flex: 1; min-width: 0; color: var(--orca-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.who .rstate { font-size: 12px; }
/* Agent footer, anchored to the bottom like Orca's Agent Session History bar (measured: 32px rows, icon at 14px, text
   at 32px, time and chevron on the right). The bar stays on top; expanding grows the footer upward with the sessions
   and the open session's output underneath. */
.footer { position: fixed; left: 0; right: 0; bottom: 0; z-index: 4; background: var(--orca-background); border-top: 1px solid var(--orca-border); }
.f-bar { display: flex; align-items: center; gap: 0; height: 32px; padding: 0 10px 0 14px; cursor: pointer; user-select: none; font-size: 13px; color: var(--orca-muted-foreground); }
.f-bar:hover { background: color-mix(in srgb, var(--orca-accent) 50%, transparent); }
.f-bar:focus-visible { outline: 1px solid var(--orca-ring); outline-offset: -1px; }
.f-bar .f-title { flex: 1; min-width: 0; margin-left: 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.f-bar .f-title b { font-weight: 500; color: var(--orca-foreground); }
.f-bar .f-when { flex: none; margin-left: 8px; font-size: 11px; font-variant-numeric: tabular-nums; }
.f-bar .f-setup { color: var(--orca-foreground); font-weight: 500; text-decoration: underline; text-decoration-color: color-mix(in srgb, var(--orca-foreground) 35%, transparent); text-underline-offset: 2px; }
.f-bar .f-gear.unset { position: relative; }
.f-bar .f-gear.unset::after { content: ""; position: absolute; top: 3px; right: 3px; width: 5px; height: 5px; border-radius: 50%; background: #fe9a00; }
.f-bar .f-gear { margin-left: 4px; width: 22px; height: 22px; }
.f-bar .chev { margin-left: 8px; transform: rotate(180deg); }
.footer.open .f-bar .chev { transform: none; }
.f-body { border-top: 1px solid var(--orca-border); background: color-mix(in srgb, var(--orca-foreground) 4%, transparent); }
.f-row { display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 6px 0 14px; border-bottom: 1px solid var(--orca-border); font-size: 12.5px; cursor: pointer; }
.f-row:hover { background: color-mix(in srgb, var(--orca-foreground) 4%, transparent); }
.f-row.sel { background: color-mix(in srgb, var(--orca-foreground) 7%, transparent); }
.f-row .f-label { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--orca-foreground); }
.f-row .f-state { flex: none; font-size: 11px; color: var(--orca-muted-foreground); font-variant-numeric: tabular-nums; }
.f-row .icon-btn { width: 22px; height: 22px; }
.f-out { margin: 0; max-height: 200px; overflow: auto; padding: 8px 12px 10px 14px; font-family: var(--orca-font-mono, ui-monospace, monospace); font-size: 10.5px; line-height: 1.5; color: var(--orca-muted-foreground); white-space: pre-wrap; overflow-wrap: anywhere; }
.f-reply { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 6px 10px 10px 14px; border-top: 1px solid var(--orca-border); }
.f-choice { display: inline-flex; align-items: center; gap: 5px; max-width: 100%; height: 24px; padding: 0 8px; border: 1px solid var(--orca-border); border-radius: 6px; font-size: 12px; color: var(--orca-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.f-choice:hover { background: var(--orca-accent); }
.f-choice .k { color: var(--orca-muted-foreground); font-variant-numeric: tabular-nums; }
.f-input { flex: 1 1 140px; min-width: 0; height: 24px; padding: 0 8px; border: 1px solid var(--orca-border); border-radius: 6px; background: transparent; color: var(--orca-foreground); font: inherit; font-size: 12px; }
.f-input:focus { outline: 1px solid var(--orca-ring); outline-offset: -1px; }
.f-out.empty { font-family: inherit; font-size: 12px; }
/* Agents view: a full-panel page over the tabs, opened from the footer's gear. One row per action group with an
   agent picker and a model picker, styled like the Changes filter picker. */
.agents { position: fixed; inset: 0; z-index: 6; overflow: auto; background: var(--orca-background); }
.agents[hidden] { display: none; }
.ag-head { position: sticky; top: 0; display: flex; align-items: center; gap: 4px; height: 40px; padding: 0 10px 0 8px; border-bottom: 1px solid var(--orca-border); background: var(--orca-background); font-size: 13px; font-weight: 500; }
.ag-head .ag-title { flex: 1; }
.ag-intro { margin: 0; padding: 10px 14px 6px; font-size: 12px; line-height: 1.45; color: var(--orca-muted-foreground); }
.ag-row { padding: 9px 10px 9px 14px; border-bottom: 1px solid var(--orca-border); }
.ag-row .ag-label { display: flex; align-items: baseline; gap: 6px; font-size: 13px; color: var(--orca-foreground); }
.ag-row .ag-detail { flex: 1; min-width: 0; font-size: 11.5px; color: var(--orca-muted-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ag-row .ag-picks { display: flex; align-items: center; gap: 4px; margin-top: 4px; }
.ag-row .picker { font-size: 12px; font-weight: 400; color: var(--orca-muted-foreground); padding: 2px 4px; margin-left: -4px; border-radius: 4px; max-width: 60%; }
.ag-row .picker span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ag-row .picker:hover { opacity: 1; color: var(--orca-foreground); background: color-mix(in srgb, var(--orca-foreground) 7%, transparent); }
.ag-row .ag-sep { color: var(--orca-muted-foreground); font-size: 12px; }
.ag-foot { display: flex; justify-content: flex-end; padding: 10px 10px 14px; }
.ag-foot button { font-size: 12px; color: var(--orca-muted-foreground); padding: 2px 4px; border-radius: 4px; }
.ag-foot button:hover { color: var(--orca-foreground); }
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
/* Commit all, on the Uncommitted header: subtle muted text, brightening on hover. */
.commit-btn { flex: none; display: inline-flex; align-items: center; gap: 4px; padding: 2px 4px; border-radius: 4px; color: var(--orca-muted-foreground); font-size: 12px; font-weight: 400; letter-spacing: 0; text-transform: none; }
.commit-btn:hover { color: var(--orca-foreground); }
.commit-btn:disabled { opacity: 0.5; cursor: default; }
/* Auto beside Create PR: quiet text with a sparkle, like Commit all. */
.empty .e-auto { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; color: var(--orca-muted-foreground); }
.empty .e-auto:hover { color: var(--orca-foreground); }
.empty .e-auto:disabled { opacity: 0.5; cursor: default; }
.empty .e-auto.busy:disabled { opacity: 1; color: var(--orca-foreground); }
.empty .e-action:disabled { opacity: 0.4; cursor: default; }
.empty .e-link:disabled { opacity: 0.4; cursor: default; text-decoration-color: currentColor; }
/* No checks: Orca's PR tab block, an 80px section with muted text centred in it, aligned just inside the PR icon. */
.checks-empty.compact { height: 36px; }
.ck-sum.ck-empty { cursor: default; }
.ck-sum.ck-empty:hover { background: none; }
.ck-sum.ck-empty .chev { visibility: hidden; }
.desc-body { margin: 0; padding: 8px 12px 12px 33px; border-bottom: 1px solid var(--orca-border); }
.desc-edit { display: flex; flex-direction: column; gap: 8px; padding: 8px 12px 12px 33px; border-bottom: 1px solid var(--orca-border); }
.desc-edit textarea { min-height: 60px; max-height: 480px; overflow-y: auto; resize: none; padding: 6px 8px; border-radius: 6px; border: 1px solid var(--orca-input); background: color-mix(in srgb, var(--orca-foreground) 4%, transparent); color: var(--orca-foreground); font: inherit; font-size: 12.5px; line-height: 1.5; }
.desc-edit textarea:focus { outline: 1px solid var(--orca-ring); }
.desc-actions { display: flex; justify-content: flex-end; gap: 6px; }
.desc-actions button { height: 24px; padding: 0 10px; border-radius: 6px; font-size: 12px; font-weight: 500; }
.desc-actions .save { background: var(--orca-foreground); color: var(--orca-background); }
.desc-actions .save:disabled { opacity: 0.5; }
.desc-actions .cancel { color: var(--orca-muted-foreground); }
.desc-actions .cancel:hover { color: var(--orca-foreground); }
.desc-head .rename-btn { opacity: 0; width: 20px; height: 20px; flex: none; margin-left: 6px; }
.desc-head:hover .rename-btn, .desc-head:focus-within .rename-btn { opacity: 1; }
.ck-explain { padding: 8px 12px 10px 33px; border-bottom: 1px solid var(--orca-border); font-size: 12px; line-height: 1.5; color: var(--orca-muted-foreground); }
.ck-sum .ck-counts { display: inline-flex; align-items: center; gap: 12px; margin-left: 10px; min-width: 0; overflow: hidden; white-space: nowrap; }
.ck-sum .ck-count { display: inline-flex; align-items: center; gap: 5px; margin-left: 0; font-size: 12px; color: var(--orca-muted-foreground); }
.ck-sum .ck-count svg { flex: none; }
.ck-sum .ck-status { margin-left: 10px; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ck-sum .ck-link { margin-left: auto; flex: none; }
.ck-sum .ck-note + .ck-link { margin-left: 4px; }
.checks-empty { display: flex; align-items: center; height: 36px; padding: 0 10px 0 14px; border-bottom: 1px solid var(--orca-border); font-size: 12px; color: var(--orca-muted-foreground); }
.ck-sum .ck-note { margin-left: auto; padding-left: 8px; font-family: var(--orca-font-mono, ui-monospace, monospace); font-size: 10.5px; opacity: 0.8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* Commits list rows: graph, message, then push/pull mark, age and short SHA on the right. */
.c-row { display: flex; align-items: center; height: 24px; padding: 0 12px 0 21px; font-size: 12.5px; user-select: none; }
.c-row.link { cursor: pointer; }
.c-more { display: block; height: 26px; padding: 0 12px 0 31px; font-size: 12px; color: var(--orca-muted-foreground); }
.c-more:hover { color: var(--orca-foreground); }
.c-row.link:hover { background: color-mix(in srgb, var(--orca-accent) 60%, transparent); }
.c-row:focus-visible { outline: 1px solid var(--orca-ring); outline-offset: -1px; }
.c-row .g-cell { flex: none; margin-right: 6px; }
.c-row .c-msg { flex: 1; min-width: 0; color: var(--orca-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.c-row .c-mark { flex: none; margin-left: 6px; font-size: 11px; color: var(--mod); }
.c-row .c-when { flex: none; margin-left: 8px; font-size: 11px; color: var(--orca-muted-foreground); font-variant-numeric: tabular-nums; }
.c-row .c-sha { flex: none; width: 52px; margin-left: 8px; text-align: right; font-family: var(--orca-font-mono, ui-monospace, monospace); font-size: 10.5px; color: var(--orca-muted-foreground); }
[hidden] { display: none !important; }
`;

// Icons: Lucide-style 24px stroke paths (ISC licence), tinted with currentColor.
const PAGE = "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z M14 2v4a2 2 0 0 0 2 2h4";
const PATHS: Record<Icon | "wand" | "check" | "loader" | "sparkles" | "alert" | "files" | "chevron-right" | "folder" | "folder-open" | "chevron" | "refresh" | "settings" | "close" | "up" | "down" | "open" | "branch" | "pr" | "check-circle" | "x-circle" | "clock" | "dot-circle" | "eye" | "comment" | "list" | "tree" | "diff" | "trash" | "more" | "ready" | "merge" | "arrow-up" | "arrow-down" | "rebase" | "pencil" | "linear" | "cloud-up" | "pr-close", string> = {
  // Lucide wand-sparkles.
  wand: "m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72 M14 7l3 3 M5 6v4 M19 14v4 M10 2v2 M7 8H3 M21 16h-4 M11 3H9",
  check: "M20 6 9 17l-5-5",
  loader: "M21 12a9 9 0 1 1-6.22-8.56",
  sparkles: "M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z M20 3v4 M22 5h-4 M4 17v2 M5 18H3",
  alert: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3 M12 9v4 M12 17h.01",
  files: "M20 7h-3a2 2 0 0 1-2-2V2 M9 18a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h7l4 4v10a2 2 0 0 1-2 2Z M3 7.6v12.8A1.6 1.6 0 0 0 4.6 22h9.8",
  "chevron-right": "m9 18 6-6-6-6",
  "pr-close": "M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 9v12 M18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M18 11v4 M15 3l6 6 M21 3l-6 6",
  pr: "M18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M13 6h3a2 2 0 0 1 2 2v7 M6 9v12",
  trash: "M3 6h18 M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6 M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2 M10 11v6 M14 11v6",
  more: "M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z M19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z M5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z",
  ready: "M18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 9v12 M13 6h3a2 2 0 0 1 2 2v7 M15 3l-2 3 2 3",
  linear: "M3 13.5 10.5 21 M3 9.8 14.2 21 M3.6 6.9 17.1 20.4 M5.3 4.6 19.4 18.7 M7.7 3.3 20.7 16.3 M11 3 21 13",
  pencil: "M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z M15 5l4 4",
  "cloud-up": "M12 13v8 M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2 M8 17l4-4 4 4",
  "arrow-up": "M12 19V5 M5 12l7-7 7 7",
  "arrow-down": "M12 5v14 M19 12l-7 7-7-7",
  rebase: "M6 3v12 M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M18 9c0 6-12 3-12 9",
  merge: "M18 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 21V9a9 9 0 0 0 9 9",
  "check-circle": "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z M9 12l2 2 4-4",
  "x-circle": "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z M15 9l-6 6 M9 9l6 6",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z M12 6v6l4 2",
  "dot-circle": "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  comment: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  diff: PAGE + " M12 10v6 M9 13h6 M9 18.5h6",
  list: "M3 6h.01 M8 6h13 M3 12h.01 M8 12h13 M3 18h.01 M8 18h13",
  tree: "M21 12h-8 M21 6H8 M21 18h-8 M3 6v4c0 1.1.9 2 2 2h3 M3 10v6c0 1.1.9 2 2 2h3",
  branch: "M6 3v12 M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M18 9a9 9 0 0 1-9 9",
  code: PAGE + " M10 12.5 8 15l2 2.5 M14 12.5l2 2.5-2 2.5",
  text: PAGE + " M10 9H8 M16 13H8 M16 17H8",
  config: PAGE + " M8 12h3 M8 16h8 M13 12h3",
  image: PAGE + " M10 13a1 1 0 1 1-2 0 1 1 0 0 1 2 0 M20 17l-3.1-3.1a2 2 0 0 0-2.8 0L8 20",
  file: PAGE,
  package: "M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z M12 22V12 M3.3 7 12 12l8.7-5 M7.5 4.27l9 5.15",
  folder: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
  "folder-open": "m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2",
  chevron: "m6 9 6 6 6-6",
  refresh: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8 M21 3v5h-5 M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16 M8 16H3v5",
  settings: "M4 6h16 M4 12h16 M4 18h16 M8 4v4 M16 10v4 M10 16v4",
  close: "M18 6 6 18 M6 6l12 12",
  up: "m18 15-6-6-6 6",
  down: "m6 9 6 6 6-6",
  open: "M15 3h6v6 M10 14 21 3 M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"
};
function icon(name: keyof typeof PATHS, size = 16, cls = "") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("width", String(size)); svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round"); svg.setAttribute("aria-hidden", "true");
  if (cls) svg.setAttribute("class", cls);
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", PATHS[name]);
  svg.append(path);
  return svg;
}
type Child = Node | string | null | undefined | false;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<Record<string, string>> = {}, ...children: Child[]) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v !== undefined) node.setAttribute(k, v);
  for (const c of children) if (c) node.append(c);
  return node;
}
function iconButton(name: keyof typeof PATHS, label: string, onClick: () => void, disabled = false, size = 15) {
  const b = el("button", { class: "icon-btn", title: label, "aria-label": label }, icon(name, size));
  b.disabled = disabled;
  b.addEventListener("click", e => { e.stopPropagation(); onClick(); });
  return b;
}

// State
let data: Snapshot = { target: null };
let selected: FileChange | null = null;
let preview: { text: string; truncated: boolean } | null = null;
let error = "";
let filter = "all";
const closedFolders = new Set<string>();
const closedSections = new Set<string>();
let checksExpanded: boolean | null = null;
let descriptionOpen = false, commentsOpen = false, commentFilter: "all" | "humans" | "bots" = "all";
// Tabs under the pull request card: Local (changes), Remote (conflicts and GitHub checks), Reviews. Remembered in storage.
type Tab = "local" | "remote";
let tab: Tab = "local";
// Collapsed sections (file groups, Checks, Comments, Commits lists) and the comment filter are remembered per
// workspace. A workspace seen for the first time starts with Comments and both Commits lists collapsed. Individual
// check rows always start collapsed.
let sectionsFor = "";
function saveSections() { if (sectionsFor) void orca.storage.set("sections:" + sectionsFor, { closed: [...closedSections], commits: [...openCommitSections], checks: checksExpanded, description: descriptionOpen, comments: commentsOpen, commentFilter }).catch(() => undefined); }
function loadSections(id: string) {
  sectionsFor = id;
  closedSections.clear(); openCommitSections.clear(); checksExpanded = null; descriptionOpen = false; commentsOpen = false; commentFilter = "all";
  void orca.storage.get("sections:" + id).then(v => {
    const x = v as { closed?: unknown; commits?: unknown; checks?: unknown; description?: unknown; comments?: unknown; commentFilter?: unknown } | null;
    if (sectionsFor !== id || !x || typeof x !== "object") return;
    if (Array.isArray(x.closed)) for (const t of x.closed) if (typeof t === "string") closedSections.add(t);
    if (Array.isArray(x.commits)) for (const t of x.commits) if (typeof t === "string") openCommitSections.add(t);
    if (typeof x.checks === "boolean") checksExpanded = x.checks;
    if (typeof x.description === "boolean") descriptionOpen = x.description;
    if (typeof x.comments === "boolean") commentsOpen = x.comments;
    if (x.commentFilter === "all" || x.commentFilter === "humans" || x.commentFilter === "bots") commentFilter = x.commentFilter;
    render(true);
  }).catch(() => undefined);
}
void orca.storage.get("tab").then(v => { if (v === "local" || v === "remote") { tab = v; render(true); } }).catch(() => undefined);
// Expanded check rows (by details URL) and the job steps fetched for them.
const expandedChecks = new Set<string>();
const steps = new Map<string, { steps?: Step[]; error?: string }>();
let viewMode: "tree" | "list" = "tree";
let generation = 0, patchGeneration = 0, lastRendered = "";
// Right after a load or a workspace switch, Orca can report a focused workspace its list doesn't have yet. Treat that
// as loading for a short grace period instead of flashing "Workspace not found".
let settledAt = Date.now();
// Last snapshot and agent sessions per workspace, so switching back to a worktree draws it at once and refreshes
// behind it instead of flashing the empty view. Capped; the oldest entry goes first.
const snapCache = new Map<string, Snapshot>(), sessionCache = new Map<string, Session[]>();
function remember<T>(m: Map<string, T>, id: string, v: T) { m.delete(id); m.set(id, v); if (m.size > 30) m.delete(m.keys().next().value!); }
// Switching to a worktree with nothing cached draws a shell straight away: the name and branch from Orca's event and
// the PR number and title from the PR index, with placeholders for the rest. It can't be clicked (it has no real
// target for actions) and goes away with the first snapshot.
let shell: { branch: string } | null = null;
// The branch Orca named on the last switch, shown until Git reports one (even if GitHub answers first).
let eventBranch = "";
function endShell() { if (!shell) return; shell = null; document.body.classList.remove("holding"); }
let prHints = new Map<string, PrHint>();
async function loadPrHints() {
  try { prHints = new Map(Object.entries((await orca.plugin.request("prIndex", {}, { timeoutMs: 60000 })).prs)); render(); }
  catch { /* keep the last index; GitHub's full answer still arrives */ }
}
// The PR index entry for the shown worktree, while its full PR hasn't loaded.
function prHint(s: Snapshot) { return !s.pr && !s.prError && s.target ? prHints.get(s.target.id) : undefined; }
const GRACE_MS = 15000;

async function loadPatch(t: Target, f: FileChange) {
  const n = ++patchGeneration, g = generation;
  preview = null; render();
  try {
    const result = await orca.plugin.request("patch", { target: t, file: f });
    if (n === patchGeneration && g === generation) { preview = result; render(); }
  } catch (e) { if (n === patchGeneration && g === generation) { preview = { text: String(e), truncated: false }; render(); } }
}
// A refresh failure (for example while the plugin reloads) shows until the next refresh succeeds, then clears itself.
let errorFromRefresh = false;
async function refresh(pr: boolean, force = false) {
  const g = generation;
  try {
    const result = await orca.plugin.request("snapshot", { pr, force }, { timeoutMs: 120000 });
    if (g !== generation) return;
    if (data.target?.id !== result.target?.id) { selected = null; preview = null; ++patchGeneration; }
    // The worker clears fields (prError once a PR is found, pr once it's gone) by leaving them out, and JSON drops
    // them, so a plain spread would keep the old values. Reset the fields this kind of snapshot owns first.
    const owned = pr ? ["pr", "prError", "runs", "runsSha", "runsBranch", "runsError"] as const : ["changes", "gitError"] as const;
    const base: Snapshot = { ...data };
    if (data.target?.id === result.target?.id) for (const k of owned) delete base[k];
    data = { ...base, ...result };
    if (data.target) remember(snapCache, data.target.id, data);
    endShell();
    if (errorFromRefresh) { error = ""; errorFromRefresh = false; }
    if (configBox.hidden) urlInput.value = result.override || "";
    render();
    if (!pr && selected && result.target) {
      const still = result.changes?.files.find(x => fileKey(x) === fileKey(selected!));
      if (still) await loadPatch(result.target, still); else { selected = null; preview = null; render(); }
    }
  } catch (e) { if (g === generation) { endShell(); error = String(e instanceof Error ? e.message : e); errorFromRefresh = true; render(true); } }
}
let revealPreview = false;
function choose(t: Target, f: FileChange) { selected = f; revealPreview = true; void loadPatch(t, f); }
// Clicking a row opens the working-tree file in an Orca editor tab, like the stock Changes tab's Open File.
// Orca offers plugins no diff view, so deleted files (nothing left to open) show the inline patch instead.
let opened: string | null = null;
// The diff icon (and a click on a deleted file) toggles: a second press on the same file closes the preview.
function toggleDiff(t: Target, f: FileChange) {
  if (selected && fileKey(selected) === fileKey(f)) closePreview(); else choose(t, f);
}
async function activate(t: Target, f: FileChange) {
  if (f.status === "D") { toggleDiff(t, f); return; }
  opened = fileKey(f);
  if (selected) closePreview(); else render(true);
  try { await orca.plugin.request("open", { target: t, file: f }); }
  catch (e) { error = String(e instanceof Error ? e.message : e); render(true); }
}
function closePreview() { selected = null; preview = null; ++patchGeneration; render(true); }

// Static chrome: header, filter row, configure form. Built once so typing and focus survive refreshes.
document.head.append(el("style", {}, CSS));
// Orca's --orca-font-sans names "Geist" first, but frames do not get the copy Orca loads for itself.
// Registering the bundled file under that name lets the theme stack resolve to it, and a custom UI font still wins (SIL OFL, assets/fonts/geist-license.txt).
const fontUrl = (file: string) => new URL("../assets/fonts/" + file, import.meta.url).href;
document.head.append(el("style", {}, `@font-face { font-family: "Geist"; src: url("${fontUrl("Geist-Variable.woff2")}") format("woff2"); font-weight: 100 900; }`));
const select = el("select", { "aria-label": "Show" });
for (const [value, label] of [["all", "All changes"], ["committed", "Committed"], ["uncommitted", "Uncommitted"]]) select.append(el("option", { value }, label));
const pickerLabel = el("span", {}, "All changes");
select.addEventListener("change", () => { filter = select.value; pickerLabel.textContent = select.selectedOptions[0]?.textContent || ""; render(true); });
const total = el("span", { class: "total" });
const urlInput = el("input", { type: "text", placeholder: "Automatic from current branch", maxlength: "500", id: "pr-url" });
const configBox = el("div", { class: "config" },
  el("label", { for: "pr-url" }, "Pull request URL"), urlInput,
  el("div", { class: "actions" },
    (() => { const b = el("button", { class: "btn ghost" }, "Cancel"); b.addEventListener("click", () => { configBox.hidden = true; urlInput.value = data.override || ""; }); return b; })(),
    (() => { const b = el("button", { class: "btn primary" }, "Save"); b.addEventListener("click", () => void saveConfig()); return b; })()));
configBox.hidden = true;
urlInput.addEventListener("keydown", e => { if (e.key === "Enter") void saveConfig(); if (e.key === "Escape") configBox.hidden = true; });
async function saveConfig() {
  const t = data.target;
  if (!t) return;
  try { await orca.plugin.request("configure", { target: t, url: urlInput.value.trim() }); configBox.hidden = true; void refresh(true, true); }
  catch (e) { error = String(e); render(true); }
}
// Header: branch and PR action on top, workspace and line totals below, like Orca's own panel headers.
// Tabs are expected to go between the header and the filter row.
const branchName = el("div", { class: "t-sub" }, "Loading…");
const wsName = el("span", { class: "sync" });
const plusTotal = el("span", { class: "plus" }), minusTotal = el("span", { class: "minus" });
// List or tree, remembered in the plugin's own storage like the stock tab's view option.
const viewToggle = el("span");
function drawViewToggle() {
  const next = viewMode === "tree" ? "list" : "tree";
  viewToggle.replaceChildren(iconButton(next, next === "list" ? "View as list" : "View as tree", () => {
    viewMode = next; drawViewToggle(); render(true);
    void orca.storage.set("viewMode", viewMode).catch(() => undefined);
  }));
}
drawViewToggle();
void orca.storage.get("viewMode").then(v => { if (v === "list" || v === "tree") { viewMode = v; drawViewToggle(); render(true); } }).catch(() => undefined);
const content = el("div");
const prSlot = el("div");
const wsLabel = el("div", { class: "t-title" });
const syncSlot = el("div", { class: "sync-bar" });
// Rename: built once so typing survives the 3-second refresh.
const renameInput = el("input", { type: "text", maxlength: "120", "aria-label": "Workspace name" });
const renameSave = el("button", { class: "save" }, "Save");
const renameForm = el("div", { class: "rename-form" }, renameInput, renameSave);
renameForm.hidden = true;
const renameBtn = iconButton("pencil", "Rename workspace", () => startRename());
renameBtn.classList.add("rename-btn");
const projIconSlot = el("span", { style: "display:inline-flex" }, icon("folder", 15, "project-icon"));
// Regenerate the name like the workspace-title-shortcut plugin.
const autoBtn = iconButton("wand", "Regenerate the name from the pull request title, a linked issue, the branch or the latest commit", () => void autoName(), false, 12);
autoBtn.classList.add("auto-btn");
// Rename and regenerate show on hover; issue badges sit at the line's right end.
const titleLine = el("div", { class: "t-line" }, projIconSlot, wsLabel, renameBtn, autoBtn, renameForm);
async function autoName() {
  const t = data.target;
  if (!t) return;
  autoBtn.disabled = true;
  try {
    const result = await orca.plugin.request("autoName", { target: t });
    if (result.name) data = { ...data, target: { ...t, name: result.name } };
    render(true);
  } catch (e) { error = String(e instanceof Error ? e.message : e); render(true); }
  autoBtn.disabled = false;
}
// Project icon: the GitHub owner's avatar like Orca's sidebar, falling back to the folder icon.
let iconFor_ = "";
async function loadProjectIcon(t: Target) {
  if (iconFor_ === t.id) return;
  iconFor_ = t.id;
  try {
    const { dataUrl } = await orca.plugin.request("projectIcon", { target: t });
    if (iconFor_ !== t.id) return;
    if (dataUrl) { const img = el("img", { class: "proj-img", alt: "" }); img.src = dataUrl; img.addEventListener("error", () => projIconSlot.replaceChildren(icon("folder", 15, "project-icon"))); projIconSlot.replaceChildren(img); }
    else projIconSlot.replaceChildren(icon("folder", 15, "project-icon"));
  } catch { projIconSlot.replaceChildren(icon("folder", 15, "project-icon")); }
}
// Issue badges: Linear from the branch name, GitHub from the issues the PR closes. Plugins can only open the default
// browser, so any click opens it there (Orca's own Cmd+click browser isn't available to plugins).
const badgeSlot = el("div", { class: "badges" });
titleLine.append(badgeSlot);
let linearWorkspace = "";
// Agent routing from the worker (the Agents view edits it). agentSetting is the Pull request group's agent, for
// wording such as Auto's tooltip.
let agentSetting = "claude";
let routing: { groups: { id: RouteGroup; label: string; detail: string }[]; routes: Routes; agents: AgentChoice[] } | null = null;
const readRoutes = () => void orca.plugin.request("routes", {}).then(r => { routing = r; agentSetting = r.routes.pr.agent; render(true); if (agentsOpen) drawAgents(); }).catch(() => undefined);
readRoutes();
orca.settings.onDidChange(({ key }) => { if (key === "agent") readRoutes(); });
void orca.settings.get("linearWorkspace").then(v => { linearWorkspace = typeof v === "string" ? v : ""; render(true); }).catch(() => undefined);
orca.settings.onDidChange(({ key }) => { if (key === "linearWorkspace") void orca.settings.get("linearWorkspace").then(v => { linearWorkspace = typeof v === "string" ? v : ""; render(true); }); });
// Linear links also come from PR comments (Linear's bot posts one), and the workspace from any Linear link seen is
// remembered, so a badge can link even when the setting is empty and this PR has no link.
let learnedLinear = "", issuesMenuOpen = false;
void orca.storage.get("linearSlug").then(v => { if (typeof v === "string") { learnedLinear = v; render(true); } }).catch(() => undefined);
function drawBadges(branch: string, pr: PullRequest | undefined) {
  const pattern = /https:\/\/linear\.app\/[\w-]+\/issue\/[A-Za-z][A-Za-z0-9]*-\d+/g;
  const fromComments = (pr?.commentList || []).flatMap(x => x.body.match(pattern) || []);
  const withLinks = pr && fromComments.length ? { ...pr, linearUrls: [...new Set([...(pr.linearUrls || []), ...fromComments])] } : pr;
  const seen = /^https:\/\/linear\.app\/([\w-]+)\//.exec(withLinks?.linearUrls?.[0] || "")?.[1];
  if (seen && seen !== learnedLinear) { learnedLinear = seen; void orca.storage.set("linearSlug", seen).catch(() => undefined); }
  const badges = issueBadges(branch, withLinks, linearWorkspace.trim() || learnedLinear);
  const open = (url: string) => { issuesMenuOpen = false; void orca.shell?.openExternal(url); render(true); };
  const mark = (b: IssueBadge) => b.kind === "linear" ? icon("linear", 11, "linear-mark") : githubMark(11);
  // One badge (the branch's own issue comes first), then "+N" for the rest; it lists them all on hover and opens a
  // menu of links on click.
  const first = badges[0], rest = badges.slice(1);
  const nodes: Node[] = [];
  if (first) {
    const node = el("span", { class: "badge " + first.kind + (first.url ? " link" : ""), title: first.hint, role: first.url ? "link" : "note", tabindex: first.url ? "0" : "-1" }, mark(first), first.label);
    if (first.url) { const url = first.url; node.addEventListener("click", () => open(url)); node.addEventListener("keydown", e => { if (e.key === "Enter") open(url); }); }
    nodes.push(node);
  }
  if (rest.length) {
    const more = el("button", { class: "badge link more", title: badges.length + " issues: " + badges.map(b => b.label).join(", "), "aria-haspopup": "menu", "aria-expanded": String(issuesMenuOpen) }, "+" + rest.length);
    more.addEventListener("click", () => { issuesMenuOpen = !issuesMenuOpen; render(true); });
    const wrap = el("span", { class: "menu-wrap" }, more);
    if (issuesMenuOpen) {
      const list = el("div", { class: "menu issues-menu", role: "menu" });
      for (const b of badges) {
        const item = el("button", { role: "menuitem", class: "m-item", title: b.hint }, mark(b), b.label);
        if (b.url) { const url = b.url; item.addEventListener("click", () => open(url)); } else item.disabled = true;
        list.append(item);
      }
      wrap.append(list);
    }
    nodes.push(wrap);
  }
  badgeSlot.replaceChildren(...nodes);
  badgeSlot.hidden = !badgeSlot.childNodes.length;
}
// GitHub mark: Octicons "mark-github" (MIT), drawn filled.
function githubMark(size: number) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16"); svg.setAttribute("width", String(size)); svg.setAttribute("height", String(size)); svg.setAttribute("fill", "currentColor"); svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z");
  svg.append(path);
  return svg;
}
function startRename() {
  if (!data.target) return;
  renameInput.value = data.target.name;
  wsLabel.hidden = true; renameBtn.hidden = true; autoBtn.hidden = true; renameForm.hidden = false;
  renameInput.focus(); renameInput.select();
}
function endRename() { wsLabel.hidden = false; renameBtn.hidden = false; autoBtn.hidden = false; renameForm.hidden = true; }
async function saveRename() {
  const t = data.target, name = renameInput.value.trim();
  if (!t || !name || name === t.name) { endRename(); return; }
  renameSave.disabled = true;
  try {
    const result = await orca.plugin.request("rename", { target: t, name });
    data = { ...data, target: { ...t, name: result.name } };
    endRename(); render(true);
  } catch (e) { error = String(e instanceof Error ? e.message : e); render(true); }
  renameSave.disabled = false;
}
renameSave.addEventListener("click", () => void saveRename());
renameInput.addEventListener("keydown", e => { if (e.key === "Enter") void saveRename(); if (e.key === "Escape") endRename(); });
const errorSlot = el("div");
const tabsBar = el("div", { class: "tabs", role: "tablist", "aria-label": "Pull request sections" });
const filterRow = el("div", { class: "filter-row" }, el("label", { class: "picker" }, pickerLabel, icon("chevron", 12, "chev"), select), total, el("div", { class: "spacer" }), viewToggle);
const localPane = el("div", { role: "tabpanel" }, filterRow, content);
const remoteBody = el("div");
const remotePane = el("div", { role: "tabpanel" }, prSlot, configBox, remoteBody);
// Agent and sync notices sit under the tabs so they show on Local and Remote alike.
const noticeSlot = el("div");
// Compact PR status on the branch line, right-aligned: the icon (coloured by state) and number. Opens Remote, where the full card is.
const prChip = el("button", { class: "pr-chip", hidden: "" });
prChip.addEventListener("click", () => openRemote());
// Switching to Remote fetches the PR right away when it's more than 10 seconds old, so checks and comments are
// current when you look; otherwise it refreshes every minute and after the panel's own actions.
function openRemote() {
  if (tab !== "remote") { tab = "remote"; void orca.storage.set("tab", "remote").catch(() => undefined); }
  if (data.target && Date.now() - (data.pr?.at || lastPr) > 10000) { lastPr = Date.now(); void refresh(true, true); }
  render(true);
}
function drawPrChip(p: PullRequest | PrHint | undefined) {
  prChip.hidden = !p;
  if (!p) { prChip.replaceChildren(); return; }
  const st = p.isDraft ? "draft" : p.state.toLowerCase();
  prChip.className = "pr-chip pr-" + st;
  prChip.title = "#" + p.number + " " + p.title.slice(0, 300) + " (" + (p.isDraft ? "Draft" : titleCase(p.state)) + "; open Remote for details)";
  // No readiness dot: the Remote tab's dot and the PR card already say it.
  prChip.replaceChildren(icon("pr", 13), el("span", { class: "num" }, "PR #" + p.number));
}
document.body.append(
  el("div", { class: "top" },
    el("div", { class: "top-row" },
      el("div", { class: "titles" },
        titleLine,
        el("div", { class: "t-line" }, icon("branch", 13, "branch-status"), branchName, prChip))),
    el("div", { class: "top-sub" }, wsName, el("span", { class: "totals" }, plusTotal, minusTotal)),
    syncSlot),
  errorSlot, tabsBar, noticeSlot, localPane, remotePane);
// Merged PR: which local commits it covered. from is the index (newest first) of the PR's merged head in the branch's
// commits, 0 when HEAD is that commit; null when the PR isn't merged or its head isn't in this branch's history.
function mergedState(s: Snapshot): { from: number; base: string; number: number } | null {
  const p = s.pr, c = s.changes;
  if (!p || p.state !== "MERGED" || !c || !p.headRefOid) return null;
  const from = c.head === p.headRefOid ? 0 : (c.commits || []).findIndex(x => x.sha === p.headRefOid);
  return from < 0 ? null : { from, base: (p.baseRefName || c.base || "main").replace(/^origin\//, ""), number: p.number };
}
function gapCount(s: Snapshot) { const g = localGap(s.changes); return g.files + g.commits; }
function gapText(g: { files: number; commits: number }) {
  return [g.files && g.files + " uncommitted file" + (g.files === 1 ? "" : "s"), g.commits && g.commits + " unpushed commit" + (g.commits === 1 ? "" : "s")].filter(Boolean).join(" and ");
}
// Above the merge button: nothing when everything local is in the PR; otherwise an amber line saying what's missing,
// clickable to open Local, where it gets committed and pushed.
function readinessLine(s: Snapshot) {
  const g = localGap(s.changes);
  if (!s.changes || (!g.files && !g.commits)) return null;
  const open = () => { tab = "local"; void orca.storage.set("tab", "local").catch(() => undefined); render(true); };
  const line = el("button", { class: "ready-line warn", title: "Open Local to commit and push" }, gapText(g) + (g.files + g.commits === 1 ? " isn't" : " aren't") + " in this PR");
  line.addEventListener("click", open);
  return line;
}
function drawTabs(s: Snapshot, fileCount: number) {
  const flags = tabAttention(s), p = s.pr;
  const items: [Tab, string, string, ReturnType<typeof tabAttention>["local"]][] = [
    // Local: an amber dot while anything isn't on GitHub yet (uncommitted files or unpushed commits).
    // Remote: a dot for readiness (red failing or conflicts, amber running or blocked, green ready), no count.
    ["local", "Local", "", flags.local || (gapCount(s) ? "warning" : null)],
    ["remote", "Remote", "", flags.remote || mergeReadiness(p, conflictsResolvedLocally(s))]];
  tabsBar.replaceChildren(...items.map(([id, label, n, flag]) => {
    const b = el("button", { class: "tab" + (tab === id ? " on" : ""), role: "tab", "aria-selected": String(tab === id), title: flag === "danger" ? (id === "local" ? "Conflicted files in this worktree" : "Failing checks or conflicts") : flag === "warning" ? "Checks still running" : "" },
      label, n ? el("span", { class: "n" }, n) : null, flag ? el("span", { class: "flag " + flag }) : null);
    if (id === "local" && !flags.local && gapCount(s)) b.title = gapText(localGap(s.changes)) + " not on GitHub yet";
    b.addEventListener("click", () => { if (tab === id) return; if (id === "remote") { openRemote(); return; } tab = id; void orca.storage.set("tab", id).catch(() => undefined); render(true); });
    return b;
  }));
}

function sectionHead(title: string, num: string, onToggle: () => void, open: boolean, extra?: Node | null) {
  const head = el("div", { class: "section-head" + (open ? "" : " closed"), role: "button", tabindex: "0", "aria-expanded": String(open) },
    icon("chevron", 14, "chev"), el("span", { class: "title" }, title), el("span", { class: "num" }, num), extra ? el("span", { class: "spacer" }) : null, extra || null);
  head.addEventListener("click", onToggle);
  head.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(); } });
  return head;
}
function toggleSection(title: string) { if (!closedSections.delete(title)) closedSections.add(title); saveSections(); render(true); }

function fileRow(t: Target, section: string, row: Row) {
  const pad = String(12 + row.depth * 12 + (row.type === "file" ? 12 : 0)) + "px";
  if (row.type === "dir") {
    const node = el("div", { class: "row dir" + (row.open ? "" : " closed"), role: "treeitem", tabindex: "0", "aria-expanded": String(row.open), style: "padding-left:" + pad },
      icon("chevron", 14, "chev"), icon(row.open ? "folder-open" : "folder", 15, "folder-icon"), el("span", { class: "name" }, row.name.slice(0, 500)),
      el("span", { class: "dircount" }, String(row.count)));
    const toggle = () => { const k = section + row.key; if (!closedFolders.delete(k)) closedFolders.add(k); render(true); };
    node.addEventListener("click", toggle);
    node.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
    return node;
  }
  const f = row.file, k = kind(f), added = count(f.added), deleted = count(f.deleted);
  const showing = selected !== null && fileKey(selected) === fileKey(f);
  const current = selected !== null ? showing : opened === fileKey(f);
  const node = el("div", { class: "row file" + (current ? " current" : "") + (f.status === "D" ? " deleted-file" : ""), role: "treeitem", tabindex: "0", title: (f.oldPath ? f.oldPath + " → " : "") + f.path, style: "padding-left:" + pad },
    icon(iconFor(row.name), 15, k), el("span", { class: "name" }, row.name.slice(0, 500), row.dir ? el("span", { class: "dir" }, row.dir.slice(0, 500)) : null),
    el("span", { class: "act" }, (() => { const b = iconButton("diff", showing ? "Hide diff" : "Show diff", () => toggleDiff(t, f)); if (showing) { b.classList.add("on"); b.setAttribute("aria-pressed", "true"); } return b; })()),
    el("span", { class: "meta" }, added ? el("span", { class: "plus" }, "+" + added) : null, deleted ? el("span", { class: "minus" }, "−" + deleted) : null, el("span", { class: "letter " + k }, letter(f))));
  node.addEventListener("click", () => void activate(t, f));
  node.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); void activate(t, f); } });
  return node;
}
function fileSection(t: Target, title: string, files: FileChange[], extra?: Node | null, merged?: { label: string; hint: string }) {
  if (files.length === 0) return null;
  const open = !closedSections.has(title);
  const head = sectionHead(merged ? merged.label : title, String(files.length), () => toggleSection(title), open, extra);
  if (merged) head.title = merged.hint;
  const wrap = el("div", { role: "tree", "aria-label": merged ? merged.label : title, class: merged ? "merged-section" : "" }, head);
  if (open) for (const row of (viewMode === "list" ? buildList(files) : buildTree(files, key => !closedFolders.has(title + key))).rows) wrap.append(fileRow(t, title, row));
  return wrap;
}
function previewCard(t: Target, f: FileChange, order: FileChange[]) {
  const i = order.findIndex(x => fileKey(x) === fileKey(f));
  const diff = el("div", { class: "diff", role: "table", "aria-label": "Diff of " + f.path.slice(0, 300) });
  const line = (kind: string, old: number | undefined, nw: number | undefined, text: string) =>
    kind === "hunk" || kind === "note" ? el("div", { class: kind }, el("span", { class: "code" }, text))
      : el("div", { class: kind }, el("span", { class: "ln" }, old === undefined ? "" : String(old)), el("span", { class: "ln" }, nw === undefined ? "" : String(nw)), el("span", { class: "code" }, text));
  if (!preview) diff.append(line("note", undefined, undefined, "Loading diff…"));
  else {
    const rows = parseDiff(preview.text, f.group === "Untracked");
    if (rows.length === 0) diff.append(line("note", undefined, undefined, "No text changes to show."));
    for (const r of rows) diff.append(line(r.kind, r.old, r.new, r.text));
  }
  return el("div", { class: "preview" },
    el("div", { class: "preview-head" },
      el("div", { class: "label" },
        el("div", { class: "file" }, f.path.slice(0, 1000)),
        el("div", { class: "sub" }, (f.oldPath ? "Renamed from " + f.oldPath.slice(0, 500) + " · " : "") + (f.group === "Committed" ? "Committed on branch · " + (data.changes?.base || "base") + " → HEAD" : f.group === "Staged" ? "HEAD → index" : f.group === "Unstaged" ? "Index → working tree" : "Untracked file"))),
      iconButton("up", "Previous file", () => choose(t, order[i - 1]), i <= 0),
      iconButton("down", "Next file", () => choose(t, order[i + 1]), i < 0 || i >= order.length - 1),
      f.status !== "D" ? iconButton("open", "Open file", async () => { try { await orca.plugin.request("open", { target: t, file: f }); } catch (e) { error = String(e); render(true); } }) : null,
      iconButton("close", "Close preview", closePreview)),
    preview?.truncated ? el("div", { class: "callout" }, "Patch truncated at 64 KiB.") : null,
    diff);
}
function emptyView(e: Empty, cls = "") {
  const box = el("div", { class: "empty" + (cls ? " " + cls : ""), role: "status" },
    el("div", { class: "e-title" }, e.icon ? icon(e.icon, 16, "prcard-icon") : null, el("span", {}, e.title)), el("div", { class: "e-body" }, e.body),
    e.detail ? el("div", { class: "e-detail" }, e.detail.slice(0, 600)) : null);
  if (cls === "compact") box.setAttribute("title", [e.title, e.body, e.detail].filter(Boolean).join("\n"));
  const doAction = (does: Empty["action"] extends infer A ? A extends { does: infer D } ? D : never : never) => {
    if (does === "link-pr") { configBox.hidden = false; urlInput.focus(); }
    else if (does === "publish") void launch({ action: "publish" }, "publish the branch");
    else if (does === "create-pr") openPrForm();
    else if (does === "create-pr-auto") void startAutoPr();
    else { error = ""; void refresh(false); void refresh(true, true); }
  };
  if (e.action || e.secondary) {
    const row = el("div", { class: "e-actions" });
    // While Auto works, every choice here is disabled and Auto shows a spinner.
    const busy = Boolean(e.auto) && autoPrBusy();
    if (e.auto && e.action) {
      // Split button: Auto create leads; the caret offers the form, as a ready or draft PR.
      const a = e.auto, agent = AGENT_NAMES[agentSetting] || agentSetting;
      const main = el("button", { class: "main" + (busy ? " busy" : ""), title: busy ? agent + " is creating the pull request; follow it in the activity footer" : agent + " writes the title and description and opens the pull request" }, busy ? icon("loader", 13, "spin") : icon("sparkles", 13), a.label);
      main.disabled = busy; main.addEventListener("click", () => doAction(a.does));
      const caret = el("button", { class: "caret", title: "More ways to create", "aria-haspopup": "menu" }, icon("down", 13));
      caret.disabled = busy; caret.addEventListener("click", () => { createMenuOpen = !createMenuOpen; render(true); });
      const wrap = el("div", { class: "sync-split create-split menu-wrap" }, main, caret);
      if (createMenuOpen && !busy) {
        const item = (label: string, draft: boolean) => { const b = el("button", {}, label); b.addEventListener("click", () => { createMenuOpen = false; prDraft.checked = draft; prDraft.dispatchEvent(new Event("change")); openPrForm(); }); return b; };
        const link = el("button", {}, "Link a pull request"); link.addEventListener("click", () => { createMenuOpen = false; doAction("link-pr"); render(true); });
        wrap.append(el("div", { class: "menu", role: "menu" }, item("Create PR", false), item("Create draft PR", true), link));
      }
      row.append(wrap);
    } else {
      if (e.action) { const a = e.action; const b = el("button", { class: "e-action" }, a.label); b.disabled = busy; b.addEventListener("click", () => doAction(a.does)); row.append(b); }
      if (e.secondary) { const a = e.secondary; const b = el("button", { class: "e-link" }, a.label); b.disabled = busy; b.addEventListener("click", () => doAction(a.does)); row.append(b); }
    }
    box.append(row);
  }
  return box;
}
function callout(text: string, title?: string, danger = false) {
  return el("div", { class: "callout" + (danger ? " danger" : "") }, title ? el("b", {}, title) : null, text.slice(0, 2000));
}
// Agent hand-off: every PR action except merge opens the agent chosen in the plugin's settings with a fixed prompt.
// Successes clear after 12 seconds; failures stay until the next action or a dismiss click.
// noticeFor: the workspace the notice is about; switching to another workspace clears it.
let notice = "", noticeTone: "success" | "danger" = "success", noticeTerminal = "", noticeFor = "", noticeTimer: ReturnType<typeof setTimeout> | undefined;
let menuOpen = false, confirmDelete = false, confirmAbort = false, mergeMenuOpen = false, confirmMerge = false, confirmClose = false, merging = false;
let mergeMethod: MergeMethod = "merge";
void orca.storage.get("mergeMethod").then(v => { if (v === "merge" || v === "squash" || v === "rebase") { mergeMethod = v; render(true); } }).catch(() => undefined);
const MERGE_LABELS: Record<MergeMethod, string> = { merge: "Create merge commit", squash: "Squash and merge", rebase: "Rebase and merge" };
const MERGE_CONFIRM: Record<MergeMethod, string> = { merge: "with a merge commit", squash: "as one squashed commit", rebase: "by rebasing its commits" };
async function mergePr(p: PullRequest) {
  const t = data.target;
  if (!t) return;
  merging = true; render(true);
  try {
    await orca.plugin.request("merge", { target: t, url: p.url, number: p.number, method: mergeMethod, headRefOid: p.headRefOid }, { timeoutMs: 60000 });
    showNotice("success", "Merged #" + p.number + " (" + MERGE_LABELS[mergeMethod].toLowerCase() + ").");
    void refresh(true, true);
  } catch (e) { showNotice("danger", "Couldn't merge #" + p.number + ": " + reason(e)); }
  merging = false; confirmMerge = false;
  render(true);
}
// Commit all: your agent stages everything, writes the message in the repository's style and commits, without pushing.
// It runs in the background; the footer's bar shows it, and expands only when you click it.
function startCommitAll() {
  void (async () => {
    const id = await launch({ action: "commit-all", background: true }, "commit all changes");
    if (id) { commitTerminal = id; commitStarted = Date.now(); render(true); }
  })();
}
function commitAllButton(n: number) {
  const busy = commitBusy();
  const b = el("button", { class: "commit-btn", title: busy ? "Your agent is committing; follow it in the activity footer" : "Your agent commits all " + n + " changed file" + (n === 1 ? "" : "s") + " with a message in this repository's style. It doesn't push." }, busy ? icon("refresh", 12, "spin") : null, busy ? "Committing" : "Commit all");
  b.disabled = busy;
  b.addEventListener("click", e => {
    e.stopPropagation();
    startCommitAll();
  });
  b.addEventListener("keydown", e => e.stopPropagation());
  return b;
}
// Push, Pull and Publish: the worker runs Git directly (no agent). The footer lists the run with its output, and the
// notice gives the one-line outcome, green or red.
async function runSync(action: "push" | "pull" | "publish" | "merge" | "rebase" | "abort") {
  const t = data.target;
  if (!t || launching.has(action)) return;
  launching.add(action); render(true);
  // Poll just after the worker records the run, so the footer shows it working.
  const done = new Promise<void>(res => setTimeout(() => void pollActivity().finally(res), 400));
  try {
    const r = await orca.plugin.request("sync", { target: t, action }, { timeoutMs: 150000 });
    // Success speaks for itself (the spinner stops and the counts update); only failures get a notice.
    if (!r.ok) showNotice("danger", r.summary);
    void refresh(false); void refresh(true, true);
  } catch (e) { showNotice("danger", "Couldn't " + action + ": " + reason(e)); }
  launching.delete(action);
  await done; void pollActivity();
  render(true);
}
// Mark ready for review: gh pr ready in the worker, listed in the footer; only failures get a notice.
async function markReady(pr: number) {
  const t = data.target;
  if (!t || launching.has("ready")) return;
  launching.add("ready"); render(true);
  const done = new Promise<void>(res => setTimeout(() => void pollActivity().finally(res), 400));
  try { const r = await orca.plugin.request("markReady", { target: t, pr }, { timeoutMs: 90000 }); if (!r.ok) showNotice("danger", r.summary); void refresh(true, true); }
  catch (e) { showNotice("danger", "Couldn't mark #" + pr + " ready: " + reason(e)); }
  launching.delete("ready");
  await done; void pollActivity();
  render(true);
}
// PR title edit, like the workspace rename: pencil on hover, Enter saves, Escape cancels. Built once so typing
// survives refreshes.
let editingTitle = false;
const titleInput = el("input", { type: "text", maxlength: "256", "aria-label": "Pull request title" });
const titleSave = el("button", { class: "save" }, "Save");
function prTitleView(p: PullRequest) {
  if (editingTitle) return el("div", { class: "rename-form pr-title-form" }, titleInput, titleSave);
  const box = el("div", { class: "prcard-title t-line" }, el("span", {}, p.title.slice(0, 1000)));
  if (p.state === "OPEN") {
    const b = iconButton("pencil", "Edit the pull request title", () => { titleInput.value = p.title; editingTitle = true; render(true); titleInput.focus(); titleInput.select(); }, false, 12);
    b.classList.add("rename-btn"); box.append(b);
  }
  return box;
}
async function saveTitle() {
  const t = data.target, p = data.pr, title = titleInput.value.replace(/\s+/g, " ").trim();
  if (!t || !p || !title || title === p.title) { editingTitle = false; render(true); return; }
  titleSave.disabled = true;
  try {
    const r = await orca.plugin.request("editPr", { target: t, pr: p.number, title }, { timeoutMs: 90000 });
    if (r.ok) { data = { ...data, pr: { ...p, title } }; editingTitle = false; } else showNotice("danger", r.summary);
    void refresh(true, true);
  } catch (e) { showNotice("danger", "Couldn't rename #" + p.number + ": " + reason(e)); }
  titleSave.disabled = false; void pollActivity(); render(true);
}
titleSave.addEventListener("click", () => void saveTitle());
titleInput.addEventListener("keydown", e => { if (e.key === "Enter") void saveTitle(); if (e.key === "Escape") { editingTitle = false; render(true); } });
async function closePr(pr: number) {
  const t = data.target;
  if (!t || launching.has("close")) return;
  launching.add("close"); render(true);
  try { const r = await orca.plugin.request("closePr", { target: t, pr }, { timeoutMs: 90000 }); showNotice(r.ok ? "success" : "danger", r.summary); void refresh(true, true); }
  catch (e) { showNotice("danger", "Couldn't close #" + pr + ": " + reason(e)); }
  launching.delete("close"); confirmClose = false;
  void pollActivity(); render(true);
}
// Plugin request errors arrive as "Error: ..." text, sometimes nested; keep the readable message.
const reason = (e: unknown) => String(e instanceof Error ? e.message : e).replace(/^(Error:\s*)+/, "").trim() || "unknown error";
// A notice about an agent keeps its terminal id, so Show can bring that tab forward again; those stay for 30 seconds.
function showNotice(tone: "success" | "danger", text: string, terminalId = "") {
  notice = text; noticeTone = tone; noticeTerminal = terminalId; noticeFor = data.target?.id || "";
  clearTimeout(noticeTimer);
  if (tone === "success") noticeTimer = setTimeout(() => { notice = ""; noticeTerminal = ""; render(true); }, terminalId ? 30000 : 12000);
}
function noticeView(style = "") {
  const box = el("div", { class: "notice " + noticeTone, role: noticeTone === "danger" ? "alert" : "status", ...(style ? { style } : {}) },
    icon(noticeTone === "danger" ? "x-circle" : "check-circle", 13), el("span", { style: "flex:1" }, notice.slice(0, 1500),
      noticeTerminal ? (() => {
        const id = noticeTerminal, b = el("button", { class: "show-link" }, "Show");
        b.addEventListener("click", async () => {
          try { const r = await orca.plugin.request("showTerminal", { terminalId: id }); if (!r.focused) showNotice("danger", "Orca didn't switch to the agent's tab. Find it among this workspace's terminal tabs."); }
          catch (e) { showNotice("danger", "Couldn't show the agent's tab: " + reason(e)); }
          render(true);
        });
        return b;
      })() : null));
  if (noticeTone === "danger") box.append(iconButton("close", "Dismiss", () => { notice = ""; render(true); }));
  return box;
}
const AGENT_NAMES: Record<string, string> = { claude: "Claude Code", codex: "Codex", opencode: "OpenCode", copilot: "GitHub Copilot", cursor: "Cursor", droid: "Droid", kiro: "Kiro", "qwen-code": "Qwen Code" };
// One launch per action at a time, so a double click doesn't open two agents.
const launching = new Set<string>();
// quiet: no success notice, for buttons that show their own progress (Auto's spinner). Returns the agent's terminal.
async function launch(request: Omit<AgentRequest, "target">, what: string): Promise<string | null> {
  const t = data.target;
  if (!t || launching.has(request.action)) return null;
  launching.add(request.action); render(true);
  let terminalId: string | null = null;
  try {
    const label = what.charAt(0).toUpperCase() + what.slice(1);
    const result = await orca.plugin.request("launchAgent", { ...request, label, target: t });
    terminalId = result.terminalId;
    footerSelected = result.terminalId; void pollActivity();
    // No success notice: the session shows in the Activity footer (its row opens the terminal); only failures get one.
  } catch (e) { showNotice("danger", "Couldn't start the agent to " + what + ": " + reason(e)); }
  launching.delete(request.action);
  render(true);
  return terminalId;
}
// Auto Create PR: busy from the click until its agent session stops working (done, idle or closed). Meanwhile Auto
// spins and Create PR and Link are greyed out. When it finishes, the PR card rereads GitHub.
let autoPrTerminal = "", autoPrStarted = 0;
function sessionBusy(terminal: string, started: number) {
  if (!terminal) return false;
  const x = sessions.find(y => y.terminalId === terminal);
  // Until the footer has seen the new session (or Orca reports its status), count it as working, for up to 20s.
  if (!x || (x.state === "idle" && Date.now() - started < 20000)) return Date.now() - started < 20000;
  return x.state === "working" || x.state === "blocked" || x.state === "waiting";
}
function autoPrBusy() { return launching.has("create-pr") || sessionBusy(autoPrTerminal, autoPrStarted); }
// Commit all: same tracking, so the button spins while the agent commits instead of showing a notice.
let commitTerminal = "", commitStarted = 0;
function commitBusy() { return launching.has("commit-all") || sessionBusy(commitTerminal, commitStarted); }
async function startAutoPr() {
  const id = await launch({ action: "create-pr", background: true, base: (data.changes?.base || "origin/main").replace(/^origin\//, "") }, "create the pull request");
  if (id) { autoPrTerminal = id; autoPrStarted = Date.now(); render(true); }
}

// New pull request form, like the PR tab's. Built once so typing survives refreshes; Create hands the fields to the agent.
const prTitle = el("input", { type: "text", placeholder: "Title", maxlength: "300", "aria-label": "Pull request title" });
const prBody = el("textarea", { placeholder: "Description (optional)", maxlength: "4000", "aria-label": "Pull request description" });
const prBase = el("input", { type: "text", placeholder: "main", maxlength: "200", "aria-label": "Base branch" });
const prDraft = el("input", { type: "checkbox" });
prDraft.checked = true;
const prFrom = el("span");
const prSubmit = el("button", { class: "wide light" }, icon("pr", 15), "Create draft PR");
prDraft.addEventListener("change", () => { prSubmit.replaceChildren(icon("pr", 15), prDraft.checked ? "Create draft PR" : "Create PR"); });
const prForm = el("div", { class: "prform" },
  el("div", { class: "prform-head" }, icon("pr", 17, "prcard-icon"), "New pull request", el("div", { class: "spacer" }), iconButton("close", "Cancel", () => closePrForm())),
  prTitle, prBody,
  el("div", { class: "field-head" }, el("span", {}, "Base branch"), prFrom), prBase,
  el("label", { class: "check" }, prDraft, "Create as draft"),
  prSubmit);
let prFormOpen = false;
function openPrForm() {
  const c = data.changes;
  const leaf = (c?.branch || "").split("/").pop() || "";
  if (!prTitle.value) prTitle.value = leaf ? leaf.charAt(0).toUpperCase() + leaf.slice(1).replace(/[-_]+/g, " ") : "";
  if (!prBase.value) prBase.value = (c?.base || "origin/main").replace(/^origin\//, "");
  prFrom.textContent = c?.branch ? "from " + c.branch : "";
  prFormOpen = true; render(true); prTitle.focus();
}
function closePrForm() { prFormOpen = false; render(true); }
// Filled in yourself: the worker runs gh pr create directly, no agent. Auto (on the card) hands it to your agent.
prSubmit.addEventListener("click", async () => {
  const t = data.target;
  if (!t) return;
  prSubmit.disabled = true;
  try {
    const r = await orca.plugin.request("createPr", { target: t, title: prTitle.value.trim(), body: prBody.value.trim(), base: prBase.value.trim() || "main", draft: prDraft.checked }, { timeoutMs: 90000 });
    // Success speaks for itself (the spinner stops and the counts update); only failures get a notice.
    if (!r.ok) showNotice("danger", r.summary);
    if (r.ok) { prFormOpen = false; prTitle.value = ""; prBody.value = ""; void refresh(true, true); }
  } catch (e) { showNotice("danger", "Couldn't create the pull request: " + reason(e)); }
  prSubmit.disabled = false;
  void pollActivity();
  render(true);
});

// Pull request card, modelled on Orca's PR tab: number and state, refresh and a menu, title, last update, the
// state's action, then checks (expandable), review and unresolved threads.
document.addEventListener("click", e => {
  const inside = (sel: string) => e.target instanceof Element && e.target.closest(sel);
  let changed = false;
  if ((menuOpen || mergeMenuOpen || syncMenuOpen || createMenuOpen || issuesMenuOpen) && !inside(".menu-wrap")) { menuOpen = false; mergeMenuOpen = false; syncMenuOpen = false; createMenuOpen = false; issuesMenuOpen = false; changed = true; }
  // The sync button opens the delete confirmation, so only clicks outside both dismiss it.
  if (confirmDelete && !inside(".delete-confirm") && !inside(".sync-split")) { confirmDelete = false; changed = true; }
  if (confirmAbort && !inside(".abort-confirm") && !inside(".sync-split")) { confirmAbort = false; changed = true; }
  if (changed) render(true);
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && (confirmDelete || confirmAbort || menuOpen || mergeMenuOpen || syncMenuOpen || createMenuOpen || issuesMenuOpen)) { confirmDelete = false; confirmAbort = false; menuOpen = false; mergeMenuOpen = false; syncMenuOpen = false; createMenuOpen = false; issuesMenuOpen = false; render(true); } });
function toneIcon(tone: string) { return tone === "success" ? "check-circle" : tone === "danger" ? "x-circle" : tone === "warning" ? "loader" : "dot-circle"; }
function wide(cls: string, label: string, iconName: keyof typeof PATHS | null, onClick: () => void) {
  const b = el("button", { class: "wide " + cls }, iconName ? icon(iconName, 13) : null, label);
  b.addEventListener("click", onClick);
  return b;
}
// Loading placeholders shaped like the PR card and checks list, so nothing jumps when GitHub answers: a greyed PR
// icon, shimmering bars for the number, state, title, time and the action button.
const bar = (w: string, h = 10, extra = "") => el("span", { class: "sk" + extra, style: "width:" + w + ";height:" + h + "px" });
// With an index entry, the number, state and title are real and only the rest shimmers.
function prSkeleton(h?: PrHint) {
  const st = h ? (h.isDraft ? "draft" : h.state.toLowerCase()) : "";
  return el("div", { class: "prcard", "aria-busy": "true", "aria-label": "Checking for a pull request" },
    el("div", { class: "prcard-main" },
      h ? el("div", { class: "prcard-row" }, icon("pr", 16, "prcard-icon pr-" + st), el("span", { class: "prcard-num" }, "#" + h.number), el("span", { class: "state " + st }, h.isDraft ? "Draft" : titleCase(h.state)))
        : el("div", { class: "prcard-row" }, icon("pr", 16, "prcard-icon sk-icon"), bar("34px", 12), bar("44px", 20, " pill")),
      h ? el("div", { class: "prcard-title" }, h.title) : el("div", { class: "prcard-title sk-lines" }, bar("92%", 11), bar("60%", 11)),
      el("div", { class: "prcard-time" }, bar("120px", 9)),
      el("div", { class: "prcard-actions" }, el("span", { class: "sk wide-sk" }))));
}
function checksSkeleton(): Node[] {
  const head = el("div", { class: "ck-sum open", "aria-busy": "true" }, icon("chevron", 14, "chev"), el("span", { class: "sec-title" }, "Checks"), el("span", { class: "sk-gap" }), bar("70px", 10));
  const list = el("div", { class: "cklist" }, ...["58%", "42%", "50%"].map(w => el("div", { class: "ck" }, el("span", { class: "chev-r" }), el("span", { class: "sk dot" }), bar(w, 10, " grow"), bar("44px", 9))));
  return [head, list];
}
function prCard(s: Snapshot) {
  const p: PullRequest | undefined = s.pr;
  if (!p && !s.prError) return prSkeleton(prHint(s));
  if (!p) {
    const box = el("div", { class: "prcard" }, emptyView(prEmpty(s)!, "compact"));
    return box;
  }
  const openPr = () => void orca.shell?.openExternal(p.url);
  const num = el("span", { class: "prcard-num", role: "link", tabindex: "0", title: "Open on GitHub" }, "#" + p.number);
  num.addEventListener("click", openPr);
  num.addEventListener("keydown", e => { if (e.key === "Enter") openPr(); });
  const stateName = p.isDraft ? "draft" : p.state.toLowerCase();
  const updated = p.updatedAt ? new Date(p.updatedAt) : null;
  const menu = el("div", { class: "menu-wrap" }, iconButton("more", "More actions", () => { menuOpen = !menuOpen; render(true); }));
  if (menuOpen) {
    const item = (label: string, fn: () => void) => { const b = el("button", {}, label); b.addEventListener("click", () => { menuOpen = false; fn(); render(true); }); return b; };
    menu.append(el("div", { class: "menu", role: "menu" },
      item("Open on GitHub", openPr),
      item("Link a different pull request", () => { configBox.hidden = false; urlInput.focus(); }),
      item("Refresh", () => { error = ""; void refresh(true, true); })));
  }
  const actions = el("div", { class: "prcard-actions" });
  if (p.state === "OPEN" && p.isDraft) actions.append(wide("light", launching.has("ready") ? "Marking ready…" : "Mark ready for review", launching.has("ready") ? "refresh" : "ready", () => void markReady(p.number)));
  // Merge: a split button like the PR tab's, with the method remembered. Runs gh pr merge directly after a
  // confirmation; never handed to an agent.
  else if (p.state === "OPEN") {
    if (confirmClose) actions.append(el("div", { class: "confirm" },
      "Close #" + p.number + " without merging? The branch and its commits stay; you can reopen it on GitHub.",
      el("div", { class: "row2" },
        wide("ghost", "Cancel", null, () => { confirmClose = false; render(true); }),
        (() => { const b = wide("danger", launching.has("close") ? "Closing…" : "Close PR", "pr-close", () => void closePr(p.number)); b.disabled = launching.has("close"); return b; })())));
    else if (confirmMerge) actions.append(el("div", { class: "confirm" },
      "Merge #" + p.number + " into its base " + MERGE_CONFIRM[mergeMethod] + "? " + (mergeCaution(p) ? mergeCaution(p)!.reason + ". " : "") + (gapCount(s) ? gapText(localGap(s.changes)) + " in this worktree won't be merged. " : "") + "This runs gh pr merge with your GitHub account. If new commits were pushed since this card loaded, GitHub refuses.",
      el("div", { class: "row2" },
        wide("ghost", "Cancel", null, () => { confirmMerge = false; render(true); }),
        (() => { const b = wide("green", merging ? "Merging…" : MERGE_LABELS[mergeMethod], "merge", () => void mergePr(p)); b.disabled = merging; return b; })())));
    else {
      const caret = el("button", { class: "caret", "aria-label": "Choose merge method", "aria-expanded": String(mergeMenuOpen) }, icon("chevron", 14));
      caret.addEventListener("click", () => { mergeMenuOpen = !mergeMenuOpen; render(true); });
      // Like the PR tab: when GitHub won't merge (conflicts, blocked, behind) the main button names why and is
      // disabled; the menu still offers the methods and Open on GitHub.
      // Conflicts already merged here but not pushed: GitHub won't know until the push.
      const block = conflictsResolvedLocally(s) ? { label: "Push to update", reason: "The conflicts are resolved in this worktree; push so GitHub can recheck the PR" } : mergeBlock(p);
      const caution = block ? null : mergeCaution(p);
      const mainBtn = wide(caution ? "green caution" : "green", block ? block.label : caution ? caution.label : MERGE_LABELS[mergeMethod], "merge", () => { confirmMerge = true; mergeMenuOpen = false; render(true); });
      if (block) { mainBtn.disabled = true; mainBtn.title = block.reason; }
      else if (caution) mainBtn.title = caution.reason;
      const split = el("div", { class: "split menu-wrap" + (caution ? " caution" : "") }, mainBtn, caret);
      if (mergeMenuOpen) {
        // Like Orca's PR tab: each method with the merge icon, a divider, then Close PR in red.
        const list = el("div", { class: "menu", role: "menu" });
        for (const m of ["merge", "squash", "rebase"] as MergeMethod[]) {
          const b = el("button", { role: "menuitemradio", "aria-checked": String(m === mergeMethod), class: "m-item" }, icon("merge", 14), MERGE_LABELS[m]);
          b.addEventListener("click", () => { mergeMethod = m; mergeMenuOpen = false; void orca.storage.set("mergeMethod", m).catch(() => undefined); render(true); });
          list.append(b);
        }
        const close = el("button", { role: "menuitem", class: "m-item t-del" }, icon("pr-close", 14), "Close PR");
        close.addEventListener("click", () => { mergeMenuOpen = false; confirmClose = true; render(true); });
        list.append(el("div", { class: "m-sep", role: "separator" }), close);
        split.append(list);
      }
      actions.append(split);
    }
  }
  const ready = p.state === "OPEN" ? readinessLine(s) : null;
  const card = el("div", { class: "prcard" },
    el("div", { class: "prcard-main" },
      el("div", { class: "prcard-row" }, icon("pr", 16, "prcard-icon pr-" + stateName), num, el("span", { class: "state " + stateName }, p.isDraft ? "Draft" : titleCase(p.state)),
        // Refresh lives in the menu (Open on GitHub, Link a different pull request, Refresh).
        el("div", { class: "spacer" }), menu),
      prTitleView(p),
      el("div", { class: "prcard-time" }, updated && !isNaN(updated.getTime()) ? "PR updated " + updated.toLocaleString() : "Fetched " + ago(p.at)),
      ready, actions.childNodes.length ? actions : null));
  if (s.prError) card.append(callout(s.prError, "Pull request data is stale"));
  return card;
}

// Alert row with an agent button, like the PR tab's "Conflicts block this PR" / Resolve.
// button "" leaves the row as a status line, for when the sync button already offers the same action.
function alertRow(iconName: keyof typeof PATHS, tone: string, title: string, body: string, button: string, action: AgentRequest["action"], what: string, pr?: number) {
  let b: HTMLButtonElement | null = null;
  if (button) {
    b = el("button", { class: "agent-btn", title: "Opens your agent in a new terminal" }, icon("sparkles", 15), button);
    b.disabled = launching.has(action);
    b.addEventListener("click", () => void launch({ action, ...(pr ? { pr } : {}) }, what));
  }
  return el("div", { class: "alert" + (action === "fix-checks" ? " compact" : ""), role: "status", title: body }, icon(iconName, 16, tone), el("div", { class: "a-text" }, el("div", { class: "a-title" }, title), el("div", { class: "a-body" }, body)), b);
}
function conflictBlock(n: ConflictNotice, pr?: number, compact = false, button = true) {
  const parts: Node[] = [alertRow("alert", "t-amber", n.title, n.body, button ? "Resolve" : "", n.action, n.action === "finish-conflicts" ? "resolve the conflicts and finish the " + (data.changes?.operation || "merge") : "resolve the conflicts with " + (n.base || "the base branch"), pr)];
  if (compact) {
    const row = parts[0] as HTMLElement;
    row.classList.add("compact");
    row.querySelector(".a-text")?.setAttribute("title", [n.title, n.body, ...(n.behind ? [n.behind + " commits behind"] : []), ...n.files, ...(button ? [] : ["Merge and resolve, above, has your agent fix them"])].join("\n"));
    return parts;
  }
  const facts = el("div", { class: "facts" });
  if (n.behind) facts.append(el("div", {}, n.behind + " commit" + (n.behind === 1 ? "" : "s") + " behind" + (n.baseTip ? " (base commit: " : ""), n.baseTip ? el("span", { class: "mono", title: n.baseTip }, n.baseTip.slice(0, 7)) : null, n.baseTip ? ")" : ""));
  if (n.files.length) {
    facts.append(el("div", { class: "label" }, icon("files", 16), n.action === "finish-conflicts" ? "Conflicted files" : "Conflicting files"),
      el("div", { class: "file-box" }, ...n.files.slice(0, 50).map(f => el("div", {}, f.slice(0, 500)))));
  }
  if (facts.childNodes.length) parts.push(facts);
  return parts;
}
function checkRow(t: Target, c: Check) {
  const state = checkState(c), tone = checkTone(state), url = c.detailsUrl || c.targetUrl || "";
  // Every row expands. An Actions job (or a whole run with no PR yet) also loads its steps (or jobs); other checks,
  // such as an app's status, show their status and times with a link to the provider's page.
  const isJob = /\/actions\/runs\/\d+(\/job\/\d+)?\/?$/.test(c.detailsUrl || "");
  const xkey = url || "check:" + (c.workflowName || "") + "/" + (c.name || c.context || "");
  const open = expandedChecks.has(xkey);
  const time = Number.isFinite(checkTime(c.completedAt)) ? checkTime(c.completedAt) : checkTime(c.startedAt), dur = duration(c.startedAt, c.completedAt);
  const row = el("div", { class: "ck expandable" + (open ? " open" : ""), title: (c.workflowName ? c.workflowName + " / " : "") + (c.name || c.context || "Check") + " · " + titleCase(state), role: "button", tabindex: "0", "aria-expanded": String(open) },
    icon("chevron-right", 14, "chev-r"),
    icon(toneIcon(tone), 14, "st t-" + tone),
    el("span", { class: "cname" }, (c.name || c.context || "Check").slice(0, 200)),
    el("span", { class: "dur" }, dur ? dur + " ·" : ""),
    el("span", { class: "when" }, Number.isFinite(time) ? ago(time) : ""),
    url ? (() => { const b = iconButton("open", "Open on GitHub", () => void orca.shell?.openExternal(url)); b.replaceChildren(icon("open", 13)); b.addEventListener("click", e => e.stopPropagation()); return b; })() : el("span", { style: "width:24px" }));
  {
    const toggle = () => {
      if (!expandedChecks.delete(xkey)) {
        expandedChecks.add(xkey);
        if (isJob && !steps.get(url)?.steps) {
          steps.set(url, {});
          void orca.plugin.request("steps", { target: t, url }, { timeoutMs: 30000 })
            .then(r => steps.set(url, { steps: r.steps }), e => steps.set(url, { error: String(e instanceof Error ? e.message : e) }))
            .finally(() => render(true));
        }
      }
      render(true);
    };
    row.addEventListener("click", toggle);
    row.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
  }
  if (!open) return [row];
  // Details like the PR tab's: name with View full details, then status, times and the check and workflow numbers.
  // Annotations are left out; the full page has them.
  const ids = /\/actions\/runs\/(\d+)(?:\/job\/(\d+))?/.exec(url);
  const when = (v?: string) => Number.isFinite(checkTime(v)) ? new Date(checkTime(v)).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  const view = url ? el("button", { class: "ck-view" }, icon("open", 12), "View full details") : null;
  view?.addEventListener("click", e => { e.stopPropagation(); void orca.shell?.openExternal(url); });
  const meta = [titleCase(state) && "Status: " + titleCase(state), when(c.startedAt) && "Started " + when(c.startedAt), when(c.completedAt) && "Completed " + when(c.completedAt)].filter(Boolean) as string[];
  const nums = [ids?.[2] ? "check #" + ids[2] : "", ids?.[1] ? "workflow #" + ids[1] : ""].filter(Boolean);
  const detail = el("div", { class: "ck-detail" },
    el("div", { class: "ck-dhead" }, el("span", {}, (c.workflowName ? c.workflowName + " / " : "") + (c.name || c.context || "Check").slice(0, 200)), view),
    el("div", { class: "ck-meta" }, ...meta.map(m => el("span", {}, m)), ...nums.map(n => el("span", { class: "mono" }, n))));
  if (!isJob) {
    detail.append(el("div", { class: "steps" }, el("div", { class: "step" }, el("span", {}, url ? "No steps reported to GitHub for this check. View full details shows it on the provider's page." : "No steps or details reported to GitHub for this check."))));
    return [row, detail];
  }
  detail.append(el("div", { class: "ck-label" }, ids?.[2] ? "Steps" : "Jobs"));
  const got = steps.get(url), list = el("div", { class: "steps" });
  if (got?.error) list.append(el("div", { class: "step" }, el("span", {}, got.error.slice(0, 300))));
  else if (!got?.steps) list.append(el("div", { class: "step" }, el("span", {}, "Loading steps…")));
  else if (!got.steps.length) list.append(el("div", { class: "step" }, el("span", {}, "No steps reported")));
  else for (const st of got.steps) { const tn = checkTone(st.conclusion || st.status); list.append(el("div", { class: "step", title: titleCase(st.conclusion || st.status) }, icon(toneIcon(tn), 13, "t-" + tn), el("span", {}, st.name))); }
  detail.append(list);
  return [row, detail];
}
// Remote: conflicts with the base or the PR's, failing checks with Fix, then the checks list like the PR tab's.
// Commits list with a graph, like Orca's Graph view (measured: 24px rows, lanes 11px apart from x=18, 7px dots, a
// 14px ring with a filled centre for HEAD, 12px hollow rings for merges). Local lists the branch since its base and
// marks unpushed commits; Remote lists the upstream as of the last fetch and marks ones not pulled yet.
const LANE_COLORS = ["#559bfa", "#f6b63a", "#e5508a", "#3fb950", "#a371f7"];
const SVG_NS = "http://www.w3.org/2000/svg";
function svgEl(tag: string, attrs: Record<string, string | number>) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}
// width: the same for every row of a list, so messages line up even where a merge draws a stub.
function graphCell(row: ReturnType<typeof graphRows>[number], commit: Commit, isHead: boolean, w: number) {
  const H = 24, mid = 12, x = (i: number) => 11 + i * 11, color = (i: number) => LANE_COLORS[i % LANE_COLORS.length];
  const svg = svgEl("svg", { width: w, height: H, viewBox: "0 0 " + w + " " + H, "aria-hidden": "true", class: "g-cell" });
  const line = (d: string, i: number) => svg.append(svgEl("path", { d, stroke: color(i), "stroke-width": 1.5, fill: "none", "stroke-linecap": "round" }));
  for (const i of row.above) {
    if (row.mergesIn.includes(i)) line("M" + x(i) + " 0 C" + x(i) + " " + mid + " " + x(row.lane) + " 0 " + x(row.lane) + " " + mid, i);
    else line("M" + x(i) + " 0 L" + x(i) + " " + mid, i);
  }
  for (const i of row.below) {
    if (i !== row.lane && row.branchesOut.includes(i)) line("M" + x(row.lane) + " " + mid + " C" + x(i) + " " + mid + " " + x(i) + " " + mid + " " + x(i) + " " + H, i);
    else line("M" + x(i) + " " + mid + " L" + x(i) + " " + H, i);
  }
  if (row.stub) line("M" + x(row.lane) + " " + mid + " C" + (x(row.lane) + 7) + " " + mid + " " + (x(row.lane) + 9) + " " + (mid + 4) + " " + (x(row.lane) + 9) + " " + H, row.lanes);
  const cx = x(row.lane), c = color(row.lane);
  if (isHead) { svg.append(svgEl("circle", { cx, cy: mid, r: 6, fill: "var(--orca-background)", stroke: c, "stroke-width": 2 })); svg.append(svgEl("circle", { cx, cy: mid, r: 3, fill: c })); }
  else if (commit.parents.length > 1) svg.append(svgEl("circle", { cx, cy: mid, r: 4.5, fill: "var(--orca-background)", stroke: c, "stroke-width": 1.75 }));
  else svg.append(svgEl("circle", { cx, cy: mid, r: 3.5, fill: c }));
  return svg;
}
// Both Commits lists start collapsed; a click on the header opens one, remembered per workspace.
const openCommitSections = new Set<string>();
// Commit lists show the newest 10 until "Show all" (not remembered).
const fullCommitSections = new Set<string>();
function commitsSection(title: string, commits: Commit[], kind: "local" | "remote", repoUrl?: string, hint = "", link?: { url: string; label: string }, mergedFrom = -1) {
  if (!commits.length) return null;
  const open = openCommitSections.has(title);
  const toggle = () => { if (!openCommitSections.delete(title)) openCommitSections.add(title); saveSections(); render(true); };
  const wrap = el("div", { class: "commits", "aria-label": title }, sectionHead(title, String(commits.length), toggle, open, link ? (() => { const b = iconButton("open", link.label, () => void orca.shell?.openExternal(link.url), false, 13); b.addEventListener("click", e => e.stopPropagation()); return b; })() : null));
  if (hint) wrap.firstElementChild?.setAttribute("title", hint);
  if (!open) return wrap;
  const full = fullCommitSections.has(title) || commits.length <= 12;
  const shown = full ? commits : commits.slice(0, 10);
  const rows = graphRows(shown);
  const graphWidth = 11 + ((rows[0]?.lanes || 1) - 1) * 11 + (rows.some(r => r.stub) ? 16 : 9);
  shown.forEach((cm, i) => {
    const onGitHub = kind === "remote" || cm.pushed;
    const url = onGitHub && repoUrl ? repoUrl + "/commit/" + cm.sha : "";
    const mark = kind === "local" && !cm.pushed ? el("span", { class: "c-mark", title: "Not pushed yet" }, "↑") : kind === "remote" && cm.incoming ? el("span", { class: "c-mark", title: "Not pulled yet" }, "↓") : null;
    const row = el("div", { class: "c-row" + (url ? " link" : "") + (mergedFrom >= 0 && i >= mergedFrom ? " merged" : ""), title: (mergedFrom >= 0 && i >= mergedFrom ? "Merged in the pull request\n" : "") + cm.subject + "\n" + cm.author + " · " + new Date(cm.at).toLocaleString() + "\n" + cm.sha + (url ? "\nClick to open on GitHub" : ""), ...(url ? { role: "link", tabindex: "0" } : {}) },
      graphCell(rows[i], cm, kind === "local" && i === 0, graphWidth), el("span", { class: "c-msg" }, cm.subject), mark, el("span", { class: "c-when" }, ago(cm.at).replace("just now", "now").replace(" ago", "")), el("span", { class: "c-sha" }, cm.sha.slice(0, 7)));
    if (url) { row.addEventListener("click", () => { row.blur(); void orca.shell?.openExternal(url); }); row.addEventListener("keydown", e => { if (e.key === "Enter") void orca.shell?.openExternal(url); }); }
    wrap.append(row);
  });
  if (!full) {
    const more = el("button", { class: "c-more" }, "Show all " + commits.length + (commits.length >= 50 ? " (latest 50)" : ""));
    more.addEventListener("click", () => { fullCommitSections.add(title); render(true); });
    wrap.append(more);
  }
  else if (commits.length >= 50) wrap.append(el("div", { class: "pane-empty" }, "Showing the latest 50 commits."));
  return wrap;
}
// Stock empty block for checks, measured from Orca's PR tab: an 80px section, muted text centred vertically.
// Shaped like the other collapsible Remote sections (chevron, CHECKS, a muted status), but with nothing to expand.
function checksEmpty(text: string, title = "", _compact = false): Node[] {
  const open = Boolean(title) && (checksExpanded ?? false);
  const line = el("div", { class: "ck-sum" + (open ? " open" : "") + (title ? "" : " ck-empty"), role: title ? "button" : "status", tabindex: title ? "0" : "-1", "aria-expanded": String(open) },
    icon("chevron", 14, "chev"), el("span", { class: "sec-title" }, "Checks"), el("span", { class: "ck-status" }, text), actionsLink());
  if (!title) return [line];
  const toggle = () => { checksExpanded = !open; saveSections(); render(true); };
  line.addEventListener("click", toggle);
  line.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
  return open ? [line, el("div", { class: "ck-explain" }, title)] : [line];
}
// Opens the repository's GitHub Actions tab, like the Comments and Remote commits header links.
function actionsLink() {
  const repo = data.changes?.repoUrl;
  if (!repo) return null;
  const b = iconButton("open", "Open GitHub Actions", () => void orca.shell?.openExternal(repo + "/actions"), false, 13);
  b.classList.add("ck-link");
  b.addEventListener("click", e => e.stopPropagation());
  return b;
}
// The checks list, like the PR tab's: a summary line that folds the rows, failing first. Used for PR checks and, with
// no PR, for the branch's own GitHub Actions runs.
// Like Orca's PR tab: one icon and count per state, passing first, then failing, pending and unknown.
function checkCounts(checks: Check[], fallback: string): Node[] {
  const n: Record<Tone, number> = { success: 0, danger: 0, warning: 0, neutral: 0 };
  for (const c of checks) n[checkTone(checkState(c))]++;
  const groups = ([["success", "passing"], ["danger", "failing"], ["warning", "pending"], ["neutral", "unknown"]] as const).filter(([tone]) => n[tone]);
  if (!groups.length) return [el("span", { class: "ck-status" }, fallback)];
  return [el("span", { class: "ck-counts" }, ...groups.map(([tone, label]) => el("span", { class: "ck-count" }, icon(toneIcon(tone), 13, "t-" + tone), n[tone] + " " + label)))];
}
function checksList(t: Target, checks: Check[], note = ""): Node[] {
  const summary = checkSummary({ statusCheckRollup: checks } as PullRequest), checksOpen = checksExpanded ?? true;
  const line = el("div", { class: "ck-sum" + (checksOpen ? " open" : ""), role: "button", tabindex: "0", "aria-expanded": String(checksOpen) },
    icon("chevron", 14, "chev"), el("span", { class: "sec-title" }, "Checks"), ...checkCounts(checks, summary.text), note ? el("span", { class: "ck-note" }, note) : null, actionsLink());
  const toggle = () => { checksExpanded = !checksOpen; saveSections(); render(true); };
  line.addEventListener("click", toggle);
  line.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
  const out: Node[] = [line];
  if (checksOpen) {
    const list = el("div", { class: "cklist" });
    // Failing first, then running, then the rest, keeping GitHub's order within each.
    const rank = (c: Check) => ({ danger: 0, warning: 1, neutral: 2, success: 3 })[checkTone(checkState(c))];
    const sorted = checks.map((c, i) => [c, i] as const).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([c]) => c);
    for (const check of sorted.slice(0, 30)) list.append(...checkRow(t, check));
    if (checks.length > 30) list.append(el("div", { class: "pane-empty" }, "Showing the first 30 checks."));
    out.push(list);
  }
  return out;
}
// Comments, like the PR tab's: a collapsible header with the count, All / Humans / Bots, then each comment or review
// with a body, oldest first. Bodies are drawn from a small Markdown subset as DOM text, never as HTML.
// The PR's description under Checks, collapsed by default; the header reads None when there isn't one. On an open
// PR a hover pencil edits it in a textarea (built once so typing survives refreshes); Save runs gh pr edit --body.
let editingDescription = false, descHeight = 0;
// Starts at the height the rendered description had, then grows with the text (capped by CSS).
function fitDesc() { descInput.style.height = "auto"; descInput.style.height = Math.max(descInput.scrollHeight + 2, descHeight - 20) + "px"; }
const descInput = el("textarea", { maxlength: "20000", "aria-label": "Pull request description", placeholder: "Description" });
const descSave = el("button", { class: "save" }, "Save");
const descCancel = el("button", { class: "cancel" }, "Cancel");
descCancel.addEventListener("click", () => { editingDescription = false; render(true); });
descInput.addEventListener("keydown", e => { if (e.key === "Escape") { editingDescription = false; render(true); } if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void saveDescription(); });
descSave.addEventListener("click", () => void saveDescription());
descInput.addEventListener("input", fitDesc);
async function saveDescription() {
  const t = data.target, p = data.pr, body = descInput.value.trim();
  if (!t || !p || body === (p.description || "").trim()) { editingDescription = false; render(true); return; }
  descSave.disabled = true;
  try {
    const r = await orca.plugin.request("editPr", { target: t, pr: p.number, body }, { timeoutMs: 90000 });
    if (r.ok) { data = { ...data, pr: { ...p, description: body } }; editingDescription = false; descriptionOpen = true; } else showNotice("danger", r.summary);
    void refresh(true, true);
  } catch (e) { showNotice("danger", "Couldn't update the description of #" + p.number + ": " + reason(e)); }
  descSave.disabled = false; void pollActivity(); render(true);
}
function descriptionSection(p: PullRequest): Node[] {
  const text = (p.description || "").trim();
  const editable = p.state === "OPEN";
  const open = editingDescription || (Boolean(text) && descriptionOpen);
  const head = el("div", { class: "ck-sum desc-head" + (open ? " open" : "") + (text || editingDescription ? "" : " ck-empty"), role: text ? "button" : "status", tabindex: text ? "0" : "-1", "aria-expanded": String(open) },
    icon("chevron", 14, "chev"), el("span", { class: "sec-title" }, "Description"), text || editingDescription ? null : el("span", { class: "ck-status" }, "None"));
  if (editable && !editingDescription) {
    const b = iconButton("pencil", text ? "Edit the description" : "Add a description", () => { descHeight = (document.querySelector(".desc-body") as HTMLElement | null)?.offsetHeight || 0; descInput.value = text; editingDescription = true; render(true); fitDesc(); descInput.focus(); }, false, 12);
    b.classList.add("rename-btn"); b.addEventListener("click", e => e.stopPropagation()); head.append(b);
  }
  head.append((() => { const b = iconButton("open", "Open on GitHub", () => void orca.shell?.openExternal(p.url), false, 13); b.classList.add("ck-link"); b.addEventListener("click", e => e.stopPropagation()); return b; })());
  if (editingDescription) return [head, el("div", { class: "desc-edit" }, descInput, el("div", { class: "desc-actions" }, descCancel, descSave))];
  if (!text) return [head];
  const toggle = () => { descriptionOpen = !descriptionOpen; saveSections(); render(true); };
  head.addEventListener("click", toggle);
  head.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
  return open ? [head, el("div", { class: "desc-body md" }, ...markdown(text))] : [head];
}
function commentsSection(p: PullRequest): Node[] {
  const list = p.commentList;
  const n = list ? list.length : p.comments ?? 0;
  const head = el("div", { class: "ck-sum" + (commentsOpen ? " open" : ""), role: "button", tabindex: "0", "aria-expanded": String(commentsOpen) },
    icon("chevron", 14, "chev"), el("span", { class: "sec-title" }, "Comments"), el("span", { class: "sec-num" }, String(n)),
    el("span", { class: "spacer" }),
    (() => { const b = iconButton("open", "Open on GitHub", () => void orca.shell?.openExternal(p.url), false, 13); b.addEventListener("click", e => e.stopPropagation()); return b; })());
  const toggle = () => { commentsOpen = !commentsOpen; saveSections(); render(true); };
  head.addEventListener("click", toggle);
  head.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
  if (!commentsOpen) return [head];
  if (!list) return [head, el("div", { class: "pane-empty" }, p.comments ? "Couldn't load the comments. Open the pull request on GitHub to read them." : "No comments")];
  const humans = list.filter(x => !x.bot), bots = list.filter(x => x.bot);
  const seg = el("div", { class: "tabs cm-tabs", role: "tablist" }, ...([["all", "All", list.length], ["humans", "Humans", humans.length], ["bots", "Bots", bots.length]] as const).map(([id, label, k]) => {
    const b = el("button", { class: "tab" + (commentFilter === id ? " on" : ""), role: "tab", "aria-selected": String(commentFilter === id) }, label, el("span", { class: "n" }, String(k)));
    b.addEventListener("click", () => { commentFilter = id; saveSections(); render(true); });
    return b;
  }));
  const shown = commentFilter === "humans" ? humans : commentFilter === "bots" ? bots : list;
  const body = el("div", { class: "cm-list" }, ...shown.map(commentCard));
  if (!shown.length) body.append(el("div", { class: "pane-empty" }, "No comments"));
  return [head, seg, body];
}
const REVIEW_TEXT: Record<string, [string, string]> = { APPROVED: ["Approved", "t-success"], CHANGES_REQUESTED: ["Changes requested", "t-danger"], DISMISSED: ["Dismissed", ""], COMMENTED: ["Reviewed", ""] };
function commentCard(x: Comment) {
  const t = Date.parse(x.at);
  const rv = x.review ? REVIEW_TEXT[x.review] || [titleCase(x.review), ""] : null;
  const open = iconButton("open", "Open on GitHub", () => void orca.shell?.openExternal(x.url), false, 12);
  return el("div", { class: "cm" },
    el("div", { class: "cm-head" }, (x.avatar && /^data:image\/(png|jpeg|gif|webp);base64,/.test(x.avatar) ? el("img", { class: "cm-av" + (x.bot ? " bot" : ""), src: x.avatar, alt: "" }) : el("span", { class: "cm-av" + (x.bot ? " bot" : "") }, x.author.charAt(0).toUpperCase())),
      el("div", { class: "cm-who" }, el("b", {}, x.author), el("span", {}, (Number.isFinite(t) ? ago(t) : "") + (rv ? " · " : "")), rv ? el("span", { class: rv[1] }, rv[0]) : null), open),
    el("div", { class: "md" }, ...markdown(x.body)));
}
// Markdown subset: fenced code, headings, lists, quotes, paragraphs; inline code, bold, italics, links, images (as
// links) and bare URLs. HTML tags are dropped (line breaks kept). Links open in the default browser.
function inline(text: string): Node[] {
  const out: Node[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(!?\[[^\]]*\]\((https?:\/\/[^\s)]+)\))|(https?:\/\/[^\s<>()]+)|(\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;
  let last = 0, m: RegExpExecArray | null;
  const link = (label: string, url: string) => { const a = el("a", { href: "#", title: url }, label || url); a.addEventListener("click", e => { e.preventDefault(); void orca.shell?.openExternal(url); }); return a; };
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(document.createTextNode(text.slice(last, m.index)));
    if (m[1]) out.push(el("code", {}, m[1].slice(1, -1)));
    else if (m[2]) out.push(el("b", {}, ...inline(m[2].slice(2, -2))));
    else if (m[3]) { const lab = /^!?\[([^\]]*)\]/.exec(m[3])?.[1] || ""; out.push(link(m[3].startsWith("!") ? (lab || "image") : lab, m[4])); }
    else if (m[5]) out.push(link(m[5], m[5]));
    else if (m[6]) out.push(el("i", {}, m[6].slice(1, -1)));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(document.createTextNode(text.slice(last)));
  return out;
}
function markdown(src: string): Node[] {
  const lines = src.replace(/<br\s*\/?>/gi, "\n").replace(/<img[^>]*?src="(https?:[^"]+)"[^>]*>/gi, "$1").replace(/<\/?[a-z][^>]*>/gi, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").split(/\r?\n/);
  const out: Node[] = [];
  let para: string[] = [], list: HTMLElement | null = null;
  const flush = () => { if (para.length) out.push(el("p", {}, ...inline(para.join(" ")))); para = []; list = null; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      flush();
      const code: string[] = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i]);
      out.push(el("pre", {}, code.join("\n")));
      continue;
    }
    const h = /^\s*(#{1,6})\s+(.*)$/.exec(line);
    if (h) { flush(); out.push(el(h[1].length <= 2 ? "h3" : "h4", {}, ...inline(h[2]))); continue; }
    const li = /^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$/.exec(line);
    if (li) {
      if (para.length) flush();
      const tag = li[1] ? "ol" : "ul";
      if (!list || list.tagName.toLowerCase() !== tag) { list = el(tag); out.push(list); }
      list.append(el("li", {}, ...inline(li[2])));
      continue;
    }
    if (/^\s*>/.test(line)) { flush(); out.push(el("blockquote", {}, ...inline(line.replace(/^\s*>\s?/, "")))); continue; }
    if (/^\s*\|?\s*:?-{3,}/.test(line)) continue;
    if (!line.trim()) { flush(); continue; }
    if (list) list = null;
    para.push(line.trim().replace(/^\|\s*|\s*\|$/g, "").replace(/\s*\|\s*/g, " · "));
  }
  flush();
  return out;
}
// Remote: conflicts with the base or the PR's, then GitHub Actions. With a PR, its checks (and Fix when they fail);
// without one, the runs for the branch's newest pushed commit; otherwise the stock "No checks configured".
function remoteView(s: Snapshot, t: Target): Node[] {
  const p = s.pr, c = s.changes, out: Node[] = [];
  const { remote } = conflictNotices(s);
  // When Merge and resolve is the sync button's main action, the row only names the conflicts; no second Resolve.
  if (remote) out.push(...conflictBlock(remote, p?.state === "OPEN" ? p.number : undefined, true, !resolveLeadsSync(s.changes)));
  else if (c?.conflictError) out.push(callout(c.conflictError, "Couldn't check for conflicts with " + (c.base || "the base branch")));
  if (!p && !s.prError) { out.push(...checksSkeleton()); return out; }
  if (!p) {
    if (s.prError && !/no pull requests found/i.test(s.prError)) out.push(...checksEmpty("Unavailable", s.prError));
    else if (s.runsError) out.push(...checksEmpty("Unavailable", s.runsError));
    else if (c && !c.upstream) out.push(...checksEmpty("None yet", "This branch isn't on GitHub yet, so no GitHub Actions have run. Publish it to run the repository's workflows."));
    else if (s.runs?.length) out.push(...checksList(t, s.runs, (s.runsSha ? s.runsSha.slice(0, 7) : "") + (s.runsBranch ? " on " + s.runsBranch : "")));
    else if (s.runs) out.push(...checksEmpty("None", "No GitHub Actions have run on this branch's latest pushed commit. Workflows show up here once the repository has one that runs on push, or once a pull request is open.", true));
    else out.push(...checksEmpty("Checking…"));
    out.push(...remoteCommits(c));
    return out;
  }
  const failing = failingChecks(p);
  if (failing.length && p.state === "OPEN") out.push(alertRow("x-circle", "t-danger", failing.length + " check" + (failing.length === 1 ? "" : "s") + " failing", "Ask your agent to find the cause and fix it.", "Fix", "fix-checks", "fix the failing checks on #" + p.number, p.number));
  if (p.statusCheckRollup.length) out.push(...checksList(t, p.statusCheckRollup));
  else out.push(...checksEmpty("None", "This pull request has no checks. The repository has no GitHub Actions workflows or status checks that run on pull requests.", true));
  out.push(...descriptionSection(p), ...commentsSection(p));
  out.push(...remoteCommits(c));
  return out;
}
function remoteCommits(c: Snapshot["changes"]): Node[] {
  if (!c?.upstream) return [];
  // Open icon: the pull request's Commits page, or the branch's commit history on GitHub before a PR exists.
  const pr = data.pr, branch = c.upstream.replace(/^[^/]+\//, "");
  const link = pr ? { url: pr.url + "/commits", label: "Open the pull request's commits on GitHub" } : c.repoUrl ? { url: c.repoUrl + "/commits/" + encodeURIComponent(branch).replace(/%2F/g, "/"), label: "Open " + branch + "'s commits on GitHub" } : undefined;
  const sec = commitsSection("Remote commits", c.remoteCommits || [], "remote", c.repoUrl, "Commits on " + c.upstream + " as of the last fetch, newest first", link);
  return sec ? [sec] : [];
}

// Sync bar: Publish Branch, Push, Pull, merge or rebase onto the base, each handed to the agent. The main button is whichever fits
// the branch's state; the menu lists all four and greys out the ones with nothing to do, with the reason as a tooltip.
let syncMenuOpen = false, createMenuOpen = false;
// "resolve" merges the base and has the agent resolve the conflicts (offered only when merging would conflict);
// "finish" resolves the conflicts of a merge, rebase, cherry-pick or revert that already stopped on them.
// Merging the base would conflict (the notice Remote shows), only when it's about this branch's base and no
// operation is already stopped.
function predictedConflict(c: NonNullable<Snapshot["changes"]>) {
  const n = conflictNotices(data);
  return !n.local && n.remote && n.remote.base === (c.base || "origin/main") ? n.remote : null;
}
// Merge and resolve takes the sync button's main slot once the branch is published and has nothing to pull.
function resolveLeadsSync(c: Snapshot["changes"]) { return Boolean(c && predictedConflict(c) && c.upstream && !c.upstreamBehind); }
type SyncAction = { action: "publish" | "push" | "pull" | "merge-base" | "rebase-base" | "resolve" | "finish" | "abort" | "delete"; danger?: boolean; label: string; icon: keyof typeof PATHS; what: string; idle?: string; hint?: string; warn?: boolean; cue?: string };
function syncBar(c: Snapshot["changes"]) {
  if (!c) return null;
  const base = c.base || "origin/main", published = Boolean(c.upstream);
  const noBase = c.base ? "" : "No base branch found";
  const notices = conflictNotices(data);
  // Stage 2: an operation stopped on conflicts. The only sensible next step is finishing it, so it takes the main
  // button and everything else waits.
  const stopped = notices.local;
  const op = c.operation || "merge";
  // Stage 1: merging the base would conflict (the notice Remote shows), only when it's about this base.
  const predicted = predictedConflict(c);
  const count = (n: number) => n + " file" + (n === 1 ? "" : "s");
  const wait = stopped ? "Finish or abort the " + op + " first" : "";
  const all: SyncAction[] = [];
  if (stopped) all.push({ action: "finish", label: "Resolve conflicts (" + count(stopped.files.length) + ")", icon: "alert", warn: true, what: "resolve the conflicts and finish the " + op, hint: "Opens your agent to resolve them and run git " + op + " --continue" },
    { action: "abort", label: "Abort " + op, icon: "close", danger: true, what: "abort the " + op, hint: "Runs git " + op + " --abort: back to before the " + op + ", throwing away any conflicts already resolved" });
  all.push(
    { action: "publish", label: "Publish Branch", icon: "cloud-up", what: "publish " + c.branch, idle: wait || (published ? "Already published to " + c.upstream : "") },
    { action: "push", label: "Push", icon: "arrow-up", what: "push " + c.branch, idle: wait || (!published ? "Publish the branch first" : c.upstreamAhead ? "" : "Nothing to push") },
    { action: "pull", label: "Pull", icon: "arrow-down", what: "pull " + c.branch, idle: wait || (!published ? "Publish the branch first" : c.upstreamBehind ? "" : "Nothing to pull") },
    { action: "merge-base", label: "Merge " + base, icon: "merge", what: "merge " + base + " into " + c.branch, idle: wait || noBase || (c.behind ? "" : "Already up to date with " + base),
      hint: predicted ? "Will stop on conflicts in " + count(predicted.files.length || 1) + " and leave them for you" : "" });
  if (predicted) all.push({ action: "resolve", label: "Merge and resolve " + base, icon: "alert", warn: true, what: "merge " + base + " and resolve the conflicts", hint: "Your agent merges " + base + " and resolves " + (predicted.files.length ? predicted.files.join(", ") : "the conflicts") });
  all.push({ action: "rebase-base", label: "Rebase onto " + base, icon: "rebase", what: "rebase " + c.branch + " onto " + base, idle: wait || noBase || (c.behind ? "" : "Already up to date with " + base), hint: (predicted ? "Will stop on conflicts in " + count(predicted.files.length || 1) + ". " : "") + (published ? "Rewrites this branch's commits; pushing afterwards needs a force push, which the panel won't do." : "") });
  // Delete Workspace closes out the branch once its PR is merged; listed (greyed) before then so it's discoverable.
  const merged = data.pr?.state === "MERGED" ? data.pr : undefined;
  all.push({ action: "delete", label: "Delete Workspace", icon: "trash", danger: true, what: "delete this workspace", idle: wait || (merged ? "" : "Available once the pull request is merged"), hint: "Removes this workspace and its worktree with Orca, once nothing is uncommitted and every commit is in the merged PR. The remote branch is kept." });
  const pick = (a: SyncAction["action"]) => all.find(x => x.action === a && !x.idle);
  // Diverged: commits to push and to pull at once, usually a commit amended or rebased after it was pushed. Pull would
  // merge the stale copy back in and Push would be rejected, so neither takes the main button.
  const diverged = !stopped && published && Boolean(c.upstreamAhead) && Boolean(c.upstreamBehind);
  const divergedHint = "This branch and " + c.upstream + " have split: " + c.upstreamAhead + " local commit" + (c.upstreamAhead === 1 ? "" : "s") + " not on the remote and " + c.upstreamBehind + " remote commit" + (c.upstreamBehind === 1 ? "" : "s") + " not here. Usually a commit was amended or rebased after pushing. Pull merges the remote copy back in; Push is rejected until the histories match.";
  if (diverged) for (const a of all) if (a.action === "pull" || a.action === "push") a.hint = divergedHint;
  // Unpublished branches default to Publish Branch, like the stock Changes tab. Predicted conflicts put Merge and
  // resolve ahead of Push (they block the PR, and resolving first means one push); Publish and Pull still win.
  const main = diverged ? null : (stopped ? pick("finish") : merged ? pick("delete") : !published ? pick("publish") : c.upstreamBehind ? pick("pull") : predicted ? pick("resolve") || pick("push") : c.upstreamAhead ? pick("push") : c.behind ? pick("merge-base") : undefined) || null;
  const pr = data.pr?.state === "OPEN" ? { pr: data.pr.number } : {};
  const run = (a: SyncAction) => {
    syncMenuOpen = false;
    if (a.action === "delete") { confirmDelete = true; render(true); return; }
    if (a.action === "abort") { confirmAbort = true; render(true); return; }
    if (a.action === "finish") void launch({ action: "finish-conflicts" }, a.what);
    else if (a.action === "resolve") void launch({ action: "resolve-conflicts", ...pr }, a.what);
    else if (a.action === "push" || a.action === "pull" || a.action === "publish") void runSync(a.action);
    else if (a.action === "merge-base") void runSync("merge");
    else if (a.action === "rebase-base") void runSync("rebase");
  };
  // Conflict actions on the main button: amber text, no icon (the header already flags the conflicts). The menu keeps icons.
  const face = (a: SyncAction, size: number) => a.warn && size === 13 ? [el("span", { class: "cue" }, a.label)] : [icon(a.icon, size, a.warn ? "cue" : a.danger ? "t-del" : ""), a.danger ? el("span", { class: "t-del" }, a.label) : a.warn ? el("span", { class: "cue" }, a.label) : a.label, a.cue ? el("span", { class: "cue" }, " " + a.cue) : null];
  // While Push, Pull or Publish runs, the main button keeps that action's label with a spinning refresh icon, disabled.
  const running = all.find(x => ((x.action === "push" || x.action === "pull" || x.action === "publish" || x.action === "delete") && launching.has(x.action)) || (x.action === "merge-base" && launching.has("merge")) || (x.action === "rebase-base" && launching.has("rebase")) || (x.action === "abort" && launching.has("abort")));
  const mainBtn = running
    ? el("button", { class: "main", title: running.label + " in progress" }, icon("refresh", 13, "spin"), running.label)
    : diverged ? el("button", { class: "main", title: divergedHint }, icon("alert", 13, "cue"), "Diverged from remote")
    : el("button", { class: "main", title: main ? main.hint || "" : "Nothing to push or pull, and up to date with " + base }, ...(main ? face(main, 13) : [icon("check-circle", 13), "Up to date"]));
  if (running) mainBtn.disabled = true;
  else if (main) mainBtn.addEventListener("click", () => run(main)); else mainBtn.disabled = true;
  const caret = el("button", { class: "caret", "aria-label": "More sync actions", "aria-expanded": String(syncMenuOpen) }, icon("chevron", 14));
  caret.addEventListener("click", () => { syncMenuOpen = !syncMenuOpen; render(true); });
  const split = el("div", { class: "sync-split menu-wrap" }, mainBtn, caret);
  if (syncMenuOpen) {
    const list = el("div", { class: "menu", role: "menu" });
    for (const a of all) {
      const [ic, ...rest] = face(a, 12);
      const b = el("button", { role: "menuitem", title: a.idle || a.hint || "" }, el("span", { class: "tick" }, ic), ...rest);
      if (a.idle) { b.disabled = true; b.setAttribute("aria-disabled", "true"); } else b.addEventListener("click", () => run(a));
      list.append(b);
    }
    split.append(list);
  }
  // No Cancel button: clicking anywhere outside the confirmation, or Escape, dismisses it.
  if (confirmAbort && stopped) return el("div", { class: "sync-wrap" }, split, el("div", { class: "confirm abort-confirm" },
    "Runs git " + op + " --abort, which puts " + (c.branch || "the branch") + " back where it was before the " + op + ". Conflicts already resolved, by you or an agent, are thrown away. Nothing is pushed.",
    wide("danger", "Abort " + op, "close", () => { confirmAbort = false; void runSync("abort"); })));
  if (confirmDelete && merged) return el("div", { class: "sync-wrap" }, split, el("div", { class: "confirm delete-confirm" },
    "Checks that nothing is uncommitted and every commit is in #" + merged.number + ", then runs the repository's archive hooks and removes this workspace and its worktree with Orca. The local branch is deleted only if Orca can prove it's merged; the remote branch is kept.",
    wide("danger", "Delete Workspace", "trash", () => { confirmDelete = false; void deleteWorkspace(merged.number); })));
  return split;
}

// Delete Workspace runs in the worker (Orca's CLI, no agent). The panel's workspace goes away when it succeeds.
async function deleteWorkspace(pr: number) {
  const t = data.target;
  if (!t || launching.has("delete")) return;
  launching.add("delete"); render(true);
  // On success Orca moves to another workspace, so no notice: it would only show up there.
  try { await orca.plugin.request("deleteWorkspace", { target: t, pr }); }
  catch (e) { showNotice("danger", reason(e)); }
  finally { launching.delete("delete"); render(true); void refresh(false, true); }
}
// Rebuilds the list only when what it shows changed, so the 3-second poll does not reset hover or scroll.
function render(force = false) {
  const s = data, t = s.target, c = s.changes;
  if (t && t.id !== sectionsFor) loadSections(t.id);
  if (notice && noticeFor !== (t?.id || "")) { notice = ""; noticeTerminal = ""; clearTimeout(noticeTimer); }
  // A merge or rebase that stopped on conflicts: drop its notice once the worktree has moved on.
  if (notice.startsWith("Stopped on conflicts") && c && !c.operation && !c.files.some(f => f.status === "Conflict")) notice = "";
  const files = (c?.files || []).filter(x => filter === "all" || (filter === "committed") === (x.group === "Committed"));
  const grace = s.problem === "unresolved" && Date.now() - settledAt < GRACE_MS;
  const signature = JSON.stringify([autoPrBusy(), commitBusy(), descriptionOpen, editingTitle, editingDescription, commentsOpen, commentFilter, tab, [...expandedChecks], [...steps], [...launching], linearWorkspace, grace, syncMenuOpen, createMenuOpen, issuesMenuOpen, linearWorkspace, learnedLinear, mergeMethod, mergeMenuOpen, confirmMerge, confirmClose, merging, notice, noticeTone, noticeTerminal, menuOpen, confirmDelete, confirmAbort, prFormOpen, opened, viewMode, s.target?.id, s.error, s.problem, s.gitError, s.prError, s.pr && { ...s.pr, at: 0 }, c && { ...c, at: 0 }, selected && fileKey(selected), preview, error, filter]);
  if (!force && signature === lastRendered) return;
  lastRendered = signature;
  total.textContent = t && c ? String(files.length) : "";
  branchName.textContent = c?.branch || eventBranch || (t ? "Loading…" : "No worktree");
  // Ahead/behind the branch base, like the stock header; the workspace name when there's no base.
  // Ahead/behind are against the branch base, labelled so it's clear they aren't the branch's own remote.
  // Two groups: what's left to push (against the branch's remote, or not on any remote yet), then against the base.
  if (c && (c.ahead !== undefined || c.upstreamAhead !== undefined || c.unpushed !== undefined)) {
    const plural = (n: number) => n + " commit" + (n === 1 ? "" : "s");
    const cnt = (arrow: string, n: number) => el("span", { class: "cnt" }, el("span", { class: "arr" }, arrow), String(n));
    const groups: Node[] = [];
    if (c.upstream && c.upstreamAhead !== undefined && c.upstreamBehind !== undefined) groups.push(el("span", { class: "grp shrink", title: plural(c.upstreamAhead) + " to push to " + c.upstream + ", " + plural(c.upstreamBehind) + " to pull" }, cnt("↑", c.upstreamAhead), cnt("↓", c.upstreamBehind), el("span", { class: "vs" }, "remote")));
    else if (c.unpushed !== undefined) groups.push(el("span", { class: "grp shrink", title: plural(c.unpushed) + " not on any remote yet" }, cnt("↑", c.unpushed), el("span", { class: "vs" }, "unpushed")));
    if (c.ahead !== undefined && c.behind !== undefined) {
      if (groups.length) groups.push(el("span", { class: "dot" }, "·"));
      groups.push(el("span", { class: "grp", title: plural(c.ahead) + " on this branch that " + c.base + " doesn't have; " + plural(c.behind) + " new on " + c.base + " since the branch split off" }, cnt("↑", c.ahead), cnt("↓", c.behind), el("span", { class: "vs" }, c.base.replace(/^origin\//, ""))));
      // Predicted base conflicts open Remote; stopped operations are shown in Local.
      const notice = conflictNotices(s).remote;
      if (notice && notice.base === c.base) {
        const files = notice.files.length ? notice.files.length + " file" + (notice.files.length === 1 ? "" : "s") + " (" + notice.files.slice(0, 5).join(", ") + (notice.files.length > 5 ? ", …" : "") + ")" : "some files";
        const cue = el("button", { class: "conflict", title: "Merging " + c.base + " will conflict in " + files + ". Open Remote to resolve." }, icon("alert", 11), "conflicts");
        cue.addEventListener("click", () => openRemote());
        groups.push(el("span", { class: "dot" }, "·"), cue);
      }
    }
    wsName.replaceChildren(...groups);
    wsName.title = "";
  }
  else { wsName.textContent = ""; wsName.title = ""; }
  wsLabel.textContent = t?.name || "Changes and PR";
  if (t && !shell) void loadProjectIcon(t);
  drawBadges(t ? c?.branch || eventBranch : "", t ? s.pr : undefined);
  renameBtn.disabled = !t;
  if (renameForm.hidden) { renameBtn.hidden = !t; autoBtn.hidden = !t; }
  const bar = t ? syncBar(c) : null;
  if (bar) syncSlot.replaceChildren(bar); else syncSlot.replaceChildren();
  syncSlot.hidden = !bar;
  branchName.title = c?.branch || "";
  let plus = 0, minus = 0;
  for (const f of c?.files || []) { plus += Number(count(f.added) || 0); minus += Number(count(f.deleted) || 0); }
  plusTotal.textContent = plus ? "+" + plus.toLocaleString("en-US") : "";
  minusTotal.textContent = minus ? "−" + minus.toLocaleString("en-US") : "";
  const staged = files.filter(x => x.group === "Staged"), committedFiles = files.filter(x => x.group === "Committed");
  // Files left conflicted by a stopped merge, rebase, cherry-pick or revert get their own section, ahead of the rest.
  const conflicted = files.filter(x => x.status === "Conflict");
  const unstaged = files.filter(x => (x.group === "Unstaged" || x.group === "Untracked") && x.status !== "Conflict");
  const arrange = viewMode === "list" ? buildList : buildTree;
  const order = [...arrange(conflicted).order, ...arrange(staged).order, ...arrange(unstaged).order, ...arrange(committedFiles).order];
  const parts: Child[] = [];
  errorSlot.replaceChildren(...(error ? [callout(error, undefined, true)] : []));
  // Tabs show once a worktree is read; without one, the Local pane carries the workspace's empty view.
  const shown: Tab = t ? tab : "local";
  tabsBar.hidden = !t;
  if (t) drawTabs(s, (c?.files || []).length);
  localPane.hidden = shown !== "local"; remotePane.hidden = shown !== "remote";
  filterRow.hidden = !t || !c;
  if (t && shown === "remote") remoteBody.replaceChildren(...remoteView(s, t));
  noticeSlot.replaceChildren(...(notice ? [noticeView("padding: 8px 10px 0 14px")] : []));
  drawPrChip(t ? s.pr || prHint(s) : undefined);
  if (!t) parts.push(emptyView(grace ? workspaceEmpty(undefined) : workspaceEmpty(s.problem, s.error)));
  else {
    if (s.gitError && c) parts.push(callout(s.gitError, "Changes are stale"));
    if (s.gitError && !c) parts.push(emptyView({ title: "Git couldn't read changes", body: "Git failed while listing this worktree's changes.", action: { label: "Try again", does: "refresh" }, detail: s.gitError }));
    if (c) {
      // Commit all sits on the first uncommitted section's header; not while a merge or rebase is stopped on conflicts.
      const dirty = new Set((c.files || []).filter(f => f.group !== "Committed").map(f => f.path)).size;
      const commitBtn = dirty && !conflictNotices(s).local ? commitAllButton(dirty) : null;
      // Once the PR is merged, the branch's committed work is already in the base: grey it out and say so. Commits made
      // after the merged head stay normal; if there are any, the files can't be split by commit, so they stay normal too.
      const m = mergedState(s);
      // The sync button's Resolve conflicts finishes the operation, so this section only names it; no second button.
      const op = c.operation || "merge";
      const conflicts = fileSection(t, "Conflicts", conflicted);
      if (conflicts) conflicts.firstElementChild?.setAttribute("title", op.charAt(0).toUpperCase() + op.slice(1) + " stopped on conflicts. Resolve conflicts, above, has your agent fix them and finish the " + op + ".");
      parts.push(conflicts, fileSection(t, "Staged changes", staged, commitBtn), fileSection(t, "Uncommitted", unstaged, staged.length ? null : commitBtn), fileSection(t, "Committed on branch", committedFiles, null, m && m.from === 0 ? { label: "Merged into " + m.base, hint: "These changes were merged into " + m.base + " in #" + m.number + "; they're still in this worktree until you delete it" } : undefined));
      if (filter !== "uncommitted") parts.push(commitsSection("Commits", c.commits || [], "local", c.repoUrl, m ? (m.from === 0 ? "All of this branch's commits were merged in #" + m.number : m.from + " commit" + (m.from === 1 ? "" : "s") + " made after #" + m.number + " merged aren't in " + m.base) : "This branch's commits since it left " + (c.base || "its base") + ", newest first", undefined, m ? m.from : -1));
      if (files.length === 0) parts.push(emptyView(changesEmpty(filter, c.base, c.branch, m && m.from === 0 ? m : undefined), m && m.from === 0 ? "merged-empty" : ""));
      if (c.partial) parts.push(callout("Showing the first 200 file entries."));
    }
    if (selected) parts.push(previewCard(t, selected, order));
  }
  if (!t) prSlot.replaceChildren();
  else if (prFormOpen && !s.pr) { if (prSlot.firstChild !== prForm) prSlot.replaceChildren(prForm); }
  else prSlot.replaceChildren(prCard(s));
  content.replaceChildren(...parts.filter((p): p is Node | string => Boolean(p)));
  drawFooter();
  if (revealPreview && preview) { revealPreview = false; content.querySelector(".preview")?.scrollIntoView({ block: "nearest" }); }
}

// Lifecycle: refresh local data every 3 s and GitHub every 60 s while the panel is loaded.
let lastPr = 0, busy = false;
async function tick() {
  // Orca's panel frame reports document.visibilityState "hidden" even while shown, so it can't gate polling.
  if (busy) return;
  busy = true;
  try {
    await refresh(false);
    if (Date.now() - lastPr > 60000) { lastPr = Date.now(); void refresh(true); }
  } finally { busy = false; }
}
// Agent footer: what the agents this panel started are doing. Collapsed, one line for the newest session with its
// status; expanded, every session and the open one's newest terminal output in a small font. Always shown while a
// workspace is selected, with an empty state until the panel starts an agent there.
let footerOut: HTMLElement | null = null, activityBusy = false;
let footerOpen = false, footerSelected = "", sessions: Session[] = [], footerLines: string[] | undefined, footerWorkspace: string | null = null;
// Starts collapsed every time; only a click on the bar expands it. Clears the open state older versions saved.
void orca.storage.delete("footerOpen").catch(() => undefined);
const footer = el("div", { class: "footer", role: "region", "aria-label": "Agent activity" });
document.body.append(footer);
// Keep the page's last rows clear of the fixed footer.
new ResizeObserver(() => { document.body.style.paddingBottom = footer.hidden ? "0" : footer.offsetHeight + "px"; }).observe(footer);
const STATE_TEXT: Record<Session["state"], string> = { working: "Working", blocked: "Needs you", waiting: "Needs you", done: "Done", idle: "Idle", closed: "Closed", failed: "Failed" };
function stateIcon(st: Session["state"], size = 13) {
  if (st === "working") return icon("loader", size, "spin t-neutral");
  if (st === "blocked" || st === "waiting") return icon("alert", size, "t-amber");
  if (st === "done") return icon("check", size, "t-success");
  if (st === "failed") return icon("x-circle", size, "t-danger");
  return icon("dot-circle", size, "t-neutral");
}
function clock(ms: number) { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
// Agents view: which agent and model each group of actions starts. Opened from the gear on the footer bar; covers
// the panel until Back or Escape. Models and defaults come from the agents' own config, read by the worker.
let agentsOpen = false;
// First run: until the Agents view has been opened once, the empty footer offers "Set up agents" and the gear has a dot.
let agentsSetUp = true;
void orca.storage.get("agentsSetUp").then(v => { agentsSetUp = v === true; drawFooter(true); }).catch(() => undefined);
function setupLink() {
  const b = el("button", { class: "f-setup", title: "Choose which agent and model each action starts" }, "Set up agents");
  b.addEventListener("click", e => { e.stopPropagation(); openAgents(); });
  b.addEventListener("keydown", e => e.stopPropagation());
  return b;
}
const agentsPage = el("div", { class: "agents", role: "dialog", "aria-label": "Agents for actions" });
agentsPage.hidden = true;
document.body.append(agentsPage);
document.addEventListener("keydown", e => { if (agentsOpen && e.key === "Escape") closeAgents(); });
function openAgents() {
  agentsOpen = true; agentsPage.hidden = false; drawAgents(); readRoutes();
  if (!agentsSetUp) { agentsSetUp = true; void orca.storage.set("agentsSetUp", true).catch(() => undefined); drawFooter(true); }
}
function closeAgents() { agentsOpen = false; agentsPage.hidden = true; }
function agentsButton() {
  const b = iconButton("settings", "Choose the agent and model for each action", openAgents, false, 13);
  b.classList.add("f-gear");
  if (!agentsSetUp) { b.classList.add("unset"); b.title = "Set up which agent and model each action uses"; }
  b.addEventListener("click", e => e.stopPropagation());
  b.addEventListener("keydown", e => e.stopPropagation());
  return b;
}
function pick(label: string, value: string, options: [string, string][], onChange: (v: string) => void) {
  const sel = el("select", { "aria-label": label });
  for (const [v, text] of options) sel.append(el("option", { value: v }, text));
  sel.value = value;
  sel.addEventListener("change", () => onChange(sel.value));
  return el("label", { class: "picker", title: label }, el("span", {}, options.find(o => o[0] === value)?.[1] || value), icon("chevron", 11, "chev"), sel);
}
async function saveRoute(group: RouteGroup, route: Route | null) {
  if (!routing) return;
  if (route) routing.routes[group] = route;
  drawAgents();
  try { const r = await orca.plugin.request("setRoute", { group, route }); routing.routes = r.routes; agentSetting = r.routes.pr.agent; }
  catch (e) { showNotice("danger", "Couldn't save the agent: " + reason(e)); }
  drawAgents(); render(true);
}
function modelOptions(a: AgentChoice | undefined, current: string): [string, string][] {
  if (!a) return [["", "Default model"]];
  const opts: [string, string][] = [["", a.defaultLabel ? "Default (" + a.defaultLabel + ")" : a.models.length ? "Default model" : "Agent's own model"]];
  for (const m of a.models) opts.push([m.id, m.label]);
  if (current && !a.models.some(m => m.id === current)) opts.push([current, current]);
  return opts;
}
function drawAgents() {
  const back = iconButton("chevron-right", "Back", closeAgents, false, 14);
  back.style.transform = "rotate(180deg)";
  const head = el("div", { class: "ag-head" }, back, el("span", { class: "ag-title" }, "Agents"));
  if (!routing) { agentsPage.replaceChildren(head, el("p", { class: "ag-intro" }, "Loading…")); return; }
  const r = routing;
  const rows = r.groups.map(g => {
    const route = r.routes[g.id], a = r.agents.find(x => x.id === route.agent);
    const agentPick = pick(g.label + " agent", route.agent, r.agents.map(x => [x.id, x.label]), v => void saveRoute(g.id, { agent: v, model: "" }));
    const modelPick = pick(g.label + " model", route.model, modelOptions(a, route.model), v => void saveRoute(g.id, { agent: route.agent, model: v }));
    return el("div", { class: "ag-row" },
      el("div", { class: "ag-label" }, g.label, el("span", { class: "ag-detail", title: g.detail }, g.detail)),
      el("div", { class: "ag-picks" }, agentPick, el("span", { class: "ag-sep" }, "·"), modelPick));
  });
  const reset = el("button", { title: "Go back to the Default agent setting, with Sonnet for routine work and Opus for resolving on Claude Code" }, "Reset to defaults");
  reset.addEventListener("click", async () => {
    for (const g of r.groups) await orca.plugin.request("setRoute", { group: g.id, route: null }).catch(() => undefined);
    readRoutes();
  });
  agentsPage.replaceChildren(head, el("p", { class: "ag-intro" }, "Each action starts its agent in a new terminal. Models and defaults are read from Claude Code's and Codex's own settings; other agents use their own model."), ...rows, el("div", { class: "ag-foot" }, reset));
}
// Clear all, on the expanded bar: drops every finished session (done, idle, closed, failed) from the list. Sessions
// still working or waiting on you stay, and no terminal is closed.
const FINISHED: Session["state"][] = ["done", "idle", "closed", "failed"];
function clearButton(workspaceId: string, list: Session[]) {
  const finished = list.filter(x => FINISHED.includes(x.state)).map(x => x.terminalId);
  if (!footerOpen || finished.length < 2) return null;
  const b = iconButton("close", "Clear the " + finished.length + " finished sessions; running ones stay", () => {
    const drop = new Set(finished);
    sessions = sessions.filter(y => !drop.has(y.terminalId)); footerLines = undefined; drawFooter(true);
    void orca.plugin.request("dismissSession", { workspaceId, terminalIds: finished }).catch(() => undefined).then(() => pollActivity());
  }, false, 13);
  b.classList.add("f-gear");
  b.addEventListener("click", e => e.stopPropagation());
  b.addEventListener("keydown", e => e.stopPropagation());
  return b;
}
// Answer bar under a session that needs you: a button per numbered choice the agent offers (sends the number), Esc,
// and a one-line reply box for free-form questions. Typed into the agent's terminal by the worker.
let replyDraft = "";
function replyBar(workspaceId: string, x: Session, lines: string[]) {
  const send = (text: string, enter: boolean) => void orca.plugin.request("replySession", { workspaceId, terminalId: x.terminalId, text, enter })
    .then(() => { replyDraft = ""; setTimeout(() => void pollActivity(), 400); })
    .catch(e => { showNotice("danger", "Couldn't answer the agent: " + reason(e)); render(true); });
  const bar = el("div", { class: "f-reply" });
  for (const c of promptChoices(lines)) {
    const b = el("button", { class: "f-choice", title: "Send " + c.key + " to the agent" }, el("span", { class: "k" }, c.key), c.label);
    b.addEventListener("click", () => send(c.key, false));
    bar.append(b);
  }
  const esc = el("button", { class: "f-choice", title: "Press Escape in the agent's terminal" }, "Esc");
  esc.addEventListener("click", () => send("\x1b", false));
  const input = el("input", { type: "text", class: "f-input", placeholder: "Reply to the agent", maxlength: "500" }) as HTMLInputElement;
  input.value = replyDraft;
  input.addEventListener("input", () => { replyDraft = input.value; });
  input.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter" && input.value.trim()) send(input.value.trim(), true); });
  bar.append(esc, input);
  return bar;
}
function whenText(x: Session) {
  if (x.state === "working") return "Working " + clock(Date.now() - (x.stateStartedAt || x.startedAt));
  const when = ago(x.stateStartedAt || x.startedAt).replace("just now", "now");
  // Done needs no word: the green check says it, so only the time shows.
  if (x.state === "done") return when;
  if (x.state === "idle" || x.state === "closed" || x.state === "failed") return STATE_TEXT[x.state] + " · " + when;
  return STATE_TEXT[x.state];
}
let footerSig = "";
function drawFooter(force = false) {
  // Don't rebuild under someone typing a reply; it would drop focus. The next poll after they leave the box redraws.
  if (!force && document.activeElement instanceof HTMLElement && document.activeElement.classList.contains("f-input")) return;
  const t = data.target;
  const list = t && footerWorkspace === t.id ? sessions : [];
  footer.hidden = !t;
  if (!t) { footer.replaceChildren(); footerSig = ""; return; }
  const toggle = () => { footerOpen = !footerOpen; drawFooter(true); if (footerOpen) void pollActivity(); };
  const wire = (bar: HTMLElement) => {
    bar.addEventListener("click", toggle);
    bar.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
    return bar;
  };
  footer.classList.toggle("open", footerOpen);
  if (!list.length) {
    const sig = JSON.stringify(["empty", footerOpen, agentsSetUp]);
    if (!force && sig === footerSig) return;
    footerSig = sig;
    const bar = wire(el("div", { class: "f-bar", role: "button", tabindex: "0", "aria-expanded": String(footerOpen), title: footerOpen ? "Hide agent activity" : "Show agent activity" },
      icon("dot-circle", 13, "t-neutral"), el("span", { class: "f-title" }, agentsSetUp ? "No agent activity" : setupLink()), agentsButton(), icon("chevron", 14, "chev")));
    footer.replaceChildren(bar, ...(footerOpen ? [el("div", { class: "f-body" }, el("pre", { class: "f-out empty" }, "Agents started from this panel (Resolve, Fix, Push, Create PR and the rest) show here with their status and output."))] : []));
    footerOut = null;
    return;
  }
  const sel = list.find(x => x.terminalId === footerSelected) || list[0];
  const sig = JSON.stringify([footerOpen, agentsSetUp, sel.terminalId, list.map(x => [x.terminalId, x.state, whenText(x)]), footerOpen ? footerLines : null]);
  if (!force && sig === footerSig) return;
  footerSig = sig;
  const head = list[0], name = (a: string) => a === "git" ? "Git" : a === "gh" ? "GitHub" : AGENT_NAMES[a] || a;
  const bar = el("div", { class: "f-bar", role: "button", tabindex: "0", "aria-expanded": String(footerOpen), title: footerOpen ? "Hide agent activity" : "Show agent activity" },
    stateIcon(head.state), el("span", { class: "f-title", title: head.label + " · " + name(head.agent) + (head.model ? " · " + head.model : "") }, el("b", {}, "Activity"), " · " + head.label),
    el("span", { class: "f-when" + (head.state === "blocked" || head.state === "waiting" ? " t-amber" : head.state === "failed" ? " t-danger" : "") }, whenText(head)), clearButton(t.id, list), agentsButton(), icon("chevron", 14, "chev"));
  wire(bar);
  const parts: Node[] = [bar];
  if (footerOpen) {
    const body = el("div", { class: "f-body" });
    for (const x of list) {
      const row = el("div", { class: "f-row" + (x.terminalId === sel.terminalId ? " sel" : ""), title: name(x.agent) + (x.model ? " · " + x.model : "") + " · started " + new Date(x.startedAt).toLocaleTimeString() },
        stateIcon(x.state, 12), el("span", { class: "f-label" }, x.label), el("span", { class: "f-state" + (x.state === "blocked" || x.state === "waiting" ? " t-amber" : x.state === "failed" ? " t-danger" : "") }, whenText(x)),
        x.state !== "closed" && x.agent !== "git" && x.agent !== "gh" ? iconButton("open", "Show this agent's terminal", () => void orca.plugin.request("showTerminal", { terminalId: x.terminalId }).catch(e => { showNotice("danger", "Couldn't show the agent's tab: " + reason(e)); render(true); }), false, 13) : null,
        iconButton("close", "Remove from this list", () => { sessions = sessions.filter(y => y.terminalId !== x.terminalId); drawFooter(true); void orca.plugin.request("dismissSession", { ...(t ? { workspaceId: t.id } : {}), terminalId: x.terminalId }).catch(() => undefined); }, false, 13));
      row.addEventListener("click", () => { if (footerSelected === x.terminalId) return; footerSelected = x.terminalId; footerLines = undefined; drawFooter(true); void pollActivity(); });
      body.append(row);
    }
    const pinned = footerOut ? footerOut.scrollHeight - footerOut.scrollTop - footerOut.clientHeight < 8 : true;
    const out = el("pre", { class: "f-out" + (footerLines?.length ? "" : " empty"), "aria-live": "polite" },
      sel.state === "closed" ? "This terminal has closed." : footerLines === undefined ? "Reading output…" : footerLines.length ? footerLines.join("\n") : "No output yet.");
    body.append(out);
    const reply = sel.state === "blocked" || sel.state === "waiting" ? replyBar(t.id, sel, footerLines || []) : null;
    if (reply) body.append(reply);
    parts.push(body);
    footerOut = out;
    // Follow the newest output unless the person scrolled up to read.
    if (pinned) requestAnimationFrame(() => { out.scrollTop = out.scrollHeight; });
  } else footerOut = null;
  footer.replaceChildren(...parts);
}
async function pollActivity() {
  if (activityBusy) return;
  activityBusy = true;
  try {
    const sel = footerOpen ? (sessions.find(x => x.terminalId === footerSelected) || sessions[0])?.terminalId || footerSelected : undefined;
    // Orca rejects undefined fields in request input, so only send read when there is one.
    const ws = data.target?.id;
    const r = await orca.plugin.request("activity", { ...(ws ? { workspaceId: ws } : {}), ...(sel ? { read: sel } : {}) });
    footerWorkspace = r.workspaceId; sessions = r.sessions;
    if (r.workspaceId) remember(sessionCache, r.workspaceId, r.sessions);
    if (footerOpen) footerLines = r.lines;
  } catch { /* keep the last state; the next poll retries */ }
  activityBusy = false;
  drawFooter();
  // Auto Create PR finished: reread GitHub so the new PR shows, and let render clear the spinner.
  if (autoPrTerminal && !autoPrBusy()) { autoPrTerminal = ""; void refresh(true, true); }
  if (commitTerminal && !commitBusy()) { commitTerminal = ""; void refresh(false); }
  render();
}
// Faster while an agent works and the footer is open; the clock ticks every second while anything is working.
setInterval(() => { if (sessions.some(x => x.state === "working" || x.state === "blocked" || x.state === "waiting") || footerOpen) void pollActivity(); }, 1500);
setInterval(() => { if (sessions.some(x => x.state === "working")) drawFooter(); }, 1000);
setInterval(() => void pollActivity(), 5000);
void pollActivity();
orca.on("workspace.changed", ({ context }) => {
  if (context?.workspaceId === data.target?.id) return;
  const id = context?.workspaceId || "", cached = id ? snapCache.get(id) : undefined;
  eventBranch = context?.branch || "";
  generation++; patchGeneration++; settledAt = Date.now();
  selected = null; preview = null; error = ""; configBox.hidden = true; closedFolders.clear(); expandedChecks.clear(); steps.clear(); editingTitle = false; editingDescription = false;
  footerLines = undefined; footerSelected = "";
  sessions = sessionCache.get(id) || []; footerWorkspace = id || null;
  if (cached) {
    // Seen before: draw its last snapshot now; the refreshes below replace it.
    endShell();
    data = cached;
  } else if (id && context) {
    shell = { branch: context.branch };
    document.body.classList.add("holding");
    data = { target: { id, name: context.displayName, path: "", projectId: "", hostId: "" } };
  } else { endShell(); data = { target: null }; }
  render(true); drawFooter(true);
  void pollActivity();
  // Git and GitHub together, so Remote is ready by the time its tab is opened.
  void refresh(false);
  lastPr = Date.now(); void refresh(true);
});
render(true);
void refresh(false);
lastPr = Date.now();
void refresh(true);
void loadPrHints();
setInterval(() => void loadPrHints(), 60000);
setInterval(() => void tick(), 3000);
