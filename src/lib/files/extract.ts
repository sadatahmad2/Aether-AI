import path from "node:path";
import { extractText } from "unpdf";
import { getServerEnv } from "@/lib/env";

const TEXT_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".markdown",
  ".csv",
  ".tsv",
  ".json",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".html",
  ".css",
  ".sql",
  ".yaml",
  ".yml",
  ".xml",
  ".log",
  ".env.example",
]);

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);

const ALLOWED_MIME_PREFIXES = ["text/"];
const ALLOWED_EXACT_MIMES = new Set([
  "application/pdf",
  "application/json",
  "application/xml",
  "application/javascript",
  "text/csv",
  "application/csv",
  "application/vnd.ms-excel",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export const SUPPORTED_FILE_ACCEPT =
  ".pdf,.txt,.md,.csv,.tsv,.json,.ts,.tsx,.js,.jsx,.py,.html,.css,.sql,.yaml,.yml,.xml,.png,.jpg,.jpeg,.webp,.gif";

export interface ExtractedFileResult {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  extractedText: string | null;
  inlineBase64: string | null;
}

export class FileValidationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "FileValidationError";
    this.statusCode = statusCode;
  }
}

export function sanitizeFileName(rawName: string): string {
  const base = path.basename(rawName || "untitled");
  const cleaned = base
    .replace(/[\x00-\x1f\x7f<>:"/\\|?*]+/g, "_")
    .replace(/^\.+/, "")
    .trim();
  return (cleaned || "attachment").slice(0, 180);
}

function inferMimeType(fileName: string, providedMime: string): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === ".pdf") return "application/pdf";
  if (ext === ".csv") return "text/csv";
  if (ext === ".tsv") return "text/tab-separated-values";
  if (ext === ".json") return "application/json";
  if (ext === ".md" || ext === ".markdown") return "text/markdown";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  if (TEXT_EXTENSIONS.has(ext)) return "text/plain";
  return providedMime || "application/octet-stream";
}

function summarizeCsv(rawCsv: string): string {
  const lines = rawCsv
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => line.trim().length > 0);
  const header = lines[0] ?? "";
  const columns = header.split(",").length;
  const maxLines = 400;
  const body =
    lines.length > maxLines
      ? `${lines.slice(0, maxLines).join("\n")}\n\n[Truncated ${lines.length - maxLines} additional rows]`
      : lines.join("\n");
  return `CSV Summary: ${lines.length} non-empty rows, ~${columns} columns.\n\n${body}`;
}

export async function validateAndExtractFile(file: File): Promise<ExtractedFileResult> {
  const { maxUploadBytes } = getServerEnv();
  const fileName = sanitizeFileName(file.name);
  const ext = path.extname(fileName).toLowerCase();
  const mimeType = inferMimeType(fileName, file.type);

  if (file.size <= 0) {
    throw new FileValidationError(`"${fileName}" is empty (0 bytes).`);
  }

  if (file.size > maxUploadBytes) {
    const limitMb = Math.round(maxUploadBytes / (1024 * 1024));
    throw new FileValidationError(
      `"${fileName}" exceeds the ${limitMb} MB size limit.`,
      413,
    );
  }

  const isAllowedExt =
    ext === ".pdf" || TEXT_EXTENSIONS.has(ext) || IMAGE_EXTENSIONS.has(ext);
  const isAllowedMime =
    ALLOWED_EXACT_MIMES.has(mimeType) ||
    ALLOWED_MIME_PREFIXES.some((prefix) => mimeType.startsWith(prefix));

  if (!isAllowedExt && !isAllowedMime) {
    throw new FileValidationError(
      `Unsupported file format for "${fileName}". Supported formats: PDF, TXT, CSV, Markdown, JSON, code files, and PNG/JPEG/WEBP/GIF images.`,
      415,
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  if (IMAGE_EXTENSIONS.has(ext) || mimeType.startsWith("image/")) {
    return {
      fileName,
      mimeType,
      sizeBytes: file.size,
      extractedText: null,
      inlineBase64: Buffer.from(bytes).toString("base64"),
    };
  }

  if (ext === ".pdf" || mimeType === "application/pdf") {
    let extractedText = "";
    try {
      const pdfResult = await extractText(bytes, { mergePages: true });
      const text = typeof pdfResult.text === "string" ? pdfResult.text.trim() : "";
      extractedText = text
        ? `[PDF Pages: ${pdfResult.totalPages}]\n\n${text}`
        : `[PDF Pages: ${pdfResult.totalPages} — No selectable text found; inline PDF attached for visual/OCR reading]`;
    } catch {
      extractedText =
        "[PDF text extraction could not extract selectable text; inline PDF bytes attached for multimodal analysis]";
    }

    return {
      fileName,
      mimeType: "application/pdf",
      sizeBytes: file.size,
      extractedText: extractedText.slice(0, 200_000),
      inlineBase64: Buffer.from(bytes).toString("base64"),
    };
  }

  const rawText = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  const cleanText = rawText.replace(/\x00/g, "");
  const formattedText =
    ext === ".csv" || mimeType === "text/csv"
      ? summarizeCsv(cleanText)
      : cleanText;

  return {
    fileName,
    mimeType,
    sizeBytes: file.size,
    extractedText: formattedText.slice(0, 200_000),
    inlineBase64: null,
  };
}
