import { getServerEnv } from "@/lib/env";
import type { AIProviderId, ModelDefinition, ProviderStatus } from "@/types/chat";

export const GEMINI_MODELS: ModelDefinition[] = [
  {
    id: "gemini-3.5-flash-lite",
    provider: "gemini",
    name: "Gemini 3.5 Flash-Lite",
    tagline: "Ultra-fast & high-availability default",
    description:
      "Fastest, lowest-latency Gemini model with 1M context, vision, PDF understanding, and generous quota for everyday chat, coding, and Hinglish.",
    contextWindow: "1M tokens",
    supportsStreaming: true,
    supportsVision: true,
    supportsDocuments: true,
    supportsThinking: false,
    badge: "Default",
  },
  {
    id: "gemini-4-hydrogen",
    provider: "gemini",
    name: "Gemini 4 Hydrogen",
    tagline: "Balanced frontier intelligence",
    description:
      "Versatile Gemini 4 frontier model with 1M context, native multimodal PDF & image understanding, and adaptive thinking.",
    contextWindow: "1M tokens",
    supportsStreaming: true,
    supportsVision: true,
    supportsDocuments: true,
    supportsThinking: true,
    badge: "Thinking",
  },
  {
    id: "gemini-4-neon",
    provider: "gemini",
    name: "Gemini 4 Neon",
    tagline: "High-speed frontier tasks",
    description:
      "Frontier-grade reasoning and synthesis with rapid end-to-end streaming speed.",
    contextWindow: "1M tokens",
    supportsStreaming: true,
    supportsVision: true,
    supportsDocuments: true,
    supportsThinking: true,
  },
  {
    id: "gemini-4-carbon",
    provider: "gemini",
    name: "Gemini 4 Carbon",
    tagline: "Deepest frontier reasoning",
    description:
      "Maximum reasoning depth for complex architecture, mathematical proofs, multi-document analysis, and hard debugging.",
    contextWindow: "1M tokens",
    supportsStreaming: true,
    supportsVision: true,
    supportsDocuments: true,
    supportsThinking: true,
    badge: "Deep Reasoning",
  },
];

export const OPENAI_MODELS: ModelDefinition[] = [
  {
    id: "gpt-4.1",
    provider: "openai",
    name: "GPT-4.1",
    tagline: "OpenAI flagship versatile model",
    description:
      "Strong coding, instruction following, and structured output via OpenAI-compatible Chat Completions.",
    contextWindow: "1M tokens",
    supportsStreaming: true,
    supportsVision: true,
    supportsDocuments: false,
    supportsThinking: false,
  },
  {
    id: "gpt-4o-mini",
    provider: "openai",
    name: "GPT-4o Mini",
    tagline: "Fast OpenAI model",
    description: "Low-latency general assistant model for everyday tasks.",
    contextWindow: "128K tokens",
    supportsStreaming: true,
    supportsVision: true,
    supportsDocuments: false,
    supportsThinking: false,
  },
];

export const ANTHROPIC_MODELS: ModelDefinition[] = [
  {
    id: "claude-sonnet-4-5",
    provider: "anthropic",
    name: "Claude Sonnet 4.5",
    tagline: "Nuanced writing & engineering",
    description:
      "Strong coding, long-form writing, and analytical reasoning via Anthropic Messages API.",
    contextWindow: "200K tokens",
    supportsStreaming: true,
    supportsVision: true,
    supportsDocuments: true,
    supportsThinking: false,
  },
  {
    id: "claude-haiku-4-5",
    provider: "anthropic",
    name: "Claude Haiku 4.5",
    tagline: "Rapid lightweight Claude",
    description: "Fast responses for everyday chat and quick code assistance.",
    contextWindow: "200K tokens",
    supportsStreaming: true,
    supportsVision: true,
    supportsDocuments: true,
    supportsThinking: false,
  },
];

export function getOllamaModels(): ModelDefinition[] {
  const { ollamaModels } = getServerEnv();
  return ollamaModels.map((id) => ({
    id,
    provider: "ollama",
    name: `Ollama · ${id}`,
    tagline: "Local open-weights model",
    description:
      "Runs completely locally on your hardware via Ollama without sending prompts to external cloud APIs.",
    contextWindow: "Model-dependent",
    supportsStreaming: true,
    supportsVision: false,
    supportsDocuments: false,
    supportsThinking: false,
    badge: "Local",
  }));
}

export function getProviderStatuses(): ProviderStatus[] {
  const env = getServerEnv();
  return [
    {
      id: "gemini",
      name: "Google Gemini",
      configured: Boolean(env.geminiApiKey),
      envVarHint: "GEMINI_API_KEY",
      setupUrl: "https://aistudio.google.com/apikey",
      description:
        "Primary AI engine using the @google/genai Interactions API with 1M context, native PDF/image vision, and thinking summaries.",
      models: GEMINI_MODELS,
    },
    {
      id: "openai",
      name: "OpenAI / Compatible",
      configured: Boolean(env.openaiApiKey),
      envVarHint: "OPENAI_API_KEY",
      setupUrl: "https://platform.openai.com/api-keys",
      description:
        "Works with OpenAI, OpenRouter, Groq, or any OpenAI-compatible endpoint via OPENAI_BASE_URL.",
      models: OPENAI_MODELS,
    },
    {
      id: "anthropic",
      name: "Anthropic Claude",
      configured: Boolean(env.anthropicApiKey),
      envVarHint: "ANTHROPIC_API_KEY",
      setupUrl: "https://console.anthropic.com/",
      description: "Anthropic Messages API adapter with streaming and document support.",
      models: ANTHROPIC_MODELS,
    },
    {
      id: "ollama",
      name: "Ollama (Local)",
      configured: Boolean(env.ollamaBaseUrl),
      envVarHint: "OLLAMA_BASE_URL",
      setupUrl: "https://ollama.com/",
      description:
        "Connect to a locally running Ollama server (e.g. http://localhost:11434/v1) with zero cloud API keys.",
      models: getOllamaModels(),
    },
  ];
}

export function getAllModels(): ModelDefinition[] {
  return getProviderStatuses().flatMap((p) => p.models);
}

export function findModelDefinition(
  provider: AIProviderId,
  modelId: string,
): ModelDefinition | undefined {
  return getAllModels().find(
    (m) => m.provider === provider && m.id === modelId,
  );
}

export function resolveDefaultSelection(): {
  provider: AIProviderId;
  model: string;
  hasAnyConfiguredProvider: boolean;
} {
  const env = getServerEnv();
  const statuses = getProviderStatuses();

  if (env.defaultProviderEnv) {
    const requested = statuses.find((s) => s.id === env.defaultProviderEnv);
    if (requested) {
      const model =
        env.defaultModelEnv || requested.models[0]?.id || "gemini-3.5-flash-lite";
      return {
        provider: requested.id,
        model,
        hasAnyConfiguredProvider: statuses.some((s) => s.configured),
      };
    }
  }

  const firstConfigured = statuses.find((s) => s.configured);
  if (firstConfigured) {
    return {
      provider: firstConfigured.id,
      model: env.defaultModelEnv || firstConfigured.models[0].id,
      hasAnyConfiguredProvider: true,
    };
  }

  return {
    provider: "gemini",
    model: "gemini-3.5-flash-lite",
    hasAnyConfiguredProvider: false,
  };
}
