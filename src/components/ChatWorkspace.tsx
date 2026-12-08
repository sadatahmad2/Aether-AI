"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowDown,
  Code2,
  Download,
  FileSearch,
  KeyRound,
  Languages,
  Menu,
  Moon,
  PanelLeftOpen,
  Plus,
  Sigma,
  Sparkles,
  Sun,
} from "lucide-react";
import {
  buildConversationMarkdown,
  triggerFileDownload,
} from "@/lib/client/date-groups";
import {
  getResolvedColorScheme,
  subscribeColorScheme,
  toggleComfortColorScheme,
} from "@/lib/client/theme";
import type {
  AIProviderId,
  AttachmentSummary,
  ChatMessage,
  ChatStreamEvent,
  ConversationDetail,
  ConversationSummary,
  ProviderStatus,
  ThinkingLevelOption,
  UserProfile,
} from "@/types/chat";
import { AetherLogo } from "./AetherLogo";
import { AttachmentPreviewModal } from "./AttachmentPreviewModal";
import { ChatComposer } from "./ChatComposer";
import { ConfirmDialog } from "./ConfirmDialog";
import { ErrorBoundary } from "./ErrorBoundary";
import { MessageItem } from "./MessageItem";
import { ModelsModal } from "./ModelsModal";
import { SettingsModal } from "./SettingsModal";
import { ShortcutsModal } from "./ShortcutsModal";
import { Sidebar } from "./Sidebar";
import { ToastProvider, useToast } from "./ToastProvider";

