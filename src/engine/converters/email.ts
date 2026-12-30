import { ConversionError } from "../errors";
import { baseName, escapeCell, stripExtension } from "../format";
import { htmlDocumentToMarkdown } from "./html";
import type { Converter } from "../types";

/** One char per byte, so binary-safe parts can be decoded later with the right charset. */
function binaryString(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
}

const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);

function splitMessage(raw: string): { head: string; body: string } {
  const m = /\r?\n\r?\n/.exec(raw);
  if (!m) return { head: raw, body: "" };
  return { head: raw.slice(0, m.index), body: raw.slice(m.index + m[0].length) };
}

function parseHeaders(head: string): Map<string, string> {
  const map = new Map<string, string>();
  const unfolded = head.replace(/\r?\n[ \t]+/g, " ");
  for (const line of unfolded.split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i <= 0) continue;
    const k = line.slice(0, i).trim().toLowerCase();
    if (!map.has(k)) map.set(k, line.slice(i + 1).trim());
  }
  return map;
}

function decodeBytes(bytes: Uint8Array, charset: string): string {
  try {
    return new TextDecoder(charset || "utf-8").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function qpBytes(s: string, header = false): Uint8Array {
  const text = (header ? s.replace(/_/g, " ") : s.replace(/=\r?\n/g, "")).replace(/=([0-9A-Fa-f]{2})/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));
  return latin1(text);
}

function b64Bytes(s: string): Uint8Array {
  try {
    const bin = atob(s.replace(/[^A-Za-z0-9+/=]/g, ""));
    return latin1(bin);
  } catch {
    return new Uint8Array();
  }
}

/** RFC 2047 encoded words in headers. */
export function decodeHeader(v: string): string {
  return v
    .replace(/(\?=)\s+(=\?)/g, "$1$2")
    .replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_m, cs: string, enc: string, text: string) =>
      decodeBytes(enc.toLowerCase() === "b" ? b64Bytes(text) : qpBytes(text, true), cs.split("*")[0]),
    );
}

