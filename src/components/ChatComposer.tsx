"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Brain,
  FileText,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Square,
  X,
} from "lucide-react";
import { formatBytes } from "@/lib/client/date-groups";
import type {
  AIProviderId,
  AttachmentSummary,
  ProviderStatus,
  ThinkingLevelOption,
} from "@/types/chat";

const SUPPORTED_ACCEPT =
  ".pdf,.txt,.md,.csv,.tsv,.json,.ts,.tsx,.js,.jsx,.py,.html,.css,.sql,.yaml,.yml,.xml,.png,.jpg,.jpeg,.webp,.gif";

interface PendingAttachmentItem {
  localId: string;
  fileName: string;
  sizeBytes: number;
  mimeType: string;
  status: "uploading" | "ready" | "error";
  errorMessage?: string;
  serverAttachment?: AttachmentSummary;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: (attachmentIds: string[], uploadedSummaries: AttachmentSummary[]) => Promise<void>;
  onStopStreaming: () => void;
  isStreaming: boolean;
  providers: ProviderStatus[];
  selectedProvider: AIProviderId;
  selectedModel: string;
  onSelectModel: (provider: AIProviderId, modelId: string) => void;
  thinkingLevel: ThinkingLevelOption;
  onThinkingLevelChange: (level: ThinkingLevelOption) => void;
  voiceLanguage: string;
  sendOnEnter: boolean;
  onToast: (title: string, tone: "info" | "success" | "error", description?: string) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
}

