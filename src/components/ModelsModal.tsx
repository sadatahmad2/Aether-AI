"use client";

import React, { useEffect, useRef } from "react";
import {
  Check,
  Cpu,
  Eye,
  FileText,
  KeyRound,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import type { AIProviderId, ProviderStatus } from "@/types/chat";

interface ModelsModalProps {
  open: boolean;
  providers: ProviderStatus[];
  selectedProvider: AIProviderId;
  selectedModel: string;
  onSelectModel: (provider: AIProviderId, modelId: string) => void;
  onClose: () => void;
}

export function ModelsModal({
  open,
  providers,
  selectedProvider,
  selectedModel,
  onSelectModel,
  onClose,
}: ModelsModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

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
      aria-labelledby="models-modal-title"
      onClose={onClose}
      className="aether-dialog"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[color-mix(in_oklab,var(--accent-primary)_16%,transparent)] text-[var(--accent-primary)]">
            <Cpu className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 id="models-modal-title" className="text-base font-semibold">
              Explore AI Models & Providers
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Provider adapter architecture — switch models anytime without losing context.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close models explorer"
          autoFocus
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        {providers.map((provider) => (
          <section key={provider.id} className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">{provider.name}</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {provider.description}
                </p>
              </div>
              {provider.configured ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-[var(--success)]">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Configured
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-[var(--warning)]">
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  Set {provider.envVarHint}
                </span>
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {provider.models.map((model) => {
                const isSelected =
                  selectedProvider === model.provider && selectedModel === model.id;
                return (
                  <button
                    key={`${model.provider}:${model.id}`}
                    type="button"
                    onClick={() => {
                      onSelectModel(model.provider, model.id);
                      dialogRef.current?.close();
                    }}
                    className={`flex flex-col items-start rounded-xl border p-3.5 text-start transition-colors ${
                      isSelected
                        ? "border-[var(--accent-primary)] bg-[color-mix(in_oklab,var(--accent-primary)_10%,transparent)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <div className="flex w-full items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold">{model.name}</p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {model.tagline}
                        </p>
                      </div>
                      {isSelected ? (
                        <span className="rounded-full bg-[var(--accent-primary)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-contrast)]">
                          Active
                        </span>
                      ) : model.badge ? (
                        <span className="rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                          {model.badge}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {model.description}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2 py-0.5 border border-[var(--border-subtle)]">
                        <Zap className="h-3 w-3" aria-hidden="true" />
                        {model.contextWindow}
                      </span>
                      {model.supportsThinking && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2 py-0.5 border border-[var(--border-subtle)]">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          Thinking
                        </span>
                      )}
                      {model.supportsVision && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2 py-0.5 border border-[var(--border-subtle)]">
                          <Eye className="h-3 w-3" aria-hidden="true" />
                          Vision
                        </span>
                      )}
                      {model.supportsDocuments && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2 py-0.5 border border-[var(--border-subtle)]">
                          <FileText className="h-3 w-3" aria-hidden="true" />
                          PDF
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </dialog>
  );
}
