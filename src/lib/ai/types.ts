import type {
  AIProviderId,
  AttachmentRecord,
  ThinkingLevelOption,
  TokenUsage,
} from "@/types/chat";

export interface AIChatTurn {
  role: "user" | "assistant" | "system";
  content: string;
  thinkingSummary?: string | null;
  thoughtSignature?: string | null;
  attachments?: AttachmentRecord[];
}

export interface AIChatRequest {
  provider: AIProviderId;
  model: string;
  messages: AIChatTurn[];
  systemPrompt?: string | null;
  temperature?: number;
  thinkingLevel?: ThinkingLevelOption;
  maxOutputTokens?: number;
  signal: AbortSignal;
  timeoutMs: number;
}

export type AIStreamChunk =
  | { type: "thought"; text: string }
  | { type: "thought_signature"; signature: string }
  | { type: "delta"; text: string }
  | { type: "complete"; interactionId?: string; usage?: TokenUsage };

export interface AIProviderAdapter {
  readonly id: AIProviderId;
  isConfigured(): boolean;
  getMissingEnvVar(): string;
  streamChat(request: AIChatRequest): AsyncGenerator<AIStreamChunk>;
}

export class AIProviderError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly missingEnvVar?: string;

  constructor(
    message: string,
    options: {
      statusCode?: number;
      code?: string;
      missingEnvVar?: string;
      cause?: unknown;
    } = {},
  ) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = "AIProviderError";
    this.statusCode = options.statusCode ?? 502;
    this.code = options.code ?? "PROVIDER_ERROR";
    this.missingEnvVar = options.missingEnvVar;
  }
}

export const BASE_SYSTEM_INSTRUCTION = `You are Aether, an intelligent, accurate, and thoughtful AI assistant.
- Understand and reply fluently in the user's language (English, Hindi, Hinglish, or any other language they use). Match their script and register naturally when writing in Hinglish or Hindi.
- Explain complex concepts clearly with well-structured Markdown, tables, lists, and syntax-highlighted code blocks when helpful.
- For mathematics and formulas, format equations cleanly using standard LaTeX delimiters ($...$ inline and $$...$$ display).
- When the user attaches documents, PDFs, CSVs, or images, analyze their actual contents carefully and cite specific sections or data points rather than guessing.
- Be honest about uncertainty and never fabricate citations, API behavior, or file contents.`;
