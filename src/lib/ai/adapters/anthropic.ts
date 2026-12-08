import { getServerEnv } from "@/lib/env";
import type { AttachmentRecord } from "@/types/chat";
import {
  AIProviderError,
  BASE_SYSTEM_INSTRUCTION,
  type AIChatRequest,
  type AIProviderAdapter,
  type AIStreamChunk,
} from "../types";

type AnthropicContentBlock =
  | { type: "text"; text: string }
  | {
      type: "image";
      source: { type: "base64"; media_type: string; data: string };
    }
  | {
      type: "document";
      source: { type: "base64"; media_type: "application/pdf"; data: string };
    };

function buildAnthropicBlocks(att: AttachmentRecord): AnthropicContentBlock[] {
  if (att.inlineBase64 && att.mimeType.startsWith("image/")) {
    return [
      {
        type: "image",
        source: {
          type: "base64",
          media_type: att.mimeType,
          data: att.inlineBase64,
        },
      },
    ];
  }
  if (att.inlineBase64 && att.mimeType === "application/pdf") {
    return [
      {
        type: "document",
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: att.inlineBase64,
        },
      },
    ];
  }
  if (att.extractedText) {
    return [
      {
        type: "text",
        text: `[Attached file: ${att.fileName}]\n\`\`\`\n${att.extractedText.slice(0, 60_000)}\n\`\`\``,
      },
    ];
  }
  return [{ type: "text", text: `[Attached file: ${att.fileName}]` }];
}

export class AnthropicProviderAdapter implements AIProviderAdapter {
  readonly id = "anthropic" as const;

  isConfigured(): boolean {
    return Boolean(getServerEnv().anthropicApiKey);
  }

  getMissingEnvVar(): string {
    return "ANTHROPIC_API_KEY";
  }

  async *streamChat(request: AIChatRequest): AsyncGenerator<AIStreamChunk> {
    const { anthropicApiKey } = getServerEnv();
    if (!anthropicApiKey) {
      throw new AIProviderError(
        "Anthropic API key is not configured. Add ANTHROPIC_API_KEY to your .env.local file to use Claude models.",
        {
          statusCode: 503,
          code: "MISSING_API_KEY",
          missingEnvVar: "ANTHROPIC_API_KEY",
        },
      );
    }

    const customSystem = request.systemPrompt?.trim();
    const systemInstruction = customSystem
      ? `${BASE_SYSTEM_INSTRUCTION}\n\nUser Custom Instructions:\n${customSystem}`
      : BASE_SYSTEM_INSTRUCTION;

    const messages = request.messages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((turn) => {
        if (turn.role === "assistant") {
          return { role: "assistant" as const, content: turn.content };
        }
        const blocks: AnthropicContentBlock[] = [];
        for (const att of turn.attachments ?? []) {
          blocks.push(...buildAnthropicBlocks(att));
        }
        blocks.push({ type: "text", text: turn.content });
        return { role: "user" as const, content: blocks };
      });

    const timeoutSignal = AbortSignal.timeout(request.timeoutMs);
    const combinedSignal = AbortSignal.any([request.signal, timeoutSignal]);

    let response: Response;
    try {
      response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": anthropicApiKey,
          "anthropic-version": "2023-06-01",
        },
        signal: combinedSignal,
        body: JSON.stringify({
          model: request.model,
          max_tokens: request.maxOutputTokens ?? 8192,
          system: systemInstruction,
          messages,
          stream: true,
          ...(typeof request.temperature === "number"
            ? { temperature: request.temperature }
            : {}),
        }),
      });
    } catch (error) {
      if (request.signal.aborted) return;
      throw new AIProviderError(
        `Network error calling Anthropic: ${error instanceof Error ? error.message : String(error)}`,
        { statusCode: 502, code: "NETWORK_ERROR", cause: error },
      );
    }

    if (!response.ok || !response.body) {
      const errorText = await response.text().catch(() => "");
      throw new AIProviderError(
        `Anthropic returned HTTP ${response.status}: ${errorText.slice(0, 300)}`,
        {
          statusCode: response.status,
          code: response.status === 401 ? "INVALID_API_KEY" : "ANTHROPIC_ERROR",
          missingEnvVar: response.status === 401 ? "ANTHROPIC_API_KEY" : undefined,
        },
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let inputTokens: number | undefined;
    let outputTokens: number | undefined;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (request.signal.aborted) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (!data) continue;

          try {
            const event = JSON.parse(data) as {
              type?: string;
              delta?: { type?: string; text?: string };
              message?: { usage?: { input_tokens?: number } };
              usage?: { output_tokens?: number };
              error?: { message?: string };
            };

            if (event.type === "message_start" && event.message?.usage?.input_tokens) {
              inputTokens = event.message.usage.input_tokens;
            } else if (
              event.type === "content_block_delta" &&
              event.delta?.type === "text_delta" &&
              event.delta.text
            ) {
              yield { type: "delta", text: event.delta.text };
            } else if (event.type === "message_delta" && event.usage?.output_tokens) {
              outputTokens = event.usage.output_tokens;
            } else if (event.type === "error") {
              throw new AIProviderError(
                event.error?.message || "Anthropic stream failed.",
                { statusCode: 502, code: "ANTHROPIC_STREAM_ERROR" },
              );
            }
          } catch (err) {
            if (err instanceof AIProviderError) throw err;
          }
        }
      }

      yield {
        type: "complete",
        usage:
          inputTokens !== undefined || outputTokens !== undefined
            ? {
                inputTokens,
                outputTokens,
                totalTokens: (inputTokens ?? 0) + (outputTokens ?? 0),
              }
            : undefined,
      };
    } finally {
      reader.releaseLock();
    }
  }
}
