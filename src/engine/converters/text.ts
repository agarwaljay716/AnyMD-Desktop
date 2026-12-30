import { decodeText } from "../decode";
import { ConversionError } from "../errors";
import { baseName, fence } from "../format";
import type { Converter } from "../types";

/** Markdown fence language for each source-like extension. */
const LANG: Record<string, string> = {
  log: "text",
  ini: "ini",
  toml: "toml",
  yaml: "yaml",
  yml: "yaml",
  css: "css",
  scss: "scss",
  js: "javascript",
  jsx: "jsx",
  ts: "typescript",
  tsx: "tsx",
  py: "python",
  java: "java",
  c: "c",
  cpp: "cpp",
  h: "c",
  hpp: "cpp",
  rs: "rust",
  go: "go",
  php: "php",
  sql: "sql",
  sh: "bash",
  bash: "bash",
  ps1: "powershell",
  rb: "ruby",
  mdx: "mdx",
};

/**
 * Plain text is kept as it is. Source files are placed unchanged inside a
 * code fence (indentation preserved). Nothing is ever executed.
 */
const converter: Converter = (input, ext) => {
  const { text: raw, note } = decodeText(input.bytes);
  const text = raw.replace(/\r\n?/g, "\n");
  if (!text.trim()) throw new ConversionError("empty", "The file contains no text.");
  const notes = note ? [note] : [];
  if (ext === "txt") return { markdown: text, notes };
  const title = baseName(input.name);
  return { markdown: `# ${title}\n\n${fence(text, LANG[ext] ?? "")}\n`, notes };
};
export default converter;
