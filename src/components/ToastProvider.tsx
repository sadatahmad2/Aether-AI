"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastTone = "info" | "success" | "error";

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
  paused?: boolean;
}

interface ToastContextValue {
  pushToast: (title: string, tone?: ToastTone, description?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return ctx;
}

function ToastCard({
  toast,
  onDismiss,
  onPauseChange,
}: {
  toast: ToastItem;
  onDismiss: (id: string) => void;
  onPauseChange: (id: string, paused: boolean) => void;
}) {
  const elRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    try {
      // Modern Web Guidance: popover="manual" keeps toasts in Top Layer without light-dismiss
      el.setAttribute("popover", "manual");
      if (typeof el.showPopover === "function" && !el.matches(":popover-open")) {
        el.showPopover();
      }
    } catch {
      // Graceful fallback for environments without Popover API
    }
    return () => {
      try {
        if (typeof el.hidePopover === "function" && el.matches(":popover-open")) {
          el.hidePopover();
        }
      } catch {
        // Ignore
      }
    };
  }, []);

  const icon =
    toast.tone === "success" ? (
      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
    ) : toast.tone === "error" ? (
      <AlertCircle className="h-4 w-4 shrink-0 text-[var(--danger)]" aria-hidden="true" />
    ) : (
      <Info className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
    );

  return (
    <div
      ref={elRef}
      id={`toast-${toast.id}`}
      className="aether-toast flex items-start gap-2.5 text-sm"
      onMouseEnter={() => onPauseChange(toast.id, true)}
      onMouseLeave={() => onPauseChange(toast.id, false)}
      onFocusCapture={() => onPauseChange(toast.id, true)}
      onBlurCapture={() => onPauseChange(toast.id, false)}
    >
      <div className="mt-0.5">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="font-medium leading-snug">{toast.title}</p>
        {toast.description && (
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {toast.description}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Close notification"
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [announcement, setAnnouncement] = useState("");
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing) {
      clearTimeout(existing);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const scheduleDismiss = useCallback(
    (id: string, delay = 4500) => {
      const existing = timersRef.current.get(id);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => dismiss(id), delay);
      timersRef.current.set(id, timer);
    },
    [dismiss],
  );

  const handlePauseChange = useCallback(
    (id: string, paused: boolean) => {
      if (paused) {
        const existing = timersRef.current.get(id);
        if (existing) {
          clearTimeout(existing);
          timersRef.current.delete(id);
        }
      } else {
        scheduleDismiss(id, 3000);
      }
    },
    [scheduleDismiss],
  );

  const pushToast = useCallback(
    (title: string, tone: ToastTone = "info", description?: string) => {
      // Suppress transient toast display while a modal dialog makes page inert
      const openModal = document.querySelector("dialog:modal");
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      const textToAnnounce = description ? `${title}. ${description}` : title;
      setAnnouncement(textToAnnounce);

      if (openModal) {
        return;
      }

      setToasts((prev) => [...prev.slice(-3), { id, title, tone, description }]);
      scheduleDismiss(id, tone === "error" ? 6500 : 4200);
    },
    [scheduleDismiss],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div role="region" aria-label="Notifications" className="aether-toast-stack">
        {toasts.map((toast) => (
          <ToastCard
            key={toast.id}
            toast={toast}
            onDismiss={dismiss}
            onPauseChange={handlePauseChange}
          />
        ))}
      </div>
      <p className="visually-hidden">Screen reader announcements</p>
      <div aria-live="polite" aria-atomic="true" className="visually-hidden">
        {announcement}
      </div>
    </ToastContext.Provider>
  );
}
