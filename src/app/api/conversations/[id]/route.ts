import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  attachSessionCookieIfNeeded,
  getOrCreateRequestUser,
} from "@/lib/security/session-user";

export const runtime = "nodejs";

const patchConversationSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  provider: z.enum(["gemini", "openai", "anthropic", "ollama"]).optional(),
  model: z.string().trim().min(1).max(120).optional(),
  systemPrompt: z.string().max(4000).nullable().optional(),
  isPinned: z.boolean().optional(),
  isArchived: z.boolean().optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const { user, newSessionToken } = await getOrCreateRequestUser();
  const conversation = await getDb().getConversation(user.id, id);

  if (!conversation) {
    return attachSessionCookieIfNeeded(
      NextResponse.json({ error: "Conversation not found." }, { status: 404 }),
      newSessionToken,
    );
  }

  const res = NextResponse.json({ conversation });
  return attachSessionCookieIfNeeded(res, newSessionToken);
}

export async function PATCH(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const { user, newSessionToken } = await getOrCreateRequestUser();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = patchConversationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid update payload.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const updated = await getDb().updateConversation(user.id, id, parsed.data);
  if (!updated) {
    return attachSessionCookieIfNeeded(
      NextResponse.json({ error: "Conversation not found." }, { status: 404 }),
      newSessionToken,
    );
  }

  const res = NextResponse.json({ conversation: updated });
  return attachSessionCookieIfNeeded(res, newSessionToken);
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const { user, newSessionToken } = await getOrCreateRequestUser();
  const deleted = await getDb().deleteConversation(user.id, id);

  if (!deleted) {
    return attachSessionCookieIfNeeded(
      NextResponse.json({ error: "Conversation not found." }, { status: 404 }),
      newSessionToken,
    );
  }

  const res = NextResponse.json({ ok: true });
  return attachSessionCookieIfNeeded(res, newSessionToken);
}
