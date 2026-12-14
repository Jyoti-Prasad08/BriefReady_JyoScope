"use client";

import React, { useEffect, useRef, useState } from "react";

export interface TourStep {
  id:
    | "verbatim-trace"
    | "added-by-you"
    | "reply-loop-diff"
    | "quote-draft-audit"
    | "outage-fallback";
  targetSelector: string;
  title: string;
  description: string;
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: "verbatim-trace",
    targetSelector: '[data-tour="verbatim-trace"]',
    title: "Verbatim Trace",
    description:
      "Every confirmed or excluded scope item links directly to the client's exact quoted words and character span — never AI-invented summaries.",
  },
  {
    id: "added-by-you",
    targetSelector: '[data-tour="added-by-you"]',
    title: "Added by you",
    description:
      'Edit any field in the Brief tab to lock in your own clarifications. Human edits are badged "Added by you" and protected from later AI updates.',
  },
  {
    id: "reply-loop-diff",
    targetSelector: '[data-tour="reply-loop-diff"]',
    title: "Reply Loop diff",
    description:
      "Reconcile follow-up client answers (or 1-click /r# links) with explicit PROMOTE, SUPERSEDE, and CONFLICT_LOCK diffs before applying.",
  },
  {
    id: "quote-draft-audit",
    targetSelector: '[data-tour="quote-draft-audit"]',
    title: "Quote Draft audit",
    description:
      "Audit your draft proposal against the verified scope ledger and inspect the commercial risk & missing-decision radar before sending.",
  },
  {
    id: "outage-fallback",
    targetSelector: '[data-tour="outage-fallback"]',
    title: "Outage fallback",
    description:
      "Toggle Simulate API Outage anytime to run 100% locally on the deterministic rules engine — zero bytes sent with full PII masking.",
  },
];

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
  bottom: number;
  right: number;
}

export function WorkspaceTour({
  isOpen,
  currentStep,
  onStepChange,
  onDismiss,
}: {
  isOpen: boolean;
  currentStep: number;
  onStepChange: (nextStep: number) => void;
  onDismiss: () => void;
}) {
  const safeStep = Math.max(0, Math.min(currentStep, TOUR_STEPS.length - 1));
  const step = TOUR_STEPS[safeStep];
  const isLast = safeStep === TOUR_STEPS.length - 1;

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const nextButtonRef = useRef<HTMLButtonElement | null>(null);
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [viewport, setViewport] = useState({ width: 1280, height: 800 });

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onDismiss]);

  useEffect(() => {
    if (!isOpen) return;
    const focusTimer = window.requestAnimationFrame(() => {
      if (nextButtonRef.current && typeof nextButtonRef.current.focus === "function") {
        nextButtonRef.current.focus();
      } else if (dialogRef.current && typeof dialogRef.current.focus === "function") {
        dialogRef.current.focus();
      }
    });
    return () => window.cancelAnimationFrame(focusTimer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const measure = () => {
      setViewport({
        width: window.innerWidth || 1280,
        height: window.innerHeight || 800,
      });
      const el =
        typeof document.querySelector === "function"
          ? document.querySelector(step.targetSelector)
          : null;
      if (!el || typeof el.getBoundingClientRect !== "function") {
        setTargetRect(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        setTargetRect(null);
        return;
      }
      setTargetRect({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        bottom: rect.bottom,
        right: rect.right,
      });
    };

    const scrollTimer = window.requestAnimationFrame(() => {
      const el =
        typeof document.querySelector === "function"
          ? document.querySelector(step.targetSelector)
          : null;
      if (el && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
      }
      measure();
    });

    const settleTimer = window.setTimeout(measure, 250);
    window.addEventListener("resize", measure, { passive: true });
    window.addEventListener("scroll", measure, { passive: true });

    return () => {
      window.cancelAnimationFrame(scrollTimer);
      window.clearTimeout(settleTimer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
    };
  }, [isOpen, step.targetSelector]);

  if (!isOpen) return null;

  const isMobile = viewport.width < 640;
  const popoverWidth = Math.min(360, Math.max(260, viewport.width - 24));
  let popoverStyle: React.CSSProperties;

  if (isMobile || !targetRect) {
    popoverStyle = {
      bottom: "16px",
      left: "12px",
      right: "12px",
      maxWidth: "28rem",
      marginLeft: "auto",
      marginRight: "auto",
    };
  } else {
    const clampedLeft = Math.max(
      16,
      Math.min(targetRect.left, viewport.width - popoverWidth - 16)
    );
    const fitsBelow = targetRect.bottom + 14 + 230 <= viewport.height;
    const fitsAbove = targetRect.top - 14 - 230 >= 16;
    const topPos = fitsBelow
      ? targetRect.bottom + 14
      : fitsAbove
        ? Math.max(16, targetRect.top - 224)
        : Math.max(16, viewport.height - 248);

    popoverStyle = {
      top: `${Math.round(topPos)}px`,
      left: `${Math.round(clampedLeft)}px`,
      width: `${popoverWidth}px`,
    };
  }

  return (
    <>
      {targetRect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-40 rounded-2xl border-2 border-[#2B4FE0] ring-4 ring-[#2B4FE0]/25"
          style={{
            top: `${Math.max(4, Math.round(targetRect.top - 4))}px`,
            left: `${Math.max(4, Math.round(targetRect.left - 4))}px`,
            width: `${Math.round(targetRect.width + 8)}px`,
            height: `${Math.round(targetRect.height + 8)}px`,
          }}
        />
      )}

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby="workspace-tour-title"
        aria-describedby="workspace-tour-desc"
        tabIndex={-1}
        style={popoverStyle}
        className="fixed z-50 rounded-2xl border-2 border-[#2B4FE0]/50 bg-[var(--bg-surface)] p-4 text-[var(--ink-navy)] shadow-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-[#2B4FE0]/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[var(--ink-blue)]">
            {safeStep + 1} of {TOUR_STEPS.length}
          </span>
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[44px] rounded-lg px-2.5 text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-navy)]"
          >
            Skip
          </button>
        </div>

        <h2
          id="workspace-tour-title"
          className="mt-1.5 text-sm font-bold text-[var(--ink-navy)]"
        >
          {step.title}
        </h2>
        <p
          id="workspace-tour-desc"
          className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]"
        >
          {step.description}
        </p>

        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={safeStep === 0}
            onClick={() => onStepChange(Math.max(0, safeStep - 1))}
            className="min-h-[44px] rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Back
          </button>

          <button
            ref={nextButtonRef}
            type="button"
            onClick={() => {
              if (isLast) {
                onDismiss();
              } else {
                onStepChange(safeStep + 1);
              }
            }}
            className="cta-blue-pill min-h-[44px] rounded-full px-5 text-xs font-semibold"
          >
            {isLast ? "Finish" : "Next"}
          </button>
        </div>
      </div>
    </>
  );
}
