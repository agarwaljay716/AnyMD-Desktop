/** Shared Markdown formatting helpers. */

/** Returns a code fence that is longer than any backtick run in `code`. */
export function fence(code: string, lang = ""): string {
  const runs = code.match(/`+/g) ?? [];
  const longest = runs.reduce((m, r) => Math.max(m, r.length), 0);
  const ticks = "`".repeat(Math.max(3, longest + 1));
  const body = code.replace(/\n+$/, "");
  return `${ticks}${lang}\n${body}\n${ticks}`;
}

export function escapeCell(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n|\r/g, "<br>")
    .trim();
}

/** Builds a GitHub-flavoured table. The first row is the header. */
export function table(rows: string[][]): string {
  if (!rows.length) return "";
  const width = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: width }, (_, i) => escapeCell(r[i] ?? ""));
  const [head, ...body] = rows.map(pad);
  const line = (r: string[]) => `| ${r.join(" | ")} |`;
  return [line(head), line(head.map(() => "---")), ...body.map(line)].join("\n");
}

/** Cleans up spacing without touching the content of code fences. */
export function normalizeMarkdown(md: string): string {
  const lines = md.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").split("\n");
  const out: string[] = [];
  let fenceMark = "";
  let blank = 0;
  for (const raw of lines) {
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(raw);
    if (!fenceMark && m) fenceMark = m[1];
    else if (fenceMark && m && m[1][0] === fenceMark[0] && m[1].length >= fenceMark.length && raw.trim() === m[1]) {
      fenceMark = "";
      out.push(raw);
      blank = 0;
      continue;
    }
    if (fenceMark) {
      out.push(raw);
      blank = 0;
      continue;
    }
    // Two trailing spaces are a Markdown hard line break and are kept.
    const line = raw.replace(/[ \t]+$/, (m) => (m.length >= 2 && raw.trim() ? "  " : ""));
    if (!line.trim()) {
      blank++;
      if (blank > 1) continue;
    } else blank = 0;
    out.push(line);
  }
  return out.join("\n").replace(/^\n+/, "").replace(/\n+$/, "") + "\n";
}

/** Drops a heading that repeats the heading just before it. */
export function dedupeHeadings(md: string): string {
  const lines = md.split("\n");
  const out: string[] = [];
  let last = "";
  let inFence = "";
  for (const l of lines) {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(l);
    if (!inFence && f) inFence = f[1];
    else if (inFence && f && f[1][0] === inFence[0] && f[1].length >= inFence.length && l.trim() === f[1]) inFence = "";
    if (inFence || f) {
      out.push(l);
      continue;
    }
    if (/^#{1,6} /.test(l) && l === last) continue;
    if (l.trim()) last = /^#{1,6} /.test(l) ? l : "";
    out.push(l);
  }
  return out.join("\n");
}

export function stripExtension(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(0, i) : name;
}

export function getExtension(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? name;
  const i = base.lastIndexOf(".");
  return i > 0 ? base.slice(i + 1).toLowerCase() : "";
}

export function baseName(name: string): string {
  return name.split(/[\\/]/).pop() ?? name;
}

export function mdEscapeText(s: string): string {
  return s.replace(/([\\`*_{}[\]<>#|])/g, "\\$1");
}
