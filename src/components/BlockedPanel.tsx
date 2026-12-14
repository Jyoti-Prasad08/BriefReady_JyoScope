"use client";

import React, { useState } from "react";
import { explainTrace } from "@/lib/core/explainTrace";
import { DECISION_RUBRIC } from "@/lib/core/rubric";
import type { BlockedProposalEntry } from "@/lib/core/verifier";

export function BlockedPanel({
  entries,
  usedAi,
  isOpen,
  onToggle,
  panelId,
}: {
  entries: BlockedProposalEntry[];
  usedAi: boolean;
  isOpen?: boolean;
  onToggle?: () => void;
  panelId?: string;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = isOpen !== undefined ? isOpen : internalOpen;
  const handleToggle = onToggle ?? (() => setInternalOpen((v) => !v));

  const contentId = panelId ? `${panelId}-content` : "blocked-by-code-content";

  return (
    <section
      id={panelId}
      aria-label="Blocked by code"
      className="glass-surface-solid overflow-hidden"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={handleToggle}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-xs font-semibold text-[var(--ink-navy)] hover:bg-[var(--ink-blue)]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2B4FE0]"
      >
        <span>Blocked by code ({entries.length})</span>
        <span className="text-[11px] font-medium text-[var(--ink-muted)]">
          {open ? "Hide" : "Show"}
        </span>
      </button>

      {open && (
        <div
          id={contentId}
          className="border-t border-[var(--glass-border-subtle)] px-4 py-3 text-xs text-[var(--ink-navy)]"
        >
          {!usedAi ? (
            <p className="text-[var(--ink-muted)]">AI not used for this audit</p>
          ) : entries.length === 0 ? (
            <p className="text-[var(--ink-muted)]">Nothing blocked</p>
          ) : (
            <ul className="space-y-2">
              {entries.map((entry, idx) => {
                const label =
                  DECISION_RUBRIC[entry.category]?.label ?? entry.category;
                const quoteDisplay = entry.quote ? `“${entry.quote}”` : "none";
                const sentence = explainTrace(entry.code, entry.quote);
                return (
                  <li
                    key={`${entry.category}_${entry.code}_${idx}`}
                    className="rounded-lg border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3 py-2 leading-relaxed text-[var(--ink-navy)]"
                  >
                    AI said {label} is {entry.claimed_status}, quote{" "}
                    {quoteDisplay} -&gt; now {entry.result_status}: {sentence}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
