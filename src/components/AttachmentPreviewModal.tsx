"use client";

import React, { useEffect, useRef } from "react";
import { FileText, X } from "lucide-react";
import { formatBytes } from "@/lib/client/date-groups";
import type { AttachmentSummary } from "@/types/chat";

export function AttachmentPreviewModal({
  attachment,
  onClose,
}: {
  attachment: AttachmentSummary | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (attachment && !dialog.open) dialog.showModal();
    else if (!attachment && dialog.open) dialog.close();
  }, [attachment]);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby="attachment-preview-title"
      onClose={onClose}
      className="aether-dialog"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <FileText className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
          <div className="min-w-0">
            <h1 id="attachment-preview-title" className="truncate text-sm font-semibold">
              {attachment?.fileName || "Attachment"}
            </h1>
            {attachment && (
              <p className="text-xs text-[var(--text-secondary)]">
                {attachment.mimeType} · {formatBytes(attachment.sizeBytes)}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close attachment preview"
          autoFocus
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {attachment?.extractedText ? (
          <pre className="whitespace-pre-wrap break-words rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 font-mono text-xs leading-relaxed">
            {attachment.extractedText}
          </pre>
        ) : (
          <p className="text-sm text-[var(--text-secondary)]">
            This attachment is stored as a multimodal visual payload ({attachment?.mimeType}).
          </p>
        )}
      </div>
    </dialog>
  );
}
