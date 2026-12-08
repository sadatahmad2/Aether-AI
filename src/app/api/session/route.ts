import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  createSessionToken,
  hashPassword,
  verifyPassword,
} from "@/lib/security/auth";
import {
  attachSessionCookieIfNeeded,
  getOrCreateRequestUser,
} from "@/lib/security/session-user";

export const runtime = "nodejs";

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(60).optional(),
  avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  preferences: z
    .object({
      defaultProvider: z.enum(["gemini", "openai", "anthropic", "ollama"]).optional(),
      defaultModel: z.string().trim().min(1).max(120).optional(),
      systemPrompt: z.string().max(4000).optional(),
      temperature: z.number().min(0).max(2).optional(),
      thinkingLevel: z.enum(["off", "low", "medium", "high"]).optional(),
      voiceLanguage: z.string().trim().min(2).max(20).optional(),
      speechRate: z.number().min(0.5).max(2).optional(),
      autoSpeak: z.boolean().optional(),
      sendOnEnter: z.boolean().optional(),
    })
    .optional(),
});

const authActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("register"),
    email: z.string().trim().email().max(180),
    password: z.string().min(8).max(128),
    displayName: z.string().trim().min(1).max(60),
  }),
  z.object({
    action: z.literal("login"),
    email: z.string().trim().email().max(180),
    password: z.string().min(1).max(128),
  }),
  z.object({
    action: z.literal("logout"),
  }),
]);

export async function GET() {
  const { user, newSessionToken } = await getOrCreateRequestUser();
  const res = NextResponse.json({ user });
  return attachSessionCookieIfNeeded(res, newSessionToken);
}

export async function PATCH(request: Request) {
  const { user, newSessionToken } = await getOrCreateRequestUser();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid profile settings.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const updated = await getDb().updateUserProfile(user.id, parsed.data);
  if (!updated) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  const res = NextResponse.json({ user: updated });
  return attachSessionCookieIfNeeded(res, newSessionToken);
}

export async function POST(request: Request) {
  const { user } = await getOrCreateRequestUser();
  const db = getDb();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = authActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid authentication payload.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  if (parsed.data.action === "logout") {
    const freshGuest = await db.createGuestUser("Explorer");
    const token = createSessionToken(freshGuest.id);
    const res = NextResponse.json({ user: freshGuest });
    return attachSessionCookieIfNeeded(res, token);
  }

  if (parsed.data.action === "register") {
    try {
      const created = await db.createRegisteredUser({
        email: parsed.data.email,
        passwordHash: hashPassword(parsed.data.password),
        displayName: parsed.data.displayName,
        migrateFromGuestUserId: user.isGuest ? user.id : undefined,
      });
      const { passwordHash: _ignored, ...profile } = created;
      const token = createSessionToken(profile.id);
      const res = NextResponse.json({ user: profile });
      return attachSessionCookieIfNeeded(res, token);
    } catch (error) {
      if (error instanceof Error && error.message === "EMAIL_ALREADY_EXISTS") {
        return NextResponse.json(
          { error: "An account with that email already exists." },
          { status: 409 },
        );
      }
      throw error;
    }
  }

  // login
  const existing = await db.getUserWithAuthByEmail(parsed.data.email);
  if (
    !existing ||
    !existing.passwordHash ||
    !verifyPassword(parsed.data.password, existing.passwordHash)
  ) {
    return NextResponse.json(
      { error: "Invalid email or password." },
      { status: 401 },
    );
  }

  const { passwordHash: _ignored, ...profile } = existing;
  const token = createSessionToken(profile.id);
  const res = NextResponse.json({ user: profile });
  return attachSessionCookieIfNeeded(res, token);
}
