"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  LogOut,
  Monitor,
  Moon,
  Settings,
  Sliders,
  Sun,
  Trash2,
  User,
  Volume2,
  X,
} from "lucide-react";
import {
  applyThemePreference,
  getStoredThemePreference,
  getSystemColorScheme,
  subscribeColorScheme,
  type ThemePreference,
} from "@/lib/client/theme";
import type {
  AIProviderId,
  ProviderStatus,
  ThinkingLevelOption,
  UserProfile,
} from "@/types/chat";

interface SettingsModalProps {
  open: boolean;
  user: UserProfile | null;
  providers: ProviderStatus[];
  onUpdateProfile: (updates: {
    displayName?: string;
    avatarColor?: string;
    preferences?: Partial<UserProfile["preferences"]>;
  }) => Promise<void>;
  onAuthAction: (
    payload:
      | { action: "register"; email: string; password: string; displayName: string }
      | { action: "login"; email: string; password: string }
      | { action: "logout" },
  ) => Promise<void>;
  onExportAllChats: () => void;
  onRequestClearAllChats: () => void;
  onClose: () => void;
}

type SettingsTab = "assistant" | "appearance" | "voice" | "account";

const VOICE_LANGUAGES = [
  { code: "en-US", label: "English (US)" },
  { code: "en-IN", label: "English / Hinglish (India)" },
  { code: "hi-IN", label: "Hindi (हिन्दी)" },
  { code: "en-GB", label: "English (UK)" },
  { code: "es-ES", label: "Spanish (Español)" },
  { code: "fr-FR", label: "French (Français)" },
  { code: "de-DE", label: "German (Deutsch)" },
  { code: "ja-JP", label: "Japanese (日本語)" },
];

const AVATAR_COLORS = [
  "#38bdf8",
  "#818cf8",
  "#34d399",
  "#f472b6",
  "#fbbf24",
  "#a78bfa",
];

