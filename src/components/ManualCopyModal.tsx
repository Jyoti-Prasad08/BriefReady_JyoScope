"use client";

import React, { useEffect, useRef } from "react";

export async function copyWithFallback(
  text: string,
  onCopied: () => void,
  onBlocked: (textToCopy: string) => void
): Promise<void> {
  if (
    typeof navigator === "undefined" ||
    !navigator.clipboard ||
    typeof navigator.clipboard.writeText !== "function"
  ) {
    onBlocked(text);
    return;
  }

  try {
    await navigator.clipboard.writeText(text);
    onCopied();
  } catch {
    onBlocked(text);
  }
}

export function ManualCopyModal({
  text,
  title = "Manual Copy Required",
  onClose,
}: {
  text: string | null;
  title?: string;
  onClose: () => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (text === null) return;
    const el = textareaRef.current;
    if (el) {
      el.focus();
      el.select();
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [text, onClose]);

  if (text === null) return null;

  const handleSelectAll = () => {
    const el = textareaRef.current;
    if (el) {
      el.focus();
      el.select();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#070B1D]/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-copy-title"
    >
      <div className="glass-surface-solid w-full max-w-xl p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="manual-copy-title"
              className="text-base font-semibold text-[var(--ink-navy)]"
            >
              {title}
            </h2>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Clipboard access was blocked by the browser. Use Select All and press Ctrl+C (or Cmd+C) to copy.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-full border border-[var(--glass-border-subtle)] px-3 text-sm font-medium text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
            aria-label="Close manual copy dialog"
          >
            Close
          </button>
        </div>

        <textarea
          ref={textareaRef}
          readOnly
          aria-label={title}
          value={text}
          rows={10}
          className="mt-4 w-full rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-xs text-[var(--ink-navy)] focus:border-[var(--ink-blue)] focus:outline-none"
        />

        <div className="mt-4 flex justify-end gap-3">
          <button
            type="button"
            onClick={handleSelectAll}
            className="cta-blue-pill min-h-[44px] rounded-full px-5 py-2 text-sm font-medium"
          >
            Select All Text
          </button>
        </div>
      </div>
    </div>
  );
}
