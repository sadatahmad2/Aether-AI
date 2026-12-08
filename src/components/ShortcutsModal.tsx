"use client";

import React, { useEffect, useRef } from "react";
import { Keyboard, X } from "lucide-react";

const SHORTCUTS = [
  { keys: ["Enter"], action: "Send message (when enabled)" },
  { keys: ["Shift", "Enter"], action: "Insert new line" },
  { keys: ["Cmd / Ctrl", "K"], action: "Search conversation history" },
  { keys: ["Cmd / Ctrl", "Shift", "O"], action: "Start a new chat" },
  { keys: ["Cmd / Ctrl", "B"], action: "Toggle left sidebar" },
  { keys: ["Esc"], action: "Stop active AI response" },
  { keys: ["Cmd / Ctrl", "/"], action: "Open keyboard shortcuts" },
];

export function ShortcutsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby="shortcuts-title"
      onClose={onClose}
      className="aether-dialog aether-dialog-sm"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Keyboard className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
          <h1 id="shortcuts-title" className="text-base font-semibold">
            Keyboard Shortcuts
          </h1>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close shortcuts"
          autoFocus
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <ul className="divide-y divide-[var(--border-subtle)] px-5 py-2">
        {SHORTCUTS.map((item) => (
          <li key={item.action} className="flex items-center justify-between gap-4 py-3 text-sm">
            <span className="text-[var(--text-secondary)]">{item.action}</span>
            <span className="flex items-center gap-1 shrink-0">
              {item.keys.map((key) => (
                <kbd
                  key={key}
                  className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-xs"
                >
                  {key}
                </kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
