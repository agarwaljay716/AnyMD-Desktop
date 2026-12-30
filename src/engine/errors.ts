export type ErrorCode =
  | "unsupported"
  | "empty"
  | "too-large"
  | "corrupt"
  | "encrypted"
  | "drm"
  | "mismatch"
  | "encoding"
  | "no-content"
  | "failed";

/** Error whose message is safe to show to users as-is. */
export class ConversionError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "ConversionError";
    this.code = code;
  }
}

export function corrupt(kind: string) {
  return new ConversionError(
    "corrupt",
    `Unable to convert this ${kind} file. The file may be corrupted or unsupported.`,
  );
}
