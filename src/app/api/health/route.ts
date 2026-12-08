import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getProviderStatuses, resolveDefaultSelection } from "@/lib/ai/catalog";

export const runtime = "nodejs";

export async function GET() {
  const db = getDb();
  const providers = getProviderStatuses();
  const defaultSelection = resolveDefaultSelection();

  return NextResponse.json({
    ok: true,
    database: db.backendName,
    defaultSelection,
    providers: providers.map((p) => ({
      id: p.id,
      name: p.name,
      configured: p.configured,
      envVarHint: p.envVarHint,
      modelCount: p.models.length,
    })),
    timestamp: new Date().toISOString(),
  });
}
