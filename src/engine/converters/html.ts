import TurndownService from "turndown";
import { baseName, dedupeHeadings, escapeCell, stripExtension } from "../format";
import type { Converter } from "../types";
import { decodeText } from "../decode";

const BLOCKED = ["script", "style", "iframe", "object", "embed", "noscript", "template", "link", "meta", "form", "input", "button", "select", "textarea", "video", "audio", "canvas"];

function safeHref(href: string | null): string | null {
  if (!href) return null;
  const h = href.trim();
  if (/^(javascript|vbscript|data|file):/i.test(h)) return null;
  return h;
}

export function createTurndown(): TurndownService {
  const td = new TurndownService({
    headingStyle: "atx",
    codeBlockStyle: "fenced",
    bulletListMarker: "-",
    emDelimiter: "*",
    strongDelimiter: "**",
    linkStyle: "inlined",
  });
  td.remove(BLOCKED as unknown as TurndownService.Filter);

  td.addRule("safeLink", {
    filter: (node) => node.nodeName === "A",
    replacement: (content, node) => {
      const href = safeHref((node as HTMLElement).getAttribute("href"));
      const text = content.replace(/\n+/g, " ").trim();
      if (!href) return text;
      if (!text) return "";
      const title = (node as HTMLElement).getAttribute("title");
      return `[${text}](${href.replace(/ /g, "%20").replace(/\)/g, "%29")}${title ? ` "${title.replace(/"/g, "'")}"` : ""})`;
    },
  });

  td.addRule("safeImage", {
    filter: "img",
    replacement: (_c, node) => {
      const el = node as HTMLElement;
      const alt = (el.getAttribute("alt") ?? "").replace(/[\[\]\n]/g, " ").trim();
      const src = el.getAttribute("src") ?? "";
      if (!src || /^data:/i.test(src)) {
        return alt ? `*[Image: ${alt}]*` : "*[Image]*";
      }
      if (/^(javascript|vbscript|file):/i.test(src)) return alt ? `*[Image: ${alt}]*` : "*[Image]*";
      return `![${alt}](${src.replace(/ /g, "%20")})`;
    },
  });

  td.addRule("table", {
    filter: "table",
    replacement: (_c, node) => {
      const t = node as HTMLTableElement;
      const trs = Array.from(t.querySelectorAll("tr")).filter((tr) => tr.closest("table") === t);
      const rows = trs.map((tr) =>
        Array.from(tr.children)
          .filter((c) => c.nodeName === "TD" || c.nodeName === "TH")
          .map((c) => escapeCell(td.turndown(c.innerHTML).replace(/\n{2,}/g, "\n"))),
      );
      const cleaned = rows.filter((r) => r.length);
      if (!cleaned.length) return "";
      const width = Math.max(...cleaned.map((r) => r.length));
      const fill = (r: string[]) => Array.from({ length: width }, (_, i) => r[i] ?? "");
      const [head, ...body] = cleaned.map(fill);
      const line = (r: string[]) => `| ${r.join(" | ")} |`;
      return `\n\n${[line(head), line(head.map(() => "---")), ...body.map(line)].join("\n")}\n\n`;
    },
  });
  // Cells and rows are handled by the table rule.
  td.addRule("tableParts", {
    filter: ["thead", "tbody", "tfoot", "tr", "td", "th", "caption", "colgroup"],
    replacement: (content) => content,
  });
  return td;
}

const shared = createTurndown();

/** Converts an HTML fragment into Markdown. Scripts and active content are dropped. */
export function htmlToMarkdown(html: string): string {
  return shared.turndown(html);
}

export function htmlDocumentToMarkdown(html: string, fallbackTitle: string): { markdown: string; notes: string[] } {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const notes: string[] = [];
  const title = doc.title?.trim();
  const removed = doc.querySelectorAll(BLOCKED.join(",")).length;
  if (removed) notes.push("Scripts, styles, forms and embedded content were not converted.");
  doc.querySelectorAll(BLOCKED.join(",")).forEach((n) => n.remove());
  let md = htmlToMarkdown(doc.body ? doc.body.innerHTML : html);
  if (!/^#\s/m.test(md)) {
    md = `# ${title || fallbackTitle}\n\n${md}`;
  }
  return { markdown: dedupeHeadings(md), notes };
}

const converter: Converter = (input) => {
  const { text, note } = decodeText(input.bytes);
  const { markdown, notes } = htmlDocumentToMarkdown(text, stripExtension(baseName(input.name)));
  if (note) notes.unshift(note);
  return { markdown, notes };
};
export default converter;
