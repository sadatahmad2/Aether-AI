import type {
  AIProviderId,
  AttachmentRecord,
  AttachmentSummary,
  ChatMessage,
  ConversationDetail,
  ConversationSummary,
  MessageStatus,
  TokenUsage,
  UserPreferences,
  UserProfile,
} from "@/types/chat";

export interface UserWithAuth extends UserProfile {
  passwordHash: string | null;
}

export interface CreateConversationInput {
  id?: string;
  userId: string;
  title?: string;
  provider: AIProviderId;
  model: string;
  systemPrompt?: string | null;
}

export interface UpdateConversationInput {
  title?: string;
  provider?: AIProviderId;
  model?: string;
  systemPrompt?: string | null;
  isPinned?: boolean;
  isArchived?: boolean;
}

export interface CreateMessageInput {
  id?: string;
  conversationId: string;
  userId: string;
  role: "user" | "assistant" | "system";
  content: string;
  thinkingSummary?: string | null;
  thoughtSignature?: string | null;
  interactionId?: string | null;
  provider?: AIProviderId | null;
  model?: string | null;
  status?: MessageStatus;
  errorMessage?: string | null;
  tokenUsage?: TokenUsage | null;
  attachmentIds?: string[];
}

export interface UpdateMessageInput {
  content?: string;
  thinkingSummary?: string | null;
  thoughtSignature?: string | null;
  interactionId?: string | null;
  status?: MessageStatus;
  errorMessage?: string | null;
  tokenUsage?: TokenUsage | null;
}

export interface CreateAttachmentInput {
  id?: string;
  userId: string;
  conversationId?: string | null;
  messageId?: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  extractedText: string | null;
  inlineBase64: string | null;
  status?: "ready" | "error";
  errorMessage?: string | null;
}

export interface DbRepository {
  readonly backendName: "sqlite" | "supabase";

  // Users
  createGuestUser(displayName?: string): Promise<UserProfile>;
  createRegisteredUser(params: {
    email: string;
    passwordHash: string;
    displayName: string;
    migrateFromGuestUserId?: string;
  }): Promise<UserWithAuth>;
  getUserById(userId: string): Promise<UserProfile | null>;
  getUserWithAuthByEmail(email: string): Promise<UserWithAuth | null>;
  updateUserProfile(
    userId: string,
    updates: {
      displayName?: string;
      avatarColor?: string;
      preferences?: Partial<UserPreferences>;
    },
  ): Promise<UserProfile | null>;

  // Conversations
  listConversations(
    userId: string,
    options?: {
      search?: string;
      includeArchived?: boolean;
      onlyArchived?: boolean;
    },
  ): Promise<ConversationSummary[]>;
  getConversation(userId: string, conversationId: string): Promise<ConversationDetail | null>;
  createConversation(input: CreateConversationInput): Promise<ConversationSummary>;
  updateConversation(
    userId: string,
    conversationId: string,
    input: UpdateConversationInput,
  ): Promise<ConversationSummary | null>;
  deleteConversation(userId: string, conversationId: string): Promise<boolean>;
  deleteAllConversations(userId: string): Promise<number>;

  // Messages
  getMessage(userId: string, messageId: string): Promise<ChatMessage | null>;
  getConversationMessagesWithInlineAttachments(
    userId: string,
    conversationId: string,
  ): Promise<{ messages: ChatMessage[]; inlineAttachmentsByMessageId: Map<string, AttachmentRecord[]> }>;
  createMessage(input: CreateMessageInput): Promise<ChatMessage>;
  updateMessage(userId: string, messageId: string, input: UpdateMessageInput): Promise<ChatMessage | null>;
  deleteMessagesFrom(userId: string, conversationId: string, fromMessageId: string): Promise<number>;
  deleteMessagesAfter(userId: string, conversationId: string, afterMessageId: string): Promise<number>;

  // Attachments
  createAttachment(input: CreateAttachmentInput): Promise<AttachmentSummary>;
  getAttachmentsByIds(userId: string, attachmentIds: string[]): Promise<AttachmentRecord[]>;
  linkAttachmentsToMessage(
    userId: string,
    attachmentIds: string[],
    conversationId: string,
    messageId: string,
  ): Promise<void>;
}
