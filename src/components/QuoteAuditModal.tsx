"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  auditQuoteDraft,
  type QuoteAuditResult,
  type QuoteFindingKind,
} from "@/lib/core/quoteAudit";
import { DECISION_RUBRIC } from "@/lib/core/rubric";
import type { ScopeLedger } from "@/lib/schemas";

const SAMPLE_RISKY_QUOTE =
  "We will build a 6-page website with Razorpay payment gateway and a blog section for ₹38,000, launching in 2 weeks.";

const FINDING_STYLES: Record<
  QuoteFindingKind,
  {
    card: string;
    badge: string;
    label: string;
  }
> = {
  VIOLATES_EXCLUSION: {
    card: "border-rose-300 bg-rose-50/80 text-rose-950",
    badge: "border-rose-300 bg-rose-100 text-rose-800",
    label: "Exclusion Violation",
  },
  NUMBER_MISMATCH: {
    card: "border-amber-300 bg-amber-50/80 text-amber-950",
    badge: "border-amber-300 bg-amber-100 text-amber-900",
    label: "Number Mismatch",
  },
  UNREQUESTED_ADDITION: {
    card: "border-sky-300 bg-sky-50/80 text-sky-950",
    badge: "border-sky-300 bg-sky-100 text-sky-900",
    label: "Unrequested Addition",
  },
  BACKED_BY_CLIENT: {
    card: "border-emerald-300 bg-emerald-50/80 text-emerald-950",
    badge: "border-emerald-300 bg-emerald-100 text-emerald-800",
    label: "Client-Backed",
  },
};

export function QuoteAuditModal({
  isOpen,
  ledger,
  onClose,
}: {
  isOpen: boolean;
  ledger: ScopeLedger | null;
  onClose: () => void;
}) {
  const [quoteText, setQuoteText] = useState("");
  const [result, setResult] = useState<QuoteAuditResult | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleLoadSample = () => {
    setQuoteText(SAMPLE_RISKY_QUOTE);
    setResult(null);
  };

  const handleCheck = () => {
    if (!ledger || !quoteText.trim()) return;
    setResult(auditQuoteDraft(ledger, quoteText));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#070B1D]/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quote-audit-modal-title"
    >
      <div
        ref={dialogRef}
        className="glass-surface-solid flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--glass-border-subtle)] px-5 py-4">
          <div>
            <h2
              id="quote-audit-modal-title"
              className="text-base font-bold text-[var(--ink-navy)]"
            >
              Check My Quote Draft
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              100% deterministic offline audit comparing your draft quote against the client&apos;s verified scope ledger.
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[44px] min-w-[44px] rounded-full border border-[var(--glass-border-subtle)] px-3 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
          >
            Close
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="quote-draft-input"
                className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]"
              >
                Your Draft Quote or Proposal
              </label>
              <button
                type="button"
                onClick={handleLoadSample}
                className="min-h-[44px] rounded-lg border border-slate-300 bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-muted)] hover:bg-[var(--bg-surface)]/80"
              >
                Load Sample Risky Quote
              </button>
            </div>
            <textarea
              id="quote-draft-input"
              rows={4}
              value={quoteText}
              onChange={(e) => setQuoteText(e.target.value)}
              placeholder="Paste your draft quote, proposal, or WhatsApp reply before sending..."
              className="w-full rounded-xl border border-slate-300 bg-[var(--bg-surface)] p-3 text-sm text-[var(--ink-navy)] placeholder:text-slate-400 focus:border-[var(--ink-blue)] focus:outline-none focus:ring-1 focus:ring-[var(--ink-blue)]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-[var(--ink-muted)]">
              Runs locally in your browser — zero API calls, works offline.
            </span>
            <button
              type="button"
              disabled={!ledger || !quoteText.trim()}
              onClick={handleCheck}
              className="cta-blue-pill min-h-[44px] rounded-full px-5 text-xs font-semibold disabled:opacity-40"
            >
              Check Quote Draft
            </button>
          </div>

          {result && (
            <div className="space-y-4 border-t border-[var(--glass-border-subtle)] pt-4">
              {/* Summary Pills */}
              <div className="flex flex-wrap gap-2">
                <span className="inline-flex items-center rounded-full border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800">
                  {result.counts.violations} Exclusion Violations
                </span>
                <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">
                  {result.counts.mismatches} Number Mismatches
                </span>
                <span className="inline-flex items-center rounded-full border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-900">
                  {result.counts.additions} Unrequested Additions
                </span>
                <span className="inline-flex items-center rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                  {result.counts.backed} Client-Backed
                </span>
              </div>

              {/* Finding Cards */}
              {result.findings.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 bg-[var(--bg-surface)] p-4 text-xs text-[var(--ink-muted)]">
                  No specific deliverable, feature, budget, page count, or timeline claims were detected in this quote draft.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {result.findings.map((finding) => {
                    const style = FINDING_STYLES[finding.kind];
                    return (
                      <div
                        key={finding.id}
                        className={`rounded-xl border p-3.5 ${style.card}`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold ${style.badge}`}
                            >
                              {style.label}
                            </span>
                            <span className="text-xs font-semibold">
                              {DECISION_RUBRIC[finding.decision].label}
                            </span>
                          </div>
                          {finding.clientTurnId !== null && (
                            <span className="font-mono text-[11px] opacity-80">
                              Turn {finding.clientTurnId}
                            </span>
                          )}
                        </div>

                        <div className="mt-2 space-y-1 text-xs">
                          <p>
                            <span className="font-semibold">Your quote:</span>{" "}
                            <span className="font-medium">
                              &ldquo;{finding.quotePhrase}&rdquo;
                            </span>
                          </p>
                          {finding.clientQuote && (
                            <p>
                              <span className="font-semibold">
                                Client (Turn {finding.clientTurnId}):
                              </span>{" "}
                              <span className="font-medium">
                                &ldquo;{finding.clientQuote}&rdquo;
                              </span>
                            </p>
                          )}
                          <p className="pt-0.5 opacity-90">
                            {finding.explanation}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
