import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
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

function nowIso(): string {
  return new Date().toISOString();
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toSummary(record: AttachmentRecord): AttachmentSummary {
  const { inlineBase64: _ignored, ...rest } = record;
  return rest;
}

function mapAttachmentRow(row: Record<string, unknown>): AttachmentRecord {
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

function mapUserRow(row: Record<string, unknown>): UserWithAuth {
  const prefs = parseJson<Partial<UserPreferences>>(
    row.preferences_json ? String(row.preferences_json) : null,
    {},
  );
  return {
    id: String(row.id),
    email: row.email ? String(row.email) : null,
    passwordHash: row.password_hash ? String(row.password_hash) : null,
    displayName: String(row.display_name || "Explorer"),
    avatarColor: String(row.avatar_color || "#38bdf8"),
    isGuest: Number(row.is_guest) === 1,
    preferences: { ...DEFAULT_USER_PREFERENCES, ...prefs },
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapConversationRow(row: Record<string, unknown>): ConversationSummary {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    title: String(row.title),
    provider: (row.provider as AIProviderId) || "gemini",
    model: String(row.model || "gemini-4-hydrogen"),
    systemPrompt: row.system_prompt ? String(row.system_prompt) : null,
    isPinned: Number(row.is_pinned) === 1,
    isArchived: Number(row.is_archived) === 1,
    messageCount: Number(row.message_count ?? 0),
    lastMessagePreview: row.last_message_preview ? String(row.last_message_preview) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapMessageRow(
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
    tokenUsage: parseJson<TokenUsage | null>(
      row.token_usage_json ? String(row.token_usage_json) : null,
      null,
    ),
    attachments,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export class SqliteRepository implements DbRepository {
  readonly backendName = "sqlite" as const;
  private db: DatabaseSync;

  constructor(databasePath = getServerEnv().databasePath) {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
    this.db = new DatabaseSync(databasePath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.db.exec("PRAGMA busy_timeout = 5000;");
    this.runMigrations();
  }

  private runMigrations() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);

    const applied = this.db
      .prepare("SELECT version FROM schema_migrations WHERE version = 1")
      .get();

    if (!applied) {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE,
          password_hash TEXT,
          display_name TEXT NOT NULL DEFAULT 'Explorer',
          avatar_color TEXT NOT NULL DEFAULT '#38bdf8',
          is_guest INTEGER NOT NULL DEFAULT 1,
          preferences_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS conversations (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          title TEXT NOT NULL DEFAULT 'New Chat',
          provider TEXT NOT NULL DEFAULT 'gemini',
          model TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
          system_prompt TEXT,
          is_pinned INTEGER NOT NULL DEFAULT 0,
          is_archived INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_conversations_user_updated
          ON conversations(user_id, is_archived, is_pinned DESC, updated_at DESC);

        CREATE TABLE IF NOT EXISTS messages (
          id TEXT PRIMARY KEY,
          conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
          content TEXT NOT NULL,
          thinking_summary TEXT,
          thought_signature TEXT,
          interaction_id TEXT,
          provider TEXT,
          model TEXT,
          status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('streaming', 'completed', 'stopped', 'error')),
          error_message TEXT,
          token_usage_json TEXT,
          seq INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_messages_conversation_seq
          ON messages(conversation_id, seq ASC, created_at ASC);

        CREATE TABLE IF NOT EXISTS attachments (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE,
          message_id TEXT REFERENCES messages(id) ON DELETE CASCADE,
          file_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          extracted_text TEXT,
          inline_base64 TEXT,
          status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'error')),
          error_message TEXT,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_attachments_message ON attachments(message_id);
        CREATE INDEX IF NOT EXISTS idx_attachments_user ON attachments(user_id, created_at DESC);
      `);

      this.db
        .prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?)")
        .run(nowIso());
    }
  }

  async createGuestUser(displayName = "Explorer"): Promise<UserProfile> {
    const id = `usr_${crypto.randomUUID()}`;
    const now = nowIso();
    const avatarColor = AVATAR_PALETTE[Math.floor(Math.random() * AVATAR_PALETTE.length)];
    const prefs = JSON.stringify(DEFAULT_USER_PREFERENCES);

    this.db
      .prepare(
        `INSERT INTO users (id, email, password_hash, display_name, avatar_color, is_guest, preferences_json, created_at, updated_at)
         VALUES (?, NULL, NULL, ?, ?, 1, ?, ?, ?)`,
      )
      .run(id, displayName, avatarColor, prefs, now, now);

    const row = this.db.prepare("SELECT * FROM users WHERE id = ?").get(id) as Record<string, unknown>;
    const { passwordHash: _ignored, ...profile } = mapUserRow(row);
    return profile;
  }

  async createRegisteredUser(params: {
    email: string;
    passwordHash: string;
    displayName: string;
    migrateFromGuestUserId?: string;
  }): Promise<UserWithAuth> {
    const email = params.email.trim().toLowerCase();
    const now = nowIso();
    const existing = await this.getUserWithAuthByEmail(email);
    if (existing) {
      throw new Error("EMAIL_ALREADY_EXISTS");
    }

    if (params.migrateFromGuestUserId) {
      const guest = this.db
        .prepare("SELECT * FROM users WHERE id = ? AND is_guest = 1")
        .get(params.migrateFromGuestUserId) as Record<string, unknown> | undefined;

      if (guest) {
        this.db
          .prepare(
            `UPDATE users
             SET email = ?, password_hash = ?, display_name = ?, is_guest = 0, updated_at = ?
             WHERE id = ?`,
          )
          .run(email, params.passwordHash, params.displayName.trim(), now, params.migrateFromGuestUserId);

        const updated = this.db
          .prepare("SELECT * FROM users WHERE id = ?")
          .get(params.migrateFromGuestUserId) as Record<string, unknown>;
        return mapUserRow(updated);
      }
    }

    const id = `usr_${crypto.randomUUID()}`;
    const avatarColor = AVATAR_PALETTE[Math.floor(Math.random() * AVATAR_PALETTE.length)];
    this.db
      .prepare(
        `INSERT INTO users (id, email, password_hash, display_name, avatar_color, is_guest, preferences_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      )
      .run(
        id,
        email,
        params.passwordHash,
        params.displayName.trim(),
        avatarColor,
        JSON.stringify(DEFAULT_USER_PREFERENCES),
        now,
        now,
      );

    const row = this.db.prepare("SELECT * FROM users WHERE id = ?").get(id) as Record<string, unknown>;
    return mapUserRow(row);
  }

  async getUserById(userId: string): Promise<UserProfile | null> {
    const row = this.db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(userId) as Record<string, unknown> | undefined;
    if (!row) return null;
    const { passwordHash: _ignored, ...profile } = mapUserRow(row);
    return profile;
  }

  async getUserWithAuthByEmail(email: string): Promise<UserWithAuth | null> {
    const row = this.db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(email.trim().toLowerCase()) as Record<string, unknown> | undefined;
    return row ? mapUserRow(row) : null;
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

    const nextDisplayName =
      updates.displayName !== undefined ? updates.displayName.trim() || current.displayName : current.displayName;
    const nextAvatarColor = updates.avatarColor ?? current.avatarColor;
    const nextPreferences: UserPreferences = {
      ...current.preferences,
      ...(updates.preferences ?? {}),
    };
    const now = nowIso();

    this.db
      .prepare(
        `UPDATE users
         SET display_name = ?, avatar_color = ?, preferences_json = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(nextDisplayName, nextAvatarColor, JSON.stringify(nextPreferences), now, userId);

    return this.getUserById(userId);
  }

  async listConversations(
    userId: string,
    options?: {
      search?: string;
      includeArchived?: boolean;
      onlyArchived?: boolean;
    },
  ): Promise<ConversationSummary[]> {
    const search = options?.search?.trim();
    const whereClauses = ["c.user_id = ?"];
    const params: Array<string | number> = [userId];

    if (options?.onlyArchived) {
      whereClauses.push("c.is_archived = 1");
    } else if (!options?.includeArchived) {
      whereClauses.push("c.is_archived = 0");
    }

    if (search) {
      const pattern = `%${search.toLowerCase()}%`;
      whereClauses.push(`(
        LOWER(c.title) LIKE ?
        OR EXISTS (
          SELECT 1 FROM messages m_search
          WHERE m_search.conversation_id = c.id
            AND LOWER(m_search.content) LIKE ?
        )
      )`);
      params.push(pattern, pattern);
    }

    const sql = `
      SELECT
        c.*,
        (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count,
        (SELECT SUBSTR(m2.content, 1, 140)
         FROM messages m2
         WHERE m2.conversation_id = c.id
         ORDER BY m2.seq DESC, m2.created_at DESC
         LIMIT 1) AS last_message_preview
      FROM conversations c
      WHERE ${whereClauses.join(" AND ")}
      ORDER BY c.is_pinned DESC, c.updated_at DESC
    `;

    const rows = this.db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    return rows.map(mapConversationRow);
  }

  async getConversation(userId: string, conversationId: string): Promise<ConversationDetail | null> {
    const convRow = this.db
      .prepare(
        `SELECT
           c.*,
           (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count,
           (SELECT SUBSTR(m2.content, 1, 140)
            FROM messages m2
            WHERE m2.conversation_id = c.id
            ORDER BY m2.seq DESC, m2.created_at DESC
            LIMIT 1) AS last_message_preview
         FROM conversations c
         WHERE c.id = ? AND c.user_id = ?`,
      )
      .get(conversationId, userId) as Record<string, unknown> | undefined;

    if (!convRow) return null;

    const msgRows = this.db
      .prepare(
        `SELECT * FROM messages
         WHERE conversation_id = ? AND user_id = ?
         ORDER BY seq ASC, created_at ASC`,
      )
      .all(conversationId, userId) as Array<Record<string, unknown>>;

    const attachmentRows = this.db
      .prepare(
        `SELECT id, user_id, conversation_id, message_id, file_name, mime_type, size_bytes,
                extracted_text, status, error_message, created_at
         FROM attachments
         WHERE conversation_id = ? AND user_id = ?
         ORDER BY created_at ASC`,
      )
      .all(conversationId, userId) as Array<Record<string, unknown>>;

    const byMessageId = new Map<string, AttachmentSummary[]>();
    for (const row of attachmentRows) {
      const record = mapAttachmentRow({ ...row, inline_base64: null });
      if (!record.messageId) continue;
      const list = byMessageId.get(record.messageId) ?? [];
      list.push(toSummary(record));
      byMessageId.set(record.messageId, list);
    }

    const messages = msgRows.map((row) =>
      mapMessageRow(row, byMessageId.get(String(row.id)) ?? []),
    );

    return {
      ...mapConversationRow(convRow),
      messages,
    };
  }

  async createConversation(input: CreateConversationInput): Promise<ConversationSummary> {
    const id = input.id || `conv_${crypto.randomUUID()}`;
    const now = nowIso();
    const title = (input.title || "New Chat").trim().slice(0, 140) || "New Chat";

    this.db
      .prepare(
        `INSERT INTO conversations (id, user_id, title, provider, model, system_prompt, is_pinned, is_archived, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
      )
      .run(
        id,
        input.userId,
        title,
        input.provider,
        input.model,
        input.systemPrompt ?? null,
        now,
        now,
      );

    const row = this.db
      .prepare(
        `SELECT *, 0 AS message_count, NULL AS last_message_preview
         FROM conversations WHERE id = ?`,
      )
      .get(id) as Record<string, unknown>;
    return mapConversationRow(row);
  }

  async updateConversation(
    userId: string,
    conversationId: string,
    input: UpdateConversationInput,
  ): Promise<ConversationSummary | null> {
    const existing = this.db
      .prepare("SELECT * FROM conversations WHERE id = ? AND user_id = ?")
      .get(conversationId, userId) as Record<string, unknown> | undefined;

    if (!existing) return null;

    const now = nowIso();
    const nextTitle =
      input.title !== undefined
        ? input.title.trim().slice(0, 140) || String(existing.title)
        : String(existing.title);
    const nextProvider = input.provider ?? (existing.provider as AIProviderId);
    const nextModel = input.model ?? String(existing.model);
    const nextSystemPrompt =
      input.systemPrompt !== undefined
        ? input.systemPrompt
        : existing.system_prompt
          ? String(existing.system_prompt)
          : null;
    const nextPinned =
      input.isPinned !== undefined ? (input.isPinned ? 1 : 0) : Number(existing.is_pinned);
    const nextArchived =
      input.isArchived !== undefined ? (input.isArchived ? 1 : 0) : Number(existing.is_archived);

    this.db
      .prepare(
        `UPDATE conversations
         SET title = ?, provider = ?, model = ?, system_prompt = ?, is_pinned = ?, is_archived = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`,
      )
      .run(
        nextTitle,
        nextProvider,
        nextModel,
        nextSystemPrompt,
        nextPinned,
        nextArchived,
        now,
        conversationId,
        userId,
      );

    const detail = await this.getConversation(userId, conversationId);
    if (!detail) return null;
    const { messages: _ignored, ...summary } = detail;
    return summary;
  }

  async deleteConversation(userId: string, conversationId: string): Promise<boolean> {
    const result = this.db
      .prepare("DELETE FROM conversations WHERE id = ? AND user_id = ?")
      .run(conversationId, userId);
    return Number(result.changes) > 0;
  }

  async deleteAllConversations(userId: string): Promise<number> {
    const result = this.db
      .prepare("DELETE FROM conversations WHERE user_id = ?")
      .run(userId);
    return Number(result.changes);
  }

  async getMessage(userId: string, messageId: string): Promise<ChatMessage | null> {
    const row = this.db
      .prepare("SELECT * FROM messages WHERE id = ? AND user_id = ?")
      .get(messageId, userId) as Record<string, unknown> | undefined;
    if (!row) return null;

    const attachmentRows = this.db
      .prepare(
        `SELECT id, user_id, conversation_id, message_id, file_name, mime_type, size_bytes,
                extracted_text, status, error_message, created_at
         FROM attachments
         WHERE message_id = ? AND user_id = ?
         ORDER BY created_at ASC`,
      )
      .all(messageId, userId) as Array<Record<string, unknown>>;

    return mapMessageRow(
      row,
      attachmentRows.map((a) => toSummary(mapAttachmentRow({ ...a, inline_base64: null }))),
    );
  }

  async getConversationMessagesWithInlineAttachments(
    userId: string,
    conversationId: string,
  ): Promise<{
    messages: ChatMessage[];
    inlineAttachmentsByMessageId: Map<string, AttachmentRecord[]>;
  }> {
    const msgRows = this.db
      .prepare(
        `SELECT * FROM messages
         WHERE conversation_id = ? AND user_id = ?
         ORDER BY seq ASC, created_at ASC`,
      )
      .all(conversationId, userId) as Array<Record<string, unknown>>;

    const attachmentRows = this.db
      .prepare(
        `SELECT * FROM attachments
         WHERE conversation_id = ? AND user_id = ?
         ORDER BY created_at ASC`,
      )
      .all(conversationId, userId) as Array<Record<string, unknown>>;

    const inlineAttachmentsByMessageId = new Map<string, AttachmentRecord[]>();
    const summariesByMessageId = new Map<string, AttachmentSummary[]>();

    for (const row of attachmentRows) {
      const record = mapAttachmentRow(row);
      if (!record.messageId) continue;
      const list = inlineAttachmentsByMessageId.get(record.messageId) ?? [];
      list.push(record);
      inlineAttachmentsByMessageId.set(record.messageId, list);

      const sList = summariesByMessageId.get(record.messageId) ?? [];
      sList.push(toSummary(record));
      summariesByMessageId.set(record.messageId, sList);
    }

    const messages = msgRows.map((row) =>
      mapMessageRow(row, summariesByMessageId.get(String(row.id)) ?? []),
    );

    return { messages, inlineAttachmentsByMessageId };
  }

  async createMessage(input: CreateMessageInput): Promise<ChatMessage> {
    const id = input.id || `msg_${crypto.randomUUID()}`;
    const now = nowIso();
    const seqRow = this.db
      .prepare("SELECT COALESCE(MAX(seq), 0) AS max_seq FROM messages WHERE conversation_id = ?")
      .get(input.conversationId) as Record<string, unknown>;
    const nextSeq = Number(seqRow?.max_seq ?? 0) + 1;

    this.db.exec("BEGIN IMMEDIATE;");
    try {
      this.db
        .prepare(
          `INSERT INTO messages (
             id, conversation_id, user_id, role, content, thinking_summary,
             thought_signature, interaction_id, provider, model, status,
             error_message, token_usage_json, seq, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          input.conversationId,
          input.userId,
          input.role,
          input.content,
          input.thinkingSummary ?? null,
          input.thoughtSignature ?? null,
          input.interactionId ?? null,
          input.provider ?? null,
          input.model ?? null,
          input.status ?? "completed",
          input.errorMessage ?? null,
          input.tokenUsage ? JSON.stringify(input.tokenUsage) : null,
          nextSeq,
          now,
          now,
        );

      this.db
        .prepare("UPDATE conversations SET updated_at = ? WHERE id = ? AND user_id = ?")
        .run(now, input.conversationId, input.userId);

      if (input.attachmentIds?.length) {
        const updateStmt = this.db.prepare(
          `UPDATE attachments
           SET conversation_id = ?, message_id = ?
           WHERE id = ? AND user_id = ?`,
        );
        for (const attachmentId of input.attachmentIds) {
          updateStmt.run(input.conversationId, id, attachmentId, input.userId);
        }
      }
      this.db.exec("COMMIT;");
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }

    const created = await this.getMessage(input.userId, id);
    if (!created) {
      throw new Error("FAILED_TO_CREATE_MESSAGE");
    }
    return created;
  }

  async updateMessage(
    userId: string,
    messageId: string,
    input: UpdateMessageInput,
  ): Promise<ChatMessage | null> {
    const existing = this.db
      .prepare("SELECT * FROM messages WHERE id = ? AND user_id = ?")
      .get(messageId, userId) as Record<string, unknown> | undefined;
    if (!existing) return null;

    const now = nowIso();
    const content = input.content !== undefined ? input.content : String(existing.content);
    const thinkingSummary =
      input.thinkingSummary !== undefined
        ? input.thinkingSummary
        : existing.thinking_summary
          ? String(existing.thinking_summary)
          : null;
    const thoughtSignature =
      input.thoughtSignature !== undefined
        ? input.thoughtSignature
        : existing.thought_signature
          ? String(existing.thought_signature)
          : null;
    const interactionId =
      input.interactionId !== undefined
        ? input.interactionId
        : existing.interaction_id
          ? String(existing.interaction_id)
          : null;
    const status = input.status ?? (existing.status as MessageStatus);
    const errorMessage =
      input.errorMessage !== undefined
        ? input.errorMessage
        : existing.error_message
          ? String(existing.error_message)
          : null;
    const tokenUsageJson =
      input.tokenUsage !== undefined
        ? input.tokenUsage
          ? JSON.stringify(input.tokenUsage)
          : null
        : existing.token_usage_json
          ? String(existing.token_usage_json)
          : null;

    this.db
      .prepare(
        `UPDATE messages
         SET content = ?, thinking_summary = ?, thought_signature = ?, interaction_id = ?,
             status = ?, error_message = ?, token_usage_json = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`,
      )
      .run(
        content,
        thinkingSummary,
        thoughtSignature,
        interactionId,
        status,
        errorMessage,
        tokenUsageJson,
        now,
        messageId,
        userId,
      );

    this.db
      .prepare("UPDATE conversations SET updated_at = ? WHERE id = ? AND user_id = ?")
      .run(now, String(existing.conversation_id), userId);

    return this.getMessage(userId, messageId);
  }

  async deleteMessagesFrom(
    userId: string,
    conversationId: string,
    fromMessageId: string,
  ): Promise<number> {
    const target = this.db
      .prepare(
        "SELECT seq FROM messages WHERE id = ? AND conversation_id = ? AND user_id = ?",
      )
      .get(fromMessageId, conversationId, userId) as Record<string, unknown> | undefined;

    if (!target) return 0;

    const targetSeq = Number(target.seq);
    const result = this.db
      .prepare(
        "DELETE FROM messages WHERE conversation_id = ? AND user_id = ? AND seq >= ?",
      )
      .run(conversationId, userId, targetSeq);

    return Number(result.changes);
  }

  async deleteMessagesAfter(
    userId: string,
    conversationId: string,
    afterMessageId: string,
  ): Promise<number> {
    const target = this.db
      .prepare(
        "SELECT seq FROM messages WHERE id = ? AND conversation_id = ? AND user_id = ?",
      )
      .get(afterMessageId, conversationId, userId) as Record<string, unknown> | undefined;

    if (!target) return 0;

    const targetSeq = Number(target.seq);
    const result = this.db
      .prepare(
        "DELETE FROM messages WHERE conversation_id = ? AND user_id = ? AND seq > ?",
      )
      .run(conversationId, userId, targetSeq);

    return Number(result.changes);
  }

  async createAttachment(input: CreateAttachmentInput): Promise<AttachmentSummary> {
    const id = input.id || `att_${crypto.randomUUID()}`;
    const now = nowIso();

    this.db
      .prepare(
        `INSERT INTO attachments (
           id, user_id, conversation_id, message_id, file_name, mime_type,
           size_bytes, extracted_text, inline_base64, status, error_message, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.userId,
        input.conversationId ?? null,
        input.messageId ?? null,
        input.fileName,
        input.mimeType,
        input.sizeBytes,
        input.extractedText,
        input.inlineBase64,
        input.status ?? "ready",
        input.errorMessage ?? null,
        now,
      );

    const row = this.db
      .prepare(
        `SELECT id, user_id, conversation_id, message_id, file_name, mime_type, size_bytes,
                extracted_text, status, error_message, created_at
         FROM attachments WHERE id = ?`,
      )
      .get(id) as Record<string, unknown>;
    return toSummary(mapAttachmentRow({ ...row, inline_base64: null }));
  }

  async getAttachmentsByIds(userId: string, attachmentIds: string[]): Promise<AttachmentRecord[]> {
    if (attachmentIds.length === 0) return [];
    const placeholders = attachmentIds.map(() => "?").join(", ");
    const rows = this.db
      .prepare(
        `SELECT * FROM attachments
         WHERE user_id = ? AND id IN (${placeholders})
         ORDER BY created_at ASC`,
      )
      .all(userId, ...attachmentIds) as Array<Record<string, unknown>>;
    return rows.map(mapAttachmentRow);
  }

  async linkAttachmentsToMessage(
    userId: string,
    attachmentIds: string[],
    conversationId: string,
    messageId: string,
  ): Promise<void> {
    if (attachmentIds.length === 0) return;
    const stmt = this.db.prepare(
      `UPDATE attachments
       SET conversation_id = ?, message_id = ?
       WHERE id = ? AND user_id = ?`,
    );
    for (const attachmentId of attachmentIds) {
      stmt.run(conversationId, messageId, attachmentId, userId);
    }
  }
}
