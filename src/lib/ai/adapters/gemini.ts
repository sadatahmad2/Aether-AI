import { GoogleGenAI, type Interactions } from "@google/genai";
import { getServerEnv } from "@/lib/env";
import type { AttachmentRecord } from "@/types/chat";
import {
  AIProviderError,
  BASE_SYSTEM_INSTRUCTION,
  type AIChatRequest,
  type AIProviderAdapter,
  type AIStreamChunk,
} from "../types";

const MAX_INLINE_DOC_BYTES = 12 * 1024 * 1024;
const MAX_EXTRACTED_TEXT_CHARS = 80_000;

function attachmentToGeminiContent(
  att: AttachmentRecord,
  allowBinaryInline: boolean,
): Interactions.Content[] {
  const blocks: Interactions.Content[] = [];

  if (allowBinaryInline && att.inlineBase64 && att.sizeBytes <= MAX_INLINE_DOC_BYTES) {
    if (att.mimeType.startsWith("image/")) {
      blocks.push({
        type: "image",
        data: att.inlineBase64,
        mime_type: att.mimeType as Interactions.ImageContent["mime_type"],
      });
      return blocks;
    }

    if (att.mimeType === "application/pdf") {
      blocks.push({
        type: "document",
        data: att.inlineBase64,
        mime_type: "application/pdf",
      });
      if (att.extractedText) {
        blocks.push({
          type: "text",
          text: `[Attached PDF: ${att.fileName}]\n${att.extractedText.slice(0, MAX_EXTRACTED_TEXT_CHARS)}`,
        });
      }
      return blocks;
    }
  }

  if (att.extractedText) {
    blocks.push({
      type: "text",
      text: `[Attached file: ${att.fileName} (${att.mimeType})]\n\`\`\`\n${att.extractedText.slice(0, MAX_EXTRACTED_TEXT_CHARS)}\n\`\`\``,
    });
  } else {
    blocks.push({
      type: "text",
      text: `[Attached file: ${att.fileName} (${att.mimeType}, ${att.sizeBytes} bytes)]`,
    });
  }

  return blocks;
}

export class GeminiProviderAdapter implements AIProviderAdapter {
  readonly id = "gemini" as const;

  isConfigured(): boolean {
    return Boolean(getServerEnv().geminiApiKey);
  }

  getMissingEnvVar(): string {
    return "GEMINI_API_KEY";
  }

