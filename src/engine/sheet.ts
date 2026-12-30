import { ConversionError } from "./errors";
import { table } from "./format";
import { LIMITS } from "./types";

export interface SheetData {
  name: string;
  hidden?: boolean;
  /** Sparse rows are already removed. The first row is the header. */
  rows: string[][];
  /** Cell address → formula text. */
  formulas: [string, string][];
}

export function colName(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function colIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export interface SheetsOutput {
  markdown: string;
  notes: string[];
  truncated: boolean;
}

/** Turns parsed sheets into Markdown sections, one per sheet. */
export function sheetsToMarkdown(title: string, sheets: SheetData[], fullTables: boolean): SheetsOutput {
  if (!sheets.some((s) => s.rows.some((r) => r.some((c) => c !== "")))) {
    throw new ConversionError("no-content", "This spreadsheet contains no data.");
  }
  const notes: string[] = [];
  const parts: string[] = [`# ${title}`];
  let truncated = false;
  let formulaCount = 0;
  for (const sheet of sheets) {
    parts.push(`## ${sheet.name}${sheet.hidden ? " (hidden sheet)" : ""}`);
    let rows = sheet.rows.filter((r) => r.some((c) => c !== ""));
    if (!rows.length) {
      parts.push("*This sheet is empty.*");
      continue;
    }
    const total = rows.length - 1;
    if (!fullTables && rows.length > LIMITS.previewRows + 1) {
      rows = rows.slice(0, LIMITS.previewRows + 1);
      truncated = true;
      notes.push(`Sheet “${sheet.name}”: showing the first ${LIMITS.previewRows.toLocaleString()} of ${total.toLocaleString()} data rows. Use “Convert all rows” for the complete table.`);
    }
    // Trim empty trailing columns.
    const width = Math.max(1, ...rows.map((r) => lastNonEmpty(r) + 1));
    parts.push(table(rows.map((r) => r.slice(0, width))));
    if (sheet.formulas.length) {
      formulaCount += sheet.formulas.length;
      const shown = fullTables ? sheet.formulas : sheet.formulas.slice(0, 50);
      const lines = shown.map(([addr, f]) => `- \`${addr}\`: \`${f.replace(/`/g, "'")}\``);
      if (shown.length < sheet.formulas.length) lines.push(`- … and ${(sheet.formulas.length - shown.length).toLocaleString()} more formulas`);
      parts.push(`**Formulas in “${sheet.name}”** (the table above shows the calculated values):\n\n${lines.join("\n")}`);
    }
  }
  if (formulaCount) notes.push(`${formulaCount.toLocaleString()} formula(s) found. Tables show calculated values; the formulas are listed under each sheet.`);
  return { markdown: parts.join("\n\n"), notes, truncated };
}

function lastNonEmpty(row: string[]): number {
  for (let i = row.length - 1; i >= 0; i--) if (row[i] !== "") return i;
  return 0;
}
