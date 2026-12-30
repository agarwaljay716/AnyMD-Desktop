import { decodeText } from "../decode";
import { ConversionError } from "../errors";
import { baseName, fence } from "../format";
import type { Converter } from "../types";

/**
 * JSON, JSONL and XML: the original text is kept byte-for-byte (no
 * re-serialising, so no number precision loss and no dropped fields). The file
 * is only parsed to tell the user whether it is well-formed.
 */
const converter: Converter = (input, ext) => {
  const { text: raw, note } = decodeText(input.bytes);
  const text = raw.replace(/\r\n?/g, "\n");
  if (!text.trim()) throw new ConversionError("empty", "The file contains no text.");
  const notes: string[] = note ? [note] : [];
  let lang = ext;

  if (ext === "json") {
    try {
      JSON.parse(text);
    } catch {
      notes.push("This JSON is not valid, so it was kept exactly as written.");
    }
  } else if (ext === "jsonl") {
    lang = "json";
    const lines = text.split("\n").filter((l) => l.trim());
    const bad: number[] = [];
    lines.forEach((l, i) => {
      try {
        JSON.parse(l);
      } catch {
        bad.push(i + 1);
      }
    });
    if (bad.length) {
      notes.push(`${bad.length} line(s) are not valid JSON (first: line ${bad[0]}). All lines were kept as written.`);
    }
    notes.push(`${lines.length} JSON record(s).`);
  } else if (ext === "xml") {
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) {
      notes.push("This XML is not well-formed, so it was kept exactly as written.");
    }
  }
  return { markdown: `# ${baseName(input.name)}\n\n${fence(text, lang)}\n`, notes };
};
export default converter;
