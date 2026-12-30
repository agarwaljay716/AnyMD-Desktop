import * as mammothNs from "mammoth";
import { ConversionError, corrupt } from "../errors";
import { htmlToMarkdown } from "./html";
import { openZip } from "../zip";
import type { Converter } from "../types";

// mammoth is CommonJS; handle both interop shapes.
const mammoth = ((mammothNs as unknown as { default?: typeof mammothNs }).default ?? mammothNs) as typeof mammothNs;

/** DOCX → HTML (mammoth keeps headings, lists, tables, links) → Markdown. */
const converter: Converter = async (input) => {
  const pkg = await openZip(input.bytes, "DOCX");
  if (!pkg.has("word/document.xml")) throw corrupt("DOCX");
  if (pkg.has("EncryptedPackage") || pkg.has("EncryptionInfo")) {
    throw new ConversionError("encrypted", "This DOCX file is password-protected. Save a copy without a password, then convert that copy.");
  }

  let imageCount = 0;
  const arrayBuffer = input.bytes.buffer.slice(input.bytes.byteOffset, input.bytes.byteOffset + input.bytes.byteLength) as ArrayBuffer;
  const result = await mammoth.convertToHtml(
    // The browser build reads `arrayBuffer`; the Node build (used by tests) reads `buffer`.
    (typeof Buffer !== "undefined" ? { arrayBuffer, buffer: Buffer.from(arrayBuffer) } : { arrayBuffer }) as { arrayBuffer: ArrayBuffer },
    {
      // Images are not embedded: a short placeholder with the alt text is used.
      convertImage: mammoth.images.imgElement(async (image) => {
        imageCount++;
        const alt = (image as unknown as { altText?: string }).altText ?? "";
        return { src: "", alt };
      }),
    },
  );
  const notes: string[] = [];
  if (imageCount) notes.push(`${imageCount} image(s) are shown as placeholders; image files are not embedded in the Markdown.`);
  const kinds = new Set(result.messages.filter((m) => m.type === "warning").map((m) => m.message.replace(/\s+'.*$/, "")));
  if (kinds.size) notes.push(`Some Word features could not be converted exactly (${Math.min(kinds.size, 3)} kind(s) of formatting simplified).`);

  const markdown = htmlToMarkdown(result.value);
  if (!markdown.trim()) throw new ConversionError("no-content", "No readable text was found in this document.");
  return { markdown, notes };
};
export default converter;
