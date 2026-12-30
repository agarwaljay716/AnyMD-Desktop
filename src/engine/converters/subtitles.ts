import { decodeText } from "../decode";
import { ConversionError } from "../errors";
import { baseName } from "../format";
import type { Converter } from "../types";

interface Cue {
  start: string;
  end: string;
  speaker: string;
  text: string;
}

const TIME = /((?:\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3})/;

function entities(s: string): string {
  return s.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&lrm;|&rlm;/g, "");
}

function clean(line: string): { speaker: string; text: string } {
  let speaker = "";
  let t = line.replace(/\{\\an?\d\}/g, "");
  t = t.replace(/<v(?:\.[^\s>]*)?\s+([^>]*)>/i, (_m, who: string) => {
    speaker = who.trim();
    return "";
  });
  t = t
    .replace(/<\/?(b|strong)>/gi, "**")
    .replace(/<\/?(i|em)>/gi, "*")
    .replace(/<\/?(v|c|u|ruby|rt|lang)(\.[^>]*)?[^>]*>/gi, "")
    .replace(/<\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3}>/g, "")
    .replace(/<[^>]+>/g, "");
  return { speaker, text: entities(t).trim() };
}

function pretty(t: string): string {
  const [hms, ms] = t.replace(",", ".").split(".");
  const parts = hms.split(":");
  while (parts.length < 3) parts.unshift("00");
  return `${parts.map((p) => p.padStart(2, "0")).join(":")}.${(ms ?? "0").padEnd(3, "0")}`;
}

function seconds(t: string): number {
  const [h, m, s] = pretty(t).split(":");
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

const converter: Converter = (input, ext) => {
  const { text: raw, note } = decodeText(input.bytes);
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (ext === "vtt" && !/^WEBVTT/.test(text)) {
    throw new ConversionError("mismatch", "This is not a valid WebVTT file (it must start with “WEBVTT”).");
  }
  const blocks = text.split(/\n{2,}/);
  const cues: Cue[] = [];
  for (const block of blocks) {
    const lines = block.split("\n");
    const idx = lines.findIndex((l) => TIME.test(l));
    if (idx < 0 || idx > 1) continue; // NOTE, STYLE, REGION, header
    const m = TIME.exec(lines[idx])!;
    let speaker = "";
    const body: string[] = [];
    for (const l of lines.slice(idx + 1)) {
      const c = clean(l);
      if (c.speaker) speaker = c.speaker;
      if (c.text) body.push(c.text);
    }
    if (!body.length) continue;
    cues.push({ start: pretty(m[1]), end: pretty(m[2]), speaker, text: body.join("  \n") });
  }
  if (!cues.length) {
    throw new ConversionError("no-content", `No subtitle cues were found. The file may not be a valid ${ext.toUpperCase()} file.`);
  }
  const md = [`# ${baseName(input.name)}`];
  for (const c of cues) {
    md.push(`**[${c.start} → ${c.end}]**${c.speaker ? ` **${c.speaker}:**` : ""}  \n${c.text}`);
  }
  const notes = [`${cues.length} subtitle cue(s), spanning ${Math.round(seconds(cues[cues.length - 1].end) / 60)} minute(s).`];
  if (note) notes.unshift(note);
  return { markdown: md.join("\n\n"), notes };
};
export default converter;
