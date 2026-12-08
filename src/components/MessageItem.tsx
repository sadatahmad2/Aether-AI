"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  Brain,
  Check,
  Copy,
  FileText,
  Image as ImageIcon,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { formatBytes, formatTimeShort } from "@/lib/client/date-groups";
import type { AttachmentSummary, ChatMessage } from "@/types/chat";
import { AetherLogo } from "./AetherLogo";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface MessageItemProps {
  message: ChatMessage;
  isStreaming: boolean;
  ttsState: {
    messageId: string | null;
    status: "idle" | "playing" | "paused";
  };
  onCopyMessage: (content: string) => void;
  onEditUserMessage: (messageId: string, nextContent: string) => Promise<void>;
  onRegenerate: (assistantMessageId: string) => Promise<void>;
  onSpeakControl: (
    messageId: string,
    text: string,
    action: "play" | "pause" | "resume" | "stop",
  ) => void;
  onInspectAttachment: (attachment: AttachmentSummary) => void;
}

export function MessageItem({
  message,
  isStreaming,
  ttsState,
  onCopyMessage,
  onEditUserMessage,
  onRegenerate,
  onSpeakControl,
  onInspectAttachment,
}: MessageItemProps) {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);

  const isUser = message.role === "user";
  const isSpeakingThis = ttsState.messageId === message.id && ttsState.status !== "idle";

  const handleCopy = () => {
    onCopyMessage(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleSubmitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    setEditing(false);
    await onEditUserMessage(message.id, trimmed);
  };

  return (
    <article
      aria-label={isUser ? "Your message" : "Aether AI response"}
      className={`group flex gap-3.5 px-3 py-4 sm:px-5 rounded-2xl transition-colors ${
        isUser ? "justify-end" : ""
      }`}
    >
      {!isUser && (
        <div className="mt-0.5 shrink-0">
          <AetherLogo size={30} decorative />
        </div>
      )}

      <div
        className={`min-w-0 ${
          isUser ? "max-w-[85%] sm:max-w-[75%]" : "flex-1 max-w-full"
        }`}
      >
        {/* Metadata Header */}
        <div
          className={`mb-1.5 flex items-center gap-2 text-xs text-[var(--text-secondary)] ${
            isUser ? "justify-end" : ""
          }`}
        >
          <span className="font-semibold text-[var(--text-primary)]">
            {isUser ? "You" : "Aether"}
          </span>
          {!isUser && message.model && (
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px]">
              {message.model}
            </span>
          )}
          {message.status === "stopped" && (
            <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-[var(--warning)]">
              Stopped
            </span>
          )}
          <time dateTime={message.createdAt} className="text-[11px] text-[var(--text-muted)]">
            {formatTimeShort(message.createdAt)}
          </time>
        </div>

        {/* Attached Files */}
        {message.attachments.length > 0 && (
          <div
            className={`mb-2 flex flex-wrap gap-2 ${
              isUser ? "justify-end" : ""
            }`}
          >
            {message.attachments.map((att) => (
              <button
                key={att.id}
                type="button"
                onClick={() => onInspectAttachment(att)}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs hover:border-[var(--accent-primary)]"
              >
                {att.mimeType.startsWith("image/") ? (
                  <ImageIcon className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                ) : (
                  <FileText className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                )}
                <span className="max-w-[14rem] truncate font-medium">
                  {att.fileName}
                </span>
                <span className="text-[var(--text-muted)]">
                  {formatBytes(att.sizeBytes)}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Thinking Summary Disclosure */}
        {!isUser && message.thinkingSummary && (
          <details className="mb-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs">
            <summary className="flex cursor-pointer items-center gap-2 font-medium text-[var(--text-secondary)]">
              <Brain className="h-3.5 w-3.5 text-[var(--accent-secondary)]" aria-hidden="true" />
              <span>Reasoning Trace</span>
            </summary>
            <div className="mt-2.5 whitespace-pre-wrap border-t border-[var(--border-subtle)] pt-2.5 leading-relaxed text-[var(--text-secondary)]">
              {message.thinkingSummary}
            </div>
          </details>
        )}

        {/* Main Content / Inline User Editor */}
        {isUser ? (
          editing ? (
            <form
              onSubmit={handleSubmitEdit}
              className="rounded-2xl border border-[var(--accent-primary)] bg-[var(--bg-elevated)] p-3 shadow-sm"
            >
              <label htmlFor={`edit-msg-${message.id}`} className="visually-hidden">
                Edit your message
              </label>
              <textarea
                id={`edit-msg-${message.id}`}
                autoFocus
                rows={3}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  } else if (e.key === "Escape") {
                    setEditing(false);
                    setDraft(message.content);
                  }
                }}
                className="w-full resize-y bg-transparent text-sm outline-none"
              />
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setDraft(message.content);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-3 py-1 text-xs hover:bg-[var(--bg-hover)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancel
                </button>
                <button
                  type="submit"
                  className="aether-btn-primary rounded-lg px-3 py-1 text-xs"
                >
                  Save & Resend
                </button>
              </div>
            </form>
          ) : (
            <div className="rounded-2xl rounded-tr-sm border border-[color-mix(in_oklab,var(--accent-primary)_26%,transparent)] bg-[color-mix(in_oklab,var(--accent-primary)_11%,var(--bg-surface))] px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words">
              {message.content}
            </div>
          )
        ) : (
          <div className="min-w-0">
            {message.content ? (
              <MarkdownRenderer content={message.content} />
            ) : isStreaming ? (
              <div className="flex items-center gap-2 py-2 text-sm text-[var(--text-secondary)]">
                <span className="aether-thinking-dot inline-block h-2.5 w-2.5 rounded-full bg-[var(--accent-primary)]" />
                <span>Thinking & streaming response...</span>
              </div>
            ) : null}

            {message.status === "error" && (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-red-500/35 bg-red-500/10 p-3.5 text-xs"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" aria-hidden="true" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="font-semibold text-[var(--danger)]">
                      Response could not be completed
                    </p>
                    <p className="text-[var(--text-primary)] leading-relaxed">
                      {message.errorMessage || "An unexpected provider error occurred."}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void onRegenerate(message.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium hover:bg-[var(--bg-hover)]"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        Retry
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Action Toolbar */}
        {!isStreaming && !editing && (
          <div
            className={`mt-2 flex flex-wrap items-center gap-1 text-xs text-[var(--text-secondary)] transition-opacity ${
              isUser
                ? "justify-end opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                : "opacity-85 group-hover:opacity-100 focus-within:opacity-100"
            }`}
          >
            {message.content && (
              <button
                type="button"
                onClick={handleCopy}
                aria-label="Copy message"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                    <span className="text-[var(--success)]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            )}

            {isUser ? (
              <button
                type="button"
                onClick={() => {
                  setDraft(message.content);
                  setEditing(true);
                }}
                aria-label="Edit message"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Edit</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void onRegenerate(message.id)}
                  aria-label="Regenerate response"
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Regenerate</span>
                </button>

                {message.content && (
                  <div className="inline-flex items-center gap-0.5">
                    {!isSpeakingThis ? (
                      <button
                        type="button"
                        onClick={() => onSpeakControl(message.id, message.content, "play")}
                        aria-label="Read aloud"
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      >
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Listen</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            onSpeakControl(
                              message.id,
                              message.content,
                              ttsState.status === "playing" ? "pause" : "resume",
                            )
                          }
                          aria-label={
                            ttsState.status === "playing" ? "Pause audio" : "Resume audio"
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[color-mix(in_oklab,var(--accent-primary)_16%,transparent)] px-2 py-1 text-[var(--accent-primary)]"
                        >
                          {ttsState.status === "playing" ? (
                            <>
                              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Pause</span>
                            </>
                          ) : (
                            <>
                              <Play className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Resume</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onSpeakControl(message.id, message.content, "stop")}
                          aria-label="Stop audio"
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[var(--danger)] hover:bg-red-500/10"
                        >
                          <Square className="h-3 w-3" aria-hidden="true" />
                          <span>Stop</span>
                        </button>
                      </>
                    )}
                  </div>
                )}

                {message.tokenUsage?.totalTokens && (
                  <span className="ms-auto hidden sm:inline-block font-mono text-[10px] text-[var(--text-muted)]">
                    {message.tokenUsage.totalTokens.toLocaleString()} tok
                  </span>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
