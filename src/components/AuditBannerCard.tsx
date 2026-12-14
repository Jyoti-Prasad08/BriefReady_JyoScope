"use client";

import React from "react";
import type { BannerTone } from "@/lib/auditPanels";

const TONE_BADGE_CLASSES: Record<BannerTone, string> = {
  high: "border-[var(--status-conflict-fg)]/35 bg-[var(--status-conflict-bg)] text-[var(--status-conflict-fg)]",
  medium:
    "border-[var(--status-unclear-fg)]/35 bg-[var(--status-unclear-bg)] text-[var(--status-unclear-fg)]",
  low: "border-[var(--glass-border-subtle)] bg-[var(--status-excluded-bg)] text-[var(--status-excluded-fg)]",
  success:
    "border-[var(--status-confirmed-fg)]/35 bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-fg)]",
  neutral:
    "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-muted)]",
};

export function AuditBannerCard({
  ariaLabel,
  panelId,
  testId,
  title,
  badgeText,
  tone,
  isOpen,
  onToggle,
  children,
}: {
  ariaLabel: string;
  panelId: string;
  testId?: string;
  title: string;
  badgeText: string;
  tone: BannerTone;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={ariaLabel}
      className="glass-surface-solid overflow-hidden"
    >
      <button
        type="button"
        data-testid={testId}
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 px-4 py-2 text-left transition-colors hover:bg-[var(--bg-surface)]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2B4FE0]"
      >
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-xs font-semibold text-[var(--ink-navy)] sm:text-sm">
            {title}
          </h3>
          <span
            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TONE_BADGE_CLASSES[tone]}`}
          >
            {badgeText}
          </span>
        </div>
        <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--ink-muted)]">
          {isOpen ? "Hide" : "Show"}
        </span>
      </button>

      {isOpen && (
        <div
          id={panelId}
          className="border-t border-[var(--glass-border-subtle)] px-4 py-3"
        >
          {children}
        </div>
      )}
    </section>
  );
}
