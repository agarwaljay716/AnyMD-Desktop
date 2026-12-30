import { ConversionError, corrupt } from "../errors";
import { baseName, stripExtension } from "../format";
import { colIndex, sheetsToMarkdown, type SheetData } from "../sheet";
import { descendants, kid, kids, openZip, parseXml, safeJoin } from "../zip";
import type { Converter } from "../types";

function textOf(el: Element | null): string {
  if (!el) return "";
  let out = "";
  for (const c of Array.from(el.children)) {
    if (c.localName === "t") out += c.textContent ?? "";
    else if (c.localName === "r") out += kid(c, "t")?.textContent ?? "";
  }
  return out;
}

const BUILTIN_DATE = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

function isDateFormat(code: string): boolean {
  const cleaned = code.replace(/"[^"]*"/g, "").replace(/\[[^\]]*\]/g, "").replace(/\\./g, "");
  return /[ymdhs]/i.test(cleaned) && !/^(general|0|#)/i.test(cleaned);
}

function excelDate(serial: number, date1904: boolean): string {
  const base = Date.UTC(date1904 ? 1904 : 1899, date1904 ? 0 : 11, date1904 ? 1 : 30);
  const d = new Date(base + Math.round(serial * 86400000));
  if (Number.isNaN(d.getTime())) return String(serial);
  const iso = d.toISOString();
  return serial % 1 === 0 ? iso.slice(0, 10) : iso.slice(0, 19).replace("T", " ");
}

const converter: Converter = async (input, _ext, options) => {
  const pkg = await openZip(input.bytes, "XLSX");
  if (!pkg.has("xl/workbook.xml")) throw corrupt("XLSX");

  const wb = parseXml(await pkg.text("xl/workbook.xml"), "XLSX");
  const date1904 = descendants(wb, "workbookPr")[0]?.getAttribute("date1904") === "1";
  const relsXml = await pkg.textOrNull("xl/_rels/workbook.xml.rels");
  const rels = new Map<string, string>();
  if (relsXml) {
    for (const r of descendants(parseXml(relsXml, "XLSX"), "Relationship")) {
      const target = r.getAttribute("Target") ?? "";
      rels.set(r.getAttribute("Id") ?? "", target.startsWith("/") ? safeJoin("", target) : safeJoin("xl", target));
    }
  }

  const shared: string[] = [];
  const ssXml = await pkg.textOrNull("xl/sharedStrings.xml");
  if (ssXml) for (const si of descendants(parseXml(ssXml, "XLSX"), "si")) shared.push(textOf(si));

  // Which style indexes are dates / percentages.
  const dateStyles = new Set<number>();
  const pctStyles = new Map<number, number>();
  const stXml = await pkg.textOrNull("xl/styles.xml");
  if (stXml) {
    const st = parseXml(stXml, "XLSX");
    const custom = new Map<number, string>();
    for (const nf of descendants(st, "numFmt")) custom.set(Number(nf.getAttribute("numFmtId")), nf.getAttribute("formatCode") ?? "");
    const xfs = descendants(st, "cellXfs")[0];
    if (xfs) {
      kids(xfs, "xf").forEach((xf, i) => {
        const id = Number(xf.getAttribute("numFmtId") ?? 0);
        if (BUILTIN_DATE.has(id) || (custom.has(id) && isDateFormat(custom.get(id)!))) dateStyles.add(i);
        else if (id === 9) pctStyles.set(i, 0);
        else if (id === 10) pctStyles.set(i, 2);
      });
    }
  }

  const sheets: SheetData[] = [];
  const sheetEls = descendants(wb, "sheet");
  if (!sheetEls.length) throw new ConversionError("no-content", "This workbook contains no worksheets.");

  for (const [idx, s] of sheetEls.entries()) {
    const name = s.getAttribute("name") || `Sheet ${idx + 1}`;
    const rid = s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") ?? s.getAttribute("r:id") ?? "";
    const path = rels.get(rid) ?? `xl/worksheets/sheet${idx + 1}.xml`;
    const xml = await pkg.textOrNull(path);
    if (!xml) continue;
    const doc = parseXml(xml, "XLSX");
    const rows: string[][] = [];
    const formulas: [string, string][] = [];
    for (const row of descendants(doc, "row")) {
      const cells: string[] = [];
      let next = 0;
      for (const c of kids(row, "c")) {
        const ref = c.getAttribute("r") ?? "";
        const m = /^([A-Z]+)/i.exec(ref);
        const col = m ? colIndex(m[1]) : next;
        next = col + 1;
        if (col > 16383) continue;
        const type = c.getAttribute("t") ?? "n";
        const style = Number(c.getAttribute("s") ?? -1);
        const v = kid(c, "v")?.textContent ?? "";
        const f = kid(c, "f");
        let value = "";
        if (type === "s") value = shared[Number(v)] ?? "";
        else if (type === "inlineStr") value = textOf(kid(c, "is"));
        else if (type === "b") value = v === "1" ? "TRUE" : v === "0" ? "FALSE" : v;
        else if (type === "e") value = v;
        else if (type === "str") value = v;
        else if (v !== "") {
          const num = Number(v);
          if (!Number.isNaN(num) && dateStyles.has(style)) value = excelDate(num, date1904);
          else if (!Number.isNaN(num) && pctStyles.has(style)) value = `${(num * 100).toFixed(pctStyles.get(style))}%`;
          else value = v;
        }
        const ftext = f?.textContent?.trim();
        if (ftext) formulas.push([ref, ftext.startsWith("=") ? ftext : `=${ftext}`]);
        while (cells.length < col) cells.push("");
        cells[col] = value;
      }
      if (cells.length) rows.push(cells);
    }
    sheets.push({ name, hidden: s.getAttribute("state") === "hidden" || s.getAttribute("state") === "veryHidden", rows, formulas });
  }
  if (!sheets.length) throw corrupt("XLSX");

  const out = sheetsToMarkdown(stripExtension(baseName(input.name)), sheets, !!options.fullTables);
  out.notes.push("Numbers are shown as stored; only dates and percentages use their spreadsheet display format.");
  return out;
};
export default converter;
