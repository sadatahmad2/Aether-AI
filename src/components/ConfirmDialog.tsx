"use client";

import React, { useEffect, useRef } from "react";
import { AlertTriangle, X } from "lucide-react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      cancelBtnRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Fallback light-dismiss for Safari (lacks closedby="any" per Modern Web Guidance)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ("closedBy" in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close("cancel");
      }
      pressedOutside = false;
    };

    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      const val = dialog.returnValue;
      dialog.returnValue = "";
      if (val === "confirm") {
        onConfirm();
      }
    }
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby="confirm-dialog-title"
      onClose={handleClose}
      className="aether-dialog aether-dialog-sm"
    >
      <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
        <div className="flex items-center gap-2.5">
          {destructive && (
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-red-500/15 text-[var(--danger)]">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </span>
          )}
          <h1 id="confirm-dialog-title" className="text-base font-semibold">
            {title}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close("cancel")}
          aria-label="Close dialog"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="px-5 py-4">
        <p className="text-sm text-[var(--text-secondary)]">{description}</p>
      </div>

      <form
        method="dialog"
        className="flex flex-wrap justify-end gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-5 py-3.5"
      >
        {destructive ? (
          <>
            <button
              ref={cancelBtnRef}
              value="cancel"
              autoFocus
              className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium hover:bg-[var(--bg-hover)]"
            >
              {cancelLabel}
            </button>
            <button
              value="confirm"
              className="rounded-xl bg-[var(--danger)] px-4 py-2 text-sm font-semibold text-white hover:brightness-110"
            >
              {confirmLabel}
            </button>
          </>
        ) : (
          <>
            <button
              ref={cancelBtnRef}
              value="cancel"
              className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium hover:bg-[var(--bg-hover)]"
            >
              {cancelLabel}
            </button>
            <button
              value="confirm"
              autoFocus
              className="aether-btn-primary rounded-xl px-4 py-2 text-sm"
            >
              {confirmLabel}
            </button>
          </>
        )}
      </form>
    </dialog>
  );
}
