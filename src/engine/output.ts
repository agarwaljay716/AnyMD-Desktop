import JSZip from "jszip";
import { baseName, stripExtension } from "./format";

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** Produces a file name that is safe on Windows, macOS and Linux and cannot traverse folders. */
export function safeFileName(original: string, ext = "md"): string {
  let stem = stripExtension(baseName(original))
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, "_")
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "")
    .trim();
  if (!stem || RESERVED.test(stem)) stem = `converted_${stem || "file"}`;
  if (stem.length > 120) stem = stem.slice(0, 120);
  return `${stem}.${ext}`;
}

/** Makes names unique: report.md, report (2).md … (case-insensitive). */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const key = n.toLowerCase();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count === 1) return n;
    const dot = n.lastIndexOf(".");
    const stem = dot > 0 ? n.slice(0, dot) : n;
    const ext = dot > 0 ? n.slice(dot) : "";
    return `${stem} (${count})${ext}`;
  });
}

export interface Exportable {
  name: string;
  markdown: string;
}

export async function buildZip(files: Exportable[]): Promise<Blob> {
  const zip = new JSZip();
  const names = uniqueNames(files.map((f) => safeFileName(f.name)));
  files.forEach((f, i) => zip.file(names[i], f.markdown));
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

/** Explicit, user-requested merge. Each source keeps its own clearly labelled section. */
export function combineMarkdown(files: Exportable[]): string {
  return files
    .map((f) => `<!-- Source: ${f.name.replace(/--+/g, "-")} -->\n\n${f.markdown.trim()}`)
    .join("\n\n---\n\n") + "\n";
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadText(text: string, filename: string) {
  // The BOM is omitted: Markdown tools expect plain UTF-8.
  downloadBlob(new Blob([text], { type: "text/markdown;charset=utf-8" }), filename);
}
