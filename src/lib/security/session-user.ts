import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  SESSION_COOKIE_NAME,
  buildSessionCookieHeaderOptions,
  createSessionToken,
  verifySessionToken,
} from "@/lib/security/auth";
import type { UserProfile } from "@/types/chat";

export async function getOrCreateRequestUser(): Promise<{
  user: UserProfile;
  newSessionToken: string | null;
}> {
  const db = getDb();
  const cookieStore = await cookies();
  const existingToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const cookieUserId = verifySessionToken(existingToken);

  if (cookieUserId) {
    const existing = await db.getUserById(cookieUserId);
    if (existing) {
      return { user: existing, newSessionToken: null };
    }
  }

  const guest = await db.createGuestUser("Explorer");
  const token = createSessionToken(guest.id);
  return { user: guest, newSessionToken: token };
}

export function attachSessionCookieIfNeeded(
  response: NextResponse,
  token: string | null,
): NextResponse {
  if (!token) return response;
  const opts = buildSessionCookieHeaderOptions();
  response.cookies.set(opts.name, token, {
    httpOnly: opts.httpOnly,
    sameSite: opts.sameSite,
    secure: opts.secure,
    path: opts.path,
    maxAge: opts.maxAge,
  });
  return response;
}
