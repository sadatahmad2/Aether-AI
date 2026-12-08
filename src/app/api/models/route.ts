import { NextResponse } from "next/server";
import { getProviderStatuses, resolveDefaultSelection } from "@/lib/ai/catalog";

export const runtime = "nodejs";

export async function GET() {
  const providers = getProviderStatuses();
  const defaultSelection = resolveDefaultSelection();
  return NextResponse.json({
    providers,
    defaultSelection,
  });
}
