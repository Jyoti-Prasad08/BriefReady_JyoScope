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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-copy-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="manual-copy-title"
              className="text-base font-semibold text-slate-900"
            >
              {title}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Clipboard access was blocked by the browser. Use Select All and press Ctrl+C (or Cmd+C) to copy.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
            aria-label="Close manual copy dialog"
          >
            Close
          </button>
        </div>

        <textarea
          ref={textareaRef}
          readOnly
          value={text}
          rows={10}
          className="mt-4 w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
        />

        <div className="mt-4 flex justify-end gap-3">
          <button
            type="button"
            onClick={handleSelectAll}
            className="min-h-[44px] rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Select All Text
          </button>
        </div>
      </div>
    </div>
  );
}