  async *streamChat(request: AIChatRequest): AsyncGenerator<AIStreamChunk> {
    const { geminiApiKey } = getServerEnv();
    if (!geminiApiKey) {
      throw new AIProviderError(
        "Gemini API key is not configured on the server. Add GEMINI_API_KEY to your .env.local file to enable live Gemini responses.",
        {
          statusCode: 503,
          code: "MISSING_API_KEY",
          missingEnvVar: "GEMINI_API_KEY",
        },
      );
    }

    const ai = new GoogleGenAI({ apiKey: geminiApiKey });
    const steps: Interactions.Step[] = [];

    const lastUserIndex = request.messages.reduce(
      (acc, m, idx) => (m.role === "user" ? idx : acc),
      -1,
    );

    for (let i = 0; i < request.messages.length; i++) {
      const turn = request.messages[i];
      if (turn.role === "user") {
        const content: Interactions.Content[] = [];
        // Include binary inline payloads for the latest turn and any prior PDF/image turns
        // within a bounded window so context stays rich without blowing request payload size.
        const includeBinary = i >= Math.max(0, lastUserIndex - 2);
        if (turn.attachments?.length) {
          for (const att of turn.attachments) {
            content.push(...attachmentToGeminiContent(att, includeBinary));
          }
        }
        content.push({
          type: "text",
          text: turn.content,
        });
        steps.push({
          type: "user_input",
          content,
        });
      } else if (turn.role === "assistant") {
        if (turn.thoughtSignature) {
          steps.push({
            type: "thought",
            signature: turn.thoughtSignature,
            ...(turn.thinkingSummary
              ? { summary: [{ type: "text", text: turn.thinkingSummary }] }
              : {}),
          });
        }
        if (turn.content) {
          steps.push({
            type: "model_output",
            content: [{ type: "text", text: turn.content }],
          });
        }
      }
    }

    const customSystem = request.systemPrompt?.trim();
    const systemInstruction = customSystem
      ? `${BASE_SYSTEM_INSTRUCTION}\n\nUser Custom Instructions:\n${customSystem}`
      : BASE_SYSTEM_INSTRUCTION;

    const supportsThinking = request.model !== "gemini-3.5-flash-lite";
    const thinkingLevel = request.thinkingLevel ?? "medium";

    const generationConfig: Interactions.GenerationConfig = {
      max_output_tokens: request.maxOutputTokens ?? 16_384,
      ...(typeof request.temperature === "number"
        ? { temperature: request.temperature }
        : {}),
      ...(supportsThinking && thinkingLevel !== "off"
        ? {
            thinking_level: thinkingLevel,
            thinking_summaries: "auto",
          }
        : {}),
    };

    try {
      const stream = await ai.interactions.create(
        {
          model: request.model,
          input: steps,
          system_instruction: systemInstruction,
          generation_config: generationConfig,
          store: false,
          stream: true,
        },
        {
          signal: request.signal,
          timeout_ms: request.timeoutMs,
          maxRetries: 1,
        },
      );

      for await (const event of stream) {
        if (request.signal.aborted) {
          break;
        }

        if (event.event_type === "step.delta") {
          const delta = event.delta;
          if (!delta) continue;

          if (delta.type === "text" && delta.text) {
            yield { type: "delta", text: delta.text };
          } else if (delta.type === "thought_summary") {
            const content = delta.content;
            if (content && content.type === "text" && content.text) {
              yield { type: "thought", text: content.text };
            }
          } else if (delta.type === "thought_signature" && delta.signature) {
            yield { type: "thought_signature", signature: delta.signature };
          }
        } else if (event.event_type === "interaction.completed") {
          const usage = event.interaction?.usage;
          yield {
            type: "complete",
            interactionId: event.interaction?.id,
            usage: usage
              ? {
                  inputTokens: usage.total_input_tokens,
                  outputTokens: usage.total_output_tokens,
                  thoughtTokens: usage.total_thought_tokens,
                  totalTokens: usage.total_tokens,
                }
              : undefined,
          };
        } else if (event.event_type === "error") {
          throw new AIProviderError(
            event.error?.message || "Gemini stream encountered an error.",
            { statusCode: 502, code: event.error?.code || "GEMINI_STREAM_ERROR" },
          );
        }
      }
    } catch (error) {
      if (error instanceof AIProviderError) throw error;
      if (request.signal.aborted) return;

      const status =
        typeof (error as { statusCode?: number; status?: number })?.statusCode === "number"
          ? (error as { statusCode: number }).statusCode
          : typeof (error as { status?: number })?.status === "number"
            ? (error as { status: number }).status
            : 502;
      const rawMsg = error instanceof Error ? error.message : String(error);

      if (status === 401 || status === 403 || /api key/i.test(rawMsg)) {
        throw new AIProviderError(
          "Gemini API authentication failed. Please verify that GEMINI_API_KEY in .env.local is valid and enabled.",
          { statusCode: 401, code: "INVALID_API_KEY", missingEnvVar: "GEMINI_API_KEY", cause: error },
        );
      }
      if (status === 429) {
        throw new AIProviderError(
          "Gemini API rate limit or quota exceeded. Wait a moment before retrying or switch to Gemini 3.5 Flash-Lite.",
          { statusCode: 429, code: "RATE_LIMITED", cause: error },
        );
      }
      if (status === 503) {
        throw new AIProviderError(
          `${request.model} is temporarily experiencing high demand (503). Please retry shortly or switch to Gemini 3.5 Flash-Lite.`,
          { statusCode: 503, code: "MODEL_OVERLOADED", cause: error },
        );
      }
      throw new AIProviderError(`Gemini request failed: ${rawMsg}`, {
        statusCode: status >= 400 && status < 600 ? status : 502,
        code: "GEMINI_API_ERROR",
        cause: error,
      });
    }
  }
}
