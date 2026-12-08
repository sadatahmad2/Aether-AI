import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { findModelDefinition, resolveDefaultSelection } from "@/lib/ai/catalog";
import { getProviderAdapter, streamAIResponse } from "@/lib/ai/service";
import { AIProviderError, type AIChatTurn } from "@/lib/ai/types";
import { checkRateLimit, getClientIdentifier } from "@/lib/security/rate-limit";
import {
  attachSessionCookieIfNeeded,
  getOrCreateRequestUser,
} from "@/lib/security/session-user";
import type { ChatStreamEvent, TokenUsage } from "@/types/chat";

export const runtime = "nodejs";

const chatRequestSchema = z.object({
  conversationId: z.string().trim().min(1).max(120).optional(),
  mode: z.enum(["send", "regenerate", "edit"]).default("send"),
  message: z.string().max(100_000).optional(),
  targetMessageId: z.string().trim().min(1).max(120).optional(),
  provider: z.enum(["gemini", "openai", "anthropic", "ollama"]).optional(),
  model: z.string().trim().min(1).max(120).optional(),
  attachmentIds: z.array(z.string().trim().min(1)).max(5).optional(),
  systemPrompt: z.string().max(4000).nullable().optional(),
  temperature: z.number().min(0).max(2).optional(),
  thinkingLevel: z.enum(["off", "low", "medium", "high"]).optional(),
});

function deriveTitle(rawMessage: string, attachmentNames: string[]): string {
  const cleaned = rawMessage
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned) {
    return cleaned.length > 54 ? `${cleaned.slice(0, 51).trim()}...` : cleaned;
  }
  if (attachmentNames.length > 0) {
    return `Analysis: ${attachmentNames[0]}`.slice(0, 54);
  }
  return "New Chat";
}

function encodeSseEvent(event: ChatStreamEvent): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);
}

