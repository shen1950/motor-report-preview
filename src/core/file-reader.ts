export interface FileRefLike {
  id: string;
  kind?: string;
  name?: string;
  extension?: string;
  size?: number;
  revision?: string;
}

export interface FileReadDataLike {
  content: string;
  encoding?: string;
  offset?: number;
  bytesRead?: number;
  nextOffset?: number;
  eof?: boolean;
  truncated?: boolean;
  revision?: string;
}

export type FileReadResultLike =
  | { ok: true; data: FileReadDataLike }
  | { ok: false; reason: string; message?: string; retryable?: boolean };

export interface FileReadInputLike {
  file: FileRefLike;
  offset: number;
  length: number;
  encoding: "utf8" | "base64";
  expectedRevision?: string;
}

export type ReadFn = (input: FileReadInputLike) => Promise<FileReadResultLike>;

export interface ReadTextOptions {
  chunkBytes?: number;
  maxBytes?: number;
  sizeHint?: number;
}

export type ReadTextOutcome =
  | { ok: true; text: string; bytes: number; truncated: boolean; chunks: number }
  | { ok: false; reason: string; message: string; retryable: boolean };

const DEFAULT_CHUNK_BYTES = 16384;
const DEFAULT_MAX_BYTES = 2_000_000;
const MIN_CHUNK_BYTES = 1024;

function decodeBase64(content: string): Uint8Array {
  const cleaned = content.replace(/\s+/g, "");
  const binary = atob(cleaned);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function concatBytes(parts: Uint8Array[], total: number): Uint8Array {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export async function readFileText(
  read: ReadFn,
  file: FileRefLike,
  options: ReadTextOptions = {},
): Promise<ReadTextOutcome> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const baseChunk = Math.max(MIN_CHUNK_BYTES, options.chunkBytes ?? DEFAULT_CHUNK_BYTES);
  const sizeHint = options.sizeHint ?? (typeof file.size === "number" && Number.isFinite(file.size) ? file.size : undefined);
  const sniffOnly = sizeHint !== undefined && sizeHint > maxBytes;
  const limit = sniffOnly ? baseChunk : maxBytes;

  let chunkLen = baseChunk;
  let offset = 0;
  let revision = typeof file.revision === "string" && file.revision !== "" ? file.revision : undefined;
  let mode: "bytes" | "text" | null = null;
  const byteParts: Uint8Array[] = [];
  const textParts: string[] = [];
  let bytes = 0;
  let truncated = false;
  let chunks = 0;
  const maxIterations = Math.ceil(limit / MIN_CHUNK_BYTES) + 16;

  for (let i = 0; i < maxIterations; i += 1) {
    const input: FileReadInputLike = {
      file,
      offset,
      length: chunkLen,
      encoding: "base64",
    };
    if (revision !== undefined) input.expectedRevision = revision;

    let result: FileReadResultLike;
    try {
      result = await read(input);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, reason: "exception", message, retryable: true };
    }

    if (!result.ok) {
      if (result.reason === "resource-limit" && chunks === 0 && chunkLen > MIN_CHUNK_BYTES) {
        chunkLen = Math.max(MIN_CHUNK_BYTES, Math.floor(chunkLen / 2));
        continue;
      }
      return {
        ok: false,
        reason: typeof result.reason === "string" && result.reason !== "" ? result.reason : "internal-error",
        message: typeof result.message === "string" ? result.message : "",
        retryable: result.retryable === true,
      };
    }

    const data = result.data ?? { content: "" };
    const encoding = data.encoding === "base64" ? "base64" : "utf8";
    let chunkBytes: Uint8Array;
    if (encoding === "base64") {
      try {
        chunkBytes = decodeBase64(typeof data.content === "string" ? data.content : "");
      } catch {
        return {
          ok: false,
          reason: "invalid-encoding",
          message: "文件内容不是有效的 base64 编码。",
          retryable: false,
        };
      }
    } else {
      chunkBytes = utf8Bytes(typeof data.content === "string" ? data.content : "");
    }

    if (mode === null) mode = encoding === "base64" ? "bytes" : "text";
    if (mode === "bytes") {
      byteParts.push(chunkBytes);
    } else {
      if (encoding === "base64") {
        textParts.push(new TextDecoder("utf-8").decode(chunkBytes));
      } else {
        textParts.push(typeof data.content === "string" ? data.content : "");
      }
    }
    bytes += chunkBytes.length;
    chunks += 1;
    if (typeof data.revision === "string" && data.revision !== "") revision = data.revision;

    if (sniffOnly && chunks >= 1) {
      truncated = true;
      break;
    }
    if (data.eof === true) break;
    if (chunks === 1 && mode === "text" && data.eof === undefined && data.nextOffset === undefined && data.bytesRead === undefined && data.truncated === undefined) {
      break;
    }
    if (data.truncated === true && data.eof !== false && data.nextOffset === undefined && data.bytesRead === undefined) {
      truncated = true;
      break;
    }
    const needsMore =
      data.eof === false ||
      data.truncated === true ||
      (typeof data.nextOffset === "number" && data.nextOffset > offset);
    if (!needsMore) break;

    let nextOffset: number | undefined;
    if (typeof data.nextOffset === "number" && Number.isFinite(data.nextOffset)) nextOffset = data.nextOffset;
    else if (typeof data.bytesRead === "number" && Number.isFinite(data.bytesRead)) nextOffset = offset + data.bytesRead;
    else if (typeof data.content === "string") nextOffset = offset + chunkBytes.length;

    if (nextOffset === undefined || nextOffset <= offset) {
      truncated = true;
      break;
    }
    offset = nextOffset;
    if (bytes >= limit) {
      truncated = true;
      break;
    }
  }

  let text: string;
  if (mode === "bytes") {
    text = new TextDecoder("utf-8", { fatal: false }).decode(concatBytes(byteParts, bytes));
  } else {
    text = textParts.join("");
  }
  if (truncated) {
    text = mode === "bytes" ? new TextDecoder("utf-8", { fatal: false }).decode(concatBytes(byteParts, bytes)).slice(0, limit) : text.slice(0, limit);
  }
  return { ok: true, text, bytes, truncated, chunks };
}