function params(v: string): { value: string; params: Map<string, string> } {
  const [first, ...rest] = v.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  const map = new Map<string, string>();
  for (const p of rest) {
    const i = p.indexOf("=");
    if (i < 0) continue;
    const k = p.slice(0, i).trim().toLowerCase();
    let val = p.slice(i + 1).trim().replace(/^"(.*)"$/, "$1");
    if (k.endsWith("*")) {
      const m = /^([^']*)'[^']*'(.*)$/.exec(val);
      if (m) val = decodeBytes(qpBytes(m[2].replace(/%/g, "=")), m[1]);
      map.set(k.slice(0, -1), val);
    } else map.set(k, val);
  }
  return { value: first.trim().toLowerCase(), params: map };
}

function decodeBody(body: string, headers: Map<string, string>): Uint8Array {
  const cte = (headers.get("content-transfer-encoding") ?? "").toLowerCase();
  if (cte === "base64") return b64Bytes(body);
  if (cte === "quoted-printable") return qpBytes(body);
  return latin1(body);
}

interface Collected {
  text: string[];
  html: string[];
  attachments: { name: string; type: string; size: number }[];
}

function walk(raw: string, depth: number, out: Collected) {
  const { head, body } = splitMessage(raw);
  const headers = parseHeaders(head);
  const ct = params(headers.get("content-type") ?? "text/plain");
  if (ct.value.startsWith("multipart/") && ct.params.get("boundary") && depth < 6) {
    const boundary = ct.params.get("boundary")!;
    const esc = boundary.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pieces = body.split(new RegExp(`(?:^|\\r?\\n)--${esc}(?:--)?[ \\t]*(?:\\r?\\n|$)`)).slice(1);
    const alt = ct.value === "multipart/alternative";
    if (alt) {
      // Use the plain-text alternative if present, otherwise the HTML one.
      const sub: Collected = { text: [], html: [], attachments: out.attachments };
      for (const p of pieces) walk(p, depth + 1, sub);
      if (sub.text.length) out.text.push(...sub.text);
      else out.html.push(...sub.html);
    } else for (const p of pieces) walk(p, depth + 1, out);
    return;
  }
  const bytes = decodeBody(body, headers);
  const disp = params(headers.get("content-disposition") ?? "");
  const name = decodeHeader(disp.params.get("filename") ?? ct.params.get("name") ?? "");
  const isText = ct.value === "text/plain" || ct.value === "text/html";
  if (disp.value === "attachment" || !isText) {
    out.attachments.push({ name: name || "(unnamed)", type: ct.value, size: bytes.length });
    return;
  }
  const text = decodeBytes(bytes, ct.params.get("charset") ?? "utf-8");
  if (ct.value === "text/html") out.html.push(text);
  else out.text.push(text);
}

function formatSize(n: number) {
  return n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
}

function renderMessage(raw: string, level: number, notes: Set<string>): string {
  const { head } = splitMessage(raw);
  const headers = parseHeaders(head);
  const out: Collected = { text: [], html: [], attachments: [] };
  walk(raw, 0, out);
  const h = (n: number) => "#".repeat(Math.min(6, level + n));
  const subject = decodeHeader(headers.get("subject") ?? "").trim() || "(no subject)";
  const fields: [string, string][] = [
    ["From", "from"],
    ["To", "to"],
    ["Cc", "cc"],
    ["Date", "date"],
  ];
  const meta = fields
    .map(([label, key]) => [label, decodeHeader(headers.get(key) ?? "").trim()] as const)
    .filter(([, v]) => v)
    .map(([label, v]) => `**${label}:** ${escapeCell(v).replace(/</g, "&lt;").replace(/>/g, "&gt;")}`);

  let body = out.text.join("\n\n").replace(/\r\n?/g, "\n").trim();
  if (!body && out.html.length) {
    body = out.html.map((h2) => htmlDocumentToMarkdown(h2, "").markdown.replace(/^# \n\n/, "")).join("\n\n").trim();
    notes.add("Some messages only had an HTML body; it was converted to Markdown.");
  }
  const parts = [`${h(0)} ${subject.replace(/\n/g, " ")}`, meta.join("  \n")];
  parts.push(body || "*This message has no text body.*");
  if (out.attachments.length) {
    parts.push(
      `${h(1)} Attachments\n\n` +
        out.attachments.map((a) => `- ${a.name.replace(/[\[\]]/g, "")} (${a.type}, ${formatSize(a.size)})`).join("\n"),
    );
    notes.add("Attachments are listed but their contents are not converted.");
  }
  return parts.filter(Boolean).join("\n\n");
}

const MAX_MESSAGES = 1000;

const converter: Converter = (input, ext) => {
  const raw = binaryString(input.bytes);
  const notes = new Set<string>();
  if (ext === "eml") {
    if (!/^[A-Za-z-]+:/m.test(raw.slice(0, 2000))) {
      throw new ConversionError("mismatch", "This does not look like an email message. Its contents do not match the .eml extension.");
    }
    return { markdown: renderMessage(raw, 1, notes), notes: [...notes] };
  }

  // MBOX: messages are separated by lines that start with "From ".
  if (!/^From /.test(raw)) {
    throw new ConversionError("mismatch", "This does not look like a mailbox file. Its contents do not match the .mbox extension.");
  }
  const messages = raw.split(/^From .*\r?\n/m).slice(1).map((m) => m.replace(/^>(>*From )/gm, "$1"));
  const used = messages.slice(0, MAX_MESSAGES);
  const parts = [`# ${stripExtension(baseName(input.name))}`];
  used.forEach((m, i) => {
    if (!m.trim()) return;
    parts.push(renderMessage(m, 2, notes).replace(/^(#+) /, `$1 ${i + 1}. `));
  });
  const result = [`${messages.length} message(s).`, ...notes];
  if (messages.length > MAX_MESSAGES) result.push(`Only the first ${MAX_MESSAGES} messages were converted.`);
  return { markdown: parts.join("\n\n---\n\n").replace(/^(# [^\n]*)\n\n---\n\n/, "$1\n\n"), notes: result };
};
export default converter;