export function ChatComposer({
  value,
  onChange,
  onSend,
  onStopStreaming,
  isStreaming,
  providers,
  selectedProvider,
  selectedModel,
  onSelectModel,
  thinkingLevel,
  onThinkingLevelChange,
  voiceLanguage,
  sendOnEnter,
  onToast,
  inputRef,
}: ChatComposerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const growWrapRef = useRef<HTMLDivElement | null>(null);

  const [pendingFiles, setPendingFiles] = useState<PendingAttachmentItem[]>([]);
  const [dragActive, setDragActive] = useState(false);

  const [voiceMode, setVoiceMode] = useState<"idle" | "listening" | "transcribing">("idle");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const voiceBaseTextRef = useRef("");
  const finalVoiceTextRef = useRef("");

  const currentModelDef = providers
    .flatMap((p) => p.models)
    .find((m) => m.provider === selectedProvider && m.id === selectedModel);

  useEffect(() => {
    if (growWrapRef.current && !CSS.supports("field-sizing", "content")) {
      growWrapRef.current.dataset.replicatedValue = value;
    }
  }, [value]);

  useEffect(() => {
    if (voiceMode !== "listening") {
      return;
    }
    const timer = setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [voiceMode]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const uploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const currentCount = pendingFiles.filter((f) => f.status !== "error").length;
    if (currentCount + files.length > 5) {
      onToast("Attachment limit reached", "error", "You can attach up to 5 files per message.");
      return;
    }

    for (const file of files) {
      const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setPendingFiles((prev) => [
        ...prev,
        {
          localId,
          fileName: file.name,
          sizeBytes: file.size,
          mimeType: file.type || "application/octet-stream",
          status: "uploading",
        },
      ]);

      const formData = new FormData();
      formData.append("files", file);

      try {
        const res = await fetch("/api/files", {
          method: "POST",
          body: formData,
        });
        const data = (await res.json()) as {
          attachments?: AttachmentSummary[];
          error?: string;
        };
        if (!res.ok || !data.attachments?.[0]) {
          const errMsg = data.error || "File upload failed.";
          setPendingFiles((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? { ...item, status: "error", errorMessage: errMsg }
                : item,
            ),
          );
          onToast(`Could not attach ${file.name}`, "error", errMsg);
        } else {
          const uploaded = data.attachments[0];
          setPendingFiles((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? {
                    ...item,
                    status: "ready",
                    mimeType: uploaded.mimeType,
                    serverAttachment: uploaded,
                  }
                : item,
            ),
          );
        }
      } catch {
        setPendingFiles((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? { ...item, status: "error", errorMessage: "Network upload error." }
              : item,
          ),
        );
        onToast(`Upload error for ${file.name}`, "error", "Please try again.");
      }
    }
  };

  const stopVoiceInput = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
      setVoiceMode("idle");
      setInterimTranscript("");
      return;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  const startVoiceInput = async () => {
    if (voiceMode === "listening") {
      stopVoiceInput();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = voiceLanguage || "en-US";
        rec.continuous = true;
        rec.interimResults = true;

        voiceBaseTextRef.current = value.trim() ? `${value.trim()} ` : "";
        finalVoiceTextRef.current = "";

        rec.onresult = (event) => {
          let interim = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            const text = res[0]?.transcript || "";
            if (res.isFinal) {
              finalVoiceTextRef.current += `${text.trim()} `;
            } else {
              interim += text;
            }
          }
          setInterimTranscript(interim);
          const combined = `${voiceBaseTextRef.current}${finalVoiceTextRef.current}${interim}`.trimStart();
          onChange(combined);
        };

        rec.onerror = (ev) => {
          setVoiceMode("idle");
          setInterimTranscript("");
          recognitionRef.current = null;
          if (ev.error && ev.error !== "aborted" && ev.error !== "no-speech") {
            onToast("Voice input error", "error", `Microphone status: ${ev.error}`);
          }
        };

        rec.onend = () => {
          recognitionRef.current = null;
          setVoiceMode("idle");
          setInterimTranscript("");
        };

        recognitionRef.current = rec;
        setRecordingSeconds(0);
        rec.start();
        setVoiceMode("listening");
        return;
      } catch {
        // Fall through to MediaRecorder fallback
      }
    }

    // Fallback: MediaRecorder -> /api/voice/transcribe
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onToast(
        "Voice input unsupported",
        "error",
        "Your browser does not support Web Speech or microphone recording.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) mediaChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaRecorderRef.current = null;
        const blob = new Blob(mediaChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        mediaChunksRef.current = [];

        if (blob.size < 500) {
          setVoiceMode("idle");
          return;
        }

        setVoiceMode("transcribing");
        try {
          const formData = new FormData();
          formData.append("audio", blob, "recording.webm");
          formData.append("language", voiceLanguage);

          const res = await fetch("/api/voice/transcribe", {
            method: "POST",
            body: formData,
          });
          const data = (await res.json()) as { text?: string; error?: string };
          if (!res.ok || !data.text) {
            onToast(
              "Transcription unavailable",
              "error",
              data.error || "Could not transcribe recorded audio.",
            );
          } else {
            const prefix = value.trim() ? `${value.trim()} ` : "";
            onChange(`${prefix}${data.text}`);
          }
        } catch {
          onToast("Transcription failed", "error", "Could not reach transcription endpoint.");
        } finally {
          setVoiceMode("idle");
        }
      };

      setRecordingSeconds(0);
      recorder.start();
      setVoiceMode("listening");
    } catch {
      onToast(
        "Microphone access denied",
        "error",
        "Allow microphone permissions in your browser to dictate messages.",
      );
      setVoiceMode("idle");
    }
  };

  const readyAttachmentIds = pendingFiles
    .filter((f) => f.status === "ready" && f.serverAttachment)
    .map((f) => f.serverAttachment!.id);

  const readySummaries = pendingFiles
    .filter((f) => f.status === "ready" && f.serverAttachment)
    .map((f) => f.serverAttachment!);

  const isUploading = pendingFiles.some((f) => f.status === "uploading");
  const canSend =
    !isStreaming &&
    !isUploading &&
    (value.trim().length > 0 || readyAttachmentIds.length > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    if (voiceMode === "listening") {
      stopVoiceInput();
    }
    const ids = [...readyAttachmentIds];
    const summaries = [...readySummaries];
    setPendingFiles([]);
    await onSend(ids, summaries);
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-3 pb-3 pt-1 sm:px-5 sm:pb-5">
      <form
        id="chat-composer-form"
        onSubmit={handleSubmit}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files?.length) {
            void uploadFiles(e.dataTransfer.files);
          }
        }}
        className={`relative rounded-2xl border bg-[var(--bg-surface)] shadow-lg transition-colors ${
          dragActive
            ? "border-[var(--accent-primary)] bg-[color-mix(in_oklab,var(--accent-primary)_6%,var(--bg-surface))]"
            : "border-[var(--border-strong)] focus-within:border-[var(--accent-primary)]"
        }`}
      >
        {/* Voice Recording Banner */}
        {voiceMode !== "idle" && (
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[color-mix(in_oklab,var(--accent-primary)_10%,transparent)] px-3.5 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="aether-thinking-dot inline-block h-2.5 w-2.5 rounded-full bg-red-500" />
              <span className="font-medium">
                {voiceMode === "transcribing"
                  ? "Transcribing speech..."
                  : `Listening (${voiceLanguage}) · ${recordingSeconds}s`}
              </span>
              {interimTranscript && (
                <span className="truncate text-[var(--text-secondary)] italic">
                  “{interimTranscript}”
                </span>
              )}
            </div>
            {voiceMode === "listening" && (
              <button
                type="button"
                onClick={stopVoiceInput}
                className="rounded-lg bg-red-500/15 px-2.5 py-1 font-medium text-[var(--danger)] hover:bg-red-500/25"
              >
                Stop Mic
              </button>
            )}
          </div>
        )}

        {/* Attachment Preview Chips */}
        {pendingFiles.length > 0 && (
          <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
            {pendingFiles.map((file) => (
              <div
                key={file.localId}
                className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs ${
                  file.status === "error"
                    ? "border-red-500/40 bg-red-500/10 text-[var(--danger)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                }`}
              >
                {file.status === "uploading" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]" aria-hidden="true" />
                ) : file.mimeType.startsWith("image/") ? (
                  <ImageIcon className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                ) : (
                  <FileText className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                )}
                <span className="max-w-[11rem] truncate font-medium">
                  {file.fileName}
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {file.status === "error" ? "Failed" : formatBytes(file.sizeBytes)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPendingFiles((prev) => prev.filter((p) => p.localId !== file.localId))
                  }
                  aria-label={`Remove ${file.fileName}`}
                  className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Textarea Input */}
        <div className="px-4 pt-3.5 pb-2">
          <label htmlFor="chat-message-input" className="visually-hidden">
            Message Aether AI
          </label>
          <div ref={growWrapRef} className="aether-grow-wrap">
            <textarea
              ref={inputRef}
              id="chat-message-input"
              placeholder="Ask anything in English, Hindi, Hinglish, paste code, or drop a PDF/CSV..."
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onPaste={(e) => {
                if (e.clipboardData.files?.length) {
                  e.preventDefault();
                  void uploadFiles(e.clipboardData.files);
                }
              }}
              onKeyDown={(e) => {
                if (sendOnEnter && e.key === "Enter" && !e.shiftKey) {
                  // Modern Web Guidance: IME-safe enter submission
                  e.preventDefault();
                  if (e.nativeEvent.isComposing || e.keyCode === 229) {
                    return;
                  }
                  if (canSend) {
                    e.currentTarget.form?.requestSubmit();
                  }
                }
              }}
              rows={1}
              className="aether-composer-input text-sm sm:text-[0.95rem] placeholder:text-[var(--text-muted)]"
            />
          </div>
        </div>

        {/* Hidden File Input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={SUPPORTED_ACCEPT}
          aria-label="Attach files"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void uploadFiles(e.target.files);
            }
            e.target.value = "";
          }}
        />

        {/* Composer Bottom Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach PDF, CSV, TXT, code, or image"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Paperclip className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Attach</span>
            </button>

            <button
              type="button"
              onClick={() => void startVoiceInput()}
              disabled={voiceMode === "transcribing"}
              aria-pressed={voiceMode === "listening"}
              aria-label={voiceMode === "listening" ? "Stop voice dictation" : "Voice input"}
              className={`inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-colors ${
                voiceMode === "listening"
                  ? "bg-red-500/15 text-[var(--danger)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              {voiceMode === "transcribing" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : voiceMode === "listening" ? (
                <MicOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {voiceMode === "listening" ? "Stop" : "Voice"}
              </span>
            </button>

            {/* Compact Model Picker */}
            <label htmlFor="composer-model-select" className="visually-hidden">
              Select AI model
            </label>
            <select
              id="composer-model-select"
              value={`${selectedProvider}::${selectedModel}`}
              onChange={(e) => {
                const [prov, mod] = e.target.value.split("::");
                onSelectModel(prov as AIProviderId, mod);
              }}
              className="h-8 max-w-[11.5rem] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
            >
              {providers.map((provider) => (
                <optgroup
                  key={provider.id}
                  label={`${provider.name}${provider.configured ? "" : " (Key Required)"}`}
                >
                  {provider.models.map((m) => (
                    <option key={`${m.provider}::${m.id}`} value={`${m.provider}::${m.id}`}>
                      {m.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            {currentModelDef?.supportsThinking && (
              <div className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs">
                <Brain className="h-3.5 w-3.5 text-[var(--accent-secondary)]" aria-hidden="true" />
                <label htmlFor="composer-thinking-select" className="visually-hidden">
                  Thinking depth
                </label>
                <select
                  id="composer-thinking-select"
                  value={thinkingLevel}
                  onChange={(e) =>
                    onThinkingLevelChange(e.target.value as ThinkingLevelOption)
                  }
                  className="bg-transparent text-xs font-medium outline-none"
                >
                  <option value="off">Fast</option>
                  <option value="low">Low</option>
                  <option value="medium">Balanced</option>
                  <option value="high">Deep</option>
                </select>
              </div>
            )}
          </div>

          {/* Send / Stop Generation Action */}
          <div className="flex items-center gap-2">
            {isStreaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                aria-label="Stop generating response"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-red-500/15 px-3.5 text-xs font-semibold text-[var(--danger)] hover:bg-red-500/25 border border-red-500/30"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                aria-label="Send message"
                className="aether-btn-primary inline-flex h-9 w-9 items-center justify-center rounded-xl shadow-sm"
              >
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </form>
      <p className="mt-2 text-center text-[11px] text-[var(--text-muted)]">
        Aether AI can make mistakes. Verify critical code, math, and uploaded document facts.
      </p>
    </div>
  );
}
