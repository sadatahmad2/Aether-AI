import crypto from "node:crypto";
import { getServerEnv } from "@/lib/env";
import {
  DEFAULT_USER_PREFERENCES,
  type AIProviderId,
  type AttachmentRecord,
  type AttachmentSummary,
  type ChatMessage,
  type ConversationDetail,
  type ConversationSummary,
  type MessageStatus,
  type TokenUsage,
  type UserPreferences,
  type UserProfile,
} from "@/types/chat";
import type {
  CreateAttachmentInput,
  CreateConversationInput,
  CreateMessageInput,
  DbRepository,
  UpdateConversationInput,
  UpdateMessageInput,
  UserWithAuth,
} from "./types";

const AVATAR_PALETTE = [
  "#38bdf8",
  "#818cf8",
  "#34d399",
  "#f472b6",
  "#fbbf24",
  "#a78bfa",
];

function toSummary(record: AttachmentRecord): AttachmentSummary {
  const { inlineBase64: _ignored, ...rest } = record;
  return rest;
}

function mapUser(row: Record<string, unknown>): UserWithAuth {
  const prefs =
    row.preferences && typeof row.preferences === "object"
      ? (row.preferences as Partial<UserPreferences>)
      : {};
  return {
    id: String(row.id),
    email: row.email ? String(row.email) : null,
    passwordHash: row.password_hash ? String(row.password_hash) : null,
    displayName: String(row.display_name || "Explorer"),
    avatarColor: String(row.avatar_color || "#38bdf8"),
    isGuest: Boolean(row.is_guest),
    preferences: { ...DEFAULT_USER_PREFERENCES, ...prefs },
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapAttachment(row: Record<string, unknown>): AttachmentRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    conversationId: row.conversation_id ? String(row.conversation_id) : null,
    messageId: row.message_id ? String(row.message_id) : null,
    fileName: String(row.file_name),
    mimeType: String(row.mime_type),
    sizeBytes: Number(row.size_bytes),
    extractedText: row.extracted_text ? String(row.extracted_text) : null,
    inlineBase64: row.inline_base64 ? String(row.inline_base64) : null,
    status: (row.status as "ready" | "error") ?? "ready",
    errorMessage: row.error_message ? String(row.error_message) : null,
    createdAt: String(row.created_at),
  };
}

