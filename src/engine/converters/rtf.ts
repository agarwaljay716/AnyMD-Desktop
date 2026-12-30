import { ConversionError } from "../errors";
import { decodeLoose } from "../decode";
import type { Converter } from "../types";

/** Destinations whose content is never document text. */
const SKIP = new Set([
  "fonttbl", "colortbl", "stylesheet", "info", "pict", "object", "header", "footer", "headerl", "headerr", "headerf",
  "footerl", "footerr", "footerf", "themedata", "colorschememapping", "datastore", "latentstyles", "listtable",
  "listoverridetable", "rsidtbl", "generator", "xmlnstbl", "fldinst", "mmathPr", "revtbl", "template", "private", "bkmkstart", "bkmkend",
]);

interface State {
  skip: boolean;
  uc: number;
  bold: boolean;
  italic: boolean;
}

/**
 * Small RTF reader: text, paragraphs, line breaks, tabs, Unicode escapes,
 * code-page escapes, bold/italic. Tables and images are not reproduced.
 */
function parseRtf(src: string): string {
  const out: string[] = [];
  const stack: State[] = [];
  let st: State = { skip: false, uc: 1, bold: false, italic: false };
  let pendingBytes: number[] = [];
  let i = 0;
  const n = src.length;
  let boldOpen = false;
  let italicOpen = false;

  const flushBytes = () => {
    if (pendingBytes.length) {
      // Western code page is the common case; bytes are mapped via Windows-1252.
      if (!st.skip) out.push(new TextDecoder("windows-1252").decode(new Uint8Array(pendingBytes)));
      pendingBytes = [];
    }
  };
  const emit = (s: string) => {
    flushBytes();
    if (st.skip) return;
    out.push(s);
  };

  while (i < n) {
    const ch = src[i];
    if (ch === "{") {
      flushBytes();
      stack.push({ ...st });
      i++;
      if (src[i] === "\\" && src[i + 1] === "*") st.skip = true;
    } else if (ch === "}") {
      flushBytes();
      st = stack.pop() ?? st;
      i++;
    } else if (ch === "\\") {
      const next = src[i + 1];
      if (next === "'") {
        const hex = src.slice(i + 2, i + 4);
        const byte = parseInt(hex, 16);
        if (!Number.isNaN(byte) && !st.skip) pendingBytes.push(byte);
        i += 4;
      } else if (next === "\\" || next === "{" || next === "}") {
        emit(next);
        i += 2;
      } else if (next === "~") {
        emit("\u00a0");
        i += 2;
      } else if (next === "-" || next === "_") {
        emit(next === "_" ? "-" : "");
        i += 2;
      } else if (next === "\n" || next === "\r") {
        emit("\n");
        i += 2;
      } else if (next && /[a-zA-Z]/.test(next)) {
        let j = i + 1;
        while (j < n && /[a-zA-Z]/.test(src[j])) j++;
        const word = src.slice(i + 1, j);
        let num = "";
        if (src[j] === "-" || /\d/.test(src[j] ?? "")) {
          let k = j;
          if (src[k] === "-") k++;
          while (k < n && /\d/.test(src[k])) k++;
          num = src.slice(j, k);
          j = k;
        }
        if (src[j] === " ") j++;
        i = j;
        const arg = num === "" ? undefined : parseInt(num, 10);
        flushBytes();
        if (SKIP.has(word)) st.skip = true;
        switch (word) {
          case "par":
          case "sect":
          case "page":
            emit("\n\n");
            break;
          case "line":
            emit("  \n");
            break;
          case "tab":
            emit("\t");
            break;
          case "emdash":
            emit("—");
            break;
          case "endash":
            emit("–");
            break;
          case "bullet":
            emit("•");
            break;
          case "lquote":
            emit("‘");
            break;
          case "rquote":
            emit("’");
            break;
          case "ldblquote":
            emit("“");
            break;
          case "rdblquote":
            emit("”");
            break;
          case "uc":
            st.uc = arg ?? 1;
            break;
          case "u": {
            if (arg !== undefined) {
              emit(String.fromCharCode(arg < 0 ? arg + 65536 : arg));
              // Skip the ANSI fallback characters that follow.
              let skipN = st.uc;
              while (skipN > 0 && i < n) {
                if (src[i] === "\\" && src[i + 1] === "'") i += 4;
                else i++;
                skipN--;
              }
            }
            break;
          }
          case "b":
            if (!st.skip) {
              const on = arg !== 0;
              if (on !== st.bold) {
                st.bold = on;
                if (on && !boldOpen) {
                  out.push("**");
                  boldOpen = true;
                } else if (!on && boldOpen) {
                  trimBeforeClose(out, "**");
                  boldOpen = false;
                }
              }
            }
            break;
          case "i":
            if (!st.skip) {
              const on = arg !== 0;
              if (on !== st.italic) {
                st.italic = on;
                if (on && !italicOpen) {
                  out.push("*");
                  italicOpen = true;
                } else if (!on && italicOpen) {
                  trimBeforeClose(out, "*");
                  italicOpen = false;
                }
              }
            }
            break;
          default:
            break;
        }
      } else {
        i += 2;
      }
    } else if (ch === "\r" || ch === "\n") {
      i++;
    } else {
      // Plain run of text up to the next control character.
      let j = i;
      while (j < n && src[j] !== "\\" && src[j] !== "{" && src[j] !== "}" && src[j] !== "\r" && src[j] !== "\n") j++;
      emit(src.slice(i, j));
      i = j;
    }
  }
  flushBytes();
  if (boldOpen) trimBeforeClose(out, "**");
  if (italicOpen) trimBeforeClose(out, "*");
  return out.join("");
}

/** Closes an emphasis marker, keeping trailing whitespace outside it. */
function trimBeforeClose(out: string[], marker: string) {
  let trailing = "";
  while (out.length && /^\s*$/.test(out[out.length - 1]) && out[out.length - 1] !== marker) trailing = out.pop() + trailing;
  const last = out[out.length - 1];
  if (last === marker) {
    // Nothing was emphasised: remove the empty marker.
    out.pop();
  } else out.push(marker);
  if (trailing) out.push(trailing);
}

const converter: Converter = (input) => {
  const src = decodeLoose(input.bytes);
  const text = parseRtf(src);
  const markdown = text
    .split("\n")
    .map((l) => l.replace(/\s+$/, (m) => (m.endsWith("  ") ? "  " : "")))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!markdown) throw new ConversionError("no-content", "No readable text was found in this document.");
  return {
    markdown,
    notes: ["RTF conversion keeps text, paragraphs, bold and italic. Tables, lists and images are not reproduced."],
  };
};
export default converter;
