import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { resolveDefaultSelection } from "@/lib/ai/catalog";
import {
  attachSessionCookieIfNeeded,
  getOrCreateRequestUser,
} from "@/lib/security/session-user";

export const runtime = "nodejs";

const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  provider: z.enum(["gemini", "openai", "anthropic", "ollama"]).optional(),
  model: z.string().trim().min(1).max(120).optional(),
  systemPrompt: z.string().max(4000).nullable().optional(),
});

export async function GET(request: Request) {
  const { user, newSessionToken } = await getOrCreateRequestUser();
  const { searchParams } = new URL(request.url);
  const search = searchParams.get("q") || undefined;
  const archivedParam = searchParams.get("archived");

  const conversations = await getDb().listConversations(user.id, {
    search,
    onlyArchived: archivedParam === "true",
    includeArchived: archivedParam === "all",
  });

  const res = NextResponse.json({ conversations });
  return attachSessionCookieIfNeeded(res, newSessionToken);
}

export async function POST(request: Request) {
  const { user, newSessionToken } = await getOrCreateRequestUser();
  let body: unknown = {};
  try {
    const raw = await request.text();
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = createConversationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid conversation payload.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const defaults = resolveDefaultSelection();
  const conversation = await getDb().createConversation({
    userId: user.id,
    title: parsed.data.title ?? "New Chat",
    provider: parsed.data.provider ?? user.preferences.defaultProvider ?? defaults.provider,
    model: parsed.data.model ?? user.preferences.defaultModel ?? defaults.model,
    systemPrompt: parsed.data.systemPrompt ?? null,
  });

  const res = NextResponse.json({ conversation }, { status: 201 });
  return attachSessionCookieIfNeeded(res, newSessionToken);
}

export async function DELETE(request: Request) {
  const { user, newSessionToken } = await getOrCreateRequestUser();
  const { searchParams } = new URL(request.url);
  if (searchParams.get("confirm") !== "true") {
    return NextResponse.json(
      { error: "Pass ?confirm=true to delete all conversations." },
      { status: 400 },
    );
  }

  const deletedCount = await getDb().deleteAllConversations(user.id);
  const res = NextResponse.json({ deletedCount });
  return attachSessionCookieIfNeeded(res, newSessionToken);
}