function mapMessage(
  row: Record<string, unknown>,
  attachments: AttachmentSummary[],
): ChatMessage {
  return {
    id: String(row.id),
    conversationId: String(row.conversation_id),
    userId: String(row.user_id),
    role: row.role as "user" | "assistant" | "system",
    content: String(row.content),
    thinkingSummary: row.thinking_summary ? String(row.thinking_summary) : null,
    thoughtSignature: row.thought_signature ? String(row.thought_signature) : null,
    interactionId: row.interaction_id ? String(row.interaction_id) : null,
    provider: row.provider ? (String(row.provider) as AIProviderId) : null,
    model: row.model ? String(row.model) : null,
    status: (row.status as MessageStatus) || "completed",
    errorMessage: row.error_message ? String(row.error_message) : null,
    tokenUsage:
      row.token_usage && typeof row.token_usage === "object"
        ? (row.token_usage as TokenUsage)
        : null,
    attachments,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export class SupabaseRepository implements DbRepository {
  readonly backendName = "supabase" as const;
  private baseUrl: string;
  private serviceKey: string;

  constructor() {
    const env = getServerEnv();
    if (!env.supabaseUrl || !env.supabaseServiceKey) {
      throw new Error("SUPABASE_NOT_CONFIGURED");
    }
    this.baseUrl = `${env.supabaseUrl}/rest/v1`;
    this.serviceKey = env.supabaseServiceKey;
  }

  private async request<T>(
    endpoint: string,
    init: RequestInit & { prefer?: string } = {},
  ): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("apikey", this.serviceKey);
    headers.set("Authorization", `Bearer ${this.serviceKey}`);
    headers.set("Content-Type", "application/json");
    if (init.prefer) {
      headers.set("Prefer", init.prefer);
    }

    const res = await fetch(`${this.baseUrl}/${endpoint}`, {
      ...init,
      headers,
      cache: "no-store",
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Supabase REST error (${res.status}): ${text}`);
    }

    if (res.status === 204) {
      return undefined as T;
    }

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return undefined as T;
    }

    return (await res.json()) as T;
  }

  async createGuestUser(displayName = "Explorer"): Promise<UserProfile> {
    const id = `usr_${crypto.randomUUID()}`;
    const avatarColor = AVATAR_PALETTE[Math.floor(Math.random() * AVATAR_PALETTE.length)];
    const rows = await this.request<Array<Record<string, unknown>>>("users", {
      method: "POST",
      prefer: "return=representation",
      body: JSON.stringify({
        id,
        display_name: displayName,
        avatar_color: avatarColor,
        is_guest: true,
        preferences: DEFAULT_USER_PREFERENCES,
      }),
    });
    const { passwordHash: _ignored, ...profile } = mapUser(rows[0]);
    return profile;
  }

  async createRegisteredUser(params: {
    email: string;
    passwordHash: string;
    displayName: string;
    migrateFromGuestUserId?: string;
  }): Promise<UserWithAuth> {
    const email = params.email.trim().toLowerCase();
    const existing = await this.getUserWithAuthByEmail(email);
    if (existing) {
      throw new Error("EMAIL_ALREADY_EXISTS");
    }

    if (params.migrateFromGuestUserId) {
      const rows = await this.request<Array<Record<string, unknown>>>(
        `users?id=eq.${encodeURIComponent(params.migrateFromGuestUserId)}&is_guest=eq.true`,
        {
          method: "PATCH",
          prefer: "return=representation",
          body: JSON.stringify({
            email,
            password_hash: params.passwordHash,
            display_name: params.displayName.trim(),
            is_guest: false,
            updated_at: new Date().toISOString(),
          }),
        },
      );
      if (rows.length > 0) {
        return mapUser(rows[0]);
      }
    }

    const id = `usr_${crypto.randomUUID()}`;
    const avatarColor = AVATAR_PALETTE[Math.floor(Math.random() * AVATAR_PALETTE.length)];
    const rows = await this.request<Array<Record<string, unknown>>>("users", {
      method: "POST",
      prefer: "return=representation",
      body: JSON.stringify({
        id,
        email,
        password_hash: params.passwordHash,
        display_name: params.displayName.trim(),
        avatar_color: avatarColor,
        is_guest: false,
        preferences: DEFAULT_USER_PREFERENCES,
      }),
    });
    return mapUser(rows[0]);
  }

  async getUserById(userId: string): Promise<UserProfile | null> {
    const rows = await this.request<Array<Record<string, unknown>>>(
      `users?id=eq.${encodeURIComponent(userId)}&limit=1`,
    );
    if (!rows[0]) return null;
    const { passwordHash: _ignored, ...profile } = mapUser(rows[0]);
    return profile;
  }

  async getUserWithAuthByEmail(email: string): Promise<UserWithAuth | null> {
    const rows = await this.request<Array<Record<string, unknown>>>(
      `users?email=eq.${encodeURIComponent(email.trim().toLowerCase())}&limit=1`,
    );
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async updateUserProfile(
    userId: string,
    updates: {
      displayName?: string;
      avatarColor?: string;
      preferences?: Partial<UserPreferences>;
    },
  ): Promise<UserProfile | null> {
    const current = await this.getUserById(userId);
    if (!current) return null;

    const rows = await this.request<Array<Record<string, unknown>>>(
      `users?id=eq.${encodeURIComponent(userId)}`,
      {
        method: "PATCH",
        prefer: "return=representation",
        body: JSON.stringify({
          display_name:
            updates.displayName !== undefined
              ? updates.displayName.trim() || current.displayName
              : current.displayName,
          avatar_color: updates.avatarColor ?? current.avatarColor,
          preferences: { ...current.preferences, ...(updates.preferences ?? {}) },
          updated_at: new Date().toISOString(),
        }),
      },
    );
    if (!rows[0]) return null;
    const { passwordHash: _ignored, ...profile } = mapUser(rows[0]);
    return profile;
  }

  async listConversations(
    userId: string,
    options?: {
      search?: string;
      includeArchived?: boolean;
      onlyArchived?: boolean;
    },
  ): Promise<ConversationSummary[]> {
    const filters = [`user_id=eq.${encodeURIComponent(userId)}`];
    if (options?.onlyArchived) {
      filters.push("is_archived=eq.true");
    } else if (!options?.includeArchived) {
      filters.push("is_archived=eq.false");
    }
    const rows = await this.request<Array<Record<string, unknown>>>(
      `conversations?${filters.join("&")}&order=is_pinned.desc,updated_at.desc`,
    );

    const search = options?.search?.trim().toLowerCase();
    const msgRows = await this.request<Array<Record<string, unknown>>>(
      `messages?user_id=eq.${encodeURIComponent(userId)}&select=conversation_id,content,created_at&order=created_at.desc`,
    );

    const countByConv = new Map<string, number>();
    const previewByConv = new Map<string, string>();
    const matchedByMessage = new Set<string>();

    for (const m of msgRows) {
      const cid = String(m.conversation_id);
      countByConv.set(cid, (countByConv.get(cid) ?? 0) + 1);
      if (!previewByConv.has(cid)) {
        previewByConv.set(cid, String(m.content || "").slice(0, 140));
      }
      if (search && String(m.content || "").toLowerCase().includes(search)) {
        matchedByMessage.add(cid);
      }
    }

    return rows
      .filter((row) => {
        if (!search) return true;
        const id = String(row.id);
        return (
          String(row.title || "").toLowerCase().includes(search) ||
          matchedByMessage.has(id)
        );
      })
      .map((row) => ({
        id: String(row.id),
        userId: String(row.user_id),
        title: String(row.title),
        provider: (row.provider as AIProviderId) || "gemini",
        model: String(row.model || "gemini-4-hydrogen"),
        systemPrompt: row.system_prompt ? String(row.system_prompt) : null,
        isPinned: Boolean(row.is_pinned),
        isArchived: Boolean(row.is_archived),
        messageCount: countByConv.get(String(row.id)) ?? 0,
        lastMessagePreview: previewByConv.get(String(row.id)) ?? null,
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
      }));
  }

  async getConversation(userId: string, conversationId: string): Promise<ConversationDetail | null> {
    const convRows = await this.request<Array<Record<string, unknown>>>(
      `conversations?id=eq.${encodeURIComponent(conversationId)}&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
    );
    const conv = convRows[0];
    if (!conv) return null;

    const { messages } = await this.getConversationMessagesWithInlineAttachments(
      userId,
      conversationId,
    );
    const last = messages.at(-1);

    return {
      id: String(conv.id),
      userId: String(conv.user_id),
      title: String(conv.title),
      provider: (conv.provider as AIProviderId) || "gemini",
      model: String(conv.model || "gemini-4-hydrogen"),
      systemPrompt: conv.system_prompt ? String(conv.system_prompt) : null,
      isPinned: Boolean(conv.is_pinned),
      isArchived: Boolean(conv.is_archived),
      messageCount: messages.length,
      lastMessagePreview: last ? last.content.slice(0, 140) : null,
      createdAt: String(conv.created_at),
      updatedAt: String(conv.updated_at),
      messages,
    };
  }

  async createConversation(input: CreateConversationInput): Promise<ConversationSummary> {
    const id = input.id || `conv_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const rows = await this.request<Array<Record<string, unknown>>>("conversations", {
      method: "POST",
      prefer: "return=representation",
      body: JSON.stringify({
        id,
        user_id: input.userId,
        title: (input.title || "New Chat").trim().slice(0, 140) || "New Chat",
        provider: input.provider,
        model: input.model,
        system_prompt: input.systemPrompt ?? null,
        is_pinned: false,
        is_archived: false,
        created_at: now,
        updated_at: now,
      }),
    });
    const row = rows[0];
    return {
      id: String(row.id),
      userId: String(row.user_id),
      title: String(row.title),
      provider: (row.provider as AIProviderId) || "gemini",
      model: String(row.model),
      systemPrompt: row.system_prompt ? String(row.system_prompt) : null,
      isPinned: Boolean(row.is_pinned),
      isArchived: Boolean(row.is_archived),
      messageCount: 0,
      lastMessagePreview: null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  async updateConversation(
    userId: string,
    conversationId: string,
    input: UpdateConversationInput,
  ): Promise<ConversationSummary | null> {
    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (input.title !== undefined) patch.title = input.title.trim().slice(0, 140);
    if (input.provider !== undefined) patch.provider = input.provider;
    if (input.model !== undefined) patch.model = input.model;
    if (input.systemPrompt !== undefined) patch.system_prompt = input.systemPrompt;
    if (input.isPinned !== undefined) patch.is_pinned = input.isPinned;
    if (input.isArchived !== undefined) patch.is_archived = input.isArchived;

    const rows = await this.request<Array<Record<string, unknown>>>(
      `conversations?id=eq.${encodeURIComponent(conversationId)}&user_id=eq.${encodeURIComponent(userId)}`,
      {
        method: "PATCH",
        prefer: "return=representation",
        body: JSON.stringify(patch),
      },
    );
    if (!rows[0]) return null;
    const detail = await this.getConversation(userId, conversationId);
    if (!detail) return null;
    const { messages: _ignored, ...summary } = detail;
    return summary;
  }

  async deleteConversation(userId: string, conversationId: string): Promise<boolean> {
    const rows = await this.request<Array<Record<string, unknown>>>(
      `conversations?id=eq.${encodeURIComponent(conversationId)}&user_id=eq.${encodeURIComponent(userId)}`,
      {
        method: "DELETE",
        prefer: "return=representation",
      },
    );
    return Array.isArray(rows) && rows.length > 0;
  }

  async deleteAllConversations(userId: string): Promise<number> {
    const rows = await this.request<Array<Record<string, unknown>>>(
      `conversations?user_id=eq.${encodeURIComponent(userId)}`,
      {
        method: "DELETE",
        prefer: "return=representation",
      },
    );
    return Array.isArray(rows) ? rows.length : 0;
  }

  async getMessage(userId: string, messageId: string): Promise<ChatMessage | null> {
    const rows = await this.request<Array<Record<string, unknown>>>(
      `messages?id=eq.${encodeURIComponent(messageId)}&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
    );
    if (!rows[0]) return null;

    const attRows = await this.request<Array<Record<string, unknown>>>(
      `attachments?message_id=eq.${encodeURIComponent(messageId)}&user_id=eq.${encodeURIComponent(userId)}&select=id,user_id,conversation_id,message_id,file_name,mime_type,size_bytes,extracted_text,status,error_message,created_at&order=created_at.asc`,
    );

    return mapMessage(
      rows[0],
      attRows.map((a) => toSummary(mapAttachment({ ...a, inline_base64: null }))),
    );
  }

  async getConversationMessagesWithInlineAttachments(
    userId: string,
    conversationId: string,
  ): Promise<{
    messages: ChatMessage[];
    inlineAttachmentsByMessageId: Map<string, AttachmentRecord[]>;
  }> {
    const msgRows = await this.request<Array<Record<string, unknown>>>(
      `messages?conversation_id=eq.${encodeURIComponent(conversationId)}&user_id=eq.${encodeURIComponent(userId)}&order=created_at.asc`,
    );
    const attRows = await this.request<Array<Record<string, unknown>>>(
      `attachments?conversation_id=eq.${encodeURIComponent(conversationId)}&user_id=eq.${encodeURIComponent(userId)}&order=created_at.asc`,
    );

    const inlineAttachmentsByMessageId = new Map<string, AttachmentRecord[]>();
    const summariesByMessageId = new Map<string, AttachmentSummary[]>();

    for (const row of attRows) {
      const record = mapAttachment(row);
      if (!record.messageId) continue;
      const list = inlineAttachmentsByMessageId.get(record.messageId) ?? [];
      list.push(record);
      inlineAttachmentsByMessageId.set(record.messageId, list);

      const sList = summariesByMessageId.get(record.messageId) ?? [];
      sList.push(toSummary(record));
      summariesByMessageId.set(record.messageId, sList);
    }

    const messages = msgRows.map((row) =>
      mapMessage(row, summariesByMessageId.get(String(row.id)) ?? []),
    );

    return { messages, inlineAttachmentsByMessageId };
  }

  async createMessage(input: CreateMessageInput): Promise<ChatMessage> {
    const id = input.id || `msg_${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    await this.request("messages", {
      method: "POST",
      prefer: "return=representation",
      body: JSON.stringify({
        id,
        conversation_id: input.conversationId,
        user_id: input.userId,
        role: input.role,
        content: input.content,
        thinking_summary: input.thinkingSummary ?? null,
        thought_signature: input.thoughtSignature ?? null,
        interaction_id: input.interactionId ?? null,
        provider: input.provider ?? null,
        model: input.model ?? null,
        status: input.status ?? "completed",
        error_message: input.errorMessage ?? null,
        token_usage: input.tokenUsage ?? null,
        created_at: now,
        updated_at: now,
      }),
    });

    await this.request(
      `conversations?id=eq.${encodeURIComponent(input.conversationId)}&user_id=eq.${encodeURIComponent(input.userId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ updated_at: now }),
      },
    );

    if (input.attachmentIds?.length) {
      await this.linkAttachmentsToMessage(
        input.userId,
        input.attachmentIds,
        input.conversationId,
        id,
      );
    }

    const created = await this.getMessage(input.userId, id);
    if (!created) throw new Error("FAILED_TO_CREATE_MESSAGE");
    return created;
  }

  async updateMessage(
    userId: string,
    messageId: string,
    input: UpdateMessageInput,
  ): Promise<ChatMessage | null> {
    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (input.content !== undefined) patch.content = input.content;
    if (input.thinkingSummary !== undefined) patch.thinking_summary = input.thinkingSummary;
    if (input.thoughtSignature !== undefined) patch.thought_signature = input.thoughtSignature;
    if (input.interactionId !== undefined) patch.interaction_id = input.interactionId;
    if (input.status !== undefined) patch.status = input.status;
    if (input.errorMessage !== undefined) patch.error_message = input.errorMessage;
    if (input.tokenUsage !== undefined) patch.token_usage = input.tokenUsage;

    const rows = await this.request<Array<Record<string, unknown>>>(
      `messages?id=eq.${encodeURIComponent(messageId)}&user_id=eq.${encodeURIComponent(userId)}`,
      {
        method: "PATCH",
        prefer: "return=representation",
        body: JSON.stringify(patch),
      },
    );
    if (!rows[0]) return null;
    await this.request(
      `conversations?id=eq.${encodeURIComponent(String(rows[0].conversation_id))}&user_id=eq.${encodeURIComponent(userId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ updated_at: patch.updated_at }),
      },
    );
    return this.getMessage(userId, messageId);
  }

  async deleteMessagesFrom(
    userId: string,
    conversationId: string,
    fromMessageId: string,
  ): Promise<number> {
    const targetRows = await this.request<Array<Record<string, unknown>>>(
      `messages?id=eq.${encodeURIComponent(fromMessageId)}&conversation_id=eq.${encodeURIComponent(conversationId)}&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
    );
    if (!targetRows[0]) return 0;
    const createdAt = String(targetRows[0].created_at);

    const deleted = await this.request<Array<Record<string, unknown>>>(
      `messages?conversation_id=eq.${encodeURIComponent(conversationId)}&user_id=eq.${encodeURIComponent(userId)}&created_at=gte.${encodeURIComponent(createdAt)}`,
      {
        method: "DELETE",
        prefer: "return=representation",
      },
    );
    return Array.isArray(deleted) ? deleted.length : 0;
  }

  async deleteMessagesAfter(
    userId: string,
    conversationId: string,
    afterMessageId: string,
  ): Promise<number> {
    const targetRows = await this.request<Array<Record<string, unknown>>>(
      `messages?id=eq.${encodeURIComponent(afterMessageId)}&conversation_id=eq.${encodeURIComponent(conversationId)}&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
    );
    if (!targetRows[0]) return 0;
    const createdAt = String(targetRows[0].created_at);

    const deleted = await this.request<Array<Record<string, unknown>>>(
      `messages?conversation_id=eq.${encodeURIComponent(conversationId)}&user_id=eq.${encodeURIComponent(userId)}&created_at=gt.${encodeURIComponent(createdAt)}`,
      {
        method: "DELETE",
        prefer: "return=representation",
      },
    );
    return Array.isArray(deleted) ? deleted.length : 0;
  }

  async createAttachment(input: CreateAttachmentInput): Promise<AttachmentSummary> {
    const id = input.id || `att_${crypto.randomUUID()}`;
    const rows = await this.request<Array<Record<string, unknown>>>("attachments", {
      method: "POST",
      prefer: "return=representation",
      body: JSON.stringify({
        id,
        user_id: input.userId,
        conversation_id: input.conversationId ?? null,
        message_id: input.messageId ?? null,
        file_name: input.fileName,
        mime_type: input.mimeType,
        size_bytes: input.sizeBytes,
        extracted_text: input.extractedText,
        inline_base64: input.inlineBase64,
        status: input.status ?? "ready",
        error_message: input.errorMessage ?? null,
      }),
    });
    return toSummary(mapAttachment(rows[0]));
  }

  async getAttachmentsByIds(userId: string, attachmentIds: string[]): Promise<AttachmentRecord[]> {
    if (attachmentIds.length === 0) return [];
    const encodedIds = attachmentIds.map((id) => `"${id.replace(/"/g, "")}"`).join(",");
    const rows = await this.request<Array<Record<string, unknown>>>(
      `attachments?user_id=eq.${encodeURIComponent(userId)}&id=in.(${encodedIds})&order=created_at.asc`,
    );
    return rows.map(mapAttachment);
  }

  async linkAttachmentsToMessage(
    userId: string,
    attachmentIds: string[],
    conversationId: string,
    messageId: string,
  ): Promise<void> {
    if (attachmentIds.length === 0) return;
    const encodedIds = attachmentIds.map((id) => `"${id.replace(/"/g, "")}"`).join(",");
    await this.request(
      `attachments?user_id=eq.${encodeURIComponent(userId)}&id=in.(${encodedIds})`,
      {
        method: "PATCH",
        body: JSON.stringify({
          conversation_id: conversationId,
          message_id: messageId,
        }),
      },
    );
  }
}