export async function POST(request: Request) {
  const { user, newSessionToken } = await getOrCreateRequestUser();
  const env = getServerEnv();
  const db = getDb();

  const rate = checkRateLimit(
    `chat:${getClientIdentifier(request, user.id)}`,
    env.chatRateLimitPerMin,
  );
  if (!rate.allowed) {
    return attachSessionCookieIfNeeded(
      NextResponse.json(
        {
          error: `Rate limit reached (${env.chatRateLimitPerMin} requests/min). Please retry in ${rate.retryAfterSeconds}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        },
      ),
      newSessionToken,
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return attachSessionCookieIfNeeded(
      NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 }),
      newSessionToken,
    );
  }

  const parsed = chatRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return attachSessionCookieIfNeeded(
      NextResponse.json(
        { error: "Invalid chat request.", details: parsed.error.flatten() },
        { status: 400 },
      ),
      newSessionToken,
    );
  }

  const input = parsed.data;
  const attachmentIds = input.attachmentIds ?? [];
  const uploadedAttachments = await db.getAttachmentsByIds(user.id, attachmentIds);

  if (input.mode === "send") {
    const trimmed = input.message?.trim() ?? "";
    if (!trimmed && uploadedAttachments.length === 0) {
      return attachSessionCookieIfNeeded(
        NextResponse.json(
          { error: "Please enter a message or attach a file before sending." },
          { status: 400 },
        ),
        newSessionToken,
      );
    }
  }

  if (input.mode === "edit" && (!input.targetMessageId || !input.message?.trim())) {
    return attachSessionCookieIfNeeded(
      NextResponse.json(
        { error: "Editing requires targetMessageId and a non-empty message." },
        { status: 400 },
      ),
      newSessionToken,
    );
  }

  const defaults = resolveDefaultSelection();

  let conversation = input.conversationId
    ? await db.getConversation(user.id, input.conversationId)
    : null;

  if (input.conversationId && !conversation) {
    return attachSessionCookieIfNeeded(
      NextResponse.json({ error: "Conversation not found." }, { status: 404 }),
      newSessionToken,
    );
  }

  const provider =
    input.provider ??
    conversation?.provider ??
    user.preferences.defaultProvider ??
    defaults.provider;

  const model =
    input.model ??
    conversation?.model ??
    user.preferences.defaultModel ??
    defaults.model;

  // Validate model belongs to selected provider if listed in catalog (except dynamic Ollama models)
  if (provider !== "ollama" && !findModelDefinition(provider, model)) {
    return attachSessionCookieIfNeeded(
      NextResponse.json(
        { error: `Unknown model "${model}" for provider "${provider}".` },
        { status: 400 },
      ),
      newSessionToken,
    );
  }

  let autoTitle: string | undefined;

  if (!conversation) {
    autoTitle = deriveTitle(
      input.message ?? "",
      uploadedAttachments.map((a) => a.fileName),
    );
    const created = await db.createConversation({
      userId: user.id,
      title: autoTitle,
      provider,
      model,
      systemPrompt: input.systemPrompt ?? user.preferences.systemPrompt ?? null,
    });
    conversation = { ...created, messages: [] };
  } else {
    const needsConvPatch =
      conversation.provider !== provider ||
      conversation.model !== model ||
      (conversation.title === "New Chat" && input.mode === "send" && Boolean(input.message?.trim()));

    if (needsConvPatch) {
      if (conversation.title === "New Chat" && input.mode === "send") {
        autoTitle = deriveTitle(
          input.message ?? "",
          uploadedAttachments.map((a) => a.fileName),
        );
      }
      await db.updateConversation(user.id, conversation.id, {
        provider,
        model,
        ...(autoTitle ? { title: autoTitle } : {}),
      });
    }
  }

  let userMessageId = "";

  if (input.mode === "send") {
    const userMessageText =
      input.message?.trim() || "Please analyze the attached file(s).";
    const createdUserMsg = await db.createMessage({
      conversationId: conversation.id,
      userId: user.id,
      role: "user",
      content: userMessageText,
      status: "completed",
      attachmentIds: uploadedAttachments.map((a) => a.id),
    });
    userMessageId = createdUserMsg.id;
  } else if (input.mode === "edit" && input.targetMessageId) {
    const targetMsg = await db.getMessage(user.id, input.targetMessageId);
    if (!targetMsg || targetMsg.conversationId !== conversation.id || targetMsg.role !== "user") {
      return attachSessionCookieIfNeeded(
        NextResponse.json(
          { error: "Target user message not found in this conversation." },
          { status: 404 },
        ),
        newSessionToken,
      );
    }
    await db.updateMessage(user.id, targetMsg.id, {
      content: input.message!.trim(),
    });
    await db.deleteMessagesAfter(user.id, conversation.id, targetMsg.id);
    userMessageId = targetMsg.id;
  } else if (input.mode === "regenerate") {
    const historySnapshot = await db.getConversationMessagesWithInlineAttachments(
      user.id,
      conversation.id,
    );
    const targetAssistant = input.targetMessageId
      ? historySnapshot.messages.find((m) => m.id === input.targetMessageId)
      : [...historySnapshot.messages].reverse().find((m) => m.role === "assistant");

    if (targetAssistant && targetAssistant.role === "assistant") {
      await db.deleteMessagesFrom(user.id, conversation.id, targetAssistant.id);
    }

    const remaining = await db.getConversationMessagesWithInlineAttachments(
      user.id,
      conversation.id,
    );
    const lastUser = [...remaining.messages].reverse().find((m) => m.role === "user");
    if (!lastUser) {
      return attachSessionCookieIfNeeded(
        NextResponse.json(
          { error: "No user prompt available to regenerate." },
          { status: 400 },
        ),
        newSessionToken,
      );
    }
    userMessageId = lastUser.id;
  }

  // Create placeholder assistant message before streaming
  const assistantMsg = await db.createMessage({
    conversationId: conversation.id,
    userId: user.id,
    role: "assistant",
    content: "",
    provider,
    model,
    status: "streaming",
  });

  // Load bounded conversation context (last 40 messages prior to the new streaming assistant placeholder)
  const { messages: fullHistory, inlineAttachmentsByMessageId } =
    await db.getConversationMessagesWithInlineAttachments(user.id, conversation.id);

  const historyForModel: AIChatTurn[] = fullHistory
    .filter((m) => m.id !== assistantMsg.id && (m.role === "user" || (m.role === "assistant" && m.content.trim().length > 0)))
    .slice(-40)
    .map((m) => ({
      role: m.role,
      content: m.content,
      thinkingSummary: m.thinkingSummary,
      thoughtSignature: m.thoughtSignature,
      attachments: inlineAttachmentsByMessageId.get(m.id) ?? [],
    }));

  const effectiveSystemPrompt =
    input.systemPrompt !== undefined
      ? input.systemPrompt
      : conversation.systemPrompt || user.preferences.systemPrompt || null;

  const temperature = input.temperature ?? user.preferences.temperature;
  const thinkingLevel = input.thinkingLevel ?? user.preferences.thinkingLevel;

  // Verify provider adapter configuration upfront before opening stream or emit clean SSE error
  const adapter = getProviderAdapter(provider);
  const conversationId = conversation.id;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ChatStreamEvent) => {
        try {
          controller.enqueue(encodeSseEvent(event));
        } catch {
          // Stream closed by client
        }
      };

      send({
        type: "meta",
        conversationId,
        userMessageId,
        assistantMessageId: assistantMsg.id,
        ...(autoTitle ? { title: autoTitle } : {}),
      });

      if (!adapter.isConfigured()) {
        const missingEnvVar = adapter.getMissingEnvVar();
        const errMessage = `AI provider "${provider}" is not configured yet. Add ${missingEnvVar} to your .env.local file (see .env.example) and restart the server, or select another configured model.`;
        await db.updateMessage(user.id, assistantMsg.id, {
          status: "error",
          errorMessage: errMessage,
        });
        send({
          type: "error",
          messageId: assistantMsg.id,
          error: errMessage,
          code: "MISSING_API_KEY",
          missingEnvVar,
        });
        controller.close();
        return;
      }

      const abortController = new AbortController();
      const onClientAbort = () => abortController.abort();
      request.signal.addEventListener("abort", onClientAbort, { once: true });

      let accumulatedText = "";
      let accumulatedThought = "";
      let thoughtSignature: string | undefined;
      let interactionId: string | undefined;
      let usage: TokenUsage | undefined;
      let lastPersistAt = Date.now();

      try {
        for await (const chunk of streamAIResponse({
          provider,
          model,
          messages: historyForModel,
          systemPrompt: effectiveSystemPrompt,
          temperature,
          thinkingLevel,
          signal: abortController.signal,
          timeoutMs: env.aiRequestTimeoutMs,
        })) {
          if (abortController.signal.aborted) {
            break;
          }

          if (chunk.type === "delta") {
            accumulatedText += chunk.text;
            send({ type: "delta", text: chunk.text });
          } else if (chunk.type === "thought") {
            accumulatedThought += chunk.text;
            send({ type: "thought", text: chunk.text });
          } else if (chunk.type === "thought_signature") {
            thoughtSignature = chunk.signature;
          } else if (chunk.type === "complete") {
            if (chunk.interactionId) interactionId = chunk.interactionId;
            if (chunk.usage) usage = chunk.usage;
          }

          if (Date.now() - lastPersistAt > 450) {
            lastPersistAt = Date.now();
            await db.updateMessage(user.id, assistantMsg.id, {
              content: accumulatedText,
              thinkingSummary: accumulatedThought || null,
              thoughtSignature: thoughtSignature ?? null,
            });
          }
        }

        const wasStopped = abortController.signal.aborted;
        const finalStatus = wasStopped ? "stopped" : "completed";

        await db.updateMessage(user.id, assistantMsg.id, {
          content: accumulatedText,
          thinkingSummary: accumulatedThought || null,
          thoughtSignature: thoughtSignature ?? null,
          interactionId: interactionId ?? null,
          status: finalStatus,
          tokenUsage: usage ?? null,
        });

        if (!wasStopped) {
          send({
            type: "done",
            messageId: assistantMsg.id,
            status: finalStatus,
            interactionId,
            usage,
            ...(autoTitle ? { title: autoTitle } : {}),
          });
        }
      } catch (error) {
        if (abortController.signal.aborted) {
          await db.updateMessage(user.id, assistantMsg.id, {
            content: accumulatedText,
            thinkingSummary: accumulatedThought || null,
            thoughtSignature: thoughtSignature ?? null,
            status: "stopped",
          });
        } else {
          const message =
            error instanceof AIProviderError
              ? error.message
              : error instanceof Error
                ? error.message
                : "An unexpected error occurred while generating a response.";
          const code = error instanceof AIProviderError ? error.code : "STREAM_ERROR";
          const missingEnvVar =
            error instanceof AIProviderError ? error.missingEnvVar : undefined;

          await db.updateMessage(user.id, assistantMsg.id, {
            content: accumulatedText,
            thinkingSummary: accumulatedThought || null,
            status: "error",
            errorMessage: message,
          });

          send({
            type: "error",
            messageId: assistantMsg.id,
            error: message,
            code,
            missingEnvVar,
          });
        }
      } finally {
        request.signal.removeEventListener("abort", onClientAbort);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      }
    },
  });

  const response = new NextResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });

  return attachSessionCookieIfNeeded(response, newSessionToken);
}
