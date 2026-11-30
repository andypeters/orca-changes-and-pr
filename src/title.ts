// Title rules shared with the workspace-title-shortcut plugin (plugins/workspace-title-shortcut/src/title.ts).
const vocabulary = new Map(
  ["API", "UI", "HTTP", "OAuth", "Orca", "GitHub", "Turbo", "iPad", "Twilio"]
    .map((word) => [word.toLowerCase(), word])
);
const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
const length = (text: string) => [...graphemes.segment(text)].length;

export function normalize(input: string): string | null {
  let text = input.normalize("NFC")
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .replace(/[*_`~<>]/g, "")
    .replace(/\s+/g, " ").trim();
  for (let i = 0; i < 3; i++) {
    text = text.replace(/^(?:draft|wip)\s*:\s*/i, "")
      .replace(/^(?:feat|fix|chore|docs|refactor|test|perf|build|ci|style|revert)(?:\([^)]*\))?!?:\s*/i, "")
      .replace(/^(?:[A-Z][A-Z0-9]*-\d+|#\d+)[:\s-]+/, "");
  }
  text = text.replace(/\s*\(#\d+\)\s*$/, "").trim();
  const words: string[] = [];
  for (const word of text.split(" ")) {
    if (length([...words, word].join(" ")) > 48) break;
    words.push(vocabulary.get(word.toLowerCase()) ?? word);
  }
  text = words.join(" ");
  if (/^(?:https?:\/\/|@\S+$|(?:PR|issue)\s*#?\d+$)/i.test(text)) return null;
  if (!text || /^(?:task|fix|feature|chore|work|update|main|master|develop|head)$/i.test(text)
    || /^(?:[A-Z]+-)?\d+$/i.test(text) || /^[a-f0-9]{7,}$/i.test(text)) return null;
  const first = text.split(" ")[0];
  return vocabulary.has(first.toLowerCase()) ? text : text[0].toUpperCase() + text.slice(1);
}

export function branchTitle(branch: string): string | null {
  let value = branch.replace(/^refs\/heads\//, "");
  if (/^(?:main|master|develop|development|HEAD|detached|release|staging)(?:$|\/)/i.test(value)
    || /^(?:[a-f0-9]{7,}|[A-Z]+-\d+|\d+)$/i.test(value)
    || /^(?:worktree|workspace|branch)[-_]?\d+$/i.test(value)) return null;
  value = value.replace(/^(?:(?:feature|feat|fix|bugfix|chore|codex)\/)+/i, "")
    .replace(/^(?:[A-Z][A-Z0-9]*-\d+|#?\d+)[-_/]+/, "")
    .replace(/[-_/]+/g, " ");
  return normalize(value);
}

export type Reference = {
  provider: string;
  type: string;
  key: string;
  selected?: boolean;
  title?: string;
  url?: string;
};
export function eligible(refs: Reference[], type: "review" | "issue") {
  const rows = refs.filter((ref) => (ref.type === type || (type === "review" && ref.type === "pr")));
  const selected = rows.filter((ref) => ref.selected);
  const choices = selected.length ? selected : rows;
  return { reference: choices.length === 1 ? choices[0] : null, ambiguous: choices.length > 1 };
}
