import { ConversionError, corrupt } from "../errors";
import { baseName, escapeCell, stripExtension, table } from "../format";
import { sheetsToMarkdown, colName, type SheetData } from "../sheet";
import { descendants, openZip, parseXml } from "../zip";
import type { Converter } from "../types";

const NS = {
  text: "urn:oasis:names:tc:opendocument:xmlns:text:1.0",
  table: "urn:oasis:names:tc:opendocument:xmlns:table:1.0",
  draw: "urn:oasis:names:tc:opendocument:xmlns:drawing:1.0",
  office: "urn:oasis:names:tc:opendocument:xmlns:office:1.0",
  xlink: "http://www.w3.org/1999/xlink",
  style: "urn:oasis:names:tc:opendocument:xmlns:style:1.0",
  fo: "urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0",
  svg: "urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0",
  presentation: "urn:oasis:names:tc:opendocument:xmlns:presentation:1.0",
};

const A = (el: Element, ns: keyof typeof NS, name: string) => el.getAttributeNS(NS[ns], name);

interface Ctx {
  bold: Set<string>;
  italic: Set<string>;
  numberedLists: Set<string>;
  images: number;
  footnotes: number;
}

function buildStyles(docs: Document[]): Ctx {
  const ctx: Ctx = { bold: new Set(), italic: new Set(), numberedLists: new Set(), images: 0, footnotes: 0 };
  for (const doc of docs) {
    for (const s of descendants(doc, "style")) {
      const name = A(s, "style", "name");
      const props = descendants(s, "text-properties")[0];
      if (!name || !props) continue;
      if (A(props, "fo", "font-weight") === "bold") ctx.bold.add(name);
      if (A(props, "fo", "font-style") === "italic") ctx.italic.add(name);
    }
    for (const ls of descendants(doc, "list-style")) {
      const name = A(ls, "style", "name");
      const first = ls.firstElementChild;
      if (name && first?.localName === "list-level-style-number") ctx.numberedLists.add(name);
    }
  }
  return ctx;
}

function inline(el: Element, ctx: Ctx): string {
  let out = "";
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === 3) {
      out += node.textContent ?? "";
      continue;
    }
    if (node.nodeType !== 1) continue;
    const c = node as Element;
    switch (c.localName) {
      case "s":
        out += " ".repeat(Math.min(Number(A(c, "text", "c") ?? 1), 20));
        break;
      case "tab":
        out += "\t";
        break;
      case "line-break":
        out += "  \n";
        break;
      case "span": {
        const style = A(c, "text", "style-name") ?? "";
        let t = inline(c, ctx);
        const lead = /^\s*/.exec(t)![0];
        const trail = /\s*$/.exec(t)![0];
        const core = t.trim();
        if (core) {
          if (ctx.bold.has(style)) t = `${lead}**${core}**${trail}`;
          if (ctx.italic.has(style)) t = ctx.bold.has(style) ? `${lead}***${core}***${trail}` : `${lead}*${core}*${trail}`;
        }
        out += t;
        break;
      }
      case "a": {
        const href = A(c, "xlink", "href") ?? "";
        const t = inline(c, ctx).trim();
        out += t && /^(https?:|mailto:|#)/i.test(href) ? `[${t}](${href.replace(/ /g, "%20")})` : t;
        break;
      }
      case "note":
        ctx.footnotes++;
        break;
      case "frame":
        out += frameMd(c, ctx);
        break;
      case "annotation":
        break;
      default:
        out += inline(c, ctx);
    }
  }
  return out;
}

function frameMd(frame: Element, ctx: Ctx): string {
  const image = descendants(frame, "image")[0];
  if (image) {
    ctx.images++;
    const alt = (descendants(frame, "desc")[0]?.textContent || descendants(frame, "title")[0]?.textContent || "").replace(/[\[\]\n]/g, " ").trim();
    return alt ? `*[Image: ${alt}]*` : "*[Image]*";
  }
  return "";
}

function cellText(cell: Element, ctx: Ctx): string {
  const parts: string[] = [];
  for (const c of Array.from(cell.children)) {
    if (c.localName === "p" || c.localName === "h") parts.push(inline(c, ctx).trim());
    else if (c.localName === "list") parts.push(blocks(c, ctx, 0).join(" "));
  }
  return parts.filter(Boolean).join("\n");
}

