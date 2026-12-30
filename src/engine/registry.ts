import { isMediaExtension, transcriptionUnavailableMessage } from "./transcription";
import type { Category, FormatDef } from "./types";

type Loader = FormatDef["load"];

const text: Loader = () => import("./converters/text");
const structured: Loader = () => import("./converters/structured");
const delimited: Loader = () => import("./converters/delimited");
const html: Loader = () => import("./converters/html");
const word: Loader = () => import("./converters/word");
const rtf: Loader = () => import("./converters/rtf");
const odf: Loader = () => import("./converters/odf");
const pptx: Loader = () => import("./converters/pptx");
const xlsx: Loader = () => import("./converters/xlsx");
const epub: Loader = () => import("./converters/epub");
const email: Loader = () => import("./converters/email");
const subtitles: Loader = () => import("./converters/subtitles");

const t = (ext: string, label: string, category: Category, load: Loader): FormatDef => ({ ext, label, category, load, signature: "text" });
const z = (ext: string, label: string, category: Category, load: Loader, zipMarker: string): FormatDef => ({ ext, label, category, load, signature: "zip", zipMarker });

/**
 * Format registry. A format only appears here once its converter is
 * implemented and covered by tests, so the interface never advertises
 * anything that does not work.
 */
export const FORMATS: FormatDef[] = [
  // Documents
  z("docx", "Word", "Documents", word, "word/document.xml"),
  z("odt", "OpenDocument Text", "Documents", odf, "content.xml"),
  { ext: "rtf", label: "Rich Text", category: "Documents", load: rtf, signature: "rtf" },
  t("txt", "Plain text", "Documents", text),
  t("html", "HTML", "Documents", html),
  t("htm", "HTML", "Documents", html),

  // Spreadsheets
  z("xlsx", "Excel", "Spreadsheets", xlsx, "xl/workbook.xml"),
  z("ods", "OpenDocument Spreadsheet", "Spreadsheets", odf, "content.xml"),
  t("csv", "CSV", "Spreadsheets", delimited),
  t("tsv", "TSV", "Spreadsheets", delimited),

  // Presentations
  z("pptx", "PowerPoint", "Presentations", pptx, "ppt/presentation.xml"),
  z("odp", "OpenDocument Presentation", "Presentations", odf, "content.xml"),

  // E-books
  z("epub", "EPUB", "E-books", epub, "META-INF/container.xml"),

  // Emails
  t("eml", "Email message", "Emails", email),
  t("mbox", "Mailbox", "Emails", email),

  // Subtitles
  t("srt", "SubRip", "Subtitles", subtitles),
  t("vtt", "WebVTT", "Subtitles", subtitles),

  // Developer files
  t("json", "JSON", "Developer files", structured),
  t("jsonl", "JSON Lines", "Developer files", structured),
  t("xml", "XML", "Developer files", structured),
  ...["yaml", "yml", "toml", "ini", "log", "css", "scss", "js", "jsx", "ts", "tsx", "py", "java", "c", "cpp", "h", "hpp", "rs", "go", "php", "sql", "sh", "bash", "ps1", "rb", "mdx"].map((e) =>
    t(e, e.toUpperCase(), "Developer files", text),
  ),
];

const byExt = new Map(FORMATS.map((f) => [f.ext, f]));
export const findFormat = (ext: string) => byExt.get(ext.toLowerCase());

export const CATEGORIES: Category[] = ["Documents", "Spreadsheets", "Presentations", "Developer files", "E-books", "Emails", "Subtitles"];

export const ACCEPT = FORMATS.map((f) => `.${f.ext}`).join(",");

const IMAGE = ["png", "jpg", "jpeg", "webp", "bmp", "tiff", "tif", "gif", "svg"];
const OLD_OFFICE: Record<string, string> = { doc: "DOCX", ppt: "PPTX", xls: "XLSX" };

/** A specific explanation for formats that are recognised but not available. */
export function unavailableReason(ext: string): string | null {
  const e = ext.toLowerCase();
  if (e === "pdf") return "PDF is not available in the web version. Use the AnyMD Desktop app, which includes layout analysis and OCR for scanned pages.";
  if (OLD_OFFICE[e]) return `.${e} is a legacy binary Office format. Open it in Office or LibreOffice and save it as ${OLD_OFFICE[e]}, then convert that copy.`;
  if (IMAGE.includes(e)) return "Image conversion needs an OCR engine, which is not set up yet. AnyMD will not guess text from an image.";
  if (["mobi", "azw3", "fb2", "msg"].includes(e)) return `.${e} is not supported yet because no reliable in-browser parser has been integrated.`;
  if (isMediaExtension(e)) return transcriptionUnavailableMessage();
  return null;
}

/** Formats that are intentionally not available yet, with the reason. */
export const NOT_YET = [
  { exts: "PDF", why: "Use the AnyMD Desktop app, which includes layout analysis and OCR." },
  { exts: "DOC, PPT, XLS", why: "Legacy binary Office formats. Save as DOCX, PPTX or XLSX first." },
  { exts: "PNG, JPG, WEBP, BMP, TIFF, GIF, SVG", why: "Needs an OCR engine, which is not bundled yet." },
  { exts: "MOBI, AZW3, FB2, MSG", why: "No reliable in-browser parser has been integrated yet." },
  { exts: "MP3, WAV, MP4, MKV and other audio/video", why: "Needs speech-to-text. See the transcription roadmap below." },
];
