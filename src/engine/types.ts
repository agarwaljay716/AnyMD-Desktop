export type Category =
  | "Documents"
  | "Developer files"
  | "Spreadsheets"
  | "Presentations"
  | "E-books"
  | "Emails"
  | "Subtitles";

export interface ConvertInput {
  /** Original file name (untrusted). */
  name: string;
  bytes: Uint8Array;
}

export interface ConvertOptions {
  /** Convert every row of large tables instead of a preview. */
  fullTables?: boolean;
}

export interface ConversionResult {
  markdown: string;
  /** Plain-language limitations / things the user should know. */
  notes: string[];
  /** True when a large table was shortened. */
  truncated?: boolean;
}

export type Converter = (input: ConvertInput, ext: string, options: ConvertOptions) => Promise<ConversionResult> | ConversionResult;

export interface FormatDef {
  ext: string;
  label: string;
  category: Category;
  /** Loader keeps heavy libraries out of the first page load. */
  load: () => Promise<{ default: Converter }>;
  /** Content signature required for the file to be accepted. */
  signature: "text" | "zip" | "rtf" | "epub";
  /** For zip formats: a path that must exist inside the archive. */
  zipMarker?: string;
}

export const LIMITS = {
  maxFileBytes: 50 * 1024 * 1024,
  maxFiles: 100,
  maxZipUncompressed: 300 * 1024 * 1024,
  maxZipEntries: 20000,
  /** Rows shown for a large table unless the user asks for everything. */
  previewRows: 1000,
};
