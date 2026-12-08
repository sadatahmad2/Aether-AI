import path from "node:path";
import crypto from "node:crypto";
import type { AIProviderId } from "@/types/chat";

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const globalForSecret = globalThis as unknown as { __aetherFallbackSecret?: string };

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (!globalForSecret.__aetherFallbackSecret) {
    // Deterministic per local workspace directory in development when SESSION_SECRET is unset
    // so local sessions stay valid across Next.js dev hot reloads.
    const seed = `${process.cwd()}::aether-local-dev-secret`;
    globalForSecret.__aetherFallbackSecret = crypto
      .createHash("sha256")
      .update(seed)
      .digest("hex");
  }
  return globalForSecret.__aetherFallbackSecret;
}

export function getServerEnv() {
  const geminiApiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  const openaiApiKey = (process.env.OPENAI_API_KEY || "").trim();
  const openaiBaseUrl = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1")
    .trim()
    .replace(/\/+$/, "");
  const anthropicApiKey = (process.env.ANTHROPIC_API_KEY || "").trim();
  const ollamaBaseUrl = (process.env.OLLAMA_BASE_URL || "").trim().replace(/\/+$/, "");
  const ollamaModels = (process.env.OLLAMA_MODELS || "llama3.3,qwen2.5-coder,mistral")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  const dbPathRaw = (process.env.DATABASE_PATH || "./data/aether.db").trim();
  const databasePath = path.isAbsolute(dbPathRaw)
    ? dbPathRaw
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), dbPathRaw);

  const defaultProviderEnv = process.env.DEFAULT_AI_PROVIDER?.trim() as AIProviderId | undefined;
  const defaultModelEnv = process.env.DEFAULT_AI_MODEL?.trim() || undefined;

  return {
    geminiApiKey,
    openaiApiKey,
    openaiBaseUrl,
    anthropicApiKey,
    ollamaBaseUrl,
    ollamaModels,
    defaultProviderEnv,
    defaultModelEnv,
    supabaseUrl,
    supabaseServiceKey,
    useSupabase: Boolean(supabaseUrl && supabaseServiceKey),
    databasePath,
    sessionSecret: getSessionSecret(),
    maxUploadBytes: parsePositiveInt(process.env.MAX_UPLOAD_MB, 10) * 1024 * 1024,
    chatRateLimitPerMin: parsePositiveInt(process.env.CHAT_RATE_LIMIT_PER_MIN, 30),
    aiRequestTimeoutMs: parsePositiveInt(process.env.AI_REQUEST_TIMEOUT_MS, 120_000),
    isProduction: process.env.NODE_ENV === "production",
  };
}
