import { NextResponse } from "next/server";
import { AIProviderError } from "@/lib/ai/types";
import { transcribeAudioWithGemini } from "@/lib/ai/service";
import { getServerEnv } from "@/lib/env";
import { checkRateLimit, getClientIdentifier } from "@/lib/security/rate-limit";
import {
  attachSessionCookieIfNeeded,
  getOrCreateRequestUser,
} from "@/lib/security/session-user";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const { user, newSessionToken } = await getOrCreateRequestUser();
  const rate = checkRateLimit(`voice:${getClientIdentifier(request, user.id)}`, 20);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Too many transcription requests. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart audio payload." }, { status: 400 });
  }

  const audio = formData.get("audio");
  const languageCode = formData.get("language");
  if (!(audio instanceof File)) {
    return NextResponse.json({ error: "Missing audio file." }, { status: 400 });
  }

  const { maxUploadBytes } = getServerEnv();
  if (audio.size <= 0 || audio.size > maxUploadBytes) {
    return NextResponse.json(
      { error: "Audio recording is empty or exceeds the maximum allowed size." },
      { status: 400 },
    );
  }

  const mime = (audio.type || "audio/webm").toLowerCase();
  if (!mime.startsWith("audio/") && mime !== "video/webm") {
    return NextResponse.json(
      { error: `Unsupported audio MIME type: ${mime}` },
      { status: 415 },
    );
  }

  try {
    const buffer = Buffer.from(await audio.arrayBuffer());
    const text = await transcribeAudioWithGemini({
      base64Audio: buffer.toString("base64"),
      mimeType: mime === "video/webm" ? "audio/webm" : mime,
      languageCode: typeof languageCode === "string" && languageCode ? languageCode : undefined,
    });
    const res = NextResponse.json({ text });
    return attachSessionCookieIfNeeded(res, newSessionToken);
  } catch (error) {
    if (error instanceof AIProviderError) {
      return attachSessionCookieIfNeeded(
        NextResponse.json(
          {
            error: error.message,
            code: error.code,
            missingEnvVar: error.missingEnvVar,
          },
          { status: error.statusCode },
        ),
        newSessionToken,
      );
    }
    return attachSessionCookieIfNeeded(
      NextResponse.json(
        { error: error instanceof Error ? error.message : "Audio transcription failed." },
        { status: 500 },
      ),
      newSessionToken,
    );
  }
}
