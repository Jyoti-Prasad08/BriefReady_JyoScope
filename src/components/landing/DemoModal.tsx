"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import metrics from "@/lib/generated/metrics.json";

interface DemoStep {
  timestamp: string;
  title: string;
  tag: string;
  quote: string;
  badge: { label: string; tone: "confirmed" | "unclear" | "excluded" | "conflict" };
  detail: string;
}

const DEMO_STEPS: readonly DemoStep[] = [
  {
    timestamp: "0:00 – 0:10",
    title: "Paste messy Hinglish WhatsApp + PII",
    tag: "Privacy Shield",
    quote: "Call me on +91 98111 22334 or email dr.mehta@careclinic.in. UPI id rohit.clinic@okaxis...",
    badge: { label: "Masked Locally", tone: "confirmed" },
    detail:
      "Phones, emails, and UPI IDs are replaced with deterministic placeholders in the browser before any request leaves for Gemini. Offsets map back 1:1 in UTF-16.",
  },
  {
    timestamp: "0:10 – 0:20",
    title: "Instant Track A (<20 ms) + Untrusted Track B",
    tag: "5-Stage Firewall",
    quote: "Online payment mat lagana aur blog section nahi chahiye.",
    badge: { label: "Excluded", tone: "excluded" },
    detail:
      `Track A runs in ${metrics.dev.trackA.medianLatency} median locally. Track B (Gemini) only proposes claims behind a 5-stage deterministic verifier that aligns quotes to rawSource.slice(start, end).`,
  },
  {
    timestamp: "0:20 – 0:30",
    title: "Inspect exact spans & Blocked by code",
    tag: "Exact Alignment",
    quote: "Budget lagbhag ₹18,000-₹22,000 hai.",
    badge: { label: "Unclear", tone: "unclear" },
    detail:
      "Estimates like 'lagbhag' or 'around 25k' are automatically downgraded from Confirmed to Unclear with a plain-English reason: 'estimate, not a fixed budget'.",
  },
  {
    timestamp: "0:30 – 0:40",
    title: "Zero-assumption Brief & Priority Qs",
    tag: "Brief & Qs",
    quote: "Budget: To be confirmed · Launch Deadline: To be confirmed",
    badge: { label: "To be confirmed", tone: "unclear" },
    detail:
      "Every unresolved slot renders strictly as 'To be confirmed'. Priority Qs generates plain-English 1A / 1B client options ready to copy for WhatsApp or email.",
  },
  {
    timestamp: "0:40 – 0:50",
    title: "Check My Quote Draft (100% Offline)",
    tag: "Reverse Guard",
    quote: "Draft quote: 'Includes Razorpay payment integration' vs 'Online payment mat lagana'",
    badge: { label: "Blocked Conflict", tone: "conflict" },
    detail:
      "Before sending your proposal, paste your draft quote. BriefReady flags contradictions against Excluded items offline so scope creep never ships.",
  },
  {
    timestamp: "0:50 – 1:00",
    title: "Deterministic Sign-Off & Reply Loop",
    tag: "Sign-Off",
    quote: "Confirmed verbatim lines + 'Added by you' + 'To be confirmed' — zero unconfirmed defaults.",
    badge: { label: `${metrics.dev.fullHybrid.fcr} FCR`, tone: "confirmed" },
    detail:
      "Export a clean, printable Sign-Off summary or paste the client's Turn 1 reply to promote confirmed answers while keeping your manual edits protected.",
  },
];

const BADGE_STYLES: Record<DemoStep["badge"]["tone"], string> = {
  confirmed: "bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-fg)]",
  unclear: "bg-[var(--status-unclear-bg)] text-[var(--status-unclear-fg)]",
  excluded: "bg-[var(--status-excluded-bg)] text-[var(--status-excluded-fg)]",
  conflict: "bg-[var(--status-conflict-bg)] text-[var(--status-conflict-fg)]",
};

export function DemoModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowRight") {
        setStepIdx((prev) => Math.min(DEMO_STEPS.length - 1, prev + 1));
      } else if (e.key === "ArrowLeft") {
        setStepIdx((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const current = DEMO_STEPS[stepIdx];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="demo-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#070B1D]/65 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-surface-solid w-full max-w-2xl p-6 shadow-2xl">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--glass-border-subtle)] pb-4">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--ink-blue)]">
              60-Second Interactive Walkthrough
            </p>
            <h2
              id="demo-modal-title"
              className="font-display mt-1 text-3xl text-[var(--ink-navy)]"
            >
              From messy WhatsApp to verified scope
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close demo walkthrough"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--glass-border-subtle)] text-sm font-semibold text-[var(--ink-navy)] hover:bg-[var(--ink-blue)]/10"
          >
            ✕
          </button>
        </div>

        {/* Step selector pills */}
        <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Demo steps">
          {DEMO_STEPS.map((step, idx) => {
            const active = idx === stepIdx;
            return (
              <button
                key={step.timestamp}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStepIdx(idx)}
                className={`min-h-[44px] rounded-full px-3 text-xs font-mono font-semibold transition-colors ${
                  active
                    ? "bg-[#2B4FE0] text-white"
                    : "border border-[var(--glass-border-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-navy)]"
                }`}
              >
                {step.timestamp}
              </button>
            );
          })}
        </div>

        {/* Active step content */}
        <div className="mt-5 rounded-2xl border border-[var(--glass-border-subtle)] bg-[var(--bg-canvas)]/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs font-semibold text-[var(--ink-blue)]">
              Step {stepIdx + 1} of {DEMO_STEPS.length} · {current.tag}
            </span>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${BADGE_STYLES[current.badge.tone]}`}
            >
              {current.badge.label}
            </span>
          </div>

          <h3 className="mt-2 text-lg font-bold text-[var(--ink-navy)]">
            {current.title}
          </h3>

          <div className="mt-3 rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 font-mono text-xs text-[var(--ink-navy)]">
            {current.quote}
          </div>

          <p className="mt-3 text-sm leading-relaxed text-[var(--ink-muted)]">
            {current.detail}
          </p>
        </div>

        {/* Footer navigation */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={stepIdx === 0}
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              className="min-h-[44px] rounded-full border border-[var(--glass-border-subtle)] px-4 text-xs font-semibold text-[var(--ink-navy)] disabled:opacity-40"
            >
              ← Previous
            </button>
            <button
              type="button"
              disabled={stepIdx === DEMO_STEPS.length - 1}
              onClick={() =>
                setStepIdx((i) => Math.min(DEMO_STEPS.length - 1, i + 1))
              }
              className="min-h-[44px] rounded-full border border-[var(--glass-border-subtle)] px-4 text-xs font-semibold text-[var(--ink-navy)] disabled:opacity-40"
            >
              Next →
            </button>
          </div>

          <Link
            href="/workspace?preset=hinglish_whatsapp"
            onClick={onClose}
            className="cta-blue-pill inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-5 text-xs font-semibold"
          >
            <span>Try Hinglish preset in workbench</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
