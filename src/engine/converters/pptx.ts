import { ConversionError, corrupt } from "../errors";
import { baseName, escapeCell, stripExtension, table } from "../format";
import { descendants, kid, kids, openZip, parseXml, safeJoin } from "../zip";
import type { Converter } from "../types";

const R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

async function readRels(pkg: Awaited<ReturnType<typeof openZip>>, partPath: string) {
  const dir = partPath.split("/").slice(0, -1).join("/");
  const file = partPath.split("/").pop();
  const xml = await pkg.textOrNull(`${dir}/_rels/${file}.rels`);
  const map = new Map<string, { target: string; external: boolean; type: string }>();
  if (!xml) return map;
  for (const r of descendants(parseXml(xml, "PPTX"), "Relationship")) {
    const external = r.getAttribute("TargetMode") === "External";
    const t = r.getAttribute("Target") ?? "";
    map.set(r.getAttribute("Id") ?? "", {
      target: external ? t : t.startsWith("/") ? safeJoin("", t) : safeJoin(dir, t),
      external,
      type: r.getAttribute("Type") ?? "",
    });
  }
  return map;
}

interface Ctx {
  rels: Map<string, { target: string; external: boolean; type: string }>;
  images: number;
  charts: number;
  notes: Set<string>;
}

function paragraphText(p: Element, ctx: Ctx): string {
  let out = "";
  for (const c of Array.from(p.children)) {
    if (c.localName === "r" || c.localName === "fld") {
      const text = kid(c, "t")?.textContent ?? "";
      if (!text) continue;
      const rPr = kid(c, "rPr");
      const link = rPr ? kid(rPr, "hlinkClick") : null;
      const rid = link?.getAttributeNS(R_NS, "id") ?? link?.getAttribute("r:id");
      const rel = rid ? ctx.rels.get(rid) : undefined;
      if (rel?.external && /^(https?:|mailto:)/i.test(rel.target)) out += `[${text.trim()}](${rel.target.replace(/ /g, "%20")})`;
      else out += text;
    } else if (c.localName === "br") out += "  \n";
  }
  return out.replace(/\u000b/g, "  \n");
}

function textBody(body: Element, ctx: Ctx, isBodyPlaceholder: boolean): string[] {
  const lines: string[] = [];
  const counters: number[] = [];
  for (const p of kids(body, "p")) {
    const text = paragraphText(p, ctx).trim();
    if (!text) continue;
    const pPr = kid(p, "pPr");
    const lvl = Number(pPr?.getAttribute("lvl") ?? 0);
    const none = pPr && kid(pPr, "buNone");
    const auto = pPr && kid(pPr, "buAutoNum");
    const char = pPr && kid(pPr, "buChar");
    const indent = "  ".repeat(Math.min(lvl, 6));
    counters.length = lvl + 1;
    if (auto) {
      counters[lvl] = (counters[lvl] ?? 0) + 1;
      lines.push(`${indent}${counters[lvl]}. ${text}`);
    } else if (!none && (char || isBodyPlaceholder)) {
      lines.push(`${indent}- ${text}`);
    } else {
      lines.push(`${indent}${text}`);
    }
  }
  return lines;
}

function tableMd(tbl: Element, ctx: Ctx): string {
  const rows = kids(tbl, "tr").map((tr) =>
    kids(tr, "tc")
      .filter((tc) => tc.getAttribute("hMerge") !== "1" && tc.getAttribute("vMerge") !== "1")
      .map((tc) => {
        const tb = kid(tc, "txBody");
        return tb ? escapeCell(kids(tb, "p").map((p) => paragraphText(p, ctx).trim()).filter(Boolean).join(" ")) : "";
      }),
  );
  return rows.length ? table(rows) : "";
}

interface Slide {
  title: string;
  blocks: string[];
}