function tableRows(tbl: Element, ctx: Ctx): string[][] {
  const rows: string[][] = [];
  const collect = (parent: Element) => {
    for (const r of Array.from(parent.children)) {
      if (["table-header-rows", "table-row-group", "table-rows"].includes(r.localName)) collect(r);
      else if (r.localName === "table-row") {
        const repeat = Math.min(Number(A(r, "table", "number-rows-repeated") ?? 1), 100);
        const cells: string[] = [];
        for (const c of Array.from(r.children)) {
          if (c.localName === "covered-table-cell") {
            cells.push("");
            continue;
          }
          if (c.localName !== "table-cell") continue;
          const rep = Math.min(Number(A(c, "table", "number-columns-repeated") ?? 1), 100);
          const text = cellText(c, ctx);
          for (let i = 0; i < rep; i++) cells.push(text);
        }
        while (cells.length && cells[cells.length - 1] === "") cells.pop();
        if (cells.length) for (let i = 0; i < repeat; i++) rows.push(cells);
      }
    }
  };
  collect(tbl);
  return rows;
}

function blocks(parent: Element, ctx: Ctx, depth: number): string[] {
  const out: string[] = [];
  for (const el of Array.from(parent.children)) {
    switch (el.localName) {
      case "h": {
        const level = Math.min(Math.max(Number(A(el, "text", "outline-level") ?? 1), 1), 6);
        const t = inline(el, ctx).replace(/\s+/g, " ").trim();
        if (t) out.push(`${"#".repeat(level)} ${t}`);
        break;
      }
      case "p": {
        const t = inline(el, ctx).trim();
        if (t) out.push(t);
        break;
      }
      case "list": {
        const numbered = ctx.numberedLists.has(A(el, "text", "style-name") ?? "");
        let i = 0;
        const items: string[] = [];
        for (const item of Array.from(el.children)) {
          if (item.localName !== "list-item" && item.localName !== "list-header") continue;
          i++;
          const bullet = numbered ? `${i}.` : "-";
          const indent = "   ".repeat(0);
          const sub = blocks(item, ctx, depth + 1);
          const textBlocks = sub.filter((s) => !/^( *)([-*]|\d+\.) /.test(s));
          const nested = sub.filter((s) => /^( *)([-*]|\d+\.) /.test(s));
          items.push(`${indent}${bullet} ${textBlocks.join(" ")}`.trimEnd());
          for (const n of nested) items.push(n.split("\n").map((l) => `   ${l}`).join("\n"));
        }
        out.push(items.join("\n"));
        break;
      }
      case "table": {
        const rows = tableRows(el, ctx);
        if (rows.length) out.push(table(rows.map((r) => r.map((c) => escapeCell(c)))));
        break;
      }
      case "section":
      case "table-of-content":
      case "index-body":
      case "text-box":
        out.push(...blocks(el, ctx, depth));
        break;
      case "frame": {
        const f = frameMd(el, ctx);
        if (f) out.push(f);
        else out.push(...blocks(el, ctx, depth));
        break;
      }
      default:
        break;
    }
  }
  return out;
}

function spreadsheet(body: Element, ctx: Ctx): SheetData[] {
  const sheets: SheetData[] = [];
  for (const tbl of Array.from(body.getElementsByTagNameNS(NS.table, "table"))) {
    if (tbl.parentElement?.localName === "table") continue;
    const name = A(tbl, "table", "name") ?? `Sheet ${sheets.length + 1}`;
    const rows: string[][] = [];
    const formulas: [string, string][] = [];
    let rowNo = 0;
    const collect = (parent: Element) => {
      for (const r of Array.from(parent.children)) {
        if (["table-header-rows", "table-row-group", "table-rows"].includes(r.localName)) collect(r);
        else if (r.localName === "table-row") {
          const rowRep = Number(A(r, "table", "number-rows-repeated") ?? 1);
          const cells: string[] = [];
          let col = 0;
          let hasContent = false;
          for (const c of Array.from(r.children)) {
            if (c.localName !== "table-cell" && c.localName !== "covered-table-cell") continue;
            const rep = Number(A(c, "table", "number-columns-repeated") ?? 1);
            const isCell = c.localName === "table-cell";
            let text = isCell ? cellText(c, ctx).replace(/\n/g, " ") : "";
            const type = isCell ? A(c, "office", "value-type") : null;
            if (type === "float" || type === "percentage" || type === "currency") {
              // Prefer what the user sees; fall back to the stored value.
              if (!text) text = A(c, "office", "value") ?? "";
            }
            const formula = isCell ? A(c, "table", "formula") : null;
            if (text || formula) {
              const reps = Math.min(rep, 100);
              for (let k = 0; k < reps; k++) {
                while (cells.length < col + k) cells.push("");
                cells[col + k] = text;
                hasContent = true;
                if (formula && k === 0) formulas.push([`${colName(col)}${rowNo + 1}`, formula.replace(/^of:/, "").replace(/\[\.?([A-Z$]+[$0-9]+(?::\.?[A-Z$]+[$0-9]+)?)\]/g, "$1")]);
              }
            }
            col += rep;
          }
          if (hasContent) for (let i = 0; i < Math.min(rowRep, 100); i++) rows.push(cells);
          rowNo += rowRep;
        }
      }
    };
    collect(tbl);
    sheets.push({ name, rows, formulas });
  }
  return sheets;
}

