export type AIProviderId = "gemini" | "openai" | "anthropic" | "ollama";

export type ThinkingLevelOption = "off" | "low" | "medium" | "high";

export interface ModelDefinition {
  id: string;
  provider: AIProviderId;
  name: string;
  tagline: string;
  description: string;
  contextWindow: string;
  supportsStreaming: boolean;
  supportsVision: boolean;
  supportsDocuments: boolean;
  supportsThinking: boolean;
  badge?: string;
}

export interface ProviderStatus {
  id: AIProviderId;
  name: string;
  configured: boolean;
  envVarHint: string;
  setupUrl: string;
  description: string;
  models: ModelDefinition[];
}

export interface UserPreferences {
  defaultProvider: AIProviderId;
  defaultModel: string;
  systemPrompt: string;
  temperature: number;
  thinkingLevel: ThinkingLevelOption;
  voiceLanguage: string;
  speechRate: number;
  autoSpeak: boolean;
  sendOnEnter: boolean;
}

export interface UserProfile {
  id: string;
  email: string | null;
  displayName: string;
  avatarColor: string;
  isGuest: boolean;
  preferences: UserPreferences;
  createdAt: string;
  updatedAt: string;
}

export interface AttachmentRecord {
  id: string;
  userId: string;
  conversationId: string | null;
  messageId: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  extractedText: string | null;
  inlineBase64: string | null;
  status: "ready" | "error";
  errorMessage: string | null;
  createdAt: string;
}

export type AttachmentSummary = Omit<AttachmentRecord, "inlineBase64">;

export type MessageStatus = "streaming" | "completed" | "stopped" | "error";

export interface TokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  thoughtTokens?: number;
  totalTokens?: number;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  userId: string;
  role: "user" | "assistant" | "system";
  content: string;
  thinkingSummary: string | null;
  thoughtSignature: string | null;
  interactionId: string | null;
  provider: AIProviderId | null;
  model: string | null;
  status: MessageStatus;
  errorMessage: string | null;
  tokenUsage: TokenUsage | null;
  attachments: AttachmentSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface ConversationSummary {
  id: string;
  userId: string;
  title: string;
  provider: AIProviderId;
  model: string;
  systemPrompt: string | null;
  isPinned: boolean;
  isArchived: boolean;
  messageCount: number;
  lastMessagePreview: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ChatMessage[];
}

export type ChatStreamEvent =
  | {
      type: "meta";
      conversationId: string;
      userMessageId: string;
      assistantMessageId: string;
      title?: string;
    }
  | { type: "thought"; text: string }
  | { type: "delta"; text: string }
  | {
      type: "done";
      messageId: string;
      status: MessageStatus;
      interactionId?: string;
      usage?: TokenUsage;
      title?: string;
    }
  | {
      type: "error";
      messageId?: string;
      error: string;
      code?: string;
      missingEnvVar?: string;
    };

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  defaultProvider: "gemini",
  defaultModel: "gemini-3.5-flash-lite",
  systemPrompt: "",
  temperature: 0.7,
  thinkingLevel: "medium",
  voiceLanguage: "en-US",
  speechRate: 1.0,
  autoSpeak: false,
  sendOnEnter: true,
};
