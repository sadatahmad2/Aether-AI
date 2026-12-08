"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Check,
  Cpu,
  Download,
  Loader2,
  MoreHorizontal,
  PanelLeftClose,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import { groupConversationsByDate } from "@/lib/client/date-groups";
import type { ConversationSummary, ProviderStatus, UserProfile } from "@/types/chat";
import { AetherLogo } from "./AetherLogo";

interface SidebarProps {
  desktopOpen: boolean;
  mobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
  onToggleDesktop: () => void;
  conversations: ConversationSummary[];
  loadingConversations: boolean;
  activeConversationId: string | null;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  showArchived: boolean;
  onToggleArchivedView: (showArchived: boolean) => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onTogglePin: (id: string, nextPinned: boolean) => Promise<void>;
  onToggleArchive: (id: string, nextArchived: boolean) => Promise<void>;
  onExportConversation: (id: string) => Promise<void>;
  onRequestDeleteConversation: (conv: ConversationSummary) => void;
  onOpenModels: () => void;
  onOpenSettings: () => void;
  user: UserProfile | null;
  providers: ProviderStatus[];
  searchInputRef: React.RefObject<HTMLInputElement | null>;
}

function SidebarContent({
  onCloseMobileDrawer,
  onToggleDesktop,
  isMobile,
  conversations,
  loadingConversations,
  activeConversationId,
  searchQuery,
  onSearchChange,
  showArchived,
  onToggleArchivedView,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onTogglePin,
  onToggleArchive,
  onExportConversation,
  onRequestDeleteConversation,
  onOpenModels,
  onOpenSettings,
  user,
  providers,
  searchInputRef,
}: Omit<SidebarProps, "desktopOpen" | "mobileDrawerOpen"> & { isMobile: boolean }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  const groups = useMemo(() => groupConversationsByDate(conversations), [conversations]);
  const hasConfiguredProvider = providers.some((p) => p.configured);

  useEffect(() => {
    if (!menuOpenId) return;
    const onClickOutside = () => setMenuOpenId(null);
    window.addEventListener("click", onClickOutside);
    return () => window.removeEventListener("click", onClickOutside);
  }, [menuOpenId]);

  const commitRename = async (id: string) => {
    const trimmed = editingTitle.trim();
    setEditingId(null);
    if (!trimmed) return;
    await onRenameConversation(id, trimmed);
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg-sidebar)] text-[var(--text-primary)]">
      {/* Brand + Collapse Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 pt-3.5 pb-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <AetherLogo size={30} decorative />
          <div className="min-w-0">
            <span className="block truncate text-sm font-bold tracking-tight">
              Aether AI
            </span>
            <span className="block truncate text-[11px] text-[var(--text-secondary)]">
              Workspace
            </span>
          </div>
        </div>
        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobileDrawer}
            aria-label="Close navigation menu"
            autoFocus
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleDesktop}
            aria-label="Collapse sidebar"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Primary Action: New Chat */}
      <div className="px-3 pb-2.5 space-y-2">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            if (isMobile) onCloseMobileDrawer();
          }}
          className="aether-btn-primary flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm shadow-sm"
        >
          <span className="inline-flex items-center gap-2">
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Chat</span>
          </span>
          <kbd className="hidden sm:inline-block rounded bg-black/20 px-1.5 py-0.5 font-mono text-[10px]">
            ⌘⇧O
          </kbd>
        </button>

        {/* Search Conversations */}
        <search>
          <label htmlFor={isMobile ? "mobile-chat-search" : "desktop-chat-search"} className="visually-hidden">
            Search conversations
          </label>
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute start-3 h-3.5 w-3.5 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <input
              ref={isMobile ? undefined : searchInputRef}
              id={isMobile ? "mobile-chat-search" : "desktop-chat-search"}
              type="search"
              placeholder="Search chats..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 ps-8 pe-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)]"
            />
          </div>
        </search>

        {/* Active / Archived Tabs */}
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-xs">
          <button
            type="button"
            aria-pressed={!showArchived}
            onClick={() => onToggleArchivedView(false)}
            className={`rounded-lg py-1 font-medium transition-colors ${
              !showArchived
                ? "bg-[color-mix(in_oklab,var(--accent-primary)_16%,transparent)] text-[var(--accent-primary)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Recent
          </button>
          <button
            type="button"
            aria-pressed={showArchived}
            onClick={() => onToggleArchivedView(true)}
            className={`rounded-lg py-1 font-medium transition-colors ${
              showArchived
                ? "bg-[color-mix(in_oklab,var(--accent-primary)_16%,transparent)] text-[var(--accent-primary)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Archived
          </button>
        </div>
      </div>

      {/* Conversation List */}
      <nav aria-label="Conversation history" className="flex-1 overflow-y-auto px-2.5 py-1 space-y-4">
        {loadingConversations ? (
          <div className="space-y-2 px-1.5 pt-2" aria-label="Loading conversations">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-9 animate-pulse rounded-xl bg-[var(--bg-hover)]"
              />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-[var(--text-secondary)]">
            {searchQuery
              ? "No conversations match your search."
              : showArchived
                ? "No archived conversations yet."
                : "Start a conversation to see your history here."}
          </div>
        ) : (
          groups.map((group) => (
            <div key={group.label}>
              <h2 className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {group.label}
              </h2>
              <ul className="space-y-0.5">
                {group.items.map((conv) => {
                  const isActive = conv.id === activeConversationId;
                  const isEditing = editingId === conv.id;
                  const menuOpen = menuOpenId === conv.id;

                  return (
                    <li key={conv.id} className="relative group">
                      {isEditing ? (
                        <div className="flex items-center gap-1 rounded-xl border border-[var(--accent-primary)] bg-[var(--bg-surface)] px-2 py-1">
                          <label htmlFor={`rename-${conv.id}`} className="visually-hidden">
                            Rename conversation
                          </label>
                          <input
                            id={`rename-${conv.id}`}
                            type="text"
                            autoFocus
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                                void commitRename(conv.id);
                              } else if (e.key === "Escape") {
                                setEditingId(null);
                              }
                            }}
                            onBlur={() => void commitRename(conv.id)}
                            className="w-full bg-transparent text-xs outline-none"
                          />
                          <button
                            type="button"
                            aria-label="Save title"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => void commitRename(conv.id)}
                            className="text-[var(--success)]"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <div
                          className={`flex items-center rounded-xl transition-colors ${
                            isActive
                              ? "bg-[color-mix(in_oklab,var(--accent-primary)_14%,transparent)] text-[var(--text-primary)]"
                              : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectConversation(conv.id);
                              if (isMobile) onCloseMobileDrawer();
                            }}
                            aria-current={isActive ? "page" : undefined}
                            className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-start text-xs font-medium"
                          >
                            {conv.isPinned && (
                              <Pin
                                className="h-3 w-3 shrink-0 text-[var(--accent-primary)]"
                                aria-hidden="true"
                              />
                            )}
                            <span className="truncate">{conv.title}</span>
                          </button>

                          <button
                            type="button"
                            aria-label={`Actions for ${conv.title}`}
                            aria-expanded={menuOpen}
                            onClick={(e) => {
                              e.stopPropagation();
                              setMenuOpenId((prev) => (prev === conv.id ? null : conv.id));
                            }}
                            className={`me-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] ${
                              menuOpen || isActive
                                ? "opacity-100"
                                : "opacity-0 group-hover:opacity-100 focus:opacity-100"
                            }`}
                          >
                            <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}

                      {menuOpen && (
                        <div
                          role="menu"
                          onClick={(e) => e.stopPropagation()}
                          className="absolute end-1 top-9 z-30 w-44 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1 shadow-xl text-xs"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuOpenId(null);
                              setEditingId(conv.id);
                              setEditingTitle(conv.title);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-[var(--bg-hover)]"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Rename</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuOpenId(null);
                              void onTogglePin(conv.id, !conv.isPinned);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-[var(--bg-hover)]"
                          >
                            {conv.isPinned ? (
                              <>
                                <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Unpin</span>
                              </>
                            ) : (
                              <>
                                <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Pin to top</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuOpenId(null);
                              void onToggleArchive(conv.id, !conv.isArchived);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-[var(--bg-hover)]"
                          >
                            {conv.isArchived ? (
                              <>
                                <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Unarchive</span>
                              </>
                            ) : (
                              <>
                                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Archive</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuOpenId(null);
                              void onExportConversation(conv.id);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-[var(--bg-hover)]"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Export Markdown</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuOpenId(null);
                              onRequestDeleteConversation(conv);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[var(--danger)] hover:bg-red-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </nav>

      {/* Bottom Utility Navigation */}
      <div className="border-t border-[var(--border-subtle)] p-2.5 space-y-1.5">
        <button
          type="button"
          onClick={() => {
            onOpenModels();
            if (isMobile) onCloseMobileDrawer();
          }}
          className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <span className="inline-flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Explore AI Models</span>
          </span>
          <span
            className={`h-2 w-2 rounded-full ${
              hasConfiguredProvider ? "bg-[var(--success)]" : "bg-[var(--warning)]"
            }`}
            title={hasConfiguredProvider ? "Provider active" : "Setup needed"}
          />
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            if (isMobile) onCloseMobileDrawer();
          }}
          className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-start hover:bg-[var(--bg-hover)]"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            {user ? (
              <span
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-slate-950"
                style={{ backgroundColor: user.avatarColor }}
                aria-hidden="true"
              >
                {user.displayName.slice(0, 1).toUpperCase()}
              </span>
            ) : (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold">
                {user?.displayName || "Explorer"}
              </span>
              <span className="block truncate text-[11px] text-[var(--text-secondary)]">
                {user?.email || "Local Workspace"}
              </span>
            </span>
          </span>
          <Settings className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function Sidebar(props: SidebarProps) {
  const drawerRef = useRef<HTMLDialogElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLElement | null>(null);

  const closeMobile = () => {
    const scroller = scrollerRef.current;
    if (scroller) {
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: "auto" });
    } else {
      drawerRef.current?.close();
      props.onCloseMobileDrawer();
    }
  };

  useEffect(() => {
    const drawer = drawerRef.current;
    const scroller = scrollerRef.current;
    if (!drawer || !scroller) return;

    let cancelled = false;

    const openDrawer = async () => {
      if (!drawer.open) drawer.showModal();
      if (!CSS.supports("scroll-initial-target", "nearest")) {
        scroller.scrollTo({ left: scroller.offsetWidth, behavior: "instant" });
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
      }
      if (!cancelled) {
        scroller.scrollTo({ left: 0, behavior: "auto" });
      }
    };

    if (props.mobileDrawerOpen) {
      void openDrawer();
    } else if (drawer.open) {
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: "auto" });
    }

    return () => {
      cancelled = true;
    };
  }, [props.mobileDrawerOpen]);

  useEffect(() => {
    const drawer = drawerRef.current;
    const scroller = scrollerRef.current;
    const sheet = sheetRef.current;
    if (!drawer || !scroller || !sheet) return;

    const visibleThreshold = 1 / Math.max(window.innerWidth, 320);
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry) return;
        if (entry.intersectionRatio < visibleThreshold && drawer.open) {
          drawer.close();
          props.onCloseMobileDrawer();
        }
      },
      { root: drawer, threshold: [visibleThreshold, 1] },
    );
    observer.observe(sheet);

    const onScrollFallback = () => {
      if (!CSS.supports("animation-timeline: scroll()") && sheet.offsetWidth > 0) {
        const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / sheet.offsetWidth));
        drawer.style.setProperty("--drawer-backdrop", String(ratio));
      }
    };
    if (!CSS.supports("animation-timeline: scroll()")) {
      scroller.addEventListener("scroll", onScrollFallback, { passive: true });
    }

    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", onScrollFallback);
    };
  }, [props]);

  return (
    <>
      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-label="Workspace sidebar"
        className={`hidden md:flex shrink-0 flex-col border-e border-[var(--border-subtle)] transition-[width] duration-200 ease-out overflow-hidden ${
          props.desktopOpen ? "w-72" : "w-0 border-e-0"
        }`}
      >
        <div className="h-full w-72">
          <SidebarContent {...props} isMobile={false} />
        </div>
      </aside>

      {/* Mobile Swipeable Top-Layer Navigation Drawer */}
      <dialog
        ref={drawerRef}
        id="mobile-sidebar-drawer"
        aria-label="Navigation drawer"
        onClick={(e) => {
          if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) {
            closeMobile();
          }
        }}
        onCancel={(e) => {
          if (e.cancelable) {
            e.preventDefault();
            closeMobile();
          }
        }}
        className="aether-drawer md:hidden"
      >
        <div ref={scrollerRef} className="aether-drawer-scroller">
          <nav ref={sheetRef} aria-label="Mobile workspace sidebar" className="aether-drawer-sheet">
            <SidebarContent
              {...props}
              onCloseMobileDrawer={closeMobile}
              isMobile={true}
            />
          </nav>
        </div>
      </dialog>
    </>
  );
}
