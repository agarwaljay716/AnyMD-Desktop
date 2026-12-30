import JSZip from "jszip";
import { ConversionError, corrupt } from "./errors";
import { LIMITS } from "./types";

export interface SafeZip {
  zip: JSZip;
  names: string[];
  has(path: string): boolean;
  text(path: string): Promise<string>;
  textOrNull(path: string): Promise<string | null>;
}

/** Normalises a path inside an archive and rejects traversal attempts. */
export function safeJoin(base: string, rel: string): string {
  const parts = (base ? base.split("/") : []).concat(rel.split("/"));
  const out: string[] = [];
  for (const p of parts) {
    if (p === "" || p === ".") continue;
    if (p === "..") {
      if (!out.length) throw new ConversionError("corrupt", "The file contains an unsafe internal path.");
      out.pop();
    } else out.push(p);
  }
  return out.join("/");
}

/**
 * Opens a ZIP-based file with protection against archive bombs: the entry
 * count and the declared uncompressed size are checked before any content is
 * decompressed, and the running total is enforced while reading.
 */
export async function openZip(bytes: Uint8Array, kind: string): Promise<SafeZip> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw corrupt(kind);
  }
  const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
  if (names.length > LIMITS.maxZipEntries) {
    throw new ConversionError("too-large", `This ${kind} file contains too many internal parts to process safely.`);
  }
  let declared = 0;
  for (const n of names) {
    // `_data.uncompressedSize` is read from the archive header; no inflation happens here.
    const size = (zip.files[n] as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
    declared += size;
  }
  if (declared > LIMITS.maxZipUncompressed) {
    throw new ConversionError("too-large", `This ${kind} file expands to an unsafe size and was not opened.`);
  }
  let read = 0;
  const lookup = new Map(names.map((n) => [n.toLowerCase(), n]));
  const resolve = (p: string) => (zip.files[p] && !zip.files[p].dir ? p : lookup.get(p.toLowerCase()) ?? null);
  const textOrNull = async (path: string) => {
    const real = resolve(path);
    if (!real) return null;
    const s = await zip.files[real].async("string");
    read += s.length;
    if (read > LIMITS.maxZipUncompressed) {
      throw new ConversionError("too-large", `This ${kind} file expands to an unsafe size and was not opened.`);
    }
    return s;
  };
  return {
    zip,
    names,
    has: (p) => resolve(p) !== null,
    textOrNull,
    async text(path) {
      const s = await textOrNull(path);
      if (s === null) throw corrupt(kind);
      return s;
    },
  };
}

export function parseXml(xml: string, kind: string): Document {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw corrupt(kind);
  return doc;
}

/** Direct element children, matched by local name. */
export function kids(el: Element, local?: string): Element[] {
  const out: Element[] = [];
  for (const c of Array.from(el.children)) {
    if (!local || c.localName === local) out.push(c);
  }
  return out;
}

export function kid(el: Element, local: string): Element | null {
  return kids(el, local)[0] ?? null;
}

export function descendants(el: Element | Document, local: string): Element[] {
  return Array.from(el.getElementsByTagNameNS("*", local));
}