function presentation(body: Element, ctx: Ctx): string[] {
  const out: string[] = [];
  let n = 0;
  for (const page of Array.from(body.getElementsByTagNameNS(NS.draw, "page"))) {
    n++;
    let title = "";
    const parts: string[] = [];
    for (const frame of Array.from(page.getElementsByTagNameNS(NS.draw, "frame"))) {
      const cls = A(frame, "presentation", "class");
      if (cls === "title") {
        const t = descendants(frame, "p").map((p) => inline(p, ctx).trim()).filter(Boolean).join(" ");
        if (t && !title) title = t;
        continue;
      }
      if (["page-number", "footer", "date-time", "header"].includes(cls ?? "")) continue;
      const img = frameMd(frame, ctx);
      if (img) {
        parts.push(img);
        continue;
      }
      const tb = descendants(frame, "text-box")[0];
      if (tb) {
        const b = blocks(tb, ctx, 0);
        // Outline placeholders are bullet lists in a slide.
        parts.push(...b.map((x) => (cls === "outline" && !/^( *)([-*]|\d+\.) /.test(x) && !x.startsWith("#") ? `- ${x}` : x)));
      } else if (descendants(frame, "table").length) {
        parts.push(...blocks(frame.getElementsByTagNameNS(NS.table, "table")[0]?.parentElement as Element, ctx, 0));
      }
    }
    out.push(`## Slide ${n}${title ? `: ${title}` : ""}`);
    if (parts.length) out.push(parts.join("\n\n"));
    else if (!title) out.push("*This slide has no text.*");
  }
  return out;
}

const converter: Converter = async (input, ext, options) => {
  const kind = ext.toUpperCase();
  const pkg = await openZip(input.bytes, kind);
  const mime = (await pkg.textOrNull("mimetype"))?.trim() ?? "";
  const expect = { odt: "opendocument.text", ods: "opendocument.spreadsheet", odp: "opendocument.presentation" }[ext];
  if (mime && expect && !mime.includes(expect)) {
    throw new ConversionError("mismatch", `This file is not a real ${kind} file. Its contents do not match the .${ext} extension.`);
  }
  const manifest = await pkg.textOrNull("META-INF/manifest.xml");
  if (manifest && /encryption-data/.test(manifest)) {
    throw new ConversionError("encrypted", `This ${kind} file is password-protected. Save a copy without a password, then convert that copy.`);
  }
  const contentDoc = parseXml(await pkg.text("content.xml"), kind);
  const stylesXml = await pkg.textOrNull("styles.xml");
  const ctx = buildStyles(stylesXml ? [contentDoc, parseXml(stylesXml, kind)] : [contentDoc]);
  const body = descendants(contentDoc, ext === "odt" ? "text" : ext === "ods" ? "spreadsheet" : "presentation").find((e) => e.parentElement?.localName === "body");
  if (!body) throw corrupt(kind);
  const title = stripExtension(baseName(input.name));
  const notes: string[] = [];

  if (ext === "ods") {
    const sheets = spreadsheet(body, ctx);
    if (!sheets.length) throw new ConversionError("no-content", "This spreadsheet contains no sheets.");
    const out = sheetsToMarkdown(title, sheets, !!options.fullTables);
    out.notes.push("Values are shown as displayed in the spreadsheet.");
    return out;
  }

  const md = ext === "odt" ? blocks(body, ctx, 0) : presentation(body, ctx);
  if (ext === "odp") md.unshift(`# ${title}`);
  if (ctx.images) notes.push(`${ctx.images} image(s) are shown as placeholders; image files are not embedded.`);
  if (ctx.footnotes) notes.push(`${ctx.footnotes} footnote(s)/endnote(s) were not included.`);
  return { markdown: md.join("\n\n"), notes };
};
export default converter;
