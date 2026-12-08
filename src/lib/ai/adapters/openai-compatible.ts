import { getServerEnv } from "@/lib/env";
import type { AttachmentRecord } from "@/types/chat";
import {
  AIProviderError,
  BASE_SYSTEM_INSTRUCTION,
  type AIChatRequest,
  type AIProviderAdapter,
  type AIStreamChunk,
} from "../types";

type OpenAIMessagePart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

function formatAttachmentsText(attachments: AttachmentRecord[]): string {
  return attachments
    .map((att) => {
      if (att.extractedText) {
        return `[Attached file: ${att.fileName} (${att.mimeType})]\n\`\`\`\n${att.extractedText.slice(0, 60_000)}\n\`\`\``;
      }
      return `[Attached file: ${att.fileName} (${att.mimeType}, ${att.sizeBytes} bytes)]`;
    })
    .join("\n\n");
}

export class OpenAICompatibleAdapter implements AIProviderAdapter {
  readonly id: "openai" | "ollama";

  constructor(mode: "openai" | "ollama") {
    this.id = mode;
  }

  isConfigured(): boolean {
    const env = getServerEnv();
    return this.id === "openai" ? Boolean(env.openaiApiKey) : Boolean(env.ollamaBaseUrl);
  }

  getMissingEnvVar(): string {
    return this.id === "openai" ? "OPENAI_API_KEY" : "OLLAMA_BASE_URL";
  }

  async *streamChat(request: AIChatRequest): AsyncGenerator<AIStreamChunk> {
    const env = getServerEnv();
    const baseUrl = this.id === "openai" ? env.openaiBaseUrl : env.ollamaBaseUrl;
    const apiKey = this.id === "openai" ? env.openaiApiKey : "";

    if ((this.id === "openai" && !apiKey) || !baseUrl) {
      const missing = this.getMissingEnvVar();
      throw new AIProviderError(
        `${this.id === "openai" ? "OpenAI" : "Ollama"} is not configured. Set ${missing} in .env.local to use ${request.model}.`,
        {
          statusCode: 503,
          code: "MISSING_API_KEY",
          missingEnvVar: missing,
        },
      );
    }

    const customSystem = request.systemPrompt?.trim();
    const systemInstruction = customSystem
      ? `${BASE_SYSTEM_INSTRUCTION}\n\nUser Custom Instructions:\n${customSystem}`
      : BASE_SYSTEM_INSTRUCTION;

    const payloadMessages: Array<{
      role: "system" | "user" | "assistant";
      content: string | OpenAIMessagePart[];
    }> = [{ role: "system", content: systemInstruction }];

    for (const turn of request.messages) {
      if (turn.role === "assistant") {
        payloadMessages.push({ role: "assistant", content: turn.content });
        continue;
      }
      if (turn.role !== "user") continue;

      const images = (turn.attachments ?? []).filter(
        (att) => att.mimeType.startsWith("image/") && att.inlineBase64,
      );
      const nonImageFiles = (turn.attachments ?? []).filter(
        (att) => !att.mimeType.startsWith("image/"),
      );
      const filePrefix = nonImageFiles.length
        ? `${formatAttachmentsText(nonImageFiles)}\n\n`
        : "";
      const fullText = `${filePrefix}${turn.content}`;

      if (images.length > 0 && this.id === "openai") {
        const parts: OpenAIMessagePart[] = [{ type: "text", text: fullText }];
        for (const img of images) {
          parts.push({
            type: "image_url",
            image_url: { url: `data:${img.mimeType};base64,${img.inlineBase64}` },
          });
        }
        payloadMessages.push({ role: "user", content: parts });
      } else {
        payloadMessages.push({ role: "user", content: fullText });
      }
    }

    const timeoutSignal = AbortSignal.timeout(request.timeoutMs);
    const combinedSignal = AbortSignal.any([request.signal, timeoutSignal]);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    let response: Response;
    try {
      response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        signal: combinedSignal,
        body: JSON.stringify({
          model: request.model,
          messages: payloadMessages,
          stream: true,
          ...(typeof request.temperature === "number"
            ? { temperature: request.temperature }
            : {}),
          ...(request.maxOutputTokens
            ? { max_tokens: request.maxOutputTokens }
            : {}),
        }),
      });
    } catch (error) {
      if (request.signal.aborted) return;
      const msg = error instanceof Error ? error.message : String(error);
      throw new AIProviderError(
        this.id === "ollama"
          ? `Could not connect to local Ollama at ${baseUrl}. Make sure Ollama is running (\`ollama serve\`). Details: ${msg}`
          : `Network error calling ${this.id}: ${msg}`,
        { statusCode: 502, code: "NETWORK_ERROR", cause: error },
      );
    }

    if (!response.ok || !response.body) {
      const errorText = await response.text().catch(() => "");
      throw new AIProviderError(
        `Provider returned HTTP ${response.status}: ${errorText.slice(0, 300)}`,
        {
          statusCode: response.status,
          code: response.status === 401 ? "INVALID_API_KEY" : "PROVIDER_HTTP_ERROR",
          missingEnvVar: response.status === 401 ? this.getMissingEnvVar() : undefined,
        },
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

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
          if (!data || data === "[DONE]") continue;

          try {
            const parsed = JSON.parse(data) as {
              choices?: Array<{
                delta?: { content?: string; reasoning_content?: string };
              }>;
              usage?: {
                prompt_tokens?: number;
                completion_tokens?: number;
                total_tokens?: number;
              };
            };
            const choice = parsed.choices?.[0];
            if (choice?.delta?.reasoning_content) {
              yield { type: "thought", text: choice.delta.reasoning_content };
            }
            if (choice?.delta?.content) {
              yield { type: "delta", text: choice.delta.content };
            }
            if (parsed.usage) {
              yield {
                type: "complete",
                usage: {
                  inputTokens: parsed.usage.prompt_tokens,
                  outputTokens: parsed.usage.completion_tokens,
                  totalTokens: parsed.usage.total_tokens,
                },
              };
            }
          } catch {
            // Ignore malformed keepalive chunks
          }
        }
      }
      yield { type: "complete" };
    } finally {
      reader.releaseLock();
    }
  }
}
