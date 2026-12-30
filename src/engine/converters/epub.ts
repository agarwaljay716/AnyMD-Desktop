import { ConversionError, corrupt } from "../errors";
import { baseName, stripExtension } from "../format";
import { descendants, openZip, parseXml, safeJoin } from "../zip";
import { createTurndown } from "./html";
import type { Converter } from "../types";

const td = createTurndown();
const FONT_ALGOS = ["http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC"];

/** Moves headings down so the book title stays the only H1. Code fences are left alone. */
function shiftHeadings(md: string, by: number): string {
  let fence = "";
  return md
    .split("\n")
    .map((l) => {
      const f = /^ {0,3}(`{3,}|~{3,})/.exec(l);
      if (!fence && f) fence = f[1];
      else if (fence && f && l.trim() === f[1] && f[1][0] === fence[0]) fence = "";
      if (fence || f) return l;
      const m = /^(#{1,6}) (.*)$/.exec(l);
      return m ? `${"#".repeat(Math.min(6, m[1].length + by))} ${m[2]}` : l;
    })
    .join("\n");
}

const converter: Converter = async (input) => {
  const pkg = await openZip(input.bytes, "EPUB");

  // DRM is detected and reported. It is never bypassed.
  if (pkg.has("META-INF/rights.xml")) {
    throw new ConversionError("drm", "This e-book is protected by DRM (digital rights management), so its text cannot be read. AnyMD does not remove DRM.");
  }
  const enc = await pkg.textOrNull("META-INF/encryption.xml");
  if (enc) {
    const algos = descendants(parseXml(enc, "EPUB"), "EncryptionMethod").map((e) => e.getAttribute("Algorithm") ?? "");
    if (algos.some((a) => !FONT_ALGOS.includes(a))) {
      throw new ConversionError("drm", "This e-book is protected by DRM (digital rights management), so its text cannot be read. AnyMD does not remove DRM.");
    }
  }

  const container = parseXml(await pkg.text("META-INF/container.xml"), "EPUB");
  const opfPath = descendants(container, "rootfile")[0]?.getAttribute("full-path");
  if (!opfPath) throw corrupt("EPUB");
  const opfDir = opfPath.split("/").slice(0, -1).join("/");
  const opf = parseXml(await pkg.text(safeJoin("", opfPath)), "EPUB");

  const meta = (name: string) => descendants(opf, name)[0]?.textContent?.trim() ?? "";
  const title = meta("title") || stripExtension(baseName(input.name));
  const author = descendants(opf, "creator").map((e) => e.textContent?.trim()).filter(Boolean).join(", ");
  const language = meta("language");

  const manifest = new Map<string, { href: string; type: string; props: string }>();
  for (const it of descendants(opf, "item")) {
    manifest.set(it.getAttribute("id") ?? "", {
      href: it.getAttribute("href") ?? "",
      type: it.getAttribute("media-type") ?? "",
      props: it.getAttribute("properties") ?? "",
    });
  }
  const spine = descendants(opf, "itemref").map((r) => manifest.get(r.getAttribute("idref") ?? "")).filter(Boolean) as { href: string; type: string; props: string }[];
  if (!spine.length) throw new ConversionError("no-content", "This e-book has no readable chapters.");

  const parts: string[] = [`# ${title}`];
  const info = [author && `**Author:** ${author}`, language && `**Language:** ${language}`].filter(Boolean);
  if (info.length) parts.push(info.join("  \n"));

  let chapters = 0;
  let images = 0;
  for (const item of spine) {
    if (item.props.split(" ").includes("nav")) continue;
    if (!/x?html/.test(item.type)) continue;
    const path = safeJoin(opfDir, decodeURIComponent(item.href.split("#")[0]));
    const html = await pkg.textOrNull(path);
    if (!html) continue;
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("script,style,link,meta,iframe,object,embed,form").forEach((n) => n.remove());
    images += doc.querySelectorAll("img,svg image").length;
    // Image files are not embedded; internal links point to other files.
    doc.querySelectorAll("img").forEach((i) => i.removeAttribute("src"));
    doc.querySelectorAll("a").forEach((a) => {
      if (!/^(https?:|mailto:)/i.test(a.getAttribute("href") ?? "")) a.replaceWith(...Array.from(a.childNodes));
    });
    const md = td.turndown(doc.body?.innerHTML ?? "").trim();
    if (!md) continue;
    chapters++;
    const shifted = shiftHeadings(md, 1);
    parts.push(/^#{1,6} /.test(shifted) ? shifted : `## Section ${chapters}\n\n${shifted}`);
  }
  if (!chapters) throw new ConversionError("no-content", "No readable text was found in this e-book.");

  const notes = [`${chapters} chapter(s)/section(s) converted.`];
  if (images) notes.push(`${images} image(s) are shown as placeholders; image files are not embedded.`);
  return { markdown: parts.join("\n\n"), notes };
};
export default converter;