function walkShapes(tree: Element, ctx: Ctx, slide: Slide) {
  for (const el of Array.from(tree.children)) {
    const name = el.localName;
    if (name === "grpSp") walkShapes(el, ctx, slide);
    else if (name === "sp") {
      const tb = kid(el, "txBody");
      if (!tb) continue;
      const ph = descendants(el, "ph")[0];
      const type = ph?.getAttribute("type") ?? (ph ? "body" : "");
      if (type === "title" || type === "ctrTitle") {
        const t = kids(tb, "p").map((p) => paragraphText(p, ctx).trim()).filter(Boolean).join(" ");
        if (t && !slide.title) slide.title = t;
        else if (t) slide.blocks.push(t);
      } else if (["sldNum", "dt", "ftr", "hdr"].includes(type)) {
        continue;
      } else {
        const lines = textBody(tb, ctx, type === "body" || type === "obj" || type === "");
        // Text boxes without bullets are plain paragraphs; placeholders become lists.
        if (lines.length) slide.blocks.push(type === "subTitle" ? lines.map((l) => l.replace(/^- /, "")).join("\n\n") : lines.join("\n"));
      }
    } else if (name === "graphicFrame") {
      const tbl = descendants(el, "tbl")[0];
      if (tbl) {
        const md = tableMd(tbl, ctx);
        if (md) slide.blocks.push(md);
      } else if (descendants(el, "chart").length) {
        ctx.charts++;
        slide.blocks.push("*[Chart: its data is not included]*");
      } else if (el.innerHTML?.includes("dgm") || descendants(el, "relIds").length) {
        ctx.charts++;
        slide.blocks.push("*[SmartArt diagram: not converted]*");
      }
    } else if (name === "pic") {
      ctx.images++;
      const c = descendants(el, "cNvPr")[0];
      const alt = (c?.getAttribute("descr") || c?.getAttribute("title") || "").replace(/[\[\]\n]/g, " ").trim();
      slide.blocks.push(alt ? `*[Image: ${alt}]*` : "*[Image]*");
    }
  }
}

const converter: Converter = async (input) => {
  const pkg = await openZip(input.bytes, "PPTX");
  if (!pkg.has("ppt/presentation.xml")) throw corrupt("PPTX");
  const pres = parseXml(await pkg.text("ppt/presentation.xml"), "PPTX");
  const presRels = await readRels(pkg, "ppt/presentation.xml");

  const slidePaths: string[] = [];
  for (const id of descendants(pres, "sldId")) {
    const rid = id.getAttributeNS(R_NS, "id") ?? id.getAttribute("r:id") ?? "";
    const rel = presRels.get(rid);
    if (rel && pkg.has(rel.target)) slidePaths.push(rel.target);
  }
  if (!slidePaths.length) throw new ConversionError("no-content", "This presentation contains no slides.");

  const ctx: Ctx = { rels: new Map(), images: 0, charts: 0, notes: new Set() };
  const parts: string[] = [];
  let core = "";
  const coreXml = await pkg.textOrNull("docProps/core.xml");
  if (coreXml) core = descendants(parseXml(coreXml, "PPTX"), "title")[0]?.textContent?.trim() ?? "";
  parts.push(`# ${core || stripExtension(baseName(input.name))}`);

  let n = 0;
  let hasText = false;
  for (const path of slidePaths) {
    n++;
    const doc = parseXml(await pkg.text(path), "PPTX");
    ctx.rels = await readRels(pkg, path);
    const tree = descendants(doc, "spTree")[0];
    const slide: Slide = { title: "", blocks: [] };
    if (tree) walkShapes(tree, ctx, slide);

    // Speaker notes.
    let notesMd = "";
    for (const rel of ctx.rels.values()) {
      if (rel.type.endsWith("/notesSlide") && pkg.has(rel.target)) {
        const nd = parseXml(await pkg.text(rel.target), "PPTX");
        const lines: string[] = [];
        for (const sp of descendants(nd, "sp")) {
          const ph = descendants(sp, "ph")[0];
          if (ph?.getAttribute("type") !== "body") continue;
          const tb = kid(sp, "txBody");
          if (tb) for (const p of kids(tb, "p")) { const t = paragraphText(p, ctx).trim(); if (t) lines.push(t); }
        }
        if (lines.length) notesMd = lines.map((l) => `> ${l}`).join("\n>\n");
      }
    }
    if (slide.title || slide.blocks.some((b) => !b.startsWith("*["))) hasText = true;
    const heading = `## Slide ${n}${slide.title ? `: ${slide.title}` : ""}`;
    parts.push(heading);
    if (slide.blocks.length) parts.push(slide.blocks.join("\n\n"));
    else if (!slide.title) parts.push("*This slide has no text.*");
    if (notesMd) parts.push(`**Speaker notes**\n\n${notesMd}`);
  }

  if (!hasText) throw new ConversionError("no-content", "No readable text was found in this presentation.");
  const notes: string[] = [`${slidePaths.length} slide(s).`];
  if (ctx.images) notes.push(`${ctx.images} image(s) are shown as placeholders with their alt text when available.`);
  if (ctx.charts) notes.push(`${ctx.charts} chart or SmartArt object(s) could not be converted to text.`);
  notes.push("Text is listed in the order stored in the file, which can differ from visual position.");
  return { markdown: parts.join("\n\n"), notes };
};
export default converter;