const SUGGESTED_PROMPTS = [
  {
    icon: Code2,
    category: "Engineering",
    title: "Debug & refactor code",
    prompt:
      "Explain why race conditions happen in React useEffect data fetching and write a clean TypeScript AbortController pattern to prevent them.",
  },
  {
    icon: Sigma,
    category: "Math & Science",
    title: "Visual math intuition",
    prompt:
      "Explain Bayes' theorem with an intuitive medical testing example, include the LaTeX formula and a step-by-step calculation table.",
  },
  {
    icon: Languages,
    category: "Hindi & Hinglish",
    title: "Bilingual explanation",
    prompt:
      "Microservices aur monolithic architecture ke beech ka difference simple Hinglish mein samjhao, ek comparison table ke saath.",
  },
  {
    icon: FileSearch,
    category: "Research & Writing",
    title: "Structured synthesis",
    prompt:
      "Compare REST, GraphQL, and gRPC across latency, type safety, browser compatibility, and ideal use cases in a Markdown table.",
  },
];

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function ChatWorkspaceInner() {
  const { pushToast } = useToast();

  const [user, setUser] = useState<UserProfile | null>(null);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<AIProviderId>("gemini");
  const [selectedModel, setSelectedModel] = useState("gemini-3.5-flash-lite");
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevelOption>("medium");

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [composerValue, setComposerValue] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const renderedTheme = useSyncExternalStore(
    subscribeColorScheme,
    () => getResolvedColorScheme(),
    () => "dark" as const,
  );

  // Modals
  const [modelsModalOpen, setModelsModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<AttachmentSummary | null>(null);
  const [confirmDeleteConv, setConfirmDeleteConv] = useState<ConversationSummary | null>(null);
  const [confirmClearAllOpen, setConfirmClearAllOpen] = useState(false);

  // Voice TTS state
  const [ttsState, setTtsState] = useState<{
    messageId: string | null;
    status: "idle" | "playing" | "paused";
  }>({ messageId: null, status: "idle" });

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);

  const activeProviderStatus = useMemo(
    () => providers.find((p) => p.id === selectedProvider),
    [providers, selectedProvider],
  );

  const activeModelInfo = useMemo(
    () =>
      providers
        .flatMap((p) => p.models)
        .find((m) => m.provider === selectedProvider && m.id === selectedModel),
    [providers, selectedProvider, selectedModel],
  );

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const el = scrollContainerRef.current;
    if (!el) return;
    stickToBottomRef.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior });
    setShowScrollBottom(false);
  }, []);

  const handleThreadScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 96;
    stickToBottomRef.current = nearBottom;
    setShowScrollBottom(distanceFromBottom > 140);
  };

  useEffect(() => {
    if (stickToBottomRef.current) {
      const el = scrollContainerRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }
  }, [messages]);

  const fetchConversations = useCallback(
    async (query: string, archived: boolean) => {
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set("q", query.trim());
        if (archived) params.set("archived", "true");
        const res = await fetch(`/api/conversations?${params.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as { conversations: ConversationSummary[] };
        setConversations(data.conversations || []);
      } finally {
        setLoadingConversations(false);
      }
    },
    [],
  );

  const loadConversation = useCallback(
    async (id: string) => {
      setLoadingMessages(true);
      try {
        const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`);
        if (!res.ok) {
          setActiveConversationId(null);
          setMessages([]);
          window.history.replaceState(null, "", "/");
          return;
        }
        const data = (await res.json()) as { conversation: ConversationDetail };
        setActiveConversationId(data.conversation.id);
        setMessages(data.conversation.messages);
        setSelectedProvider(data.conversation.provider);
        setSelectedModel(data.conversation.model);
        window.history.replaceState(null, "", `/?c=${encodeURIComponent(data.conversation.id)}`);
        requestAnimationFrame(() => scrollToBottom("instant"));
      } finally {
        setLoadingMessages(false);
      }
    },
    [scrollToBottom],
  );

  // Initial workspace bootstrap
  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [sessionRes, modelsRes] = await Promise.all([
          fetch("/api/session"),
          fetch("/api/models"),
        ]);

        if (sessionRes.ok && active) {
          const sData = (await sessionRes.json()) as { user: UserProfile };
          setUser(sData.user);
          setThinkingLevel(sData.user.preferences.thinkingLevel);
        }

        if (modelsRes.ok && active) {
          const mData = (await modelsRes.json()) as {
            providers: ProviderStatus[];
            defaultSelection: { provider: AIProviderId; model: string };
          };
          setProviders(mData.providers || []);
          setSelectedProvider(mData.defaultSelection.provider);
          setSelectedModel(mData.defaultSelection.model);
        }

        const urlParams = new URLSearchParams(window.location.search);
        const convId = urlParams.get("c");
        if (convId && active) {
          await loadConversation(convId);
        }
      } catch {
        pushToast("Workspace init issue", "error", "Could not reach backend API.");
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadConversation, pushToast]);

  // Debounced conversation search & archived toggle
  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchConversations(searchQuery, showArchived);
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery, showArchived, fetchConversations]);

  // TTS Voice Playback controls
  const handleSpeakControl = useCallback(
    (
      messageId: string,
      text: string,
      action: "play" | "pause" | "resume" | "stop",
    ) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        pushToast("Text-to-Speech unavailable", "error", "Speech synthesis is not supported in this browser.");
        return;
      }

      const synth = window.speechSynthesis;

      if (action === "stop") {
        synth.cancel();
        setTtsState({ messageId: null, status: "idle" });
        return;
      }

      if (action === "pause") {
        synth.pause();
        setTtsState({ messageId, status: "paused" });
        return;
      }

      if (action === "resume") {
        synth.resume();
        setTtsState({ messageId, status: "playing" });
        return;
      }

      synth.cancel();
      const plain = text
        .replace(/```[\s\S]*?```/g, " Code block omitted. ")
        .replace(/[#*_`>$\\]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!plain) return;

      const utterance = new SpeechSynthesisUtterance(plain);
      utterance.lang = user?.preferences.voiceLanguage || "en-US";
      utterance.rate = user?.preferences.speechRate || 1.0;
      utterance.onend = () => setTtsState({ messageId: null, status: "idle" });
      utterance.onerror = () => setTtsState({ messageId: null, status: "idle" });

      setTtsState({ messageId, status: "playing" });
      synth.speak(utterance);
    },
    [pushToast, user?.preferences.speechRate, user?.preferences.voiceLanguage],
  );

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleNewChat = useCallback(() => {
    if (isStreaming) {
      abortControllerRef.current?.abort();
    }
    setActiveConversationId(null);
    setMessages([]);
    setComposerValue("");
    window.history.replaceState(null, "", "/");
    composerInputRef.current?.focus();
  }, [isStreaming]);

  const runChatStream = useCallback(
    async (payload: {
      conversationId?: string;
      mode: "send" | "regenerate" | "edit";
      message?: string;
      targetMessageId?: string;
      attachmentIds?: string[];
      optimisticAttachments?: AttachmentSummary[];
    }) => {
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsStreaming(true);
      stickToBottomRef.current = true;

      const tempUserId = `temp-user-${Date.now()}`;
      const tempAssistantId = `temp-assistant-${Date.now()}`;
      const now = new Date().toISOString();

      if (payload.mode === "send") {
        const userText = payload.message?.trim() || "Please analyze the attached file(s).";
        setMessages((prev) => [
          ...prev,
          {
            id: tempUserId,
            conversationId: payload.conversationId || "",
            userId: user?.id || "",
            role: "user",
            content: userText,
            thinkingSummary: null,
            thoughtSignature: null,
            interactionId: null,
            provider: null,
            model: null,
            status: "completed",
            errorMessage: null,
            tokenUsage: null,
            attachments: payload.optimisticAttachments || [],
            createdAt: now,
            updatedAt: now,
          },
          {
            id: tempAssistantId,
            conversationId: payload.conversationId || "",
            userId: user?.id || "",
            role: "assistant",
            content: "",
            thinkingSummary: null,
            thoughtSignature: null,
            interactionId: null,
            provider: selectedProvider,
            model: selectedModel,
            status: "streaming",
            errorMessage: null,
            tokenUsage: null,
            attachments: [],
            createdAt: now,
            updatedAt: now,
          },
        ]);
        setStreamingMessageId(tempAssistantId);
      } else if (payload.mode === "edit" && payload.targetMessageId) {
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === payload.targetMessageId);
          if (idx === -1) return prev;
          const updatedUser: ChatMessage = {
            ...prev[idx],
            content: payload.message || prev[idx].content,
          };
          return [
            ...prev.slice(0, idx),
            updatedUser,
            {
              id: tempAssistantId,
              conversationId: payload.conversationId || "",
              userId: user?.id || "",
              role: "assistant",
              content: "",
              thinkingSummary: null,
              thoughtSignature: null,
              interactionId: null,
              provider: selectedProvider,
              model: selectedModel,
              status: "streaming",
              errorMessage: null,
              tokenUsage: null,
              attachments: [],
              createdAt: now,
              updatedAt: now,
            },
          ];
        });
        setStreamingMessageId(tempAssistantId);
      } else if (payload.mode === "regenerate") {
        setMessages((prev) => {
          const idx = payload.targetMessageId
            ? prev.findIndex((m) => m.id === payload.targetMessageId)
            : prev.length - 1;
          const cutIndex = idx >= 0 ? idx : prev.length;
          return [
            ...prev.slice(0, cutIndex),
            {
              id: tempAssistantId,
              conversationId: payload.conversationId || "",
              userId: user?.id || "",
              role: "assistant",
              content: "",
              thinkingSummary: null,
              thoughtSignature: null,
              interactionId: null,
              provider: selectedProvider,
              model: selectedModel,
              status: "streaming",
              errorMessage: null,
              tokenUsage: null,
              attachments: [],
              createdAt: now,
              updatedAt: now,
            },
          ];
        });
        setStreamingMessageId(tempAssistantId);
      }

      let realAssistantId = tempAssistantId;
      let latestAssistantText = "";

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            conversationId: payload.conversationId,
            mode: payload.mode,
            message: payload.message,
            targetMessageId: payload.targetMessageId,
            provider: selectedProvider,
            model: selectedModel,
            attachmentIds: payload.attachmentIds,
            thinkingLevel,
          }),
        });

        if (!res.ok || !res.body) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `Request failed with HTTP ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() ?? "";

          for (const chunk of chunks) {
            const line = chunk.trim();
            if (!line.startsWith("data:")) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;

            const event = JSON.parse(jsonStr) as ChatStreamEvent;

            if (event.type === "meta") {
              realAssistantId = event.assistantMessageId;
              setStreamingMessageId(event.assistantMessageId);
              setActiveConversationId(event.conversationId);
              window.history.replaceState(
                null,
                "",
                `/?c=${encodeURIComponent(event.conversationId)}`,
              );

              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id === tempUserId) {
                    return {
                      ...m,
                      id: event.userMessageId,
                      conversationId: event.conversationId,
                    };
                  }
                  if (m.id === tempAssistantId) {
                    return {
                      ...m,
                      id: event.assistantMessageId,
                      conversationId: event.conversationId,
                    };
                  }
                  return m;
                }),
              );
            } else if (event.type === "thought") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === realAssistantId
                    ? { ...m, thinkingSummary: (m.thinkingSummary || "") + event.text }
                    : m,
                ),
              );
            } else if (event.type === "delta") {
              latestAssistantText += event.text;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === realAssistantId
                    ? { ...m, content: m.content + event.text }
                    : m,
                ),
              );
            } else if (event.type === "done") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === event.messageId
                    ? {
                        ...m,
                        status: event.status,
                        interactionId: event.interactionId ?? null,
                        tokenUsage: event.usage ?? null,
                      }
                    : m,
                ),
              );
              if (user?.preferences.autoSpeak && latestAssistantText) {
                handleSpeakControl(event.messageId, latestAssistantText, "play");
              }
            } else if (event.type === "error") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === (event.messageId || realAssistantId)
                    ? { ...m, status: "error", errorMessage: event.error }
                    : m,
                ),
              );
              pushToast("Generation notice", "error", event.error);
            }
          }
        }
      } catch (error) {
        if (controller.signal.aborted) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === realAssistantId ? { ...m, status: "stopped" } : m,
            ),
          );
        } else {
          const msg = error instanceof Error ? error.message : "Failed to stream response.";
          setMessages((prev) =>
            prev.map((m) =>
              m.id === realAssistantId
                ? { ...m, status: "error", errorMessage: msg }
                : m,
            ),
          );
          pushToast("Chat request failed", "error", msg);
        }
      } finally {
        abortControllerRef.current = null;
        setIsStreaming(false);
        setStreamingMessageId(null);
        void fetchConversations(searchQuery, showArchived);
      }
    },
    [
      fetchConversations,
      handleSpeakControl,
      pushToast,
      searchQuery,
      selectedModel,
      selectedProvider,
      showArchived,
      thinkingLevel,
      user?.id,
      user?.preferences.autoSpeak,
    ],
  );

  const handleSend = async (
    attachmentIds: string[],
    uploadedSummaries: AttachmentSummary[],
  ) => {
    const prompt = composerValue;
    setComposerValue("");
    await runChatStream({
      conversationId: activeConversationId || undefined,
      mode: "send",
      message: prompt,
      attachmentIds,
      optimisticAttachments: uploadedSummaries,
    });
  };

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
  };

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!desktopSidebarOpen) setDesktopSidebarOpen(true);
        searchInputRef.current?.focus();
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        handleNewChat();
      } else if (mod && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setDesktopSidebarOpen((prev) => !prev);
      } else if (mod && e.key === "/") {
        e.preventDefault();
        setShortcutsModalOpen((prev) => !prev);
      } else if (e.key === "Escape" && isStreaming) {
        handleStopStreaming();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [desktopSidebarOpen, handleNewChat, isStreaming]);

  const handleSelectModel = async (provider: AIProviderId, modelId: string) => {
    setSelectedProvider(provider);
    setSelectedModel(modelId);
    if (activeConversationId) {
      await fetch(`/api/conversations/${encodeURIComponent(activeConversationId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, model: modelId }),
      });
    }
  };

  const handleRenameConversation = async (id: string, title: string) => {
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    if (res.ok) {
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title } : c)),
      );
      pushToast("Conversation renamed", "success");
    }
  };

  const handleTogglePin = async (id: string, nextPinned: boolean) => {
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPinned: nextPinned }),
    });
    if (res.ok) {
      await fetchConversations(searchQuery, showArchived);
      pushToast(nextPinned ? "Pinned conversation" : "Unpinned conversation", "info");
    }
  };

  const handleToggleArchive = async (id: string, nextArchived: boolean) => {
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isArchived: nextArchived }),
    });
    if (res.ok) {
      if (activeConversationId === id && nextArchived) {
        handleNewChat();
      }
      await fetchConversations(searchQuery, showArchived);
      pushToast(nextArchived ? "Conversation archived" : "Conversation restored", "info");
    }
  };

  const handleDeleteConversationConfirmed = async () => {
    if (!confirmDeleteConv) return;
    const id = confirmDeleteConv.id;
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      if (activeConversationId === id) {
        handleNewChat();
      }
      await fetchConversations(searchQuery, showArchived);
      pushToast("Conversation deleted", "info");
    }
    setConfirmDeleteConv(null);
  };

  const handleExportConversation = async (id: string) => {
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`);
    if (!res.ok) return;
    const data = (await res.json()) as { conversation: ConversationDetail };
    const md = buildConversationMarkdown(data.conversation);
    const safeName = data.conversation.title.replace(/[^a-z0-9-_]+/gi, "_").slice(0, 48);
    triggerFileDownload(`${safeName || "chat"}.md`, md, "text/markdown;charset=utf-8");
    pushToast("Exported Markdown", "success");
  };

  const handleExportAllChats = async () => {
    const res = await fetch("/api/conversations?archived=all");
    if (!res.ok) return;
    const data = (await res.json()) as { conversations: ConversationSummary[] };
    const details = await Promise.all(
      data.conversations.map(async (c) => {
        const r = await fetch(`/api/conversations/${encodeURIComponent(c.id)}`);
        if (!r.ok) return null;
        const d = (await r.json()) as { conversation: ConversationDetail };
        return d.conversation;
      }),
    );
    triggerFileDownload(
      `aether-ai-export-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(details.filter(Boolean), null, 2),
      "application/json;charset=utf-8",
    );
    pushToast("Exported all conversations", "success");
  };

  const handleClearAllChats = async () => {
    const res = await fetch("/api/conversations?confirm=true", { method: "DELETE" });
    if (res.ok) {
      handleNewChat();
      setConversations([]);
      pushToast("All conversations cleared", "info");
    }
    setConfirmClearAllOpen(false);
  };

  const handleUpdateProfile = async (updates: {
    displayName?: string;
    avatarColor?: string;
    preferences?: Partial<UserProfile["preferences"]>;
  }) => {
    const res = await fetch("/api/session", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    if (res.ok) {
      const data = (await res.json()) as { user: UserProfile };
      setUser(data.user);
      setThinkingLevel(data.user.preferences.thinkingLevel);
      pushToast("Settings saved", "success");
    }
  };

  const handleAuthAction = async (
    payload:
      | { action: "register"; email: string; password: string; displayName: string }
      | { action: "login"; email: string; password: string }
      | { action: "logout" },
  ) => {
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { user?: UserProfile; error?: string };
    if (!res.ok || !data.user) {
      throw new Error(data.error || "Authentication failed.");
    }
    setUser(data.user);
    if (payload.action === "login" || payload.action === "logout") {
      handleNewChat();
    }
    await fetchConversations(searchQuery, showArchived);
    pushToast(
      payload.action === "logout" ? "Signed out" : `Welcome, ${data.user.displayName}`,
      "success",
    );
  };

  const hasAnyProvider = providers.some((p) => p.configured);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <a href="#main-chat-area" className="visually-hidden rounded-lg bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium shadow-lg focus:fixed focus:start-3 focus:top-3 focus:z-50">
        Skip to chat
      </a>

      {/* Left Sidebar (Desktop Collapsible + Mobile Swipeable Drawer) */}
      <Sidebar
        desktopOpen={desktopSidebarOpen}
        mobileDrawerOpen={mobileDrawerOpen}
        onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
        onToggleDesktop={() => setDesktopSidebarOpen((prev) => !prev)}
        conversations={conversations}
        loadingConversations={loadingConversations}
        activeConversationId={activeConversationId}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        showArchived={showArchived}
        onToggleArchivedView={setShowArchived}
        onNewChat={handleNewChat}
        onSelectConversation={(id) => void loadConversation(id)}
        onRenameConversation={handleRenameConversation}
        onTogglePin={handleTogglePin}
        onToggleArchive={handleToggleArchive}
        onExportConversation={handleExportConversation}
        onRequestDeleteConversation={(conv) => setConfirmDeleteConv(conv)}
        onOpenModels={() => setModelsModalOpen(true)}
        onOpenSettings={() => setSettingsModalOpen(true)}
        user={user}
        providers={providers}
        searchInputRef={searchInputRef}
      />

      {/* Main Chat Workspace */}
      <main id="main-chat-area" tabIndex={-1} className="aether-aura relative flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[color-mix(in_oklab,var(--bg-canvas)_84%,transparent)] px-3 backdrop-blur-md sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            {/* Mobile Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileDrawerOpen}
              aria-controls="mobile-sidebar-drawer"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            {/* Desktop Expand Sidebar Trigger */}
            {!desktopSidebarOpen && (
              <button
                type="button"
                onClick={() => setDesktopSidebarOpen(true)}
                aria-label="Expand sidebar"
                className="hidden md:inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            {/* Active Model Badge Button */}
            <button
              type="button"
              onClick={() => setModelsModalOpen(true)}
              className="inline-flex min-w-0 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--border-strong)]"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span className="truncate">{activeModelInfo?.name || selectedModel}</span>
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  activeProviderStatus?.configured ? "bg-[var(--success)]" : "bg-[var(--warning)]"
                }`}
                aria-hidden="true"
              />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {activeConversationId && (
              <button
                type="button"
                onClick={() => void handleExportConversation(activeConversationId)}
                aria-label="Export conversation as Markdown"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Export</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleNewChat}
              aria-label="New chat"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] sm:hidden"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                toggleComfortColorScheme();
              }}
              aria-label={
                renderedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"
              }
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              {renderedTheme === "dark" ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {/* Scrollable Message Thread or Welcome Screen */}
        <div
          ref={scrollContainerRef}
          onScroll={handleThreadScroll}
          className="relative flex-1 overflow-y-auto"
        >
          {loadingMessages ? (
            <div className="mx-auto max-w-4xl space-y-5 p-5 sm:p-8" aria-label="Loading messages">
              {[1, 2, 3].map((i) => (
                <div key={i} className="space-y-2.5">
                  <div className="h-4 w-24 animate-pulse rounded bg-[var(--bg-hover)]" />
                  <div className="h-20 animate-pulse rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]" />
                </div>
              ))}
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto flex min-h-full max-w-4xl flex-col items-center justify-center px-4 py-10 sm:px-6">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] shadow-sm">
                <AetherLogo size={18} decorative />
                <span>Aether Intelligence Workspace</span>
              </div>

              <h1 className="text-center text-2xl font-bold tracking-tight sm:text-4xl">
                {getTimeGreeting()},{" "}
                <span className="bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] bg-clip-text text-transparent">
                  {user?.displayName || "Explorer"}
                </span>
              </h1>
              <p className="mt-2.5 max-w-xl text-center text-sm text-[var(--text-secondary)] sm:text-base">
                Ask deep questions, debug code, analyze PDFs & CSVs, or converse naturally in English, Hindi, or Hinglish.
              </p>

              {/* Honest API Credential Banner when unconfigured */}
              {providers.length > 0 && !hasAnyProvider && (
                <div
                  role="status"
                  className="mt-6 w-full max-w-2xl rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs sm:text-sm"
                >
                  <div className="flex items-start gap-3">
                    <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-[var(--warning)]" aria-hidden="true" />
                    <div className="space-y-1.5">
                      <p className="font-semibold text-[var(--text-primary)]">
                        Connect a real AI provider to start chatting
                      </p>
                      <p className="text-[var(--text-secondary)] leading-relaxed">
                        No server API keys are currently set. Add{" "}
                        <code className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[11px]">
                          GEMINI_API_KEY
                        </code>{" "}
                        (recommended),{" "}
                        <code className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[11px]">
                          OPENAI_API_KEY
                        </code>
                        ,{" "}
                        <code className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[11px]">
                          ANTHROPIC_API_KEY
                        </code>
                        , or{" "}
                        <code className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[11px]">
                          OLLAMA_BASE_URL
                        </code>{" "}
                        to <code className="font-mono text-[11px]">.env.local</code> and restart the server.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Suggested Prompts Grid */}
              <div className="mt-8 grid w-full max-w-3xl gap-3 sm:grid-cols-2">
                {SUGGESTED_PROMPTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => {
                        setComposerValue(item.prompt);
                        composerInputRef.current?.focus();
                      }}
                      className="group flex flex-col items-start gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-start transition-all hover:-translate-y-0.5 hover:border-[var(--accent-primary)] hover:shadow-md"
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-primary)]">
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{item.category}</span>
                        </span>
                      </div>
                      <p className="text-sm font-semibold">{item.title}</p>
                      <p className="line-clamp-2 text-xs text-[var(--text-secondary)]">
                        {item.prompt}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-4xl space-y-2 px-2 py-6 sm:px-4">
              {messages.map((msg) => (
                <MessageItem
                  key={msg.id}
                  message={msg}
                  isStreaming={isStreaming && msg.id === streamingMessageId}
                  ttsState={ttsState}
                  onCopyMessage={(content) => {
                    void navigator.clipboard.writeText(content);
                    pushToast("Copied to clipboard", "success");
                  }}
                  onEditUserMessage={async (messageId, nextContent) => {
                    await runChatStream({
                      conversationId: activeConversationId || undefined,
                      mode: "edit",
                      targetMessageId: messageId,
                      message: nextContent,
                    });
                  }}
                  onRegenerate={async (assistantMessageId) => {
                    await runChatStream({
                      conversationId: activeConversationId || undefined,
                      mode: "regenerate",
                      targetMessageId: assistantMessageId,
                    });
                  }}
                  onSpeakControl={handleSpeakControl}
                  onInspectAttachment={(att) => setPreviewAttachment(att)}
                />
              ))}
            </div>
          )}

          {/* Floating Scroll-to-Bottom Button */}
          {showScrollBottom && (
            <div className="sticky bottom-4 flex justify-center pointer-events-none">
              <button
                type="button"
                onClick={() => scrollToBottom("smooth")}
                aria-label="Scroll to latest message"
                className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-medium shadow-lg hover:border-[var(--accent-primary)]"
              >
                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Jump to bottom</span>
              </button>
            </div>
          )}
        </div>

        {/* Bottom Composer */}
        <ChatComposer
          value={composerValue}
          onChange={setComposerValue}
          onSend={handleSend}
          onStopStreaming={handleStopStreaming}
          isStreaming={isStreaming}
          providers={providers}
          selectedProvider={selectedProvider}
          selectedModel={selectedModel}
          onSelectModel={(prov, mod) => void handleSelectModel(prov, mod)}
          thinkingLevel={thinkingLevel}
          onThinkingLevelChange={setThinkingLevel}
          voiceLanguage={user?.preferences.voiceLanguage || "en-US"}
          sendOnEnter={user?.preferences.sendOnEnter ?? true}
          onToast={(title, tone, desc) => pushToast(title, tone, desc)}
          inputRef={composerInputRef}
        />
      </main>

      {/* Modals */}
      <ModelsModal
        open={modelsModalOpen}
        providers={providers}
        selectedProvider={selectedProvider}
        selectedModel={selectedModel}
        onSelectModel={(prov, mod) => void handleSelectModel(prov, mod)}
        onClose={() => setModelsModalOpen(false)}
      />

      <SettingsModal
        open={settingsModalOpen}
        user={user}
        providers={providers}
        onUpdateProfile={handleUpdateProfile}
        onAuthAction={handleAuthAction}
        onExportAllChats={() => void handleExportAllChats()}
        onRequestClearAllChats={() => setConfirmClearAllOpen(true)}
        onClose={() => setSettingsModalOpen(false)}
      />

      <ShortcutsModal
        open={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
      />

      <AttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteConv)}
        title="Delete conversation?"
        description={`"${confirmDeleteConv?.title || "This conversation"}" and all of its messages will be permanently removed.`}
        confirmLabel="Delete"
        destructive
        onConfirm={() => void handleDeleteConversationConfirmed()}
        onClose={() => setConfirmDeleteConv(null)}
      />

      <ConfirmDialog
        open={confirmClearAllOpen}
        title="Clear all conversations?"
        description="This permanently deletes all active and archived conversations in your workspace. This action cannot be undone."
        confirmLabel="Clear Everything"
        destructive
        onConfirm={() => void handleClearAllChats()}
        onClose={() => setConfirmClearAllOpen(false)}
      />
    </div>
  );
}

export function ChatWorkspace() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <ChatWorkspaceInner />
      </ToastProvider>
    </ErrorBoundary>
  );
}
