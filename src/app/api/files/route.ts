import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  FileValidationError,
  validateAndExtractFile,
} from "@/lib/files/extract";
import { checkRateLimit, getClientIdentifier } from "@/lib/security/rate-limit";
import {
  attachSessionCookieIfNeeded,
  getOrCreateRequestUser,
} from "@/lib/security/session-user";

export const runtime = "nodejs";

const MAX_FILES_PER_REQUEST = 5;

export async function POST(request: Request) {
  const { user, newSessionToken } = await getOrCreateRequestUser();
  const rate = checkRateLimit(`files:${getClientIdentifier(request, user.id)}`, 25);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Too many file uploads. Retry in ${rate.retryAfterSeconds}s.` },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data file upload." },
      { status: 400 },
    );
  }

  const entries = formData.getAll("files").filter((v): v is File => v instanceof File);
  if (entries.length === 0) {
    const single = formData.get("file");
    if (single instanceof File) entries.push(single);
  }

  if (entries.length === 0) {
    return NextResponse.json(
      { error: "No files were included in the upload." },
      { status: 400 },
    );
  }

  if (entries.length > MAX_FILES_PER_REQUEST) {
    return NextResponse.json(
      { error: `You can upload at most ${MAX_FILES_PER_REQUEST} files per message.` },
      { status: 400 },
    );
  }

  const db = getDb();
  const attachments = [];

  try {
    for (const file of entries) {
      const extracted = await validateAndExtractFile(file);
      const saved = await db.createAttachment({
        userId: user.id,
        fileName: extracted.fileName,
        mimeType: extracted.mimeType,
        sizeBytes: extracted.sizeBytes,
        extractedText: extracted.extractedText,
        inlineBase64: extracted.inlineBase64,
        status: "ready",
      });
      attachments.push(saved);
    }
  } catch (error) {
    if (error instanceof FileValidationError) {
      return attachSessionCookieIfNeeded(
        NextResponse.json({ error: error.message }, { status: error.statusCode }),
        newSessionToken,
      );
    }
    return attachSessionCookieIfNeeded(
      NextResponse.json(
        {
          error:
            error instanceof Error
              ? error.message
              : "Failed to process uploaded file.",
        },
        { status: 500 },
      ),
      newSessionToken,
    );
  }

  const res = NextResponse.json({ attachments }, { status: 201 });
  return attachSessionCookieIfNeeded(res, newSessionToken);
}
