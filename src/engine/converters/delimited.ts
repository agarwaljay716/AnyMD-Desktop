import { decodeText } from "../decode";
import { ConversionError } from "../errors";
import { baseName, table } from "../format";
import { LIMITS, type Converter } from "../types";

const yieldToUi = () => new Promise<void>((r) => setTimeout(r, 0));

/** RFC 4180 parser: quoted fields, escaped quotes, embedded commas and newlines. */
export async function parseDelimited(text: string, delimiter: string): Promise<string[][]> {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let i = 0;
  const n = text.length;
  let sinceYield = 0;
  while (i < n) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"' && field === "") {
      quoted = true;
      i++;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
      if (ch === "\r" && text[i + 1] === "\n") i++;
      i++;
      if (++sinceYield >= 20000) {
        sinceYield = 0;
        await yieldToUi();
      }
    } else {
      field += ch;
      i++;
    }
  }
  if (field !== "" || row.length) {
    row.push(field);
    if (row.length > 1 || row[0] !== "") rows.push(row);
  }
  return rows;
}

const converter: Converter = async (input, ext, options) => {
  const { text: raw, note } = decodeText(input.bytes);
  const text = raw.replace(/^\uFEFF/, "");
  if (!text.trim()) throw new ConversionError("empty", "The file contains no text.");
  const delimiter = ext === "tsv" ? "\t" : ",";
  const rows = await parseDelimited(text, delimiter);
  if (!rows.length) throw new ConversionError("empty", "The file contains no data rows.");

  const notes: string[] = note ? [note] : [];
  const total = rows.length - 1;
  let shown = rows;
  let truncated = false;
  if (!options.fullTables && rows.length > LIMITS.previewRows + 1) {
    shown = rows.slice(0, LIMITS.previewRows + 1);
    truncated = true;
    notes.push(`Preview: showing the first ${LIMITS.previewRows.toLocaleString()} of ${total.toLocaleString()} data rows. Use “Convert all rows” for the complete table.`);
  }
  const widths = new Set(rows.map((r) => r.length));
  if (widths.size > 1) notes.push("Some rows have a different number of columns; short rows were padded with empty cells.");
  notes.push(`${total.toLocaleString()} data row(s), ${Math.max(...widths)} column(s).`);

  const md = `# ${baseName(input.name)}\n\n${table(shown)}\n`;
  return { markdown: md, notes, truncated };
};
export default converter;
