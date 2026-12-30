import { ConversionError } from "./errors";

export interface Decoded {
  text: string;
  note?: string;
}

/** True when the bytes look like binary data rather than text. */
export function looksBinary(data: Uint8Array): boolean {
  const n = Math.min(data.length, 65536);
  if (!n) return false;
  const allowed = new Set([7, 8, 9, 10, 12, 13, 26, 27]);
  let control = 0;
  for (let i = 0; i < n; i++) {
    const b = data[i];
    if (b === 0) return true;
    if (b < 32 && !allowed.has(b)) control++;
  }
  return control / n > 0.05;
}

function utf16Guess(data: Uint8Array): "utf-16le" | "utf-16be" | "" {
  const n = Math.min(data.length, 4096);
  if (n < 4 || data.length % 2) return "";
  const half = n >> 1;
  let even = 0;
  let odd = 0;
  for (let i = 0; i < n; i += 2) {
    if (data[i] === 0) even++;
    if (data[i + 1] === 0) odd++;
  }
  if (odd / half > 0.4 && even / half < 0.05) return "utf-16le";
  if (even / half > 0.4 && odd / half < 0.05) return "utf-16be";
  return "";
}

/** Decodes UTF-8 / UTF-16 / UTF-32 (with or without BOM); falls back to Windows-1252. */
export function decodeText(data: Uint8Array): Decoded {
  const [a, b, c, d] = data;
  if (a === 0xff && b === 0xfe && c === 0 && d === 0) return { text: utf32(data, true) };
  if (a === 0 && b === 0 && c === 0xfe && d === 0xff) return { text: utf32(data, false) };
  if (a === 0xff && b === 0xfe) return { text: new TextDecoder("utf-16le").decode(data.subarray(2)) };
  if (a === 0xfe && b === 0xff) return { text: new TextDecoder("utf-16be").decode(data.subarray(2)) };
  if (a === 0xef && b === 0xbb && c === 0xbf) return { text: new TextDecoder("utf-8").decode(data.subarray(3)) };
  const guess = utf16Guess(data);
  if (guess) return { text: new TextDecoder(guess).decode(data) };
  if (looksBinary(data)) {
    throw new ConversionError("mismatch", "This file does not contain readable text. Its contents do not match its file extension.");
  }
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(data) };
  } catch {
    return {
      text: decodeCp1252(data),
      note: "The file is not valid UTF-8, so it was read as Windows-1252. Some characters may look different from the original.",
    };
  }
}

const CP1252_HIGH = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";

/** Windows-1252 (Latin-1 plus curly quotes, dashes and the euro sign), independent of the runtime. */
export function decodeCp1252(data: Uint8Array): string {
  let out = "";
  for (let i = 0; i < data.length; i += 8192) {
    out += Array.from(data.subarray(i, i + 8192), (b) => (b >= 0x80 && b < 0xa0 ? CP1252_HIGH[b - 0x80] : String.fromCharCode(b))).join("");
  }
  return out;
}

function utf32(data: Uint8Array, le: boolean): string {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let out = "";
  for (let i = 4; i + 3 < data.length; i += 4) {
    const cp = view.getUint32(i, le);
    if (cp > 0x10ffff) throw new ConversionError("encoding", "The text file is damaged or uses an unsupported encoding.");
    out += String.fromCodePoint(cp);
  }
  return out;
}

export function decodeLoose(data: Uint8Array): string {
  return new TextDecoder("utf-8").decode(data);
}
