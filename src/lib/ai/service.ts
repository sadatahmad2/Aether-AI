import { GoogleGenAI, type Interactions } from "@google/genai";
import { getServerEnv } from "@/lib/env";
import type { AIProviderId } from "@/types/chat";
import { AnthropicProviderAdapter } from "./adapters/anthropic";
import { GeminiProviderAdapter } from "./adapters/gemini";
import { OpenAICompatibleAdapter } from "./adapters/openai-compatible";
import {
  AIProviderError,
  type AIChatRequest,
  type AIProviderAdapter,
  type AIStreamChunk,
} from "./types";

const adapters: Record<AIProviderId, AIProviderAdapter> = {
  gemini: new GeminiProviderAdapter(),
  openai: new OpenAICompatibleAdapter("openai"),
  anthropic: new AnthropicProviderAdapter(),
  ollama: new OpenAICompatibleAdapter("ollama"),
};

export function getProviderAdapter(provider: AIProviderId): AIProviderAdapter {
  const adapter = adapters[provider];
  if (!adapter) {
    throw new AIProviderError(`Unsupported AI provider "${provider}".`, {
      statusCode: 400,
      code: "UNSUPPORTED_PROVIDER",
    });
  }
  return adapter;
}

export function streamAIResponse(request: AIChatRequest): AsyncGenerator<AIStreamChunk> {
  const adapter = getProviderAdapter(request.provider);
  return adapter.streamChat(request);
}

export async function transcribeAudioWithGemini(params: {
  base64Audio: string;
  mimeType: string;
  languageCode?: string;
}): Promise<string> {
  const { geminiApiKey, aiRequestTimeoutMs } = getServerEnv();
  if (!geminiApiKey) {
    throw new AIProviderError(
      "Server-side audio transcription requires GEMINI_API_KEY in .env.local. Live browser speech recognition can still be used in supported browsers.",
      {
        statusCode: 503,
        code: "MISSING_API_KEY",
        missingEnvVar: "GEMINI_API_KEY",
      },
    );
  }

  const ai = new GoogleGenAI({ apiKey: geminiApiKey, apiVersion: "v1beta" });
  const normalizedMime = (params.mimeType.split(";")[0] || "audio/webm").trim();

  const response = await ai.interactions.create(
    {
      model: "gemini-3.5-transcribe",
      input: [
        {
          type: "audio",
          data: params.base64Audio,
          mime_type: normalizedMime as Interactions.AudioContent["mime_type"],
        },
      ],
      generation_config: {
        transcription_config: {
          language_codes: params.languageCode ? [params.languageCode] : [],
        },
      },
      store: false,
    },
    { timeout_ms: aiRequestTimeoutMs },
  );

  return (response.output_text || "").trim();
}
