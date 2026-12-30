import { ConversionError } from "./errors";
import { dedupeHeadings, getExtension, normalizeMarkdown } from "./format";
import { findFormat, unavailableReason } from "./registry";
import { LIMITS, type ConversionResult, type ConvertInput, type ConvertOptions } from "./types";

const PK = [0x50, 0x4b];

/** Checks that the real content matches the extension. Returns an error or null. */
export function validateContent(ext: string, bytes: Uint8Array): ConversionError | null {
  const fmt = findFormat(ext);
  if (!fmt) return null;
  const startsWith = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  const label = ext.toUpperCase();
  if (fmt.signature === "zip") {
    if (startsWith([0xd0, 0xcf, 0x11, 0xe0])) {
      const encrypted = findAscii16(bytes, "EncryptedPackage");
      return encrypted
        ? new ConversionError("encrypted", `This ${label} file is password-protected. Save a copy without a password, then convert that copy.`)
        : new ConversionError("mismatch", `This is an old-format Office file saved with a .${ext} extension. Open it in Office and save it again as ${label}.`);
    }
    if (!startsWith(PK)) {
      return new ConversionError("mismatch", `This file is not a real ${label} file. Its contents do not match the .${ext} extension.`);
    }
  } else if (fmt.signature === "rtf") {
    const head = String.fromCharCode(...bytes.subarray(0, 5));
    if (head !== "{\\rtf") return new ConversionError("mismatch", "This file is not a real RTF file. Its contents do not match the .rtf extension.");
  } else if (startsWith(PK) || startsWith([0x25, 0x50, 0x44, 0x46]) || startsWith([0xd0, 0xcf, 0x11, 0xe0])) {
    return new ConversionError(
      "mismatch",
      `This file is a binary document, not a ${label} text file. Rename it with the correct extension or convert it in its real format.`,
    );
  }
  return null;
}

function findAscii16(bytes: Uint8Array, needle: string): boolean {
  const limit = Math.min(bytes.length, 4 * 1024 * 1024);
  outer: for (let i = 0; i + needle.length * 2 <= limit; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (bytes[i + j * 2] !== needle.charCodeAt(j) || bytes[i + j * 2 + 1] !== 0) continue outer;
    }
    return true;
  }
  return false;
}

/** Identifies, validates and converts one file. Throws ConversionError with a user-safe message. */
export async function convertFile(input: ConvertInput, options: ConvertOptions = {}): Promise<ConversionResult> {
  const ext = getExtension(input.name);
  const fmt = findFormat(ext);
  if (!fmt) {
    throw new ConversionError(
      "unsupported",
      unavailableReason(ext) ??
        (ext ? `.${ext} files are not supported. See the supported formats list.` : "This file has no extension, so its type cannot be identified."),
    );
  }
  if (input.bytes.length === 0) throw new ConversionError("empty", "The file is empty.");
  if (input.bytes.length > LIMITS.maxFileBytes) {
    throw new ConversionError("too-large", `The file is larger than the ${LIMITS.maxFileBytes / 1024 / 1024} MB limit.`);
  }
  const mismatch = validateContent(ext, input.bytes);
  if (mismatch) throw mismatch;

  let result: ConversionResult;
  try {
    const mod = await fmt.load();
    result = await mod.default(input, ext, options);
  } catch (e) {
    if (e instanceof ConversionError) throw e;
    if (typeof console !== "undefined" && import.meta.env?.DEV) console.error("[AnyMD] conversion failed", e);
    if (e instanceof RangeError) throw new ConversionError("too-large", "The file is too large for the memory available in the browser.");
    throw new ConversionError("failed", `Unable to convert this ${ext.toUpperCase()} file. The file may be corrupted or unsupported.`);
  }

  const markdown = normalizeMarkdown(dedupeHeadings(result.markdown));
  const body = markdown
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\s*\1[ \t]*$/gm, "CODE")
    .replace(/^#{1,6} .*$/gm, "")
    .trim();
  if (!body) throw new ConversionError("no-content", "No readable content was found in this file.");
  return { ...result, markdown };
}