function SettingsModalBody({
  user,
  providers,
  onUpdateProfile,
  onAuthAction,
  onExportAllChats,
  onRequestClearAllChats,
  onCloseDialog,
}: {
  user: UserProfile | null;
  providers: ProviderStatus[];
  onUpdateProfile: SettingsModalProps["onUpdateProfile"];
  onAuthAction: SettingsModalProps["onAuthAction"];
  onExportAllChats: () => void;
  onRequestClearAllChats: () => void;
  onCloseDialog: () => void;
}) {
  const [tab, setTab] = useState<SettingsTab>("assistant");

  const themePref = useSyncExternalStore(
    subscribeColorScheme,
    () => getStoredThemePreference(),
    () => "system" as const,
  );
  const systemScheme = useSyncExternalStore(
    subscribeColorScheme,
    () => getSystemColorScheme(),
    () => "dark" as const,
  );

  const [displayName, setDisplayName] = useState(user?.displayName || "Explorer");
  const [systemPrompt, setSystemPrompt] = useState(user?.preferences.systemPrompt || "");
  const [temperature, setTemperature] = useState(user?.preferences.temperature ?? 0.7);
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevelOption>(
    user?.preferences.thinkingLevel || "medium",
  );
  const [defaultProvider, setDefaultProvider] = useState<AIProviderId>(
    user?.preferences.defaultProvider || "gemini",
  );
  const [defaultModel, setDefaultModel] = useState(
    user?.preferences.defaultModel || "gemini-3.5-flash-lite",
  );
  const [sendOnEnter, setSendOnEnter] = useState(user?.preferences.sendOnEnter ?? true);
  const [voiceLanguage, setVoiceLanguage] = useState(
    user?.preferences.voiceLanguage || "en-US",
  );
  const [speechRate, setSpeechRate] = useState(user?.preferences.speechRate ?? 1.0);
  const [autoSpeak, setAutoSpeak] = useState(user?.preferences.autoSpeak ?? false);

  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authName, setAuthName] = useState(user?.displayName || "Explorer");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleThemeSelect = (next: ThemePreference) => {
    applyThemePreference(next);
  };

  const handleSavePreferences = async () => {
    setSaving(true);
    try {
      await onUpdateProfile({
        displayName,
        preferences: {
          systemPrompt,
          temperature,
          thinkingLevel,
          defaultProvider,
          defaultModel,
          sendOnEnter,
          voiceLanguage,
          speechRate,
          autoSpeak,
        },
      });
      onCloseDialog();
    } finally {
      setSaving(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (authMode === "register") {
        await onAuthAction({
          action: "register",
          email: authEmail,
          password: authPassword,
          displayName: authName || displayName || "Explorer",
        });
      } else {
        await onAuthAction({
          action: "login",
          email: authEmail,
          password: authPassword,
        });
      }
      setAuthPassword("");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setAuthBusy(false);
    }
  };

  const allModels = providers.flatMap((p) => p.models);

  return (
    <>
      <div className="flex flex-col sm:flex-row flex-1 overflow-hidden">
        <nav
          aria-label="Settings sections"
          className="flex gap-1 overflow-x-auto border-b sm:border-b-0 sm:border-e border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-2.5 sm:w-44 sm:flex-col"
        >
          {(
            [
              { id: "assistant", label: "Assistant", icon: Sliders },
              { id: "appearance", label: "Appearance", icon: Moon },
              { id: "voice", label: "Voice & Audio", icon: Volume2 },
              { id: "account", label: "Profile & Data", icon: User },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[color-mix(in_oklab,var(--accent-primary)_15%,transparent)] text-[var(--accent-primary)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {tab === "assistant" && (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="setting-default-model"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Default Model
                </label>
                <select
                  id="setting-default-model"
                  value={`${defaultProvider}::${defaultModel}`}
                  onChange={(e) => {
                    const [prov, mod] = e.target.value.split("::");
                    setDefaultProvider(prov as AIProviderId);
                    setDefaultModel(mod);
                  }}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-sm"
                >
                  {allModels.map((m) => (
                    <option key={`${m.provider}::${m.id}`} value={`${m.provider}::${m.id}`}>
                      {m.name} ({m.provider})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="setting-system-prompt"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Custom System Instructions
                </label>
                <p id="system-prompt-hint" className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Applied across conversations (e.g., preferred language, coding conventions, or tone).
                </p>
                <textarea
                  id="setting-system-prompt"
                  aria-describedby="system-prompt-hint"
                  rows={4}
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  placeholder="Example: Respond concisely with TypeScript examples, or explain technical terms in simple Hinglish when helpful."
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3 text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="setting-thinking"
                    className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                  >
                    Thinking Depth
                  </label>
                  <select
                    id="setting-thinking"
                    value={thinkingLevel}
                    onChange={(e) => setThinkingLevel(e.target.value as ThinkingLevelOption)}
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-sm"
                  >
                    <option value="off">Off / Minimal (Fastest)</option>
                    <option value="low">Low</option>
                    <option value="medium">Medium (Balanced)</option>
                    <option value="high">High (Deep Reasoning)</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="setting-temperature"
                      className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                    >
                      Creativity (Temp)
                    </label>
                    <span className="font-mono text-xs text-[var(--accent-primary)]">
                      {temperature.toFixed(1)}
                    </span>
                  </div>
                  <input
                    id="setting-temperature"
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.1}
                    value={temperature}
                    onChange={(e) => setTemperature(Number(e.target.value))}
                    className="mt-3 w-full"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendOnEnter}
                  onChange={(e) => setSendOnEnter(e.target.checked)}
                  className="h-4 w-4 rounded"
                />
                <span>Press Enter to send message (Shift+Enter for new line)</span>
              </label>
            </div>
          )}

          {tab === "appearance" && (
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold">Color Theme</h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Choose System to automatically adapt to your OS schedule, or pin Light or Dark mode.
                </p>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {[
                  {
                    id: "system" as const,
                    label: `System (Currently ${systemScheme})`,
                    icon: Monitor,
                  },
                  { id: "dark" as const, label: "Dark", icon: Moon },
                  { id: "light" as const, label: "Light", icon: Sun },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = themePref === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleThemeSelect(opt.id)}
                      className={`flex flex-col items-start gap-2 rounded-xl border p-3.5 text-start transition-colors ${
                        active
                          ? "border-[var(--accent-primary)] bg-[color-mix(in_oklab,var(--accent-primary)_12%,transparent)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]"
                      }`}
                    >
                      <Icon className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                      <span className="text-sm font-medium">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === "voice" && (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="setting-voice-lang"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Speech Recognition & TTS Language
                </label>
                <select
                  id="setting-voice-lang"
                  value={voiceLanguage}
                  onChange={(e) => setVoiceLanguage(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-sm"
                >
                  {VOICE_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="setting-speech-rate"
                    className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                  >
                    Voice Playback Speed
                  </label>
                  <span className="font-mono text-xs text-[var(--accent-primary)]">
                    {speechRate.toFixed(2)}x
                  </span>
                </div>
                <input
                  id="setting-speech-rate"
                  type="range"
                  min={0.7}
                  max={1.75}
                  step={0.05}
                  value={speechRate}
                  onChange={(e) => setSpeechRate(Number(e.target.value))}
                  className="mt-2.5 w-full"
                />
              </div>

              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSpeak}
                  onChange={(e) => setAutoSpeak(e.target.checked)}
                  className="h-4 w-4 rounded"
                />
                <span>Automatically read completed AI replies aloud</span>
              </label>
            </div>
          )}

          {tab === "account" && (
            <div className="space-y-5">
              <div className="space-y-3">
                <label
                  htmlFor="setting-display-name"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Display Name
                </label>
                <input
                  id="setting-display-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-sm"
                />
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-xs text-[var(--text-secondary)]">Avatar accent:</span>
                  {AVATAR_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={`Choose avatar color ${color}`}
                      onClick={() => onUpdateProfile({ avatarColor: color })}
                      className={`h-6 w-6 rounded-full border-2 ${
                        user?.avatarColor === color
                          ? "border-[var(--text-primary)] scale-110"
                          : "border-transparent"
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
                {user && !user.isGuest ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">Signed in as {user.email}</p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Your conversations are bound privately to your account.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAuthAction({ action: "logout" })}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      Sign out
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleAuthSubmit} className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-semibold">
                          {authMode === "register"
                            ? "Save Workspace to Account"
                            : "Sign In to Existing Account"}
                        </p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {authMode === "register"
                            ? "Upgrade your guest session without losing existing chats."
                            : "Access conversations saved on your account."}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode((m) => (m === "register" ? "login" : "register"));
                          setAuthError(null);
                        }}
                        className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
                      >
                        {authMode === "register" ? "Have an account?" : "Create account"}
                      </button>
                    </div>

                    {authMode === "register" && (
                      <div>
                        <label htmlFor="auth-name" className="visually-hidden">
                          Display Name
                        </label>
                        <input
                          id="auth-name"
                          type="text"
                          required
                          autoComplete="name"
                          placeholder="Your name"
                          value={authName}
                          onChange={(e) => setAuthName(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
                        />
                      </div>
                    )}

                    <div>
                      <label htmlFor="auth-email" className="visually-hidden">
                        Email address
                      </label>
                      <input
                        id="auth-email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        required
                        placeholder="you@example.com"
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label htmlFor="auth-password" className="visually-hidden">
                        Password
                      </label>
                      <input
                        id="auth-password"
                        type="password"
                        autoComplete={
                          authMode === "register" ? "new-password" : "current-password"
                        }
                        required
                        minLength={8}
                        placeholder="Password (min 8 characters)"
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
                      />
                    </div>

                    {authError && (
                      <p role="alert" className="text-xs text-[var(--danger)]">
                        {authError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={authBusy}
                      className="aether-btn-primary rounded-lg px-4 py-2 text-xs"
                    >
                      {authBusy
                        ? "Please wait..."
                        : authMode === "register"
                          ? "Create Account"
                          : "Sign In"}
                    </button>
                  </form>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-4">
                <button
                  type="button"
                  onClick={onExportAllChats}
                  className="rounded-xl border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-hover)]"
                >
                  Export All Chats (.json)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCloseDialog();
                    onRequestClearAllChats();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-[var(--danger)] hover:bg-red-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear All Conversations
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="flex justify-end gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-5 py-3.5">
        <button
          type="button"
          onClick={onCloseDialog}
          className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium hover:bg-[var(--bg-hover)]"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSavePreferences()}
          className="aether-btn-primary rounded-xl px-4 py-2 text-sm"
        >
          {saving ? "Saving..." : "Save Changes"}
        </button>
      </div>
    </>
  );
}

export function SettingsModal(props: SettingsModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (props.open && !dialog.open) dialog.showModal();
    else if (!props.open && dialog.open) dialog.close();
  }, [props.open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const isOut = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOut(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOut(e)) dialog.close();
      pressedOutside = false;
    };
    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby="settings-modal-title"
      onClose={props.onClose}
      className="aether-dialog"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[color-mix(in_oklab,var(--accent-primary)_16%,transparent)] text-[var(--accent-primary)]">
            <Settings className="h-4 w-4" aria-hidden="true" />
          </span>
          <h1 id="settings-modal-title" className="text-base font-semibold">
            Workspace Settings & Profile
          </h1>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close settings"
          autoFocus
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {props.open && (
        <SettingsModalBody
          key={`${props.user?.id || "anon"}-${props.user?.updatedAt || ""}`}
          user={props.user}
          providers={props.providers}
          onUpdateProfile={props.onUpdateProfile}
          onAuthAction={props.onAuthAction}
          onExportAllChats={props.onExportAllChats}
          onRequestClearAllChats={props.onRequestClearAllChats}
          onCloseDialog={() => dialogRef.current?.close()}
        />
      )}
    </dialog>
  );
}
